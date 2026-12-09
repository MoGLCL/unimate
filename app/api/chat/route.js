import { after } from 'next/server'
import { authorized } from '../../../lib/auth.js'
import { extractAttachment, extractUploadedAttachment } from '../../../lib/attachments.js'
import { removePdfs } from '../../../lib/pdf-storage.js'
import { useStagedUpload } from '../../../lib/upload-store.js'
import { readChatInput } from '../../../lib/chat-input.js'
import { beginTurn, compactConversation, finishTurn, listChats } from '../../../lib/conversations.js'
import { charge } from '../../../lib/db.js'
import { errorResponse, json, RequestError, sameOrigin, validId } from '../../../lib/http.js'
import { configuredChatProvider } from '../../../lib/chat-provider.js'
import { describeModelFailure } from '../../../lib/model-messages.js'
import { replyDecoder } from '../../../lib/reactions.js'
import { universityContext } from '../../../lib/university.js'
import { thinkingModes } from '../../../lib/thinking-modes.js'
import { developerIdentityAnswer } from '../../../lib/project-team.js'
import { chatCommand, todoReply } from '../../../lib/chat-commands.js'
import { newsReply } from '../../../lib/news.js'

export function GET(request) {
  try {
    const account = authorized(request)
    return json({ chats: listChats(account.id) })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request) {
  let unattachedPdf
  try {
    sameOrigin(request)
    const account = authorized(request)
    if (request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data;')) {
      charge(['upload-account:' + account.id, 6, 60], ['upload-site', 20, 60])
    }
    const { body, file } = await readChatInput(request)
    const { chatId, turnId, newChat, retry, deepThinking = false, thinkingMode = deepThinking ? 'deep' : 'quick',
      branchFrom, generation, uploadId } = body
    const prompt = typeof body.prompt === 'string' ? body.prompt.trimEnd() : ''
    const staged = uploadId !== undefined
    const hasFile = Boolean(file || staged)
    const invalidBranch = branchFrom !== undefined && (!newChat || retry || hasFile ||
      !validId(branchFrom?.chatId) || !validId(branchFrom?.turnId))
    const invalidGeneration = generation !== undefined &&
      (!['regenerate', 'compare'].includes(generation) || newChat || retry || hasFile || branchFrom)
    if (!validId(chatId) || !validId(turnId) || prompt.length > 4_000 || (!prompt && !hasFile && retry !== true && !branchFrom && !generation) ||
        typeof newChat !== 'boolean' || typeof retry !== 'boolean' || typeof deepThinking !== 'boolean' ||
        !thinkingModes.includes(thinkingMode) || invalidBranch || invalidGeneration || (retry && (newChat || hasFile)) ||
        (staged && (!validId(uploadId) || file))) {
      throw new RequestError('invalidRequest', 400)
    }
    const command = generation === 'compare' ? null : chatCommand(prompt)
    const identityReply = !command && !hasFile && !branchFrom && !generation && !retry ? developerIdentityAnswer(prompt) : null
    const provider = command || identityReply ? null : configuredChatProvider()
    charge(['send-minute:' + account.id, 10, 60], ['send-day:' + account.id, 120, 86_400], ['send-site-minute', 60, 60])
    const attachment = staged ? await useStagedUpload(account.id, uploadId, request.signal,
      (upload, signal) => extractUploadedAttachment(upload, signal, prompt))
      : file ? await extractAttachment(file, request.signal, prompt) : undefined
    unattachedPdf = attachment?.pdfId
    request.signal.throwIfAborted()
    const turn = beginTurn(account.id, { chatId, turnId, prompt, newChat, retry, attachment, thinkingMode, branchFrom, generation })
    if (unattachedPdf === turn.attachment?.pdfId) unattachedPdf = undefined
    if (turn.complete) return json({ chat: turn.chat, complete: true })
    after(() => compactConversation(account.id, chatId, provider?.summarize ?? (() => '')).catch(() => {}))
    const profile = { ...account.profile, preferredName: account.profile?.preferredName || account.profile?.fullName || account.username }
    return streamReply({ provider, identityReply: turn.attachment ? null : identityReply, command, locale: body.locale, accountId: account.id,
      chatId, turnId, prompt: turn.prompt ?? prompt, turn, profile, signal: request.signal })
  } catch (error) {
    return errorResponse(error)
  } finally {
    if (unattachedPdf) await removePdfs([unattachedPdf])
  }
}

async function* localEvents(reply) {
  yield { type: 'response.output_text.delta', delta: '[[smile]]\n' + reply }
  yield { type: 'response.completed' }
}

async function streamReply({ provider, identityReply, command, locale, accountId, chatId, turnId, prompt, turn, profile, signal }) {
  const disconnect = new AbortController()
  const timeout = AbortSignal.timeout(turn.thinkingMode === 'extended' ? 94_000 : 58_000)
  const upstreamSignal = AbortSignal.any([signal, disconnect.signal, timeout])
  const encoder = new TextEncoder()
  let running = true
  const stopped = () => signal.aborted || disconnect.signal.aborted

  function failure(error, phase) {
    if (stopped()) return { code: 'stopped', status: 503 }
    const detail = describeModelFailure(error)
    console.error('AI provider request failed', JSON.stringify({ provider: provider?.name, phase, ...detail }))
    if (timeout.aborted || detail.kind === 'timeout') return { code: 'modelTimeout', status: 504 }
    if (detail.status === 401 || detail.code === 'invalid_api_key') return { code: 'modelAuthFailed', status: 502 }
    if (detail.status === 429 || detail.code === 'rate_limit_exceeded') return { code: 'modelRateLimit', status: 503 }
    if (detail.status === 403) return { code: 'modelAccessDenied', status: 502 }
    if (detail.status >= 500) return { code: 'modelProviderDown', status: 503 }
    if (detail.kind === 'connection') return { code: 'modelConnectionFailed', status: 502 }
    return { code: 'modelFailed', status: 502 }
  }

  function save(status, reply, reaction, alternative) {
    try {
      return finishTurn(accountId, chatId, turnId, turn.started, { status, reply, reaction, alternative, generation: turn.generation })
    } catch (error) {
      console.error('UniMate could not save response', error?.code ?? error?.name)
      return null
    }
  }

  let upstream
  let context
  const manual = turn.generation === 'compare'
  try {
    if (command?.kind === 'news') {
      upstream = localEvents(await newsReply(command.topic, locale, upstreamSignal))
    } else if (command?.kind === 'todo') {
      upstream = localEvents(todoReply(command.topic, locale))
    } else if (identityReply) {
      upstream = localEvents(identityReply)
    } else {
      const university = await universityContext(prompt, profile, {
        cachedOnly: turn.thinkingMode === 'quick', previous: turn.previous,
      }).catch(() => null)
      context = {
        profile, university, attachment: turn.attachment, thinkingMode: turn.thinkingMode,
        earlierInChat: turn.earlierInChat, pastChats: turn.pastChats,
        ...(manual && { alternativeTo: turn.original.reply }),
      }
      upstream = await provider.stream(turn.previous, prompt, upstreamSignal, context)
    }
  } catch (error) {
    const { code, status } = failure(error, 'request')
    const revision = save(stopped() ? 'stopped' : 'failed', null, 'smile')
    if (revision === null) return json({ error: 'serverError' }, 500)
    return json({ error: code, revision }, status)
  }

  const body = new ReadableStream({
    async start(controller) {
      const send = (event) => {
        if (running && !signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'))
      }
      const primary = manual ? { ...turn.original } : { reply: '', reaction: 'smile' }
      let alternative
      let status = 'failed'
      let errorCode = 'modelFailed'

      async function collect(source, result, signal, candidate = 0) {
        let finished = false
        let compare = false
        const decoder = replyDecoder((reaction) => {
          result.reaction = reaction
          send({ type: 'reaction', reaction, ...(candidate && { candidate }) })
        }, (chunk) => {
          const text = chunk.slice(0, 24_000 - result.reply.length)
          result.reply += text
          if (text) send({ type: 'delta', text, ...(candidate && { candidate }) })
        }, () => { compare = true })
        for await (const event of source) {
          signal.throwIfAborted()
          if (event.type === 'response.completed' || event.type === 'response.incomplete') {
            finished = event.type === 'response.completed' ||
              event.response?.incomplete_details?.reason === 'max_output_tokens'
            break
          }
          if (event.type === 'response.failed' || event.type === 'error') {
            throw event.response?.error ?? event.error ?? { code: event.code ?? 'upstream_stream_failed' }
          }
          if (event.type !== 'response.output_text.delta' || typeof event.delta !== 'string') continue
          decoder.write(event.delta)
          if (result.reply.length >= 24_000) break
        }
        signal.throwIfAborted()
        decoder.end()
        return { finished: (finished || result.reply.length >= 24_000) && Boolean(result.reply.trim()), compare }
      }

      function distinct(reply) {
        const normalize = (text) => text.trim().replace(/\s+/gu, ' ').toLowerCase()
        return normalize(reply) !== normalize(primary.reply)
      }

      try {
        send({ type: 'started', chat: turn.chat })
        if (manual) {
          const candidate = { reply: '', reaction: 'smile' }
          const result = await collect(upstream, candidate, upstreamSignal, 1)
          if (result.finished && distinct(candidate.reply)) {
            alternative = candidate
            status = 'complete'
          } else if (result.finished) {
            errorCode = 'noAlternateAnswer'
          }
        } else {
          const result = await collect(upstream, primary, upstreamSignal)
          if (result.finished) {
            status = 'complete'
            if (result.compare) {
              send({ type: 'comparing' })
              try {
                const alternateSignal = AbortSignal.any([upstreamSignal, AbortSignal.timeout(25_000)])
                const candidate = { reply: '', reaction: 'smile' }
                const response = await provider.stream(turn.previous, prompt, alternateSignal,
                  { ...context, alternativeTo: primary.reply })
                const other = await collect(response, candidate, alternateSignal, 1)
                if (other.finished && distinct(candidate.reply)) alternative = candidate
              } catch {}
            }
          }
        }
      } catch (error) {
        if (stopped()) status = 'stopped'
        else errorCode = failure(error, 'stream').code
      } finally {
        const revision = save(status, status === 'failed' ? null : primary.reply, primary.reaction, alternative)
        if (running && !signal.aborted) {
          send(status === 'complete' && revision !== null
            ? { type: 'done', revision }
            : { type: 'error', code: revision !== null ? errorCode : 'serverError', revision })
        }
        if (running) {
          running = false
          controller.close()
        }
      }
    },
    cancel() {
      running = false
      disconnect.abort()
    },
  })

  return new Response(body, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  })
}
