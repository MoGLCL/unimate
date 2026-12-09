import { load } from 'cheerio'
import { cardReply } from './chat-commands.js'

const google = 'https://news.google.com'
const maximumFeedBytes = 1_000_000

function googleFeed(topic, ar) {
  const url = new URL(topic ? '/rss/search' : '/rss', google)
  if (topic) url.searchParams.set('q', topic)
  url.searchParams.set('hl', ar ? 'ar' : 'en-US')
  url.searchParams.set('gl', ar ? 'EG' : 'US')
  url.searchParams.set('ceid', ar ? 'EG:ar' : 'US:en')
  return url
}

function text(value, maximum) {
  return value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, maximum)
}

async function feed(url, signal, ar) {
  const response = await fetch(url, { signal, redirect: 'error', cache: 'no-store', headers: { Accept: 'application/rss+xml, application/xml' } })
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maximumFeedBytes) {
    await response.body?.cancel().catch(() => {})
    return []
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let body = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maximumFeedBytes) return []
      body += decoder.decode(value, { stream: true })
    }
    body += decoder.decode()
  } finally {
    await reader.cancel().catch(() => {})
  }

  const $ = load(body, { xml: true })
  const formatter = new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeZone: 'Africa/Cairo' })
  const items = []
  const seen = new Set()
  for (const node of $('item').slice(0, 40)) {
    const item = $(node)
    const title = text(item.children('title').first().text(), 240)
    const link = URL.parse(item.children('link').first().text().trim())
    if (!title || link?.protocol !== 'https:' || link.username || link.password || seen.has(title.normalize('NFKC').toLowerCase())) continue
    const date = new Date(item.children('pubDate').first().text())
    const source = text(item.children('source').first().text(), 100) || link.hostname.replace(/^www\./u, '')
    seen.add(title.normalize('NFKC').toLowerCase())
    items.push({ title, url: link.href, source, publishedAt: Number.isFinite(date.getTime()) ? formatter.format(date) : '' })
    if (items.length === 6) break
  }
  return items
}

export async function newsReply(topic, locale, signal) {
  const query = topic.replace(/\s+/gu, ' ').trim().slice(0, 180)
  const ar = /\p{Script=Arabic}/u.test(query) || locale === 'ar'
  const sources = [googleFeed(query, ar)]
  if (query) {
    const bing = new URL('/news/search', 'https://www.bing.com')
    bing.searchParams.set('q', query)
    bing.searchParams.set('format', 'rss')
    if (ar) bing.searchParams.set('setlang', 'ar')
    sources.push(bing)
  }
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(5_000)])
  const results = await Promise.all(sources.map((source) => feed(source, timeout, ar).catch(() => [])))
  signal.throwIfAborted()
  const items = results.find((entries) => entries.length) ?? []
  if (items.length) return cardReply('links', { title: ar ? 'أحدث الأخبار' : 'Latest headlines', items })

  const fallback = new URL(query ? '/search' : '/', google)
  fallback.search = sources[0].search
  const link = '[Google News](<' + fallback.href.replaceAll('>', '%3E') + '>)'
  return ar ? `مصادر الأخبار مردّتش بنتائج دلوقتي. تقدر تتابع البحث من ${link}.`
    : `The news sources returned no results right now. You can continue on ${link}.`
}
