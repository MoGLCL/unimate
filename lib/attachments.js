import { Worker } from 'node:worker_threads'
import { resolve } from 'node:path'
import { attachmentCategory, attachmentExtension, inlineUploadMaximum, uploadMaximum } from './attachment-formats.js'
import { RequestError } from './http.js'
import { storePdf } from './pdf-storage.js'

const processing = globalThis[Symbol.for('unimate.attachments')] ??= { active: 0 }

export function attachmentMetadata(filename, size, mediaType) {
  if (typeof filename !== 'string' || filename.length > 1_024) throw new RequestError('attachmentUnsupported', 415)
  const name = filename.replace(/[/\\\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu, '').trim().slice(-140)
  if (!name) throw new RequestError('attachmentUnsupported', 415)
  if (attachmentCategory(name, typeof mediaType === 'string' ? mediaType : '') === 'video') {
    throw new RequestError('attachmentVideoUnsupported', 415)
  }
  const extension = attachmentExtension(name)
  if (!Number.isSafeInteger(size) || size < 1 || size > uploadMaximum) throw new RequestError('attachmentSize', 413)
  return { name, extension, size }
}

export function extractAttachment(file, signal, prompt) {
  const metadata = attachmentMetadata(file.name, file.size, file.type)
  if (file.size > inlineUploadMaximum) throw new RequestError('attachmentSize', 413)
  return extractAndStore(metadata, { file }, signal, prompt)
}

export function extractUploadedAttachment(upload, signal, prompt) {
  const { name, extension, size } = upload
  return extractAndStore({ name, extension, size }, { path: upload.path }, signal, prompt)
}

async function extractAndStore(metadata, source, signal, prompt) {
  signal.throwIfAborted()
  const input = source.path ? { filePath: source.path } : { bytes: await source.file.arrayBuffer() }
  const attachment = await processAttachment(metadata, input, signal, prompt)
  if (attachment.extension === 'pdf') attachment.pdfId = await storePdf(source, signal)
  return attachment
}

async function processAttachment(metadata, input, signal, prompt) {
  if (processing.active >= 2) throw new RequestError('attachmentBusy', 429)
  signal.throwIfAborted()
  processing.active++
  try {
    const results = await new Promise((resolveResult, reject) => {
      const worker = new Worker(resolve(/* turbopackIgnore: true */ 'lib/attachment-worker.js'), {
        workerData: { ...input, name: metadata.name, extension: metadata.extension, size: metadata.size, prompt },
        ...(input.bytes && { transferList: [input.bytes] }),
        resourceLimits: { maxOldGenerationSizeMb: 192 },
        stdout: true, stderr: true,
      })
      worker.stdout.resume()
      worker.stderr.resume()
      const timeout = setTimeout(() => finish(new RequestError('attachmentTimeout', 422)), 52_000)
      const abort = () => finish(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      let settled = false
      function finish(error, result) {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        signal.removeEventListener('abort', abort)
        void worker.terminate().catch(() => {}).then(() => {
          if (error) reject(error)
          else resolveResult(result)
        })
      }
      worker.once('message', (result) => {
        if (result.error) finish(new RequestError(result.error, 422))
        else finish(null, result)
      })
      worker.once('error', () => finish(new RequestError('attachmentReadFailed', 422)))
      worker.once('exit', () => finish(new RequestError('attachmentReadFailed', 422)))
      if (signal.aborted) abort()
    })
    return { ...metadata, ...results }
  } finally {
    processing.active--
  }
}
