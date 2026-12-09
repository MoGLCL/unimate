(() => {
  'use strict'

  const root = document.documentElement
  const byId = (id) => document.getElementById(id)
  const labels = JSON.parse(byId('docs-labels').textContent)
  const pages = new Map([...document.querySelectorAll('[data-doc-page]')].map((page) => [page.id, page]))
  const sidebars = [...document.querySelectorAll('[data-doc-nav]')]
  const contents = byId('page-contents')
  const languageButton = byId('language-switch')
  const appLink = byId('open-app')
  const themePicker = byId('theme-picker')
  const searchDialog = byId('search-dialog')
  const menuDialog = byId('menu-dialog')
  const searchField = byId('docs-query')
  const searchList = byId('search-results')
  const searchIndexes = new Map()
  const copyTimers = new WeakMap()
  let page
  let copy
  let frame

  function pageId(locale, topic, anchor) {
    return [locale, topic, anchor].filter(Boolean).join('-')
  }

  function routeHref(topic, locale, anchor) {
    const query = new URLSearchParams()
    if (topic !== 'overview') query.set('topic', topic)
    if (locale === 'ar') query.set('lang', 'ar')
    return '?' + query.toString() + (anchor ? '#' + pageId(locale, topic, anchor) : '')
  }

  function readLocation() {
    const url = new URL(location.href)
    const target = byId(url.hash.slice(1))
    const targetPage = target?.closest('[data-doc-page]')
    const locale = url.searchParams.get('lang') === 'ar' ? 'ar' : (url.searchParams.has('lang') ? 'en' : targetPage?.lang ?? 'en')
    const requested = url.searchParams.get('topic') ?? targetPage?.dataset.docPage ?? 'overview'
    const active = pages.get(pageId(locale, requested)) ?? pages.get(pageId(locale, 'overview'))
    return { active, target: targetPage === active || target?.id === 'docs-content' ? target : null }
  }

  function icon(name, extra = '') {
    const namespace = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(namespace, 'svg')
    const use = document.createElementNS(namespace, 'use')
    svg.setAttribute('class', extra ? 'icon ' + extra : 'icon')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    use.setAttribute('href', '#glyph-' + name)
    svg.append(use)
    return svg
  }

  function itemFor(link) {
    const item = document.createElement('li')
    item.append(link)
    return item
  }

  function refreshContents() {
    const links = [...page.querySelectorAll('[data-doc-section]')].map((section) => {
      const link = document.createElement('a')
      link.href = '#' + section.id
      link.textContent = section.querySelector('h2').textContent
      return itemFor(link)
    })
    contents.replaceChildren(...links)
  }

  function updateReadingPosition() {
    frame = undefined
    const links = [...contents.querySelectorAll('a')]
    const active = links.findLast((link) => byId(link.hash.slice(1))?.getBoundingClientRect().top <= 145)
    for (const link of links) {
      if (link === active) link.setAttribute('aria-current', 'location')
      else link.removeAttribute('aria-current')
    }
  }

  function queueReadingPosition() {
    frame ??= requestAnimationFrame(updateReadingPosition)
  }

  function render() {
    const { active, target } = readLocation()
    page = active
    const locale = active.lang
    const topic = active.dataset.docPage
    copy = labels[locale]
    root.lang = locale
    root.dir = locale === 'ar' ? 'rtl' : 'ltr'
    document.title = active.dataset.tabTitle
    languageButton.setAttribute('aria-checked', String(locale === 'ar'))
    searchField.placeholder = copy.searchPlaceholder

    const chat = new URL(appLink.dataset.app)
    if (locale === 'ar') chat.searchParams.set('lang', 'ar')
    appLink.href = chat.href

    for (const candidate of pages.values()) candidate.hidden = candidate !== active
    for (const sidebar of sidebars) sidebar.hidden = sidebar.lang !== locale
    for (const label of document.querySelectorAll('[data-ui]')) label.textContent = copy[label.dataset.ui]
    for (const element of document.querySelectorAll('[data-aria]')) {
      const label = copy[element.dataset.aria]
      element.setAttribute('aria-label', label)
      if (element.hasAttribute('title')) element.title = label
    }
    for (const label of themePicker.querySelectorAll('[data-theme-en]')) {
      label.textContent = locale === 'ar' ? label.dataset.themeAr : label.dataset.themeEn
    }
    for (const link of document.querySelectorAll('a[data-topic-link]')) {
      const language = link.closest('[lang]').lang
      link.setAttribute('href', routeHref(link.dataset.topicLink, language, link.dataset.anchor))
      if (link.closest('[data-doc-nav]')) {
        if (link.dataset.topicLink === topic) link.setAttribute('aria-current', 'page')
        else link.removeAttribute('aria-current')
      }
    }
    byId('menu-content').replaceChildren(sidebars.find((sidebar) => sidebar.lang === locale).cloneNode(true))
    refreshContents()
    root.classList.add('docs-ready')
    if (target) requestAnimationFrame(() => target.scrollIntoView())
    else window.scrollTo(0, 0)
    queueReadingPosition()
  }

  function navigate(href) {
    const url = new URL(href, location.href)
    if (url.href !== location.href) {
      try { history.pushState(null, '', url) } catch (error) {
        if (location.protocol !== 'file:') throw error
        location.assign(url.href)
        return
      }
    }
    render()
  }

  function searchable(value) {
    return value.normalize('NFKD').toLowerCase().replace(/[\p{M}\u0640]/gu, '').replace(/ى/gu, 'ي')
  }

  function searchIndex(locale) {
    if (!searchIndexes.has(locale)) {
      const entries = [...pages.values()].filter((candidate) => candidate.lang === locale).flatMap((candidate) => {
        const { docPage: topic, title, icon: glyph } = candidate.dataset
        const top = { topic, title, glyph, text: candidate.querySelector('[data-doc-intro]').textContent }
        const sections = [...candidate.querySelectorAll('[data-doc-section]')].map((section) => ({
          topic, glyph, category: title, title: section.querySelector('h2').textContent,
          anchor: section.dataset.docSection, text: section.textContent,
        }))
        return [top, ...sections]
      }).map((entry) => ({ ...entry, titleIndex: searchable(entry.title), textIndex: searchable(entry.text) }))
      searchIndexes.set(locale, entries)
    }
    return searchIndexes.get(locale)
  }

  function renderSearch() {
    const terms = searchable(searchField.value).trim().split(/\s+/u).filter(Boolean)
    const index = searchIndex(page.lang)
    const results = terms.length ? index.map((entry) => {
      const scores = terms.map((term) => entry.titleIndex.includes(term) ? 4 : entry.textIndex.includes(term) ? 1 : 0)
      return { ...entry, score: scores.every(Boolean) ? scores.reduce((sum, score) => sum + score, 0) : 0 }
    }).filter((entry) => entry.score).sort((a, b) => b.score - a.score).slice(0, 10)
      : ['quickstart', 'chat', 'linux', 'configuration'].map((topic) => index.find((entry) => entry.topic === topic && !entry.anchor))

    byId('search-caption').textContent = terms.length ? copy.searchResults : copy.searchQuick
    const empty = byId('search-empty')
    empty.textContent = results.length ? '' : copy.searchEmpty
    empty.hidden = results.length > 0
    searchList.replaceChildren(...results.map(({ topic, title, anchor, category, glyph }) => {
      const link = document.createElement('a')
      link.className = 'docs-search-result'
      link.dataset.topicLink = topic
      if (anchor) link.dataset.anchor = anchor
      link.href = routeHref(topic, page.lang, anchor)
      const mark = document.createElement('span')
      mark.className = 'docs-result-icon'
      mark.append(icon(glyph))
      const words = document.createElement('span')
      const heading = document.createElement('strong')
      heading.textContent = title
      words.append(heading)
      if (category) {
        const context = document.createElement('small')
        context.textContent = category
        words.append(context)
      }
      link.append(mark, words, icon('arrow', 'docs-arrow'))
      return itemFor(link)
    }))
  }

  function openSearch() {
    themePicker.open = false
    renderSearch()
    searchDialog.showModal()
    searchField.focus()
  }

  function selectShell(group, shell) {
    for (const button of group.querySelectorAll('[data-shell-button]')) {
      button.setAttribute('aria-pressed', String(button.dataset.shellButton === shell))
    }
    for (const panel of group.querySelectorAll('[data-shell-panel]')) panel.hidden = panel.dataset.shellPanel !== shell
    queueReadingPosition()
  }

  function copySelection(code) {
    const selection = window.getSelection()
    if (!selection) return false
    const previous = Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index).cloneRange())
    const range = document.createRange()
    range.selectNodeContents(code)
    selection.removeAllRanges()
    selection.addRange(range)
    let copied = false
    try { copied = document.execCommand('copy') } catch {}
    if (copied) {
      selection.removeAllRanges()
      previous.forEach((item) => selection.addRange(item))
    }
    return copied
  }

  async function copyCode(button) {
    const block = button.closest('.code-block')
    const code = block.querySelector('code')
    const speaker = block.querySelector('[data-copy-status]')
    const hint = block.querySelector('[data-copy-hint]')
    const words = button.querySelector('span')
    const mark = button.querySelector('use')
    const strings = copy
    let copied = false
    try {
      await navigator.clipboard.writeText(code.textContent)
      copied = true
    } catch { copied = copySelection(code) }
    speaker.textContent = copied ? strings.codeCopied : strings.codeCopySelection
    if (hint) hint.hidden = copied
    words.textContent = copied ? strings.codeCopied : strings.copyCode
    mark.setAttribute('href', copied ? '#glyph-check' : '#glyph-copy')
    clearTimeout(copyTimers.get(button))
    copyTimers.set(button, setTimeout(() => {
      words.textContent = strings.copyCode
      speaker.textContent = ''
      if (hint) hint.hidden = true
      mark.setAttribute('href', '#glyph-copy')
    }, 2_000))
  }

  const themeOptions = [...themePicker.querySelectorAll('input[type="radio"]')]
  function applyTheme(theme) {
    const option = themeOptions.find((candidate) => candidate.value === theme) ?? themeOptions[0]
    root.dataset.theme = option.value
    option.checked = true
  }

  themePicker.addEventListener('change', (event) => {
    applyTheme(event.target.value)
    try { localStorage.setItem('unimate.theme', root.dataset.theme) } catch {}
  })
  themePicker.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !themePicker.open) return
    themePicker.open = false
    themePicker.querySelector('summary').focus()
  })
  window.addEventListener('storage', (event) => { if (event.key === 'unimate.theme') applyTheme(event.newValue) })
  try { applyTheme(localStorage.getItem('unimate.theme')) } catch { applyTheme('light') }

  languageButton.addEventListener('click', () => {
    const target = byId(location.hash.slice(1))
    navigate(routeHref(page.dataset.docPage, page.lang === 'ar' ? 'en' : 'ar', target?.dataset.docSection))
  })
  byId('search-trigger').addEventListener('click', openSearch)
  byId('menu-trigger').addEventListener('click', () => menuDialog.showModal())
  searchField.addEventListener('input', renderSearch)
  searchDialog.addEventListener('close', () => { searchField.value = '' })
  byId('search-form').addEventListener('submit', (event) => {
    event.preventDefault()
    searchList.querySelector('a')?.click()
  })

  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.isComposing ||
        event.target?.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return
    event.preventDefault()
    openSearch()
  })
  document.addEventListener('click', (event) => {
    const { target } = event
    if (themePicker.open && !themePicker.contains(target)) themePicker.open = false
    const close = target.closest?.('[data-close-dialog]')
    if (close) close.closest('dialog').close()
    const shell = target.closest?.('[data-shell-button]')
    if (shell) selectShell(shell.closest('.docs-os'), shell.dataset.shellButton)
    const code = target.closest?.('[data-copy-code]')
    if (code) void copyCode(code)
    const mobileSection = target.closest?.('.docs-mobile-contents a')
    if (mobileSection) mobileSection.closest('details').open = false
    const pageLink = target.closest?.('a[data-topic-link]')
    if (!pageLink || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    event.preventDefault()
    pageLink.closest('dialog[open]')?.close()
    navigate(pageLink.href)
  })

  window.addEventListener('popstate', render)
  window.addEventListener('hashchange', queueReadingPosition)
  window.addEventListener('scroll', queueReadingPosition, { passive: true })
  window.addEventListener('resize', queueReadingPosition)
  for (const group of document.querySelectorAll('.docs-os')) selectShell(group, 'powershell')
  render()
})()
