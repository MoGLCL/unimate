import { randomUUID } from 'node:crypto'
import { mkdir, open, readdir, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { attachmentCategory, decodeAttachmentText, textSampleMaximum, uploadChunkSize } from './attachment-formats.js'
import { attachmentMetadata } from './attachments.js'
import { readBoundedBody, RequestError, validId } from './http.js'
import { privateDataDirectory, readStore } from './json-store.js'

const idleTime = 30 * 60_000
const uploads = globalThis[Symbol.for('unimate.uploads')] ??= { entries: new Map(), cleanup: null, lastSweep: 0 }

function storageError(error) {
  if (error instanceof RequestError || error?.name === 'AbortError') return error
  if (error?.name === 'TimeoutError') return new RequestError('attachmentUploadFailed', 408)
  console.error('UniMate upload storage:', error?.code ?? error?.name)
  return new RequestError('attachmentStorage', 503)
}

async function remove(upload) {
  upload.controller.abort()
  if (upload.busy) return
  uploads.entries.delete(upload.id)
  try {
    await unlink(/* turbopackIgnore: true */ upload.path)
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('UniMate upload cleanup:', error.code)
  }
}

async function sweep(directory) {
  const now = Date.now()
  if (now - uploads.lastSweep < 60_000) return
  uploads.lastSweep = now
  await Promise.all([...uploads.entries.values()].filter((upload) => !upload.busy && now - upload.touched > idleTime).map(remove))
  const items = await readdir(/* turbopackIgnore: true */ directory, { withFileTypes: true }).catch(() => [])
  for (const item of items) {
    const id = item.name.slice(0, -4)
    if (!item.isFile() || !item.name.endsWith('.bin') || !validId(id) || uploads.entries.has(id)) continue
    const path = join(directory, item.name)
    const details = await stat(/* turbopackIgnore: true */ path).catch(() => null)
    if (details && now - details.mtimeMs > idleTime) await unlink(/* turbopackIgnore: true */ path).catch(() => {})
  }
}

export async function startUpload(accountId, name, size, mediaType) {
  const metadata = attachmentMetadata(name, size, mediaType)
  const directory = join(privateDataDirectory(), 'upload-staging')
  await sweep(directory)
  if (!readStore().accounts.some(({ id }) => id === accountId)) throw new RequestError('unauthorized', 401)
  const prior = [...uploads.entries.values()].find((upload) => upload.accountId === accountId)
  if (prior?.busy) throw new RequestError('attachmentBusy', 429)
  if (prior) void remove(prior)
  if (uploads.entries.size >= 4) throw new RequestError('attachmentBusy', 429)
  const id = randomUUID()
  const upload = { ...metadata, id, accountId, path: join(directory, id + '.bin'), received: 0, touched: Date.now(),
    busy: true, controller: new AbortController() }
  uploads.entries.set(id, upload)
  try {
    await mkdir(/* turbopackIgnore: true */ directory, { recursive: true, mode: 0o700 })
    const handle = await open(/* turbopackIgnore: true */ upload.path, 'wx', 0o600)
    await handle.close()
    upload.controller.signal.throwIfAborted()
    if (!uploads.cleanup) uploads.cleanup = setInterval(() => void sweep(directory).catch(() => {}), 60_000).unref()
    return { id, chunkSize: uploadChunkSize }
  } catch (error) {
    upload.controller.abort()
    throw storageError(error)
  } finally {
    upload.busy = false
    if (upload.controller.signal.aborted) await remove(upload)
  }
}

function ownedUpload(accountId, id) {
  const upload = validId(id) && uploads.entries.get(id)
  if (!upload || upload.accountId !== accountId || upload.controller.signal.aborted || Date.now() - upload.touched > idleTime) {
    throw new RequestError('attachmentExpired', 404)
  }
  return upload
}

export async function writeUploadChunk(accountId, id, request) {
  const upload = ownedUpload(accountId, id)
  if (upload.busy) throw new RequestError('attachmentBusy', 409)
  const offsetHeader = request.headers.get('x-upload-offset')
  const offset = offsetHeader && /^\d{1,10}$/u.test(offsetHeader) ? Number(offsetHeader) : NaN
  if (!Number.isSafeInteger(offset) || offset % uploadChunkSize !== 0 || offset > upload.received || offset >= upload.size) {
    throw new RequestError('attachmentOffset', 409)
  }
  const length = Math.min(uploadChunkSize, upload.size - offset)
  if (offset < upload.received) {
    void request.body?.cancel().catch(() => {})
    return upload.received
  }
  upload.busy = true
  try {
    const bytes = await readBoundedBody(request, length, AbortSignal.any([
      request.signal, upload.controller.signal, AbortSignal.timeout(120_000),
    ]))
    if (bytes.length !== length) throw new RequestError('attachmentOffset', 409)
    upload.controller.signal.throwIfAborted()
    request.signal.throwIfAborted()
    if (offset === 0 && attachmentCategory(upload.name) === 'text') {
      try {
        decodeAttachmentText(bytes.subarray(0, textSampleMaximum), upload.size)
      } catch {
        upload.controller.abort()
        throw new RequestError('attachmentUnsupported', 415)
      }
    }
    const handle = await open(/* turbopackIgnore: true */ upload.path, 'r+')
    try {
      let written = 0
      while (written < length) {
        const result = await handle.write(bytes, written, length - written, offset + written)
        if (!result.bytesWritten) throw new Error('Incomplete upload write')
        written += result.bytesWritten
      }
    } finally {
      await handle.close()
    }
    upload.received += length
    upload.touched = Date.now()
    return upload.received
  } catch (error) {
    throw storageError(error)
  } finally {
    upload.busy = false
    if (upload.controller.signal.aborted) await remove(upload)
  }
}

export async function useStagedUpload(accountId, id, signal, read) {
  const upload = ownedUpload(accountId, id)
  if (upload.busy) throw new RequestError('attachmentBusy', 429)
  if (upload.received !== upload.size) throw new RequestError('attachmentIncomplete', 409)
  upload.busy = true
  try {
    return await read(upload, AbortSignal.any([signal, upload.controller.signal]))
  } finally {
    upload.busy = false
    await remove(upload)
  }
}

export async function cancelUpload(accountId, id) {
  const upload = uploads.entries.get(id)
  if (upload?.accountId === accountId) await remove(upload)
}

export async function discardAccountUploads(accountId) {
  await Promise.all([...uploads.entries.values()].filter((upload) => upload.accountId === accountId).map(remove))
}
