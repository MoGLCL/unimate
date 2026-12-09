import { useLayoutEffect } from 'react'

export function fitPopover(panel, anchor, preferAbove = false, alignEnd = false) {
  if (typeof panel?.showPopover !== 'function' || !panel.matches(':popover-open') || !anchor) return
  const rect = anchor.getBoundingClientRect()
  const viewport = window.visualViewport
  const left = viewport?.offsetLeft ?? 0
  const top = viewport?.offsetTop ?? 0
  const right = left + (viewport?.width ?? document.documentElement.clientWidth)
  const bottom = top + (viewport?.height ?? window.innerHeight)
  const gap = 8
  const above = Math.max(0, rect.top - top - gap * 2)
  const below = Math.max(0, bottom - rect.bottom - gap * 2)
  const preferred = preferAbove ? above : below
  const placeAbove = preferred >= panel.scrollHeight + 2 ? preferAbove : above >= below
  panel.style.maxHeight = (placeAbove ? above : below) + 'px'
  panel.style.maxWidth = Math.max(0, right - left - gap * 2) + 'px'
  const rtl = getComputedStyle(anchor).direction === 'rtl'
  const start = rtl !== alignEnd ? rect.right - panel.offsetWidth : rect.left
  panel.style.left = Math.max(left + gap, Math.min(start, right - panel.offsetWidth - gap)) + 'px'
  panel.style.top = (placeAbove ? rect.top - gap - panel.offsetHeight : rect.bottom + gap) + 'px'
}

export function useAnchoredPopover(open, panel, anchor, preferAbove = false, alignEnd = false) {
  useLayoutEffect(() => {
    if (!open) return
    const viewport = window.visualViewport
    const update = () => fitPopover(panel.current, anchor.current, preferAbove, alignEnd)
    const observer = new ResizeObserver(update)
    if (panel.current) observer.observe(panel.current)
    if (anchor.current) observer.observe(anchor.current.closest('form') ?? anchor.current)
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
    }
  }, [open, panel, anchor, preferAbove, alignEnd])
}
