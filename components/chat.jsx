'use client'

import dynamic from 'next/dynamic'
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { titles, translations } from './chat-copy.js'
import { Bot, BrandLogo, Icon, LanguageButton, ReactionBot, ThemePicker, useLocale } from './interface.jsx'
import { starters } from './starters.js'
import { useConversations } from './use-conversations.js'
import { attachmentCategory, imageExtensions, pdfName, photoName, readAttachmentText, uploadMaximum } from '../lib/attachment-formats.js'
import { profileComplete } from '../lib/student-profile.js'
import { developerIdentityAnswer } from '../lib/project-team.js'
import { ProfileEditor } from './profile-editor.jsx'
import { AccountSettings } from './account-settings.jsx'
import { ChatContextMenu } from './chat-context-menu.jsx'
import { attachmentSize, FileExtensionIcon, UploadWater } from './file-attachment.jsx'
import { ComposerTools, SlashCommands, composerCommands } from './composer-tools.jsx'
import PhotoDialog, { usePhotoSource } from './photo-dialog.jsx'
import { VoiceButton } from './voice-button.jsx'
import { storedThinkingMode } from '../lib/thinking-modes.js'
import { chatCommand } from '../lib/chat-commands.js'

const RichAnswer = dynamic(() => import('./rich-answer.jsx'), {
  loading: ({ error }) => error ? null : <span className="answer-loading" aria-hidden="true">…</span>,
})
const FilePreviewDialog = dynamic(() => import('./file-preview-dialog.jsx'))

function useMedia(query) {
  const [matches, setMatches] = useState(false)
  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => setMatches(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return matches
}

function IconButton({ name, label, className = 'glass-control round-button', children, ...props }) {
  return (
    <button type="button" className={className} aria-label={label} title={label} {...props}>
      <Icon name={name} />{children}
    </button>
  )
}

function Modal({ dialog, title, close, onClose, children }) {
  return (
    <dialog className="chat-dialog" ref={dialog} aria-label={title} onClose={onClose}>
      <header className="dialog-header">
        <h2>{title}</h2>
        <IconButton name="close" label={close} onClick={() => dialog.current.close()} />
      </header>
      {children}
    </dialog>
  )
}

function chatTitle(item, copy) {
  if (!item) return undefined
  const title = item.imageTitle ? copy.photo : item.title
  return item.forked ? copy.forkTitle + ' · ' + title : title
}

function History({ chats, choose, selected, copy, openContext }) {
  return chats.map((item) => (
    <li key={item.id} className="history-row">
      <button type="button" className="history-button" title={chatTitle(item, copy)} aria-label={chatTitle(item, copy)}
        aria-current={selected === item.id || undefined} aria-keyshortcuts="Shift+F10" onClick={() => choose(item.id)}
        onContextMenu={(event) => openContext(event, item)} onKeyDown={(event) => {
          if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) openContext(event, item)
        }}>
        <Icon name={item.forked ? 'fork' : item.imageTitle ? 'photo' : 'chat'} /><span className="list-label" dir="auto">{chatTitle(item, copy)}</span>
      </button>
      <IconButton name="more" className="history-more" label={copy.chatActions + ' · ' + chatTitle(item, copy)}
        aria-haspopup="menu" onClick={(event) => openContext(event, item)} onContextMenu={(event) => openContext(event, item)} />
    </li>
  ))
}

function PhotoPreview({ file, src, alt, className, onOpen, onLoad, draft = false }) {
  const local = usePhotoSource(file)
  const [failed, setFailed] = useState(null)
  const source = src || local
  if (!source || source === failed) return null
  const image = <img className={className} src={source} alt={onOpen ? '' : alt} decoding="async"
    onLoad={onLoad} onError={() => setFailed(source)} />
  return onOpen ? <button type="button" className={'message-photo-button' + (draft ? ' draft-photo-button' : '')}
    aria-label={alt} title={alt} aria-haspopup="dialog" onClick={() => onOpen(source)}>
    {image}<span className="photo-open-icon"><Icon name="zoom" /></span>
  </button> : image
}

function canPreviewFile(attachment) {
  if (attachment?.file) return pdfName(attachment.name) || attachmentCategory(attachment.name, attachment.file.type) === 'text'
  return Boolean(attachment?.hasPdf || (attachment?.hasText && !attachment.hasImage))
}

function Message({ role, text, streaming, attachment, photoUrl, modeLabel, actions, onOpenPhoto, onPhotoLoad, onOpenFile, copy, locale, turnId,
  uploadProgress, onContextMenu }) {
  const isPhoto = Boolean(photoUrl || photoName(attachment?.name))
  const documentName = isPhoto ? null : attachment?.name
  const hasCaption = Boolean(text || modeLabel)
  const progress = Number.isInteger(uploadProgress) && <UploadWater value={uploadProgress} label={copy.uploadingAttachment} />
  const fileDetails = documentName && <>
    <FileExtensionIcon name={documentName} extension={attachment.extension} />
    <span className="document-info"><bdi>{documentName}</bdi>
      {attachment.size && <small><bdi>{attachmentSize(attachment.size, locale)}</bdi></small>}
    </span>
  </>
  return (
    <li className={'message-row ' + (role === 'user' ? 'is-user' : 'is-assistant')} onContextMenu={onContextMenu}>
      {role === 'assistant' && <span className="bot-avatar" aria-hidden="true"><Bot size={24} /></span>}
      <div className="message-content">
        <div className={isPhoto ? 'photo-message' : documentName ? 'document-message' : undefined}>
          {isPhoto && <div className="photo-attachment">
            <PhotoPreview file={attachment?.file} src={photoUrl} alt={copy.viewPhoto}
              className="message-photo" onOpen={onOpenPhoto} onLoad={onPhotoLoad} />
            {attachment?.name && <FileExtensionIcon name={attachment.name} className="photo-file-icon" />}
            {progress}
          </div>}
          {documentName && <div className="attachment-name document-card">
            {onOpenFile ? <button className="file-card-preview file-card-details" type="button" aria-haspopup="dialog"
              aria-label={copy.openFile + ' · ' + documentName} onClick={onOpenFile}>
              {fileDetails}<Icon name="zoom" />
            </button> : <div className="file-card-details">{fileDetails}</div>}
            {progress}
          </div>}
          {hasCaption && <div className={'bubble bubble-' + role + (!streaming ? ' formatted-answer' : '')} dir="auto">
            {modeLabel && <span className="message-mode"><Icon name="deepThinking" />{modeLabel}</span>}
            {text && (!streaming ? <RichAnswer text={text} copy={copy} locale={locale} turnId={role === 'assistant' ? turnId : undefined} /> : text)}
            {role === 'assistant' && streaming && <span className="typing-caret" aria-hidden="true" />}
          </div>}
        </div>
        {actions && <div className="message-actions">{actions}</div>}
      </div>
    </li>
  )
}

function TypingBubble({ label }) {
  return <li className="message-row typing-row">
    <span className="bot-avatar" aria-hidden="true"><Bot size={24} /></span>
    <span className="bubble bubble-assistant typing-bubble" role="status">
      <span className="sr-only">{label}</span>
      <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>
    </span>
  </li>
}

function CompareAnswers({ turn, copy, locale, choose, actions, disabled, onContextMenu }) {
  const entries = turn.alternatives ?? turn.comparison
  return <li className="message-row is-assistant comparison-row" onContextMenu={onContextMenu}>
    <span className="bot-avatar" aria-hidden="true"><Bot size={24} /></span>
    <section className="comparison" aria-label={copy.comparisonTitle}>
      <h2>{copy.comparisonTitle}</h2>
      <div className="comparison-grid">
        {entries.map(({ reply }, index) => {
          const selected = index === turn.selectedAlternative
          const streaming = !turn.alternatives && index === 1
          return <article key={index} className={'comparison-card bubble bubble-assistant' + (selected ? ' selected' : '')}>
            <header><h3>{copy.responseChoices[index]}</h3>{selected && <span>{copy.chosenResponse}</span>}</header>
            <div className="formatted-answer comparison-text" dir="auto">
              {streaming ? (reply || <span role="status" className="typing-dots">
                <span className="sr-only">{copy.thinking}</span><i /><i /><i />
              </span>) : <RichAnswer text={reply} copy={copy} locale={locale} turnId={turn.id + '-' + index} />}
            </div>
            {turn.alternatives && <button type="button" className="glass-control retry-button" aria-pressed={selected}
              aria-label={copy.chooseResponse + ' · ' + copy.responseChoices[index]} disabled={disabled || selected}
              onClick={() => choose(turn.id, index)}><Icon name={selected ? 'check' : 'arrow'} />
              {selected ? copy.chosenResponse : copy.chooseResponse}
            </button>}
          </article>
        })}
      </div>
      {actions && <div className="message-actions">{actions}</div>}
    </section>
  </li>
}

export default function Chat({ initialLocale, initialAccount, initialProfile = {}, initialChats, initialRevision, modelConfigured }) {
  const { locale, toggleLocale } = useLocale(initialLocale, titles)
  const [account, setAccount] = useState(initialAccount)
  const [sessionVersion, setSessionVersion] = useState(0)
  const conversation = useConversations(initialChats, initialRevision, sessionVersion)
  const { chats, chat, pending, selected, loading, notice, setNotice } = conversation
  const t = translations[locale]
  const narrow = useMedia('(max-width: 700px)')
  const wide = useMedia('(min-width: 986px)')
  const [drawer, setDrawer] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const iconsOnly = !narrow && sidebarCollapsed
  const [mutating, setMutating] = useState(false)
  const [showExample, setShowExample] = useState(true)
  const [example, setExample] = useState(false)
  const [draft, setDraft] = useState('')
  const [attachment, setAttachment] = useState(null)
  const attachmentChoice = useRef(0)
  const [photoDialog, setPhotoDialog] = useState(null)
  const [filePreview, setFilePreview] = useState(null)
  const [draggingAttachment, setDraggingAttachment] = useState(false)
  const dragDepth = useRef(0)
  const [commandIndex, setCommandIndex] = useState(0)
  const [commandFocused, setCommandFocused] = useState(false)
  const [commandDismissed, setCommandDismissed] = useState(false)
  const commandId = useId()
  const [thinkingMode, setThinkingMode] = useState('quick')
  const [expandedHistory, setExpandedHistory] = useState(null)
  const [compacting, setCompacting] = useState(false)
  const [edit, setEdit] = useState(null)
  const [dictationLanguage, setDictationLanguage] = useState(null)
  const [profile, setProfile] = useState(initialProfile)
  const [profileEditorVersion, setProfileEditorVersion] = useState(0)
  const [accountOpen, setAccountOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [context, setContext] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const closeContext = useCallback(() => setContext(null), [])
  const textarea = useRef(null)
  const fileInput = useRef(null)
  const photoInput = useRef(null)
  const profileDialog = useRef(null)
  const accountDialog = useRef(null)
  const prompted = useRef(false)
  const stream = useRef(null)
  const menu = useRef(null)
  const firstNav = useRef(null)
  const search = useRef(null)
  const searchField = useRef(null)
  const library = useRef(null)
  const deletion = useRef(null)
  const stickToBottom = useRef(true)
  const active = pending?.chatId === selected ? pending : null
  const turns = example ? [{ id: 'example', prompt: starters[0][locale].prompt, reply: starters[0][locale].reply, status: 'complete' }]
    : [...(chat?.turns ?? [])]
  const activeIndex = turns.findIndex((turn) => turn.id === active?.turnId)
  const base = turns[activeIndex]
  if (active) {
    const reply = active.generation === 'compare' ? base?.reply : active.text
    const draftTurn = { id: active.turnId, prompt: active.prompt, reply, status: 'pending',
    deepThinking: active.thinkingMode !== 'quick', thinkingMode: active.thinkingMode,
    ...(active.comparing && reply && { comparison: [{ reply }, { reply: active.alternate }] }),
    photoUrl: active.branchFrom && active.originalAttachment?.hasImage
      ? '/api/chat/' + active.branchFrom.chatId + '/image/' + active.branchFrom.turnId : null,
    attachmentOrigin: active.branchFrom,
    attachment: active.attachment ? { name: active.attachment.name, size: active.attachment.size, file: active.attachment }
      : active.originalAttachment ?? base?.attachment,
    uploadProgress: active.uploadProgress, readingAttachment: active.readingAttachment }
    if (activeIndex >= 0) turns[activeIndex] = draftTurn
    else turns.push(draftTurn)
  }
  const last = turns.at(-1)
  const compactIndex = turns.findIndex((turn) => turn.id === chat?.compact?.throughTurnId)
  const showEarlier = expandedHistory === selected
  const visibleTurns = compactIndex >= 0 && !showEarlier ? turns.slice(compactIndex + 1) : turns
  const reaction = active ? active.reaction ?? 'thinking'
    : loading || last?.status === 'pending' ? 'thinking'
    : last?.status === 'failed' ? 'surprise' : last?.reaction ?? 'smile'
  const title = example ? t.example : chatTitle(chat ?? active, t)
  const showThread = Boolean(title || selected)
  const preview = wide && showExample && !showThread
  const inputDisabled = loading || Boolean(selected && !chat && !active)
  const sending = Boolean(pending)
  const busy = sending || mutating || Boolean(chat?.turns.some((turn) => turn.generation || turn.status === 'pending'))
  const canCompact = Boolean(selected && chat && !example && !busy &&
    turns.slice(compactIndex + 1).filter((turn) => turn.status === 'complete').length > 4)
  const canAttach = !busy && !inputDisabled && !edit
  const command = chatCommand(draft)
  const projectAnswer = !attachment && !edit && Boolean(developerIdentityAnswer(draft))
  const canRespond = modelConfigured || projectAnswer || Boolean(command)
  const composerNotice = notice || (!canRespond ? 'modelUnavailable' : null)
  const voiceLanguage = dictationLanguage ?? (locale === 'ar' ? 'ar-EG' : 'en-US')
  const entries = composerCommands({
    copy: t, editing: Boolean(edit), thinkingMode, canCompact, compacting, voiceLanguage,
    onPhoto: () => photoInput.current?.click(), onFile: () => fileInput.current?.click(),
    onThinkingMode: setThinkingMode, onStudy: applyStudyPrompt, onLibrary: openLibrary, onCompact: compactChat,
    onCommand: sendCommand, canRunCommand: !edit && !attachment,
    onVoiceLanguage: () => setDictationLanguage(voiceLanguage === 'ar-EG' ? 'en-US' : 'ar-EG'),
  })
  const commandQuery = /^\/[ \t]*([^\s/]{0,35})$/u.exec(draft)?.[1]?.toLocaleLowerCase(locale)
  const commands = commandQuery === undefined ? [] : entries.filter(({ command, title, disabled }) =>
    !disabled && (command.includes(commandQuery) || title.toLocaleLowerCase(locale).includes(commandQuery)))
  const commandOpen = commandFocused && !commandDismissed && !busy && !inputDisabled && commands.length > 0
  const currentCommand = Math.min(commandIndex, commands.length - 1)
  const canSend = canRespond && Boolean(draft.trim() || attachment || edit?.attachment) && !busy && !inputDisabled && (!commandOpen || Boolean(command))

  function closeDrawer(restoreFocus = false) {
    setDrawer(false)
    if (restoreFocus) requestAnimationFrame(() => menu.current?.focus())
  }

  function toggleSidebar() {
    if (narrow) {
      if (drawer) closeDrawer(true)
      else setDrawer(true)
      return
    }
    const next = !sidebarCollapsed
    setSidebarCollapsed(next)
    try { localStorage.setItem('unimate.sidebar-collapsed', String(next)) } catch {}
    requestAnimationFrame(() => menu.current?.focus({ preventScroll: true }))
  }

  async function fork(sourceId, turnId) {
    if (!sourceId || busy) return
    setMutating(true)
    try {
      const id = await conversation.fork(sourceId, turnId)
      if (id) {
        choose(id)
        setNotice('forkCreated')
      }
    } finally {
      setMutating(false)
    }
  }

  async function chooseResponse(turnId, index) {
    if (busy || !selected) return
    setMutating(true)
    try {
      await conversation.chooseAnswer(selected, turnId, index)
    } finally {
      setMutating(false)
    }
  }

  const canRegenerate = (turn) => !busy && !edit && (modelConfigured || chatCommand(turn.prompt)) && turn.status === 'complete'

  function generate(turn, generation) {
    if (!canRegenerate(turn) || (generation === 'compare' && !modelConfigured)) return
    void conversation.send(turn.prompt, { generation, target: turn, thinkingMode: storedThinkingMode(turn) })
  }

  function answerActions(turn) {
    if (turn.status === 'pending' || !turn.reply) return null
    return <>
      <IconButton name="copy" label={t.copyResponse} className="round-button message-action" onClick={() => copyResponse(turn.reply)} />
      {!example && <>
        <IconButton name="regenerate" label={t.regenerate} disabled={!canRegenerate(turn)}
          className="round-button message-action" onClick={() => generate(turn, 'regenerate')} />
        <IconButton name="compare" label={t.compareResponses} disabled={!modelConfigured || !canRegenerate(turn) || Boolean(turn.alternatives)}
          className="round-button message-action" onClick={() => generate(turn, 'compare')} />
        <IconButton name="fork" label={t.forkMessage} disabled={busy}
          className="round-button message-action" onClick={() => fork(selected, turn.id)} />
      </>}
    </>
  }

  function choose(id = null, displayExample = false) {
    closeContext()
    setFilePreview(null)
    setExample(displayExample)
    setDraft('')
    changeAttachment(null)
    setCommandDismissed(false)
    setCommandIndex(0)
    setEdit(null)
    setExpandedHistory(null)
    stickToBottom.current = true
    conversation.select(id)
    closeDrawer()
    search.current?.close()
    if (!narrow) requestAnimationFrame(() => textarea.current?.focus({ preventScroll: true }))
    else if (drawer) requestAnimationFrame(() => menu.current?.focus({ preventScroll: true }))
  }

  async function compactChat() {
    if (!canCompact || compacting) return
    setCompacting(true)
    setNotice(null)
    try {
      const done = await conversation.compact(selected)
      if (done) setExpandedHistory((id) => id === selected ? null : id)
    } finally {
      setCompacting(false)
    }
  }

  function openSearch() {
    setQuery('')
    closeDrawer()
    requestAnimationFrame(() => {
      if (!search.current.open) search.current.showModal()
      searchField.current?.focus()
    })
  }

  function openLibrary() {
    closeDrawer()
    requestAnimationFrame(() => {
      if (!library.current.open) library.current.showModal()
    })
  }

  function showContext(event, target) {
    if (event.type === 'contextmenu') {
      const selection = window.getSelection()
      if (event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), a[href], img, canvas, video') ||
          (selection?.type === 'Range' && selection.containsNode(event.target, true))) return
    }
    event.preventDefault()
    event.stopPropagation()
    const anchor = event.currentTarget
    setContext({ ...target, anchor, dialog: anchor.closest('dialog[open]'),
      point: event.type === 'contextmenu' && (event.clientX || event.clientY) ? { x: event.clientX, y: event.clientY } : null })
  }

  function chatContext(event, item, allowOpen = true) {
    showContext(event, { kind: 'chat', id: item.id, title: chatTitle(item, t), allowOpen })
  }

  function workspaceContext(event) {
    if (event.target.closest('button, dialog, .liquid-menu')) return
    if (chat && !example) chatContext(event, chat, false)
    else showContext(event, { kind: 'workspace' })
  }

  function confirmDelete(id, name) {
    if (!id || busy || deletion.current.open) return
    search.current?.close()
    setDeleteTarget({ id, name })
    deletion.current.showModal()
  }

  async function deleteChat() {
    if (!deleteTarget || busy) return
    deletion.current.close()
    setMutating(true)
    try {
      await conversation.erase(deleteTarget.id, choose)
    } finally {
      setMutating(false)
    }
  }

  function contextItems(target) {
    if (target.kind === 'workspace') return [
      { icon: 'new', text: t.newChat, run: () => choose() },
      { icon: 'search', text: t.find, run: openSearch },
    ]
    if (target.kind === 'chat') return [
      ...(target.allowOpen ? [{ icon: 'chat', text: t.openChat, run: () => choose(target.id) }] : []),
      ...(chat?.id === target.id ? [{ icon: 'copy', text: t.copyChat, run: copyChat, disabled: !turns.length }] : []),
      { icon: 'fork', text: t.forkChat, run: () => fork(target.id), disabled: busy },
      { icon: 'trash', text: t.deleteChat, run: () => confirmDelete(target.id, target.title), danger: true, disabled: busy },
    ]
    const turn = turns.find(({ id }) => id === target.turnId)
    if (!turn) return []
    const user = target.role === 'user'
    const text = user ? turn.prompt : turn.reply
    return [
      ...(text ? [{ icon: 'copy', text: user ? t.copyMessage : t.copyResponse,
        run: () => copyResponse(text, user ? 'messageCopied' : 'responseCopied') }] : []),
      ...(user ? [{ icon: 'writing', text: t.editMessage, run: () => beginEdit(turn), disabled: busy || !modelConfigured }]
        : [{ icon: 'regenerate', text: t.regenerate, run: () => generate(turn, 'regenerate'), disabled: !canRegenerate(turn) }]),
      { icon: 'fork', text: t.forkMessage, run: () => fork(selected, turn.id), disabled: busy },
      { icon: 'trash', text: t.deleteChat, run: () => confirmDelete(selected, title), danger: true, disabled: !chat || busy },
    ]
  }

  useEffect(() => {
    if (!narrow) setDrawer(false)
  }, [narrow])

  useEffect(() => {
    try { setSidebarCollapsed(localStorage.getItem('unimate.sidebar-collapsed') === 'true') } catch {}
  }, [])

  useEffect(() => {
    if (!prompted.current && !profileComplete(initialProfile)) profileDialog.current?.showModal()
    prompted.current = true
  }, [initialProfile])

  useEffect(() => {
    if (drawer) firstNav.current?.focus({ preventScroll: true })
  }, [drawer])

  useEffect(() => {
    function shortcuts(event) {
      if (event.isComposing) return
      const modalOpen = Boolean(document.querySelector('dialog[open]'))
      if (event.key === 'Escape' && drawer && !modalOpen && !document.querySelector(':popover-open')) closeDrawer(true)
      const command = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey
      const appShortcut = event.ctrlKey && event.altKey && !event.metaKey && !event.shiftKey && !event.getModifierState('AltGraph')
      if (command && (event.code === 'KeyK' || event.key.toLowerCase() === 'k')) {
        event.preventDefault()
        if (!modalOpen && !event.repeat) openSearch()
      } else if (appShortcut && (event.code === 'KeyB' || event.code === 'KeyN')) {
        event.preventDefault()
        if (modalOpen || event.repeat) return
        if (event.code === 'KeyB') toggleSidebar()
        else choose()
      } else if (event.key === '/' && !modalOpen && !drawer && !event.ctrlKey && !event.metaKey && !event.altKey &&
        !event.target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])') &&
        !document.querySelector(':popover-open') && textarea.current && !textarea.current.disabled) {
        event.preventDefault()
        textarea.current.focus()
        setDraft((value) => value || '/')
        setCommandDismissed(false)
      }
    }
    document.addEventListener('keydown', shortcuts, true)
    return () => document.removeEventListener('keydown', shortcuts, true)
  }, [drawer, narrow, sidebarCollapsed])

  useLayoutEffect(() => {
    const field = textarea.current
    field.style.height = 'auto'
    field.style.height = Math.min(field.scrollHeight, 116) + 'px'
  }, [draft])

  useLayoutEffect(() => {
    scrollToBottom()
  }, [selected, example, chat, active, loading])

  function scrollToBottom() {
    if (stream.current && stickToBottom.current) stream.current.scrollTop = stream.current.scrollHeight
  }

  function fill(prompt) {
    setNotice(null)
    if (example) choose()
    setDraft(prompt)
    library.current?.close()
    requestAnimationFrame(() => textarea.current?.focus({ preventScroll: true }))
  }

  function applyStudyPrompt(prompt) {
    setNotice(null)
    setExample(false)
    setDraft((current) => {
      const draft = current.trimEnd()
      return draft && draft.length + prompt.length + 2 <= 4000 ? draft + '\n\n' + prompt : draft || prompt
    })
    requestAnimationFrame(() => textarea.current?.focus({ preventScroll: true }))
  }

  function beginEdit(turn) {
    if (busy || !selected) return
    setEdit({ chatId: selected, turnId: turn.id, attachment: turn.attachment,
      draft: edit?.draft ?? draft, previousAttachment: edit ? edit.previousAttachment : attachment,
      previousMode: edit?.previousMode ?? thinkingMode })
    setDraft(turn.prompt)
    changeAttachment(null)
    setThinkingMode(storedThinkingMode(turn))
    setNotice(null)
    requestAnimationFrame(() => textarea.current?.focus({ preventScroll: true }))
  }

  function cancelEdit() {
    if (!edit) return
    setDraft(edit.draft)
    changeAttachment(edit.previousAttachment)
    setThinkingMode(edit.previousMode)
    setEdit(null)
    requestAnimationFrame(() => textarea.current?.focus({ preventScroll: true }))
  }

  function voiceText(value) {
    const text = value.trim()
    if (!text) return
    setDraft((current) => [current.trimEnd(), text].filter(Boolean).join(' ').slice(0, 4000))
  }

  function selectAttachment(event, imageOnly = false) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    void queueAttachment(file, imageOnly)
  }

  function changeAttachment(file) {
    attachmentChoice.current++
    setAttachment(file)
  }

  async function queueAttachment(file, imageOnly = false) {
    if (!file || !canAttach) return
    const choice = ++attachmentChoice.current
    const category = attachmentCategory(file.name, file.type)
    if (category === 'video') {
      setNotice('attachmentVideoUnsupported')
      return
    }
    if (imageOnly && category !== 'image') {
      setNotice('attachmentUnsupported')
      return
    }
    if (file.size < 1 || file.size > uploadMaximum) {
      setNotice('attachmentSize')
      return
    }
    if (category === 'text') {
      try {
        if (!(await readAttachmentText(file)).text) throw new Error('Empty text')
      } catch {
        if (choice === attachmentChoice.current) setNotice('attachmentUnsupported')
        return
      }
    }
    if (choice !== attachmentChoice.current) return
    setNotice(null)
    setAttachment(file)
  }

  function previewTurnFile(turn) {
    const { name, file, hasPdf } = turn.attachment
    const origin = turn.attachmentOrigin ?? { chatId: selected, turnId: turn.id }
    const url = (kind) => '/api/chat/' + origin.chatId + '/' + kind + '/' + origin.turnId
    setFilePreview(file ? { name, file } : hasPdf ? { name, pdfUrl: url('pdf') } : { name, url: url('attachment') })
  }

  function clipboardPhoto(event) {
    if (!canAttach || !event.clipboardData) return
    const types = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/tiff': 'tiff' }
    const file = Array.from(event.clipboardData.files).find((item) => photoName(item.name) || Object.hasOwn(types, item.type))
      ?? Array.from(event.clipboardData.items ?? []).find((item) => item.kind === 'file' && Object.hasOwn(types, item.type))?.getAsFile()
    if (!file) return
    event.preventDefault()
    void queueAttachment(photoName(file.name) ? file : new File([file], 'image.' + types[file.type], { type: file.type }), true)
  }

  function dragEnter(event) {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    dragDepth.current++
    if (canAttach) setDraggingAttachment(true)
  }

  function dragLeave(event) {
    if (!event.dataTransfer.types.includes('Files')) return
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (!dragDepth.current) setDraggingAttachment(false)
  }

  function dropAttachment(event) {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    dragDepth.current = 0
    setDraggingAttachment(false)
    if (!canAttach) return
    void queueAttachment(event.dataTransfer.files[0])
  }

  function runCommand(entry) {
    if (!entry) return
    setDraft('')
    setCommandIndex(0)
    setNotice(null)
    entry.run()
  }

  function composeKey(event) {
    if (event.nativeEvent.isComposing) return
    if (commandOpen && ['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Tab'].includes(event.key)) {
      if (event.key === 'Escape' || event.key === 'Tab') {
        if (event.key === 'Escape') event.preventDefault()
        setCommandDismissed(true)
      } else {
        event.preventDefault()
        if (event.key === 'Enter') runCommand(commands[currentCommand])
        else setCommandIndex((currentCommand + (event.key === 'ArrowUp' ? -1 : 1) + commands.length) % commands.length)
      }
      return
    }
    if (!narrow && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      if (canSend) event.currentTarget.form.requestSubmit()
    }
  }

  function sendCommand(kind) {
    const topic = commandQuery === undefined ? (command?.kind === kind ? command.topic : draft.trim()) : ''
    void sendPrompt('/' + kind + (topic ? ' ' + topic : ''))
  }

  function submit(event) {
    event.preventDefault()
    if (canSend) void sendPrompt(draft.trimEnd())
  }

  async function sendPrompt(text) {
    if (busy || inputDisabled) return
    const file = attachment
    setExample(false)
    setDraft('')
    changeAttachment(null)
    setEdit(null)
    stickToBottom.current = true
    const result = await conversation.send(text, {
      attachment: file, thinkingMode, branchFrom: edit ? { chatId: edit.chatId, turnId: edit.turnId } : undefined,
      originalAttachment: edit?.attachment,
    })
    if (result.restoreDraft) {
      setDraft((current) => current || text)
      setAttachment((current) => current || file)
      if (edit) setEdit(edit)
    }
  }

  async function copyResponse(value, success = 'responseCopied') {
    try {
      await navigator.clipboard.writeText(value)
      setNotice(success)
    } catch {
      setNotice('copyFailed')
    }
  }

  async function copyChat() {
    const text = turns.flatMap(({ prompt, reply, attachment }) => [
      t.you + ': ' + [attachment && (photoName(attachment.name) ? t.photo : attachment.name), prompt].filter(Boolean).join('\n'),
      ...(reply ? ['UniMate: ' + reply] : []),
    ]).join('\n\n')
    try {
      await navigator.clipboard.writeText(text)
      setNotice('copied')
    } catch {
      setNotice('copyFailed')
    }
  }

  const results = chats.filter((item) => chatTitle(item, t).toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale)))

  return (
    <div className="chat-page" onContextMenu={workspaceContext}>
      <div className={'chat-shell' + (drawer ? ' drawer-open' : '') + (sidebarCollapsed ? ' sidebar-collapsed' : '')}>
        <aside className="sidebar" id="chat-sidebar" inert={narrow && !drawer}>
          <div className="sidebar-header">
            <div className="chat-brand">{iconsOnly
              ? <img className="sidebar-icon" src="/assets/unimate-icon.png" width="38" height="38" alt="UniMate" />
              : <BrandLogo />}</div>
            {narrow && <IconButton name="close" label={t.closeMenu} onClick={() => closeDrawer(true)} />}
          </div>
          <nav className="sidebar-nav" aria-label={t.navigation}>
            <button className="nav-button new-chat" type="button" ref={firstNav} title={iconsOnly ? t.newChat : undefined}
              aria-label={t.newChat} aria-keyshortcuts="Control+Alt+N" onClick={() => choose()}><Icon name="new" /><span>{t.newChat}</span></button>
            <button className="nav-button" type="button" title={iconsOnly ? t.library : undefined}
              aria-label={t.library} onClick={openLibrary}><Icon name="library" /><span>{t.library}</span></button>
            <button className="nav-button" type="button" title={iconsOnly ? t.find : undefined}
              aria-label={t.find} onClick={openSearch}><Icon name="search" /><span>{t.find}</span></button>
            <button className="nav-button" type="button" title={iconsOnly ? t.studentProfile : undefined}
              aria-label={t.studentProfile} onClick={() => {
              closeDrawer()
              setProfileEditorVersion((version) => version + 1)
              profileDialog.current?.showModal()
            }}><Icon name="user" /><span>{t.studentProfile}</span></button>
            <button className="nav-button" type="button" title={iconsOnly ? t.accountSettings : undefined}
              aria-label={t.accountSettings} aria-haspopup="dialog" onClick={() => {
              closeDrawer()
              setAccountOpen(true)
              accountDialog.current?.showModal()
            }}><Icon name="settings" /><span>{t.accountSettings}</span></button>
          </nav>
          <section className="sidebar-history" aria-labelledby="history-heading">
            <h2 id="history-heading" className={iconsOnly ? 'sr-only' : undefined}>{t.history}</h2>
            {chats.length ? <ul className="history-list"><History chats={chats} choose={choose} selected={selected} copy={t}
              openContext={chatContext} /></ul>
              : <p className="history-empty">{t.historyEmpty}</p>}
          </section>
          <div className="sidebar-bottom">
            {iconsOnly ? <button className="nav-button" type="button" title={t.example} aria-label={t.example}
              onClick={() => choose(null, true)}><Icon name="chat" /></button> : <section className="preview-note">
              <h2>{t.example}</h2><p>{t.exampleNote}</p>
              <button type="button" onClick={() => choose(null, true)}>{t.example}</button>
            </section>}
            <button className="login-link" type="button" title={iconsOnly ? t.signOut : undefined}
              aria-label={t.signOut} onClick={conversation.signOut}><Icon name="logout" className="direction-icon" /><span>{t.signOut}</span></button>
          </div>
        </aside>
        <button className="drawer-scrim" type="button" tabIndex={-1} aria-hidden="true" onClick={() => closeDrawer(true)} hidden={!drawer} />
        <main className="workspace" inert={drawer}>
          <header className="toolbar">
            <div className="toolbar-group">
              <IconButton name="menu" label={narrow || sidebarCollapsed ? t.menu : t.collapseMenu}
                className="glass-control round-button sidebar-toggle" ref={menu}
                aria-expanded={narrow ? drawer : !sidebarCollapsed} aria-controls="chat-sidebar"
                aria-keyshortcuts="Control+Alt+B" onClick={toggleSidebar} />
              <span className="mobile-brand"><BrandLogo /></span>
              <IconButton name="search" label={t.find} className="glass-control search-button" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={openSearch}>
                <span className="search-caption">{t.find}</span><kbd className="shortcut" aria-hidden="true">Ctrl K</kbd>
              </IconButton>
            </div>
            <div className="toolbar-group">
              <IconButton name="chat" label={t.example} className="glass-control round-button chat-example-toggle" aria-expanded={wide && !showThread ? preview : undefined} onClick={() => {
                if (wide && !showThread) setShowExample(!showExample)
                else choose(null, true)
              }} />
              <ThemePicker locale={locale} />
              <LanguageButton locale={locale} onClick={toggleLocale} />
            </div>
          </header>

          <div className="chat-body">
            <div className={'chat-session' + (showThread ? ' in-conversation' : '')}
              onDragEnter={dragEnter} onDragLeave={dragLeave} onDrop={dropAttachment} onDragOver={(event) => {
                if (event.dataTransfer.types.includes('Files')) {
                  event.preventDefault()
                  event.dataTransfer.dropEffect = canAttach ? 'copy' : 'none'
                }
              }}>
              {draggingAttachment && canAttach && <div className="photo-drop-target" aria-hidden="true">
                <span className="liquid-menu"><Icon name="library" />{t.dropAttachment}</span>
              </div>}
              {!showThread && <section className="welcome" aria-labelledby="welcome-heading">
                <div className="hero-visual" aria-hidden="true"><Bot motion /></div>
                <h1 id="welcome-heading">{t.greeting} <bdi>{profile.preferredName || profile.fullName || account.username}</bdi>!</h1>
                <p className="welcome-subheading">{t.welcome}</p>
              </section>}

              {showThread && <section className="conversation" aria-labelledby="thread-title" aria-busy={loading || undefined}>
                <header className="thread-heading">
                  <div className="thread-name"><h1 id="thread-title" dir="auto">{title ?? t.history}</h1></div>
                  <div className="thread-actions">
                    <IconButton name="copy" label={t.copyChat} className="glass-control icon-button" disabled={!turns.length} onClick={copyChat}><span>{t.copyChat}</span></IconButton>
                    {!example && <>
                      <IconButton name="fork" label={t.forkChat} disabled={!chat || !turns.length || busy} onClick={() => fork(selected)} />
                      <IconButton name="trash" label={t.deleteChat} disabled={!chat || busy} onClick={() => confirmDelete(selected, title)} />
                    </>}
                  </div>
                </header>
                <div className="message-stream" tabIndex={0} aria-label={t.messages} ref={stream} onScroll={(event) => {
                  const element = event.currentTarget
                  stickToBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 72
                }}>
                  {loading ? <p role="status" className="thread-state">{t.loading}</p> : <ol className="message-list">
                    {compactIndex >= 0 && <li className="compact-marker">
                      <Icon name="compact" /><span>{t.compactMarker}</span>
                      <button type="button" aria-expanded={showEarlier} onClick={() => setExpandedHistory(showEarlier ? null : selected)}>
                        {showEarlier ? t.hideEarlier : t.showEarlier}
                      </button>
                    </li>}
                    {visibleTurns.map((turn) => (
                      <Fragment key={turn.id}>
                        <Message role="user" text={turn.prompt} attachment={turn.attachment} copy={t} locale={locale} uploadProgress={turn.uploadProgress}
                          onContextMenu={!example && turn.status !== 'pending'
                            ? (event) => showContext(event, { kind: 'message', turnId: turn.id, role: 'user' }) : undefined}
                          modeLabel={turn.thinkingMode === 'extended' ? t.extendedThinking : turn.deepThinking ? t.deepThinking : null}
                          actions={!example && turn.status !== 'pending' && <>
                            <IconButton name="writing" label={t.editMessage} disabled={busy || !modelConfigured}
                              className="round-button message-action" onClick={() => beginEdit(turn)} />
                            {turn.prompt && <IconButton name="copy" label={t.copyMessage} className="round-button message-action"
                              onClick={() => copyResponse(turn.prompt, 'messageCopied')} />}
                          </>}
                          onPhotoLoad={scrollToBottom}
                          onOpenFile={canPreviewFile(turn.attachment) ? () => previewTurnFile(turn) : undefined}
                          onOpenPhoto={(source) => setPhotoDialog({ source, file: turn.attachment?.file })}
                          photoUrl={turn.photoUrl ?? (turn.attachment?.hasImage ? '/api/chat/' + selected + '/image/' + turn.id : null)} />
                        {turn.alternatives || turn.comparison
                          ? <CompareAnswers turn={turn} copy={t} locale={locale} choose={chooseResponse} actions={answerActions(turn)} disabled={busy}
                            onContextMenu={turn.status !== 'pending'
                              ? (event) => showContext(event, { kind: 'message', turnId: turn.id, role: 'assistant' }) : undefined} />
                          : turn.reply && <Message role="assistant" text={turn.reply} copy={t} locale={locale} turnId={turn.id} streaming={turn.status === 'pending'}
                            onContextMenu={!example && turn.status !== 'pending'
                              ? (event) => showContext(event, { kind: 'message', turnId: turn.id, role: 'assistant' }) : undefined}
                            actions={answerActions(turn)} />}
                        {turn.status === 'pending' && !turn.reply && (turn.readingAttachment || !Number.isInteger(turn.uploadProgress)) &&
                          (turn.readingAttachment ? <li className="thread-state" role="status">{t.readingAttachment}</li>
                            : <TypingBubble label={turn.deepThinking ? t.deepWorking : t.thinking} />)}
                        {(turn.status === 'failed' || turn.status === 'stopped') && <li className="thread-state">
                          <span>{t[turn.status]}</span>
                          {last.id === turn.id && <button type="button" className="glass-control retry-button" disabled={busy || !(modelConfigured || chatCommand(turn.prompt))}
                            onClick={() => {
                              stickToBottom.current = true
                              void conversation.send(turn.prompt, { retryId: turn.id, thinkingMode: storedThinkingMode(turn) })
                            }}>{t.retry}</button>}
                        </li>}
                      </Fragment>
                    ))}
                  </ol>}
                  {last?.status === 'complete' && !example && <span className="sr-only" role="status">{locale === 'ar' ? 'تم استلام الرد.' : 'Response received.'}</span>}
                </div>
              </section>}

              <div className="composer-area">
                <p className="composer-status" role="status" hidden={!composerNotice && !compacting}>
                  {compacting ? t.compacting : composerNotice && (Object.hasOwn(t, composerNotice) ? t[composerNotice] : t.serverError)}
                </p>
                {attachment && <div className="attachment-preview">
                  {photoName(attachment.name) ? <div className="photo-attachment">
                    <PhotoPreview file={attachment} alt={t.viewPhoto} className="draft-photo" draft
                      onOpen={() => setPhotoDialog({ file: attachment })} />
                    <FileExtensionIcon name={attachment.name} className="photo-file-icon" />
                  </div> : <FileExtensionIcon name={attachment.name} />}
                  <span>{photoName(attachment.name) ? <strong>{t.photo}</strong> :
                    (pdfName(attachment.name) || attachmentCategory(attachment.name, attachment.type) === 'text')
                      ? <button className="draft-file-preview" type="button" aria-haspopup="dialog" aria-label={t.openFile + ' · ' + attachment.name}
                        onClick={() => setFilePreview({ name: attachment.name, file: attachment })}>
                        <bdi>{attachment.name}</bdi><Icon name="zoom" />
                      </button> : <bdi>{attachment.name}</bdi>}
                    <small>{photoName(attachment.name) ? t.photoPrivacy : t.attachmentPrivacy}</small></span>
                  {photoName(attachment.name) && <IconButton name="writing" label={t.editPhoto}
                    onClick={() => setPhotoDialog({ file: attachment, editing: true })} />}
                  <IconButton name="close" label={t.removeAttachment} onClick={() => changeAttachment(null)} />
                </div>}
                {edit && <div className="attachment-preview edit-preview">
                  <span><strong>{t.editingMessage}</strong><small>{t.editHint}</small></span>
                  <IconButton name="close" label={t.cancelEdit} onClick={cancelEdit} />
                </div>}
                {thinkingMode !== 'quick' && <button className="composer-mode" type="button" onClick={() => setThinkingMode('quick')}
                  aria-label={thinkingMode === 'extended' ? t.disableExtended : t.disableDeep}>
                  <Icon name="deepThinking" /><span>{thinkingMode === 'extended' ? t.extendedThinking : t.deepThinking}</span><Icon name="close" />
                </button>}
                <div className="composer-row">
                  {showThread && <ReactionBot reaction={reaction} />}
                  <form className="glass-control composer" onSubmit={submit}>
                    <input type="file" ref={photoInput} hidden accept={imageExtensions.map((extension) => '.' + extension).join(',')}
                      onChange={(event) => selectAttachment(event, true)} />
                    <input type="file" ref={fileInput} hidden onChange={(event) => selectAttachment(event)} />
                    <ComposerTools copy={t} disabled={busy || inputDisabled} entries={entries} />
                    <textarea aria-label={t.message} dir="auto" rows={1} maxLength={4000} placeholder={t.placeholder} ref={textarea}
                      aria-autocomplete="list" aria-controls={commandOpen ? commandId : undefined}
                      aria-activedescendant={commandOpen ? commandId + '-' + commands[currentCommand].command : undefined}
                      value={draft} disabled={inputDisabled} onFocus={() => setCommandFocused(true)} onBlur={() => setCommandFocused(false)}
                      onPaste={clipboardPhoto} onChange={(event) => {
                        setDraft(event.target.value)
                        setCommandIndex(0)
                        setCommandDismissed(false)
                      }} onKeyDown={composeKey} />
                    <SlashCommands copy={t} id={commandId} anchor={textarea} open={commandOpen}
                      entries={commands} selected={currentCommand} select={runCommand} />
                    <VoiceButton key={selected ?? 'draft'} copy={t} language={voiceLanguage} disabled={busy || inputDisabled}
                      onText={voiceText} onNotice={setNotice} />
                    {sending
                      ? <IconButton name="stop" label={t.stop} className="round-button send-button" onClick={conversation.stop} />
                      : <button className="round-button send-button" type="submit" aria-label={edit ? t.sendEdit : t.send}
                        title={edit ? t.sendEdit : t.send} disabled={!canSend}><Icon name="send" /></button>}
                  </form>
                </div>
                {!showThread && <ul className="starter-list" aria-label={t.starters}>{starters.map((starter) => (
                  <li key={starter.icon}><button type="button" className="glass-control" onClick={() => fill(starter[locale].prompt)}><Icon name={starter.icon} />{starter[locale].title}</button></li>
                ))}</ul>}
              </div>
            </div>

            {preview && <aside className="example-panel" aria-labelledby="example-heading">
              <header className="example-header">
                <span className="bot-avatar" aria-hidden="true"><Bot size={24} /></span>
                <h2 id="example-heading">{t.example}</h2>
                <IconButton name="close" label={t.close} className="round-button example-close" onClick={() => setShowExample(false)} />
              </header>
              <div className="example-messages">
                <p className="bubble bubble-user" dir="auto">{starters[0][locale].prompt}</p>
                <p className="bubble bubble-assistant" dir="auto">{starters[0][locale].reply}</p>
              </div>
              <button className="glass-control try-prompt" type="button" onClick={() => fill(starters[0][locale].prompt)}>{t.tryPrompt}<Icon name="arrow" className="direction-icon" /></button>
            </aside>}
          </div>
        </main>
      </div>

      {photoDialog && <PhotoDialog file={photoDialog.file} editing={photoDialog.editing}
        source={photoDialog.source} copy={t} close={() => setPhotoDialog(null)} save={changeAttachment} />}
      {filePreview && <FilePreviewDialog {...filePreview} copy={t} close={() => setFilePreview(null)} />}
      <Modal dialog={profileDialog} title={t.studentProfile} close={t.close}>
        <ProfileEditor key={profileEditorVersion} locale={locale} profile={profile} onClose={() => profileDialog.current.close()}
          onSave={(value) => { setProfile(value); profileDialog.current.close() }} />
      </Modal>
      <Modal dialog={accountDialog} title={t.accountSettings} close={t.close} onClose={() => setAccountOpen(false)}>
        {accountOpen && <AccountSettings locale={locale} account={account} onUpdate={(updated, rotated) => {
          setAccount(updated)
          if (rotated) setSessionVersion((version) => version + 1)
        }} />}
      </Modal>
      <Modal dialog={search} title={t.find} close={t.close}>
        <label className="glass-control dialog-search"><Icon name="search" /><input type="search" aria-label={t.find} placeholder={t.search}
          autoComplete="off" ref={searchField} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        {results.length ? <ul className="dialog-list"><History chats={results} choose={choose} selected={selected} copy={t}
          openContext={chatContext} /></ul>
          : <p className="search-empty">{t.noResults}</p>}
      </Modal>
      <Modal dialog={library} title={t.library} close={t.close}>
        <ul className="dialog-list">{starters.map((starter) => <li key={starter.icon}>
          <button className="history-button" type="button" onClick={() => fill(starter[locale].prompt)}><Icon name={starter.icon} /><span>{starter[locale].title}</span></button>
        </li>)}</ul>
      </Modal>
      <Modal dialog={deletion} title={t.deletePrompt} close={t.close} onClose={() => setDeleteTarget(null)}>
        {deleteTarget?.name && <p className="delete-target"><bdi>{deleteTarget.name}</bdi></p>}
        <p className="delete-note">{t.deleteNote}</p>
        <div className="delete-actions">
          <button type="button" className="glass-control retry-button" onClick={() => deletion.current.close()} autoFocus>{t.cancel}</button>
          <button type="button" className="glass-control retry-button delete-confirm" disabled={!deleteTarget || busy}
            onClick={deleteChat}>{t.deleteChat}</button>
        </div>
      </Modal>
      {context && <ChatContextMenu context={context} items={contextItems(context)} label={t.chatActions} close={closeContext} />}
    </div>
  )
}
