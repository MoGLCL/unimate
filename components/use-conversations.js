'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { photoName } from '../lib/attachment-formats.js'
import { cancelAttachmentUpload, transferAttachment } from './upload-file.js'

export function loginUrl(locale) {
  return locale === 'ar' ? '/login?lang=ar' : '/login'
}

class ApiError extends Error {
  constructor(code, status, revision) {
    super(code)
    this.status = status
    this.revision = revision
  }
}

async function api(path, options) {
  const response = await fetch(path, { cache: 'no-store', ...options })
  if (response.status === 401) window.location.replace(loginUrl(document.documentElement.lang))
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new ApiError(body.error || 'serverError', response.status, body.revision)
  }
  return response
}

async function readEvents(response, handle) {
  if (response.headers.get('Content-Type')?.includes('application/json')) {
    const result = await response.json()
    if (result.complete) return
    throw new Error('serverError')
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let remaining = ''
  let finished = false
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      remaining += value
      const lines = remaining.split('\n')
      remaining = lines.pop()
      for (const line of lines) {
        if (!line) continue
        const event = JSON.parse(line)
        handle(event)
        if (event.type === 'error') throw new Error(event.code)
        if (event.type === 'done') finished = true
      }
    }
    if (!finished) throw new Error('connectionLost')
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export function useConversations(initialChats, initialRevision, sessionVersion) {
  const [chats, setChats] = useState(initialChats)
  const [chat, setChat] = useState(null)
  const [selected, setSelected] = useState(null)
  const [pending, setPending] = useState(null)
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState(null)
  const selection = useRef(null)
  const active = useRef(null)
  const revision = useRef(initialRevision)
  const historyRequest = useRef(0)
  const chatRequest = useRef(0)

  const observeRevision = useCallback((next) => {
    if (!Number.isSafeInteger(next) || next <= revision.current) return false
    revision.current = next
    return true
  }, [])

  const refreshHistory = useCallback(async () => {
    const request = ++historyRequest.current
    const response = await api('/api/chat')
    const result = await response.json()
    if (historyRequest.current === request) setChats(result.chats)
    return result.chats
  }, [])

  const refreshChat = useCallback(async (id = selection.current) => {
    if (!id || id !== selection.current) return
    const transfer = active.current
    if (transfer?.chatId === id && !transfer.confirmed) return
    const request = ++chatRequest.current
    try {
      const response = await api('/api/chat/' + id)
      const result = await response.json()
      if (id === selection.current && chatRequest.current === request) setChat(result.chat)
      return result.chat
    } catch (error) {
      if (id !== selection.current || chatRequest.current !== request) return
      if (error.message === 'chatNotFound' && active.current?.chatId !== id) {
        selection.current = null
        setSelected(null)
        setChat(null)
      }
      throw error
    } finally {
      if (id === selection.current && chatRequest.current === request) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const source = new EventSource('/api/chat/events')
    const sync = () => {
      void refreshHistory().catch(() => {})
      void refreshChat().catch(() => {})
    }
    source.onmessage = ({ data }) => {
      const change = JSON.parse(data)
      const next = typeof change === 'number' ? change : change?.revision
      if (!observeRevision(next) || (change?.turnId && change.turnId === active.current?.turnId)) return
      sync()
    }
    source.onerror = sync
    source.addEventListener('unauthorized', sync)
    window.addEventListener('online', sync)
    return () => {
      source.close()
      window.removeEventListener('online', sync)
      active.current?.controller.abort()
    }
  }, [observeRevision, refreshHistory, refreshChat, sessionVersion])

  const working = chat?.turns.some((turn) => turn.status === 'pending' || turn.generation)
  useEffect(() => {
    if (!working || pending?.chatId === selected) return
    const timer = setInterval(() => void refreshChat().catch(() => {}), 12_000)
    return () => clearInterval(timer)
  }, [working, pending?.chatId, selected, refreshChat])

  function select(id) {
    const changed = id !== selection.current
    selection.current = id
    setSelected(id)
    if (changed) setChat(null)
    setNotice(null)
    setLoading(Boolean(id && changed && active.current?.chatId !== id))
    if (id) void refreshChat(id).catch((error) => {
      if (selection.current === id || (selection.current === null && error.message === 'chatNotFound')) setNotice(error.message)
    })
  }

  async function send(prompt, { retryId, attachment, thinkingMode = 'quick', branchFrom, originalAttachment,
    generation, target } = {}) {
    if (active.current) return { accepted: false }
    const previousId = selection.current
    if (generation && (!previousId || !target)) return { accepted: false }
    const newChat = Boolean(branchFrom) || !previousId
    const chatId = newChat ? crypto.randomUUID() : previousId
    const turnId = target?.id ?? retryId ?? crypto.randomUUID()
    const controller = new AbortController()
    const transfer = { chatId, turnId, controller, confirmed: !newChat }
    active.current = transfer
    let acceptedByServer = false
    const attachedName = (attachment ?? originalAttachment)?.name
    let imageTitle = !prompt && photoName(attachedName)
    let title = prompt.split('\n', 1)[0] || (imageTitle ? 'Image' : attachedName)
    let text = ''
    let alternate = ''
    let comparing = generation === 'compare'
    let reaction = null
    let frame = 0
    let uploadId
    let uploadProgress = attachment ? 0 : null
    let readingAttachment = false
    let submitted = false

    function paint() {
      frame = 0
      setPending({ chatId, turnId, prompt, title, imageTitle, text, reaction, attachment, originalAttachment,
        thinkingMode, branchFrom, generation, alternate, comparing, uploadProgress, readingAttachment })
    }

    selection.current = chatId
    setSelected(chatId)
    if (branchFrom) setChat(null)
    setLoading(false)
    setNotice(null)
    paint()
    let errorCode = null
    let uncertain = false
    try {
      if (attachment) {
        uploadId = await transferAttachment(api, attachment, controller.signal, (value) => {
          uploadProgress = value
          if (!frame) frame = requestAnimationFrame(paint)
        })
        if (frame) cancelAnimationFrame(frame)
        uploadProgress = 100
        readingAttachment = true
        paint()
      }
      submitted = true
      const locale = document.documentElement.lang
      const payload = JSON.stringify({ chatId, turnId, prompt, locale, newChat, retry: Boolean(retryId), thinkingMode, branchFrom, generation, uploadId })
      const response = await api('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        signal: controller.signal,
      })
      uploadProgress = null
      readingAttachment = false
      paint()
      acceptedByServer = true
      transfer.confirmed = true
      await readEvents(response, (event) => {
        observeRevision(event.revision)
        if (event.type === 'started') {
          title = event.chat.title
          imageTitle = event.chat.imageTitle
          setChats((current) => [event.chat, ...current.filter((item) => item.id !== chatId)])
        }
        if (['delta', 'reaction', 'comparing'].includes(event.type)) {
          if (event.type === 'comparing') comparing = true
          if (event.type === 'delta') {
            if (event.candidate === 1) alternate += event.text
            else text += event.text
          }
          if (event.type === 'reaction' && !event.candidate) reaction = event.reaction
          if (!frame) frame = requestAnimationFrame(paint)
        }
      })
    } catch (error) {
      errorCode = controller.signal.aborted ? 'stopped' : error.message
      if (error.status === 401 && !submitted) window.location.replace(loginUrl(document.documentElement.lang))
      if (error instanceof ApiError && Number.isSafeInteger(error.revision)) {
        observeRevision(error.revision)
        acceptedByServer = true
        transfer.confirmed = true
      } else {
        uncertain = submitted && (!(error instanceof ApiError) || (error.status >= 500 && error.message !== 'modelUnavailable'))
      }
    } finally {
      if (!acceptedByServer) cancelAttachmentUpload(uploadId)
      cancelAnimationFrame(frame)
      if (frame) paint()
      const reconcile = acceptedByServer || uncertain
      const checkHistoryFirst = reconcile && !transfer.confirmed
      if (checkHistoryFirst) {
        const history = await refreshHistory().catch(() => [])
        transfer.confirmed = history.some((item) => item.id === chatId)
      }
      const [result] = await Promise.allSettled([
        reconcile && transfer.confirmed ? refreshChat(chatId) : undefined,
        reconcile && !checkHistoryFirst ? refreshHistory() : undefined,
      ])
      const saved = result.status === 'fulfilled' && result.value?.turns.some((turn) => turn.id === turnId)
      const accepted = acceptedByServer || saved || (newChat && transfer.confirmed)
      const stillSelected = selection.current === chatId
      if (!accepted && newChat && stillSelected) {
        selection.current = previousId
        setSelected(previousId)
        setChat(branchFrom ? chat : null)
      }
      if (stillSelected) {
        if (errorCode) setNotice(errorCode)
      }
      active.current = null
      setPending(null)
      return { accepted, restoreDraft: !accepted && stillSelected }
    }
  }

  async function erase(id, onSelectedDelete) {
    try {
      await api('/api/chat/' + id, { method: 'DELETE' })
      if (id === selection.current) onSelectedDelete()
      await refreshHistory()
    } catch (error) {
      setNotice(error.message)
    }
  }

  async function compact(id) {
    try {
      const result = await (await api('/api/chat/' + id + '/compact', { method: 'POST' })).json()
      observeRevision(result.compact.revision)
      if (id === selection.current) {
        await refreshChat(id)
        setNotice('compacted')
      }
      return true
    } catch (error) {
      if (id === selection.current) setNotice(error.message)
      return false
    }
  }

  async function fork(id, turnId) {
    const selectedAtStart = selection.current
    try {
      const result = await (await api('/api/chat/' + id + '/fork', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ turnId }),
      })).json()
      observeRevision(result.revision)
      setChats((current) => [result.chat, ...current.filter((item) => item.id !== result.chat.id)])
      return selection.current === selectedAtStart ? result.chat.id : null
    } catch (error) {
      if (selection.current === selectedAtStart) setNotice(error.message)
      return null
    }
  }

  async function chooseAnswer(id, turnId, index) {
    try {
      const result = await (await api('/api/chat/' + id, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ turnId, index }),
      })).json()
      observeRevision(result.revision)
      await refreshChat(id)
    } catch (error) {
      if (id === selection.current) setNotice(error.message)
    }
  }

  async function signOut() {
    try {
      await api('/api/auth/logout', { method: 'POST' })
      active.current?.controller.abort()
      window.location.replace(loginUrl(document.documentElement.lang))
    } catch (error) {
      setNotice(error.message)
    }
  }

  return {
    chats, chat, selected, pending, loading, notice, setNotice,
    select, send, erase, compact, fork, chooseAnswer, signOut, stop: () => active.current?.controller.abort(),
  }
}
