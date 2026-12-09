import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, open, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { RequestError, validId } from './http.js'
import { privateDataDirectory } from './json-store.js'

function pdfDirectory() {
  return join(privateDataDirectory(), 'pdf-attachments')
}

export function pdfIds(chats) {
  return new Set(chats.flatMap(({ turns }) => turns.map(({ attachment }) => attachment?.pdfId)).filter(validId))
}

export async function removePdfs(ids) {
  await Promise.all([...ids].map(async (id) => {
    try {
      await unlink(/* turbopackIgnore: true */ join(pdfDirectory(), id + '.pdf'))
    } catch (error) {
      if (error.code !== 'ENOENT') console.error('UniMate PDF cleanup:', error.code ?? error.name)
    }
  }))
}

export async function storePdf({ file, path }, signal) {
  const id = randomUUID()
  const directory = pdfDirectory()
  const target = join(directory, id + '.pdf')
  try {
    await mkdir(/* turbopackIgnore: true */ directory, { recursive: true, mode: 0o700 })
    signal.throwIfAborted()
    if (path) await rename(/* turbopackIgnore: true */ path, /* turbopackIgnore: true */ target)
    else await pipeline(file.stream(), createWriteStream(/* turbopackIgnore: true */ target, { flags: 'wx', mode: 0o600 }), { signal })
    signal.throwIfAborted()
    return id
  } catch (error) {
    if (error.code !== 'EEXIST') await removePdfs([id])
    signal.throwIfAborted()
    console.error('UniMate PDF storage:', error.code ?? error.name)
    throw new RequestError('attachmentStorage', 503)
  }
}

function byteRange(header, size) {
  if (!header) return { start: 0, end: size - 1 }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header)
  if (!match || (!match[1] && !match[2])) return null
  const last = match[2] ? Number(match[2]) : size - 1
  if (!Number.isSafeInteger(last)) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - last)
  const end = match[1] ? Math.min(last, size - 1) : size - 1
  return Number.isSafeInteger(start) && start <= end ? { start, end } : null
}

export async function pdfResponse(id, request) {
  let handle
  try {
    handle = await open(/* turbopackIgnore: true */ join(pdfDirectory(), id + '.pdf'), 'r')
    const { size } = await handle.stat()
    if (!size) throw new RequestError('attachmentPreviewUnavailable', 404)
    const headers = {
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store, no-transform',
      'Content-Disposition': 'attachment',
      'Content-Type': 'application/pdf',
    }
    const rangeHeader = request.headers.get('range')
    const range = byteRange(rangeHeader, size)
    if (!range) {
      await handle.close()
      return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': 'bytes */' + size } })
    }
    const { start, end } = range
    headers['Content-Length'] = String(end - start + 1)
    if (rangeHeader) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
    const status = rangeHeader ? 206 : 200
    if (request.method === 'HEAD') {
      await handle.close()
      return new Response(null, { status, headers })
    }
    return new Response(Readable.toWeb(handle.createReadStream({ start, end })), { status, headers })
  } catch (error) {
    await handle?.close().catch(() => {})
    if (error.code === 'ENOENT') throw new RequestError('attachmentPreviewUnavailable', 404)
    throw error
  }
}
