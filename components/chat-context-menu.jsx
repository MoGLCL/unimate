import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './interface.jsx'

export function ChatContextMenu({ context, items, label, close }) {
  const ref = useRef(null)
  const { anchor, point, dialog } = context

  useLayoutEffect(() => {
    const panel = ref.current
    const viewport = window.visualViewport
    const rect = anchor.getBoundingClientRect()
    const rtl = getComputedStyle(anchor).direction === 'rtl'
    if (!panel.matches(':popover-open')) panel.showPopover()
    const minX = (viewport?.offsetLeft ?? 0) + 8
    const minY = (viewport?.offsetTop ?? 0) + 8
    const width = viewport?.width ?? document.documentElement.clientWidth
    const height = viewport?.height ?? window.innerHeight
    panel.style.maxWidth = Math.max(width - 16, 0) + 'px'
    panel.style.maxHeight = Math.max(height - 16, 0) + 'px'
    const x = point?.x ?? (rtl ? rect.right : rect.left)
    const y = point?.y ?? rect.bottom + 5
    panel.style.left = Math.max(minX, Math.min(rtl ? x - panel.offsetWidth : x, minX + width - 16 - panel.offsetWidth)) + 'px'
    panel.style.top = Math.max(minY, Math.min(y, minY + height - 16 - panel.offsetHeight)) + 'px'
    panel.querySelector('button:not(:disabled)')?.focus({ preventScroll: true })

    const dismissOnScroll = (event) => {
      if (!panel.contains(event.target)) close()
    }
    document.addEventListener('scroll', dismissOnScroll, true)
    window.addEventListener('resize', close)
    viewport?.addEventListener('resize', close)
    return () => {
      document.removeEventListener('scroll', dismissOnScroll, true)
      window.removeEventListener('resize', close)
      viewport?.removeEventListener('resize', close)
    }
  }, [anchor, point, context, close])

  function keyboard(event) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        anchor.focus({ preventScroll: true })
      }
      close()
      return
    }
    const buttons = [...event.currentTarget.querySelectorAll('button:not(:disabled)')]
    const index = buttons.indexOf(document.activeElement)
    const next = { ArrowDown: (index + 1) % buttons.length, ArrowUp: (index <= 0 ? buttons.length - 1 : index - 1),
      Home: 0, End: buttons.length - 1 }[event.key]
    if (next === undefined || !buttons.length) return
    event.preventDefault()
    buttons[next].focus()
  }

  return createPortal(
    <div ref={ref} className="chat-context-menu anchored-menu liquid-menu" role="menu" aria-label={label} popover="auto"
      onKeyDown={keyboard} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation() }}
      onToggle={(event) => { if (event.newState === 'closed' && !ref.current?.matches(':popover-open')) close() }}>
      {context.title && <div className="context-chat-title" aria-hidden="true"><bdi>{context.title}</bdi></div>}
      {items.map(({ icon, text, run, disabled, danger }) => <button type="button" key={text} role="menuitem"
        className={danger ? 'context-danger' : undefined} disabled={disabled} onClick={() => { close(); run() }}>
        <Icon name={icon} /><span>{text}</span>
      </button>)}
    </div>,
    dialog ?? document.body,
  )
}
