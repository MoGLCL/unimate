import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { stableHash } from '../lib/chat-cards.js'
import { translations } from './chat-copy.js'
import { renderChatCard } from './chat-cards.jsx'
import { CodeBlock, codeHeaderLanguage } from './code-block.jsx'

const Task = createContext(null)
const markdownPlugins = [remarkGfm]

function itemText(node) {
  if (node?.type === 'text') return node.value
  if (node?.tagName === 'ul' || node?.tagName === 'ol') return ''
  return node?.children?.map(itemText).join('') ?? ''
}

function TaskItem({ node, children, className, turnId }) {
  if (!turnId || !className?.split(' ').includes('task-list-item')) return <li className={className}>{children}</li>
  const label = itemText(node).replace(/\s+/gu, ' ').trim().slice(0, 160)
  const key = 'unimate.markdown-task.' + turnId + '.' + (node?.position?.start?.offset ?? 0) + '.' + stableHash(label)
  return <li className={className}><Task.Provider value={{ key, label }}>{children}</Task.Provider></li>
}

function InteractiveCheckbox({ initial, storage, label }) {
  const [checked, setChecked] = useState(initial)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storage)
      setChecked(saved === 'true' ? true : saved === 'false' ? false : initial)
    } catch {}
  }, [initial, storage])
  return <input type="checkbox" checked={checked} aria-label={label || undefined} onChange={(event) => {
    const value = event.currentTarget.checked
    setChecked(value)
    try { localStorage.setItem(storage, String(value)) } catch {}
  }} />
}

function MarkdownCheckbox({ checked }) {
  const task = useContext(Task)
  return task ? <InteractiveCheckbox key={task.key} storage={task.key} label={task.label} initial={Boolean(checked)} />
    : <input type="checkbox" checked={Boolean(checked)} disabled readOnly />
}

export default function MessageMarkdown({ text, copy, locale = 'en', turnId, renderWidget = renderChatCard, renderImage,
  onOpenPhoto, onSendReply, busy, onNotice }) {
  const t = copy ?? translations[locale] ?? translations.en
  const components = useMemo(() => {
    const context = { locale, turnId, onOpenPhoto, onSendReply, busy, onNotice }
    return {
      img: ({ src, alt }) => turnId && renderImage && /^https?:\/\//iu.test(src ?? '')
        ? renderImage({ src, alt }, context) : alt || null,
      a: ({ href, children }) => /^https?:\/\//iu.test(href ?? '')
        ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : children,
      table: ({ children }) => <div className="markdown-table" tabIndex={0}><table>{children}</table></div>,
      li: (props) => <TaskItem {...props} turnId={turnId} />,
      input: MarkdownCheckbox,
      pre: ({ node, children }) => {
        const code = node?.children.find((child) => child.type === 'element' && child.tagName === 'code')
        if (!code) return <pre>{children}</pre>
        let content = code.children.filter((child) => child.type === 'text').map((child) => child.value).join('').replace(/\n$/u, '')
        const label = code.properties?.className?.find((name) => /^language-[a-z0-9#+-]{1,35}$/iu.test(name))
        let language = label?.slice(9).toLowerCase()
        const widget = turnId && language && renderWidget(language, content, context)
        if (widget) return widget
        if (!language) {
          const line = content.indexOf('\n')
          if (line > 0 && line < 30) {
            language = codeHeaderLanguage(content.slice(0, line))
            if (language) content = content.slice(line + 1)
          }
        }
        return <CodeBlock text={content} language={language} copy={t} />
      },
    }
  }, [locale, turnId, renderWidget, renderImage, onOpenPhoto, onSendReply, busy, onNotice, t])
  return <Markdown remarkPlugins={markdownPlugins} skipHtml components={components}>{text}</Markdown>
}
