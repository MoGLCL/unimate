import { useEffect, useRef, useState } from 'react'
import { normalizeLinksData, normalizeTaskItems, normalizeTodoData, safeParseWidgetJson, stableHash } from '../lib/chat-cards.js'
import { Icon } from './interface.jsx'

function CardHeading({ title, subtitle, icon, children }) {
  return <header className="rich-card-head">
    <div className="rich-card-title-group">
      <span className="rich-card-badge"><Icon name={icon} /></span>
      <div><h3>{title}</h3>{subtitle && <p className="rich-card-sub">{subtitle}</p>}</div>
    </div>
    {children}
  </header>
}

export function TodoCard({ data, locale, turnId }) {
  const rtl = locale === 'ar' || /\p{Script=Arabic}/u.test(data.title + data.items.map((item) => item.text).join(' '))
  const copy = rtl ? { of: 'من', addTask: 'أضف مهمة جديدة…', add: 'إضافة', copy: 'نسخ القائمة', copied: 'اتنسخت', clear: 'مسح المنجز' }
    : { of: 'of', addTask: 'Add a new task…', add: 'Add', copy: 'Copy list', copied: 'Copied', clear: 'Clear done' }
  const key = 'unimate.todo.' + stableHash((turnId || '') + '|' + data.title + '|' + data.items.map((item) => item.text).join('|'))
  const [saved, setSaved] = useState(null)
  const [newTask, setNewTask] = useState('')
  const [copied, setCopied] = useState(false)
  const timer = useRef(null)
  const items = saved?.key === key ? saved.items : data.items

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key))
      if (!Array.isArray(stored)) return
      const normalized = normalizeTaskItems(stored)
      if (normalized.length || stored.length === 0) setSaved({ key, items: normalized })
    } catch {}
  }, [key])
  useEffect(() => () => clearTimeout(timer.current), [])

  function save(next) {
    setSaved({ key, items: next })
    try { localStorage.setItem(key, JSON.stringify(next)) } catch {}
  }

  function add(event) {
    event.preventDefault()
    const task = newTask.trim()
    if (!task || items.length >= 50) return
    save([...items, { id: String(Date.now()), text: task, done: false }])
    setNewTask('')
  }

  async function copyList() {
    try {
      await navigator.clipboard.writeText([data.title, ...items.map((item) => `- [${item.done ? 'x' : ' '}] ${item.text}`)].join('\n'))
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1_800)
    } catch {}
  }

  const done = items.filter((item) => item.done).length
  const percent = items.length ? Math.round(done / items.length * 100) : 0
  return <section className="rich-card todo-card" dir={rtl ? 'rtl' : 'ltr'}>
    <CardHeading title={data.title} subtitle={data.subtitle} icon="check">
      <span className="rich-pill" role="status">{done} {copy.of} {items.length} · {percent}%</span>
    </CardHeading>
    <div className="todo-progress" aria-hidden="true"><span style={{ inlineSize: percent + '%' }} /></div>
    <ul className="todo-list">
      {items.map((item, index) => <li key={item.id + '-' + index} className={'todo-item' + (item.done ? ' is-done' : '')}>
        <label className="todo-check-label">
          <input type="checkbox" checked={item.done} onChange={(event) => {
            const checked = event.currentTarget.checked
            save(items.map((value, row) => row === index ? { ...value, done: checked } : value))
          }} />
          <span className="todo-check-box" aria-hidden="true">{item.done && <Icon name="check" />}</span>
          <span className="todo-text" dir="auto">{item.text}</span>
        </label>
        {(item.priority || item.tag) && <span className="todo-meta">
          {item.priority && <span className="todo-tag">{item.priority}</span>}
          {item.tag && <span className="todo-tag">{item.tag}</span>}
        </span>}
      </li>)}
    </ul>
    <form className="todo-add" onSubmit={add}>
      <input value={newTask} aria-label={copy.addTask} placeholder={copy.addTask} maxLength={160}
        onChange={(event) => setNewTask(event.target.value)} disabled={items.length >= 50} />
      <button type="submit" className="glass-control rich-btn" disabled={!newTask.trim() || items.length >= 50}>{copy.add}</button>
    </form>
    <footer className="rich-card-foot">
      <button type="button" className="rich-link-btn" onClick={copyList}>
        <Icon name={copied ? 'check' : 'copy'} />{copied ? copy.copied : copy.copy}
      </button>
      {done > 0 && <button type="button" className="rich-link-btn" onClick={() => save(items.filter((item) => !item.done))}>
        <Icon name="trash" />{copy.clear}
      </button>}
    </footer>
  </section>
}

export function LinksCard({ data, locale }) {
  const rtl = locale === 'ar' || /\p{Script=Arabic}/u.test(data.title + data.items.map((item) => item.title).join(' '))
  return <section className="rich-card links-card" dir={rtl ? 'rtl' : 'ltr'}>
    {data.title && <CardHeading title={data.title} icon="globe" />}
    <ul className="links-list">
      {data.items.map((item, index) => <li key={item.url + '-' + index}>
        <a className="web-link-card" href={item.url} target="_blank" rel="noopener noreferrer">
          <div className="web-link-top">
            <span className="web-link-source" dir="auto">{item.source}</span>
            {item.publishedAt && <span className="web-link-date" dir="auto">{item.publishedAt}</span>}
          </div>
          <strong className="web-link-title" dir="auto">{item.title}</strong>
          {item.snippet && <p className="web-link-snippet" dir="auto">{item.snippet}</p>}
        </a>
      </li>)}
    </ul>
  </section>
}

export function renderChatCard(language, raw, { locale, turnId }) {
  if (['todo', 'tasks', 'checklist'].includes(language)) {
    const data = normalizeTodoData(safeParseWidgetJson(raw))
    return data && <TodoCard data={data} locale={locale} turnId={turnId} />
  }
  if (['links', 'news', 'sources', 'resources'].includes(language)) {
    const data = normalizeLinksData(safeParseWidgetJson(raw))
    return data && <LinksCard data={data} locale={locale} />
  }
  return null
}
