import { load } from 'cheerio'
import { readStore, transaction } from './json-store.js'
import { campusOf, facultyMatches, facultyQuery, matchesDirectoryLink, normalizeAcademicText, specificEducation } from './faculty-directory.js'

const facultySite = 'https://sefac.mans.edu.eg'
const facultyHost = new URL(facultySite).hostname
const staffDirectory = 'https://mymans.mans.edu.eg/univ/allStaff/1./2'
const sources = [
  ['University program directory', 'https://www.mans.edu.eg/faculty-of-education-quality?view=category&id=247'],
  ['Faculty homepage', facultySite + '/'],
  ['Faculty members in Mansoura', facultySite + '/index.php/activities/faculty-members-in-mansoura'],
  ['University staff services', 'https://www.mans.edu.eg/teaching-and-staff'],
  ['University staff directory', staffDirectory],
  ['About the faculty', facultySite + '/index.php/component/content/category/266-about-ar'],
  ['Academic departments', facultySite + '/index.php/sectors/education-and-student-affairs/academic-departments'],
  ['Guides and regulations', facultySite + '/index.php/component/content/article/253-about/3303-guides-and-charters?Itemid=716'],
]
const allowedHosts = new Set(sources.map(([, url]) => new URL(url).hostname))
const rosterFields = {
  fullName: /^(?:الاسم(?: بالكامل)?|اسم (?:العضو|عضو هييه التدريس|المعيد|عضو الهييه المعاونه)|عضو هييه التدريس|name|full name)$/u,
  title: /الدرجه العلميه|الدرجه الوظيفيه|اللقب العلمي|الرتبه|الوظيفه|academic (?:rank|title)|^(?:rank|title)$/u,
  department: /^(?:القسم(?: العلمي| الاكاديمي)?|(?:academic )?department)$/u,
  specialization: /التخصص|speciali[sz]ation/u,
  position: /المنصب|الاداره|التكليف|رييس القسم|administrative (?:position|role)|^position$/u,
  campus: /الفرع|المقر|campus|branch/u,
}
const day = 86_400_000
const cacheVersion = 2
let refreshing

function clean(value) {
  return value.replace(/\s+/g, ' ').trim()
}

function officialLink(address, base) {
  const url = address ? URL.parse(address, base) : null
  return url?.protocol === 'https:' && !url.username && !url.password && !url.port && allowedHosts.has(url.hostname) ? url : null
}

async function officialHtml(address, signal) {
  let url = new URL(address)
  for (let step = 0; step < 3; step++) {
    if (!officialLink(url.href)) throw Error('Unofficial URL')
    const response = await fetch(url, { signal, redirect: 'manual', cache: 'no-store' })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const destination = response.headers.get('location')
      if (!destination) throw Error('Invalid redirect')
      await response.body?.cancel()
      url = new URL(destination, url)
      continue
    }
    if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/html')) throw Error('Source unavailable')
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let length = 0
    let html = ''
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) return html + decoder.decode()
        length += value.byteLength
        if (length > 1_000_000) throw Error('Source too large')
        html += decoder.decode(value, { stream: true })
      }
    } finally {
      void reader.cancel().catch(() => {})
    }
  }
  throw Error('Too many redirects')
}

function directoryLinks($, url) {
  const fromStaffIndex = url === staffDirectory
  if (!fromStaffIndex && new URL(url).hostname !== facultyHost) return []
  const links = new Map()
  $('a[href]').each((_index, item) => {
    const label = clean($(item).text())
    const text = normalizeAcademicText(label)
    if (!(fromStaffIndex ? specificEducation.test(text) : matchesDirectoryLink(label))) return
    const link = officialLink($(item).attr('href'), url)
    if (!link) return
    if (fromStaffIndex ? link.hostname !== new URL(staffDirectory).hostname || !link.pathname.startsWith('/univ/allStaff/')
      : link.hostname !== facultyHost || link.pathname === '/') return
    link.hash = ''
    if (link.href === url) return
    const assistantList = /(?:^| )الهييه المعاونه(?: |$)|teaching assistants/u.test(text) && !/التدريس|faculty members/u.test(text)
    links.set(link.href, { label, url: link.href, campus: campusOf(label), directory: true,
      ...(assistantList && { group: 'assistant' }) })
  })
  return [...links.values()]
}

function rowName(value) {
  return value?.length <= 160 && /^(?:[\p{L}\p{M}./-]+ ){1,13}[\p{L}\p{M}./-]+$/u.test(value) &&
    !rosterFields.fullName.test(normalizeAcademicText(value))
}

const rankPrefixes = [
  [/^(?:[اأ]\s*\.\s*م\s*\.\s*د|[اأ]ستاذ[ةه]? مساعد[ةه]?)[\s./:–-]+/u, 'أستاذ مساعد'],
  [/^[اأ]ستاذ[ةه]? متفرغ[ةه]?[\s./:–-]+/u, 'أستاذ متفرغ'],
  [/^[اأ]\s*\.\s*د[\s./:–-]+/u, 'أستاذ'],
  [/^(?:م\s*\.\s*م|مدرس[ةه]? مساعد[ةه]?)[\s./:–-]+/u, 'مدرس مساعد'],
  [/^(?:معيد[ةه]?)[\s./:–-]+/u, 'معيد'],
  [/^(?:مدرس[ةه]?)[\s./:–-]+/u, 'مدرس'],
  [/^(?:د\s*[./]|الدكتور[ةه]?)[\s./:–-]*/u, 'دكتور'],
]

function readRoster($, root, url, checkedAt, { campus, group }) {
  const members = []
  const fields = Object.entries(rosterFields)
  const base = { source: url, checkedAt, sourceType: 'official-directory', ...(campus && { campus }), ...(group && { group }) }
  function add(entry, cell) {
    const rank = rankPrefixes.find(([prefix]) => prefix.test(entry.fullName))
    if (rank) {
      entry.fullName = entry.fullName.replace(rank[0], '')
      entry.title ??= rank[1]
    }
    if (!rowName(entry.fullName) || members.length >= 500) return
    const profile = officialLink(cell.find('a[href]').first().attr('href'), url)
    if (profile && profile.href !== url) entry.profile = profile.href
    if (/سابق|former/u.test(normalizeAcademicText(entry.position))) entry.positionStatus = 'former'
    members.push(entry)
  }
  root.find('table').each((_index, table) => {
    let columns
    for (const row of $(table).find('tr').toArray()) {
      if ($(row).closest('table')[0] !== table) continue
      const cells = $(row).children('td,th')
      const values = cells.map((_cell, item) => clean($(item).text())).get()
      if (values.some((value) => rosterFields.fullName.test(normalizeAcademicText(value)))) {
        columns = values.map((value) => fields.find(([, pattern]) => pattern.test(normalizeAcademicText(value)))?.[0])
        continue
      }
      if (!columns || columns.length !== values.length || !columns.some((key) => key && key !== 'fullName')) continue
      const entry = { ...base }
      for (const [index, key] of columns.entries()) {
        const value = values[index]
        if (key && value && value.length <= 160) entry[key] = key === 'campus' ? campusOf(value) ?? value : value
      }
      const nameCell = cells.eq(columns.indexOf('fullName'))
      if (!entry.title && !entry.position && !entry.department && !entry.group && !entry.campus) continue
      add(entry, nameCell)
    }
  })
  if (members.length) return members
  root.find('li').each((_index, item) => {
    const cell = $(item)
    if (cell.children('ul,ol').length) return
    const label = clean(cell.text())
    const rank = rankPrefixes.find(([prefix]) => prefix.test(label))
    if (rank) add({ ...base, fullName: label.replace(rank[0], ''), title: rank[1] }, cell)
  })
  return members
}

export function parseUniversityPage(html, label, url, checkedAt, {
  directory = label === 'Faculty members in Mansoura',
  campus = label === 'Faculty members in Mansoura' ? 'Mansoura' : directory ? campusOf(label) : undefined, group,
} = {}) {
  const $ = load(html)
  const links = directoryLinks($, url)
  $('script, style, nav, footer, header, aside, [hidden], .mod-menu, .breadcrumb').remove()
  $('br').replaceWith(' ')
  const content = $('main, [role=main], #content, .com-content-article, .item-page').first()
  const root = content.length ? content : $('body')
  const snippets = [...new Set(root.find('h1,h2,h3,p,li').map((_index, item) => clean($(item).text())).get())]
    .filter((line) => line.length >= 12 && line.length <= 650).slice(0, 100)
  const members = directory ? readRoster($, root, url, checkedAt, { campus, group }) : []
  return { label, url, checkedAt, snippets, members, links }
}

function snapshot() {
  return readStore().universityKnowledge ?? { attemptedAt: 0, pages: [] }
}

async function refresh() {
  const now = Date.now()
  const previous = snapshot()
  const checkedAt = new Date(now).toISOString().slice(0, 10)
  async function loadSource({ label, url, ...scope }) {
    const html = await officialHtml(url, AbortSignal.timeout(3_500))
    const page = parseUniversityPage(html, label, url, checkedAt, scope)
    if (!page.snippets.length && !page.members.length && !page.links.length) throw Error('No official content extracted')
    return page
  }
  const records = await Promise.allSettled(sources.map(([label, url]) => loadSource({
    label, url, ...(label === 'Faculty members in Mansoura' && { campus: 'Mansoura' }),
  })))
  const fixedUrls = new Set(sources.map(([, url]) => url))
  const linked = new Map()
  for (const { status, value } of records) {
    if (status !== 'fulfilled') continue
    for (const item of value.links) if (!fixedUrls.has(item.url)) linked.set(item.url, item)
  }
  records.push(...await Promise.allSettled([...linked.values()].slice(0, 12).map(loadSource)))
  const pages = new Map(previous.pages.map((record) => [record.url, record]))
  for (const result of records) {
    if (result.status !== 'fulfilled') continue
    const { links, ...page } = result.value
    if (page.members.length || !pages.get(page.url)?.members?.length) pages.set(page.url, page)
  }
  const current = { version: cacheVersion, attemptedAt: now, pages: [...pages.values()],
    partial: records.some((result) => result.status === 'rejected') }
  return transaction((data) => {
    data.universityKnowledge = current
    return current
  })
}

export async function universityContext(prompt, profile, { cachedOnly = false, previous = [] } = {}) {
  const query = facultyQuery(prompt, profile, previous)
  if (!query) return null
  let current = snapshot()
  if (current.version !== cacheVersion || Date.now() - current.attemptedAt > (current.partial ? 3_600_000 : day * 7)) {
    refreshing ??= refresh().catch(() => snapshot()).finally(() => { refreshing = null })
    if (!cachedOnly) current = await refreshing
  }
  const words = new Set(query.text.split(' ').filter((word) => word.length >= 3))
  const score = (text) => {
    const normalized = normalizeAcademicText(text)
    return [...words].reduce((total, word) => total + Number(normalized.includes(word)), 0)
  }
  const { members, total } = facultyMatches(current.pages, query)
  const excerpts = query.directory ? [] :
    current.pages.flatMap((page) => page.snippets.map((text) => ({ text, source: page.url, checkedAt: page.checkedAt })))
      .map((entry) => ({ entry, score: score(entry.text) })).filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score).slice(0, 10).map(({ entry }) => entry)
  return {
    scope: 'Faculty of Specific Education, Mansoura University, Egypt',
    ...(query.scopeAssumed && { scopeAssumed: true }),
    background: {
      location: 'Mansoura, Dakahlia Governorate',
      campuses: ['Mansoura', 'Mit Ghamr', 'Menyet El-Nasr'],
      areas: ['Computer Teacher Preparation', 'Educational Technology', 'Art Education', 'Music Education',
        'Home Economics', 'Educational Media', 'Educational Theatre', 'Educational and Psychological Sciences'],
      provenance: 'Project reference background. Use the official excerpts to verify formal department and program labels.',
    },
    links: sources,
    excerpts,
    facultyRecords: members,
    ...(query.directory && { directory: {
      campus: query.campus, department: query.department, council: query.councilOnly,
      matchingRecords: total, suppliedRecords: members.length,
    } }),
    sourceCoverage: 'Staff coverage is partial. The supplied council roster is a separate, undated list. University publications document roles at the publication date. Official directory entries give the date they were last read.',
  }
}
