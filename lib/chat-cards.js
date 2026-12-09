const text = (value, limit = 180) => typeof value === 'string' ? value.trim().slice(0, limit) : ''

export function stableHash(str) {
  let hash = 2166136261
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export function safeParseWidgetJson(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null
  try {
    return JSON.parse(raw)
  } catch {
    try {
      return JSON.parse(raw.replace(/,\s*([}\]])/gu, '$1').replace(/[\u201c\u201d]/gu, '"'))
    } catch { return null }
  }
}

export function normalizeTaskItems(value) {
  if (!Array.isArray(value)) return []
  return value.slice(0, 50).flatMap((item, index) => {
    const title = text(item) || text(item?.text) || text(item?.title) || text(item?.task)
    if (!title) return []
    const id = text(item?.id, 60) || (Number.isSafeInteger(item?.id) ? String(item.id) : String(index + 1))
    return [{ id, text: title, done: item?.done === true || item?.completed === true,
      priority: text(item?.priority, 60), tag: text(item?.tag, 60) || text(item?.time, 60) }]
  })
}

export function normalizeTodoData(raw) {
  const items = normalizeTaskItems(Array.isArray(raw) ? raw : raw?.items ?? raw?.tasks)
  if (!items.length) return null
  return { title: text(raw?.title) || 'قائمة المهام', subtitle: text(raw?.subtitle), items }
}

export function normalizeLinksData(raw) {
  const rows = Array.isArray(raw) ? raw : raw?.items ?? raw?.links ?? raw?.results ?? raw?.articles ?? raw?.sources
  if (!Array.isArray(rows)) return null
  const items = rows.slice(0, 20).flatMap((item) => {
    let url
    try { url = new URL(text(item?.url, 2048) || text(item?.href, 2048) || text(item?.link, 2048)) } catch { return [] }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return []
    const host = url.hostname.replace(/^www\./u, '')
    return [{ url: url.href, title: text(item?.title, 240) || text(item?.name, 240) || host,
      source: text(item?.source, 100) || host, publishedAt: text(item?.publishedAt, 100) || text(item?.date, 100),
      snippet: text(item?.snippet, 350) || text(item?.description, 350) }]
  })
  return items.length ? { title: text(raw?.title), items } : null
}
