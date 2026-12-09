import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import { RequestError, validId } from './http.js'
import { readStore, transaction } from './json-store.js'
import { pdfIds, removePdfs } from './pdf-storage.js'
import { storedThinkingMode } from './thinking-modes.js'
import { compactionPlan, contextForChat, extractiveContext, recallPastChats } from './chat-memory.js'

const events = globalThis[Symbol.for('unimate.chat.events')] ??= new EventEmitter()
const staleAfter = 120_000
const compactions = globalThis[Symbol.for('unimate.chat.compactions')] ??= new Map()

function bumpRevision(data, accountId) {
  return ++data.accounts.find((account) => account.id === accountId).revision
}

export function subscribeToChats(accountId, listener) {
  const key = String(accountId)
  if (events.listenerCount(key) >= 5 || events.eventNames().length >= 300 && !events.listenerCount(key)) {
    throw new RequestError('rateLimit', 429)
  }
  events.on(key, listener)
  return () => events.off(key, listener)
}

function summary({ id, title, updatedAt, imageTitle, turns, forked }) {
  const legacyImageTitle = !imageTitle && turns.some(({ prompt, attachment }) =>
    !prompt && attachment?.preview && title === Array.from(attachment.name || '').slice(0, 80).join(''))
  return { id, title: imageTitle || legacyImageTitle ? 'Image' : title, updatedAt,
    ...((imageTitle || legacyImageTitle) && { imageTitle: true }), ...(forked && { forked: true }) }
}

export function listChats(accountId) {
  return readStore().chats.filter((chat) => chat.accountId === accountId)
    .reverse().sort((left, right) => right.updatedAt - left.updatedAt).slice(0, 100).map(summary)
}

function ownedChat(data, accountId, id) {
  const chat = data.chats.find((item) => item.id === id && item.accountId === accountId)
  if (!chat) throw new RequestError('chatNotFound', 404)
  return chat
}

function pending(turn, now) {
  return activeGeneration(turn, now) || turn.status === 'pending' && turn.updatedAt > now - staleAfter
}

function activeGeneration(turn, now) {
  return Boolean(turn.generation && turn.generation.started > now - staleAfter)
}

function reviseAnswer(chat, turn) {
  chat.answerRevision = (chat.answerRevision ?? 0) + 1
  const covered = chat.turns.findIndex(({ id }) => id === chat.compact?.throughTurnId)
  if (covered >= chat.turns.indexOf(turn)) delete chat.compact
}

function publish(accountId, revision, turnId) {
  events.emit(String(accountId), { revision, ...(turnId && { turnId }) })
}

export function getChat(accountId, id) {
  const chat = ownedChat(readStore(), accountId, id)
  const now = Date.now()
  return {
    ...summary(chat),
    compact: chat.compact ? { throughTurnId: chat.compact.throughTurnId, covered: chat.compact.covered } : null,
    turns: chat.turns.map((turn) => ({
      id: turn.id, prompt: turn.prompt, reply: turn.reply, reaction: turn.reaction, updatedAt: turn.updatedAt,
      ...(turn.deepThinking && { deepThinking: true }),
      ...(turn.thinkingMode && { thinkingMode: turn.thinkingMode }),
      ...(turn.alternatives && { alternatives: turn.alternatives, selectedAlternative: turn.selectedAlternative }),
      ...(activeGeneration(turn, now) && { generation: turn.generation.kind }),
      status: turn.status === 'pending' && !pending(turn, now) ? 'failed' : turn.status,
      ...(turn.attachment && { attachment: { name: turn.attachment.name, kind: turn.attachment.kind,
        size: turn.attachment.size, extension: turn.attachment.extension,
        partial: turn.attachment.partial, hasImage: Boolean(turn.attachment.preview),
        ...(validId(turn.attachment.pdfId) && { hasPdf: true }),
        hasText: typeof turn.attachment.text === 'string' && Boolean(turn.attachment.text) } }),
    })),
  }
}

export async function compactConversation(accountId, id, summarize, manual = false) {
  const key = accountId + ':' + id
  const active = compactions.get(key)
  if (active) return active
  const chat = ownedChat(readStore(), accountId, id)
  const plan = compactionPlan(chat, manual)
  if (!plan) return null

  const task = Promise.resolve().then(async () => {
    let generated
    try { generated = await summarize(plan) } catch {}
    const text = typeof generated === 'string' && generated.trim()
      ? generated.trim().slice(0, 3000)
      : extractiveContext(plan.entries, plan.previous)
    if (!text) return null
    const updated = transaction((data) => {
      const current = data.chats.find((item) => item.id === id && item.accountId === accountId)
      if (!current || (current.compact?.throughTurnId ?? null) !== plan.checkpoint ||
          current.answerRevision !== chat.answerRevision ||
          !current.turns.some((turn) => turn.id === plan.throughTurnId)) return null
      current.compact = { text, throughTurnId: plan.throughTurnId, covered: plan.covered }
      return { covered: plan.covered, throughTurnId: plan.throughTurnId, revision: bumpRevision(data, accountId) }
    })
    if (updated) events.emit(String(accountId), { revision: updated.revision })
    return updated
  }).finally(() => compactions.delete(key))
  compactions.set(key, task)
  return task
}

function turnAttachment(accountId, id, turnId) {
  const chat = ownedChat(readStore(), accountId, id)
  return chat.turns.find((turn) => turn.id === turnId)?.attachment
}

export function getChatImage(accountId, id, turnId) {
  const preview = turnAttachment(accountId, id, turnId)?.preview
  if (!preview) throw new RequestError('chatNotFound', 404)
  return Buffer.from(preview, 'base64')
}

export function getChatAttachmentText(accountId, id, turnId) {
  const attachment = turnAttachment(accountId, id, turnId)
  if (attachment?.preview || typeof attachment?.text !== 'string' || !attachment.text) {
    throw new RequestError('attachmentPreviewUnavailable', 404)
  }
  return { text: attachment.text, partial: Boolean(attachment.partial) }
}

export function getChatPdfId(accountId, id, turnId) {
  const pdfId = turnAttachment(accountId, id, turnId)?.pdfId
  if (!validId(pdfId)) throw new RequestError('attachmentPreviewUnavailable', 404)
  return pdfId
}

export async function removeChat(accountId, id) {
  const { revision, removedPdfs } = transaction((data) => {
    const chat = ownedChat(data, accountId, id)
    const now = Date.now()
    if (chat.turns.some((turn) => pending(turn, now))) throw new RequestError('chatBusy', 409)
    data.chats.splice(data.chats.indexOf(chat), 1)
    const removedPdfs = pdfIds([chat])
    if (removedPdfs.size) {
      for (const pdf of pdfIds(data.chats.filter((item) => item.accountId === accountId))) removedPdfs.delete(pdf)
    }
    return { revision: bumpRevision(data, accountId), removedPdfs }
  })
  events.emit(String(accountId), { revision })
  if (removedPdfs.size) await removePdfs(removedPdfs)
}

export function forkChat(accountId, id, throughTurnId) {
  const result = transaction((data) => {
    const source = ownedChat(data, accountId, id)
    const now = Date.now()
    const end = throughTurnId ? source.turns.findIndex((turn) => turn.id === throughTurnId) + 1 : source.turns.length
    if (!end) throw new RequestError('chatNotFound', 404)
    const prefix = source.turns.slice(0, end)
    if (prefix.some((turn) => pending(turn, now))) throw new RequestError('chatBusy', 409)
    if (data.chats.filter((chat) => chat.accountId === accountId).length >= 100) throw new RequestError('chatLimit', 409)
    const turns = prefix.map(({ generation, ...turn }) => ({
      ...turn, id: randomUUID(), status: turn.status === 'pending' ? 'failed' : turn.status,
    }))
    const original = summary(source)
    const checkpoint = prefix.findIndex((turn) => turn.id === source.compact?.throughTurnId)
    const chat = { id: randomUUID(), accountId, title: original.title, updatedAt: now, turns, forked: true,
      ...(original.imageTitle && { imageTitle: true }), sourceChats: [...new Set([source.id, ...(source.sourceChats ?? [])])],
      ...(checkpoint >= 0 && { compact: { ...source.compact, throughTurnId: turns[checkpoint].id } }) }
    data.chats.push(chat)
    return { chat: summary(chat), revision: bumpRevision(data, accountId) }
  })
  publish(accountId, result.revision)
  return result
}

export function chooseAnswer(accountId, chatId, turnId, index) {
  const result = transaction((data) => {
    const chat = ownedChat(data, accountId, chatId)
    const turn = chat.turns.find(({ id }) => id === turnId)
    const choice = turn?.alternatives?.[index]
    if (!choice) throw new RequestError('answerUnavailable', 404)
    const now = Date.now()
    if (chat.turns.some((item) => pending(item, now))) throw new RequestError('chatBusy', 409)
    if (turn.reply !== choice.reply) reviseAnswer(chat, turn)
    Object.assign(turn, choice, { selectedAlternative: index, updatedAt: now })
    return { revision: bumpRevision(data, accountId) }
  })
  publish(accountId, result.revision, turnId)
  return result
}

export function beginTurn(accountId, { chatId, turnId, prompt, newChat, retry, attachment, thinkingMode = 'quick', branchFrom, generation }) {
  const result = transaction((data) => {
    if (!data.accounts.some(({ id }) => id === accountId)) throw new RequestError('unauthorized', 401)
    const now = Date.now()
    const chats = data.chats.filter((item) => item.accountId === accountId)
    let chat = chats.find((item) => item.id === chatId)
    let prefix = []
    let sourceChats = []
    if (branchFrom && !chat) {
      const source = ownedChat(data, accountId, branchFrom.chatId)
      const index = source.turns.findIndex((turn) => turn.id === branchFrom.turnId)
      if (index < 0) throw new RequestError('chatNotFound', 404)
      if (pending(source.turns[index], now)) throw new RequestError('chatBusy', 409)
      attachment = source.turns[index].attachment
      prefix = source.turns.slice(0, index).map((turn) => ({ ...turn, id: randomUUID() }))
      sourceChats = [...new Set([source.id, ...(source.sourceChats ?? [])])]
    }
    if (!prompt && !attachment && !retry && !generation && !chat?.turns.some((turn) => turn.id === turnId && turn.attachment)) {
      throw new RequestError('invalidRequest', 400)
    }
    if (!chat) {
      if (!newChat || data.chats.some((item) => item.id === chatId)) throw new RequestError('chatNotFound', 404)
      if (chats.length >= 100) throw new RequestError('chatLimit', 409)
      const imageTitle = !prompt && Boolean(attachment?.preview)
      const title = Array.from(prompt.split(/\r?\n/u, 1)[0] || (imageTitle ? 'Image' : attachment?.name) || 'UniMate').slice(0, 80).join('')
      chat = { id: chatId, accountId, title, updatedAt: now, turns: prefix, ...(imageTitle && { imageTitle }),
        ...(sourceChats.length && { sourceChats }) }
      data.chats.push(chat)
    }

    const existing = chat.turns.find((turn) => turn.id === turnId)
    if (generation) {
      if (existing?.status !== 'complete' || !existing.reply) throw new RequestError('answerUnavailable', 404)
      if (chats.some((item) => item.turns.some((turn) => pending(turn, now)))) throw new RequestError('chatBusy', 409)
      existing.generation = { kind: generation, started: now }
      const context = contextForChat({ ...chat, turns: chat.turns.slice(0, chat.turns.indexOf(existing)) }, existing.prompt)
      const pastChats = recallPastChats(chats.map((item) => ({ ...item, title: summary(item).title })), accountId,
        new Set([chatId, ...(chat.sourceChats ?? [])]), existing.prompt)
      return { chat: summary(chat), ...context, pastChats, prompt: existing.prompt, attachment: existing.attachment,
        original: { reply: existing.reply, reaction: existing.reaction }, generation,
        thinkingMode: storedThinkingMode(existing), started: now, revision: bumpRevision(data, accountId) }
    }
    if (existing && (existing.prompt !== prompt || (!retry && storedThinkingMode(existing) !== thinkingMode) || (attachment &&
        (existing.attachment?.name !== attachment.name || existing.attachment?.text !== attachment.text)))) {
      throw new RequestError('invalidRequest', 409)
    }
    if (existing?.status === 'complete') return { chat: summary(chat), complete: true }
    if (chats.some((item) => item.turns.some((turn) => pending(turn, now)))) throw new RequestError('chatBusy', 409)

    if (existing) {
      if ((existing.status !== 'pending' && !retry) || chat.turns.at(-1) !== existing) {
        throw new RequestError('retryUnavailable', 409)
      }
      Object.assign(existing, { status: 'pending', reply: null, updatedAt: now, reaction: 'smile' })
    } else {
      if (retry) throw new RequestError('retryUnavailable', 409)
      if (chat.turns.length >= 200) throw new RequestError('messageLimit', 409)
      if (data.chats.some((item) => item.turns.some((turn) => turn.id === turnId))) {
        throw new RequestError('invalidRequest', 409)
      }
      chat.turns.push({ id: turnId, prompt, status: 'pending', reply: null, updatedAt: now, reaction: 'smile',
        ...(attachment && { attachment }), ...(thinkingMode !== 'quick' && { deepThinking: true }),
        ...(thinkingMode === 'extended' && { thinkingMode }) })
    }

    chat.updatedAt = now
    const context = contextForChat(chat, prompt)
    const excluded = new Set([chatId, ...(chat.sourceChats ?? [])])
    const pastChats = recallPastChats(chats.map((item) => ({ ...item, title: summary(item).title })), accountId, excluded, prompt)
    return { chat: summary(chat), ...context, pastChats, attachment: existing?.attachment ?? attachment,
      thinkingMode: existing ? storedThinkingMode(existing) : thinkingMode,
      started: now, revision: bumpRevision(data, accountId) }
  })
  if (result.revision !== undefined) events.emit(String(accountId), { revision: result.revision, turnId })
  return result
}

export function finishTurn(accountId, chatId, id, started, { status, reply, reaction, alternative, generation }) {
  const revision = transaction((data) => {
    const chat = data.chats.find((item) => item.id === chatId && item.accountId === accountId)
    const turn = chat?.turns.find((item) => item.id === id && (generation
      ? item.generation?.kind === generation && item.generation.started === started
      : item.status === 'pending' && item.updatedAt === started))
    if (!turn) return null
    const updatedAt = Date.now()
    if (generation) {
      delete turn.generation
      if (status !== 'complete') return bumpRevision(data, accountId)
      if (generation === 'regenerate') {
        if (turn.reply !== reply) reviseAnswer(chat, turn)
        delete turn.alternatives
        delete turn.selectedAlternative
      }
    }
    Object.assign(turn, { status, reply, reaction, updatedAt })
    if (alternative) {
      turn.alternatives = [{ reply, reaction }, alternative]
      turn.selectedAlternative = null
    }
    chat.updatedAt = updatedAt
    return bumpRevision(data, accountId)
  })
  if (revision !== null) events.emit(String(accountId), { revision, turnId: id })
  return revision
}
