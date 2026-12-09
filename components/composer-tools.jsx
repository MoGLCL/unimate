import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from './interface.jsx'
import { fitPopover, useAnchoredPopover } from './anchored-popover.js'

export function composerCommands({ copy, editing, thinkingMode, onPhoto, onFile, onThinkingMode,
  voiceLanguage, onVoiceLanguage, onStudy, onLibrary, onCompact, canCompact, compacting, onCommand, canRunCommand }) {
  return [
    { command: 'image', icon: 'photo', title: copy.attachPhoto, description: copy.photoDescription, run: onPhoto, disabled: editing },
    { command: 'file', icon: 'library', title: copy.attachFile, description: copy.fileDescription, run: onFile, disabled: editing },
    { command: 'deep', icon: 'deepThinking', title: copy.deepThinking, description: copy.deepDescription,
      run: () => onThinkingMode(thinkingMode === 'deep' ? 'quick' : 'deep'), pressed: thinkingMode === 'deep' },
    { command: 'extended', icon: 'deepThinking', title: copy.extendedThinking, description: copy.extendedDescription,
      run: () => onThinkingMode(thinkingMode === 'extended' ? 'quick' : 'extended'), pressed: thinkingMode === 'extended' },
    { command: 'voice', icon: 'mic', title: copy.dictationLanguage, run: onVoiceLanguage,
      description: voiceLanguage === 'ar-EG' ? copy.voiceArabic : copy.voiceEnglish },
    { command: 'compact', icon: 'compact', title: compacting ? copy.compacting : copy.compactChat,
      description: copy.compactDescription, run: onCompact, disabled: !canCompact || compacting },
    { command: 'summarize', icon: 'writing', title: copy.summarize, run: () => onStudy(copy.summarizePrompt) },
    { command: 'quiz', icon: 'learn', title: copy.quiz, run: () => onStudy(copy.quizPrompt) },
    { command: 'todo', icon: 'check', title: copy.todo, run: () => onCommand('todo'), disabled: !canRunCommand },
    { command: 'news', icon: 'globe', title: copy.news, run: () => onCommand('news'), disabled: !canRunCommand },
    { command: 'library', icon: 'idea', title: copy.library, run: onLibrary },
  ]
}

function CommandButton({ entry, run, ...props }) {
  return <button className="composer-tool" type="button" disabled={entry.disabled} onClick={run} {...props}>
    <span className="composer-tool-icon"><Icon name={entry.icon} /></span>
    <span className="composer-tool-text">
      <strong>{entry.title}</strong>
      {entry.description && <small>{entry.description}</small>}
    </span>
    <span className="composer-tool-end">
      {entry.pressed && <Icon name="check" className="composer-tool-check" />}
      <kbd dir="ltr">/{entry.command}</kbd>
    </span>
  </button>
}

export function ComposerTools({ copy, disabled, entries }) {
  const id = useId()
  const trigger = useRef(null)
  const panel = useRef(null)
  const [open, setOpen] = useState(false)
  useAnchoredPopover(open, panel, trigger, true)

  function navigate(event) {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
    const buttons = Array.from(event.currentTarget.querySelectorAll('button:not(:disabled)'))
    const current = buttons.indexOf(document.activeElement)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : (current + (event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length
    event.preventDefault()
    buttons[next]?.focus()
  }

  return <>
    <button ref={trigger} className="round-button composer-add composer-tools-trigger" type="button"
      aria-label={copy.chatTools} title={copy.chatTools} popoverTarget={id} aria-expanded={open} disabled={disabled}>
      <Icon name="plus" />
    </button>
    <div id={id} ref={panel} popover="auto" className="composer-tools anchored-menu liquid-menu" role="group"
      aria-label={copy.chatTools} onKeyDown={navigate} onToggle={(event) => {
        const visible = event.newState === 'open'
        setOpen(visible)
        if (visible) {
          fitPopover(panel.current, trigger.current, true)
          panel.current.querySelector('button:not(:disabled)')?.focus({ preventScroll: true })
        }
      }}>
      {entries.map((entry) => <CommandButton key={entry.command} entry={entry} aria-pressed={entry.pressed} run={() => {
        panel.current.hidePopover()
        entry.run()
      }} />)}
    </div>
  </>
}

export function SlashCommands({ copy, id, anchor, open, entries, selected, select }) {
  const panel = useRef(null)
  useLayoutEffect(() => {
    if (!open) return
    const popup = panel.current
    if (!popup?.isConnected || typeof popup.showPopover !== 'function') return
    if (!popup.matches(':popover-open')) popup.showPopover()
    return () => { if (popup.isConnected && popup.matches(':popover-open')) popup.hidePopover() }
  }, [open])
  useAnchoredPopover(open, panel, anchor, true)
  useLayoutEffect(() => {
    if (!open) return
    fitPopover(panel.current, anchor.current, true)
    const popup = panel.current
    const row = popup.querySelector('[aria-selected="true"]')
    if (!row) return
    if (row.offsetTop < popup.scrollTop) popup.scrollTop = row.offsetTop
    else if (row.offsetTop + row.offsetHeight > popup.scrollTop + popup.clientHeight) {
      popup.scrollTop = row.offsetTop + row.offsetHeight - popup.clientHeight
    }
  }, [open, selected, entries, anchor])

  return <div id={id} ref={panel} popover="manual" className="composer-tools slash-commands anchored-menu liquid-menu"
    role="listbox" aria-label={copy.quickCommands} onPointerDown={(event) => event.preventDefault()}>
    {entries.map((entry, index) => <CommandButton key={entry.command} id={id + '-' + entry.command} role="option"
      tabIndex={-1} aria-selected={index === selected} entry={entry} run={() => select(entry)} />)}
  </div>
}
