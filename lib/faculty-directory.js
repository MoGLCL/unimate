import published from './mansoura-specific-education.json' with { type: 'json' }

export function normalizeAcademicText(text = '') {
  return (text ?? '').toLowerCase().normalize('NFKC').replace(/[\u0640\u064b-\u065f\u0670]/gu, '')
    .replace(/[أإآٱ]/gu, 'ا').replace(/[ىئ]/gu, 'ي').replace(/ة/gu, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export const specificEducation = /التربيه النوعيه|تربيه نوعيه|نوعيه (?:جامعه )?المنصوره|specific education/u
const mansouraUniversity = /المنصوره|mansoura/u
const anotherFaculty = /(?:^| )(?:كليه|faculty of|college of) (?!التربيه النوعيه|تربيه نوعيه|specific education)/u
const anotherUniversity = /(?:^| )ب?جامعه (?:القاهره|الاسكندريه|عين شمس|حلوان|طنطا|دمياط|الزقازيق|المنيا|كفر الشيخ|بورسعيد|اسيوط|المنوفيه)(?: |$)|\b(?:cairo|alexandria|ain shams|helwan|tanta|damietta|zagazig) university\b/u
const academics = /جامعه|كليه|القسم|الاقسام|فرع|المقر|الجدول|جداول|لوايح|لايح|لوائح|الطلاب|شؤون الطلاب|university|faculty|campus|department|regulation|schedule/u
const facultyStaff = /دكاتر|اعضاء (?:هييه )?التدريس|المدرسين|الاساتذه|academic staff|faculty members|teaching staff|professors|lecturers/u
const teachingAssistant = /(?:^| )(?:[وف])?(?:ال)?(?:معيد(?:ه|ي(?:ن)?|ون?|ات)?|teaching assistants?|demonstrators?)(?= |$)/u
const assistantLecturer = /(?:^| )(?:[وف])?(?:ال)?(?:مدرس(?:ه|ين|ون|ات)? (?:ال)?مساعد(?:ه|ين|ون|ات)?|assistant lecturers?)(?= |$)/u
const assistantGroup = /(?:^| )(?:[وف])?(?:ال)?هييه (?:ال)?معاونه(?= |$)/u
const assistants = new RegExp([teachingAssistant, assistantLecturer, assistantGroup].map(({ source }) => source).join('|'), 'u')
const assistantMentions = new RegExp(assistants, 'gu')
const individual = /(?:^| )(?:(?:ال)?(?:دكتوره?|استاذه?)|د|dr|professor|lecturer)(?: |$)/u
const referenceToPerson = /تخصصه[ام]?|منصبه[ام]?|درجته[ام]?|قسمه[ام]?|مكتبه[ام]?|بيشتغل فين|بتشتغل فين|(?:هو|هي) (?:مين|من)|\b(?:his|her) (?:rank|specialty|department|role)\b/u

const positions = [
  ['viceDean', /وكيل|وكلاء|vice dean|deputy dean/u],
  ['dean', /عميد|عمداء|عماده|(?:^| )deans?(?: |$)/u],
  ['chair', /رييسه? (?:ال)?قسم|ر[ؤو]ساء الاقسام|راس القسم|(?:head|chair) of (?:the )?department|department (?:head|chair)/u],
  ['supervisor', /مشرف|اشراف|مس[ؤوي]ول(?:ه)? (?:عن )?(?:ال)?فرع|branch supervisor/u],
  ['coordinator', /منسق|coordinator/u],
  ['director', /مدير|director/u],
  ['representative', /ممثل(?:ه)? (?:ال)?(?:اساتذه|اعضاء هييه التدريس)|faculty representative/u],
]
const council = /مجلس (?:ال)?كليه|faculty (?:council|board)|council members/u
const qualityAssurance = /ضمان الجوده|quality assurance/u
const formerRole = /سابق|اسبق|former|previous/u
const portfolios = [
  /دراسات عليا|الدراسات العليا|postgraduate|graduate studies/u,
  /خدمه المجتمع|تنميه البييه|تنميه البيئه|community service|environmental development/u,
  /ش[ؤوي]ون (?:التعليم و)?الطلاب|ش[ؤوي]ون التعليم|التعليم والطلاب|student affairs/u,
]
const departments = [
  ['Computer Teacher Preparation', /حاسب|كمبيوتر|computer(?: teacher| science)?/u],
  ['Educational Technology', /تكنولوجيا التعليم|تكنولوجيا تعليم|educational technology/u],
  ['Art Education', /تربيه فنيه|التربيه الفنيه|art education/u],
  ['Music Education', /تربيه موسيقيه|التربيه الموسيقيه|music education/u],
  ['Home Economics', /اقتصاد منزلي|الاقتصاد المنزلي|home economics/u],
  ['Educational Media', /اعلام تربوي|الاعلام التربوي|educational media/u],
  ['Educational Theatre', /مسرح تربوي|المسرح التربوي|educational theat(?:er|re)/u],
  ['Educational and Psychological Sciences', /علوم تربويه|علوم نفسيه|العلوم التربويه|نفسيه|psycholog/u],
]
const campuses = [
  ['Mansoura', /^(?:المنصوره|mansoura)$|(?:فرع|مقر) المنصوره|المقر الرييسي|main campus|mansoura (?:branch|campus)/u],
  ['Mit Ghamr', /ميت غمر|mit ghamr/u],
  ['Menyet El-Nasr', /منيه النصر|(?:menyet|minyet|menya|minya) (?:el |al )?nas[rs]?/u],
]

function sourceDetails(id) {
  const { url, label, type, publishedAt } = published.sources[id]
  return {
    sourceType: type ?? 'university-publication',
    ...(label && { sourceLabel: label }),
    ...(url && { source: url, checkedAt: published.checkedAt }),
    ...(publishedAt && { publishedAt }),
  }
}

const seedMembers = published.members.map(({ source, corroboration, ...member }) => ({
  ...member, ...sourceDetails(source),
  ...(corroboration && { corroboration: {
    ...sourceDetails(corroboration.source), publishedName: corroboration.publishedName, position: corroboration.position,
  } }),
}))

export function matchesDirectoryLink(label) {
  return /اعضاء هييه التدريس|الهييه المعاونه|مجلس الكليه|قيادات الكليه|ر[ؤو]ساء الاقسام|faculty members|teaching assistants|faculty leadership|faculty council/u.test(normalizeAcademicText(label))
}

export function campusOf(value) {
  const text = normalizeAcademicText(value)
  const matches = campuses.filter(([, pattern]) => pattern.test(text))
  return matches.length === 1 ? matches[0][0] : undefined
}

function departmentOf(text) {
  return departments.find(([, pattern]) => pattern.test(text))?.[0]
}

function positionOf(text) {
  return positions.find(([, pattern]) => pattern.test(text))?.[0]
}

const nameText = (value) => normalizeAcademicText(value).replace(/عبد +(?=\p{L})/gu, 'عبد')
const nameToken = (value) => value.replace(/^ال(?=.{3,})/u, '')

function nameScore(member, text, allowSingle = false) {
  const query = nameText(text)
  if (!query) return 0
  const tokens = new Set(query.split(' ').map(nameToken))
  return Math.max(...[member.fullName, ...(member.aliases ?? [])].map((name) => {
    const normalized = nameText(name)
    if ((' ' + query + ' ').includes(' ' + normalized + ' ')) return 12
    const parts = normalized.split(' ').map(nameToken)
    const overlap = parts.filter((part) => tokens.has(part)).length
    if (overlap > 1) return 7
    if (allowSingle && tokens.has(parts.at(-1))) return 5
    return allowSingle && overlap ? 2 : 0
  }))
}

export function facultyQuery(prompt, profile = {}, previous = []) {
  const text = normalizeAcademicText(prompt)
  const explicit = specificEducation.test(text)
  if (anotherUniversity.test(text) || (!explicit && anotherFaculty.test(text))) return null
  const earlierQuestions = previous.slice(0, 4).map(({ prompt }) => normalizeAcademicText(prompt))
  const recent = earlierQuestions.find((message) =>
    specificEducation.test(message) || anotherFaculty.test(message) || anotherUniversity.test(message)) ?? ''
  const localUniversity = !profile.university || mansouraUniversity.test(normalizeAcademicText(profile.university))
  const registered = localUniversity && specificEducation.test(normalizeAcademicText(profile.faculty))
  if (explicit && !localUniversity && !mansouraUniversity.test(text) && !campusOf(text)) return null
  const position = positionOf(text)
  const asksAssistants = assistants.test(text)
  const asksFaculty = facultyStaff.test(text.replace(assistantMentions, ' '))
  const asksPerson = individual.test(text)
  const requestedRanks = [teachingAssistant, assistantLecturer].filter((pattern) => pattern.test(text))
  const department = departmentOf(text)
  const councilOnly = council.test(text)
  const leadership = Boolean(position || councilOnly || /المناصب|القيادات|قيادات الكليه|leadership/u.test(text))
  const refers = referenceToPerson.test(text) && previous[0]
    ? [previous[0].prompt, previous[0].reply].filter(Boolean).join(' ').slice(0, 3_000) : undefined
  const knownName = (registered || (!profile.faculty && localUniversity)) &&
    seedMembers.some((member) => nameScore(member, text, asksPerson) >= 5)
  const directory = asksAssistants || leadership || asksFaculty || asksPerson || knownName || Boolean(refers) ||
    Boolean(department && /(?:^| )(?:مين|من|who)(?: |$)/u.test(text))
  const recentFaculty = specificEducation.test(recent) && !anotherUniversity.test(recent)
  const explicitCampus = campusOf(text)
  const campus = explicitCampus || (!explicit && (!leadership || position === 'supervisor')
    ? campusOf(earlierQuestions.find((message) => campusOf(message))) || campusOf(profile.campus) : undefined)
  const defaultLookup = asksFaculty || asksAssistants || councilOnly || Boolean(explicitCampus || refers) ||
    position === 'dean' || position === 'chair' || (position === 'representative' && department) ||
    (position === 'director' && (qualityAssurance.test(text) || /برنامج|program/u.test(text))) ||
    (position === 'viceDean' && /وكيل الكليه|الوكيل|وكلاء|vice dean|deputy dean/u.test(text))
  const scopeAssumed = defaultLookup && !profile.faculty && localUniversity && !recent && !knownName
  if (!explicit && !knownName && !(directory && recentFaculty) && !registered && !scopeAssumed) return null
  if (!directory && !academics.test(text) && !explicit && !department) return null
  return {
    text, directory, campus, department, position, leadership, refers,
    scopeAssumed: Boolean(scopeAssumed && !explicit && !explicitCampus),
    councilOnly,
    councilMembership: councilOnly ? requestedMembership(text) : undefined,
    assistantOnly: asksAssistants && !asksFaculty,
    assistantRank: !asksFaculty && !assistantGroup.test(text) && requestedRanks.length === 1 ? requestedRanks[0] : undefined,
    facultyOnly: asksFaculty && !asksAssistants,
    individual: asksPerson && !department && !leadership,
    formerOnly: formerRole.test(text),
    currentOnly: /حاليا|الحالي|دلوقتي|current|incumbent/u.test(text),
    portfolio: portfolios.find((pattern) => pattern.test(text)),
  }
}

function requestedMembership(text) {
  if (/رييسه? مجلس|(?:council|board) chair/u.test(text)) return 'chair'
  if (/من الخارج|من بره|external/u.test(text)) return 'external'
  if (/من الداخل|من جوه|internal/u.test(text)) return 'internal'
}

const evidenceDate = (record) => record.publishedAt ?? record.checkedAt ?? record.corroboration?.publishedAt ?? ''

export function facultyMatches(pages, query) {
  if (!query.directory) return { members: [], total: 0 }
  const records = [...pages.flatMap((page) => page.members ?? []), ...seedMembers]
  const byFact = new Map()
  for (const member of records) {
    const key = [member.fullName, member.title, member.department, member.campus, member.position, member.councilMembership]
      .map((value) => normalizeAcademicText(value)).join('|')
    const existing = byFact.get(key)
    if (!existing || evidenceDate(member) > evidenceDate(existing)) byFact.set(key, member)
  }
  const candidate = (member) => nameScore(member, query.refers || query.text, query.individual || Boolean(query.refers))
  const ranked = [...byFact.values()].map((member) => ({ member, name: candidate(member) }))
  const minimumName = ranked.some(({ name }) => name >= 5) ? 5 : query.individual || query.refers ? 2 : 0
  const rolePattern = positions.find(([key]) => key === query.position)?.[1]
  const matches = ranked.filter(({ member, name }) => {
    const job = normalizeAcademicText([member.position, member.title].filter(Boolean).join(' '))
    const assistant = member.group === 'assistant' || assistants.test(job)
    if (name < minimumName || (query.assistantOnly && !assistant) || (query.facultyOnly && assistant)) return false
    if (query.assistantRank && !query.assistantRank.test(job)) return false
    if (query.councilOnly && !member.councilMembership) return false
    if (query.councilMembership && member.councilMembership !== query.councilMembership &&
        !(query.councilMembership === 'internal' && member.councilMembership === 'chair')) return false
    if (rolePattern && (!rolePattern.test(job) || (query.position === 'dean' && positionOf(job) === 'viceDean'))) return false
    if (query.leadership && !member.position && !positionOf(job)) return false
    if (query.portfolio && query.leadership && !query.portfolio.test(job)) return false
    const programQuestion = query.position === 'director'
    if (programQuestion && qualityAssurance.test(query.text) && !qualityAssurance.test(job)) return false
    if (query.department && departmentOf(normalizeAcademicText(member.department ?? (programQuestion ? member.program : undefined))) !== query.department) return false
    if (query.campus && campusOf(member.campus) !== query.campus && (name < 7 || member.campus)) return false
    const former = member.positionStatus === 'former' || formerRole.test(job)
    if (query.formerOnly !== query.currentOnly) return query.formerOnly === former
    if (!query.formerOnly && rolePattern && !query.councilOnly && !minimumName && former) return false
    return true
  })
    .sort((a, b) => b.name - a.name || Number(a.member.positionStatus === 'former') - Number(b.member.positionStatus === 'former') ||
      evidenceDate(b.member).localeCompare(evidenceDate(a.member)))
  return {
    total: matches.length,
    members: matches.slice(0, query.councilOnly ? 35 : 24).map(({ member: { aliases, ...member } }) => member),
  }
}
