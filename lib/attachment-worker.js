import { parentPort, workerData } from 'node:worker_threads'
import { createRequire } from 'node:module'
import { copyFile, mkdtemp, open, rm, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { attachmentCategory, attachmentTextMaximum, decodeAttachmentText, textSampleMaximum } from './attachment-formats.js'

const require = createRequire(import.meta.url)
const { name, extension, bytes, filePath, size, prompt = '' } = workerData
const data = bytes && Buffer.from(bytes)
const source = filePath ?? data
const zipFormat = /^(?:docx|pptx|xlsx)$/
const relevantEntries = {
  docx: /^word\/(?:document|footnotes|endnotes)\.xml$/,
  pptx: /^ppt\/slides\/slide\d+\.xml$/,
  xlsx: /^xl\/(?:sharedStrings|worksheets\/sheet\d+)\.xml$/,
}
const MAX_XML = 3_000_000
const MAX_ARCHIVE = 12_000_000
let file
let ocr

async function readBytes(begin, length) {
  if (data) return Uint8Array.from(data.subarray(begin, begin + length))
  const buffer = new Uint8Array(length)
  let result = 0
  while (result < length) {
    const { bytesRead } = await file.read(buffer, result, length - result, begin + result)
    if (!bytesRead) throw Error('Unexpected end of file')
    result += bytesRead
  }
  return buffer
}

async function readOfficeEntries() {
  const { default: yauzl } = await import('yauzl')
  return new Promise((resolve, reject) => {
    const load = filePath ? yauzl.open : yauzl.fromBuffer
    load(source, { lazyEntries: true, validateEntrySizes: true, strictFileNames: true }, (error, zip) => {
      if (error) return reject(error)
      const files = []
      let total = 0
      let partial = false
      function fail(cause) {
        zip.close()
        reject(cause)
      }
      zip.on('error', fail)
      zip.on('end', () => resolve({ files, partial }))
      if (zip.entryCount > 2_000) return fail(new Error('Too many archive entries'))
      zip.on('entry', (entry) => {
        if (!relevantEntries[extension].test(entry.fileName)) return zip.readEntry()
        if (entry.uncompressedSize > MAX_XML || total + entry.uncompressedSize > MAX_ARCHIVE) {
          partial = true
          zip.readEntry()
          return
        }
        total += entry.uncompressedSize
        zip.openReadStream(entry, (openError, stream) => {
          if (openError) return fail(openError)
          const chunks = []
          stream.on('error', fail)
          stream.on('data', (chunk) => chunks.push(chunk))
          stream.on('end', () => {
            files.push({ name: entry.fileName, xml: Buffer.concat(chunks).toString('utf8') })
            zip.readEntry()
          })
        })
      })
      zip.readEntry()
    })
  })
}

async function officeText() {
  const { load } = await import('cheerio')
  const { files, partial } = await readOfficeEntries()
  files.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
  if (extension === 'xlsx') {
    const dictionary = files.find((file) => file.name === 'xl/sharedStrings.xml')
    const strings = dictionary ? load(dictionary.xml, { xml: true }) : null
    const shared = strings ? strings('si').map((_i, row) => strings(row).find('t').text()).get() : []
    const text = files.filter((file) => file.name.startsWith('xl/worksheets')).map((file, index) => {
      const $ = load(file.xml, { xml: true })
      const rows = $('row').toArray().slice(0, 250).map((row) => $(row).children('c').map((_i, cell) => {
        const content = $(cell).children('v').text()
        if ($(cell).attr('t') === 's') return content ? shared[Number(content)] ?? '' : ''
        return $(cell).attr('t') === 'inlineStr' ? $(cell).find('t').text() : content
      }).get().join(' | '))
      return 'Sheet ' + (index + 1) + '\n' + rows.join('\n')
    }).join('\n\n')
    return { text, partial: true, kind: 'text' }
  }
  const text = files.map((file, index) => {
    const $ = load(file.xml, { xml: true })
    const prefix = extension === 'pptx' ? 'a' : 'w'
    const paragraphs = $(prefix + '\\:p').map((_i, paragraph) => $(paragraph).find(prefix + '\\:t').text()).get()
    return (extension === 'pptx' ? 'Slide ' + (index + 1) + '\n' : '') + paragraphs.join('\n')
  }).join('\n\n')
  return { text, partial, kind: 'text' }
}

function pdfPages(total) {
  const input = prompt.replace(/[٠-٩۰-۹]/gu, (digit) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(digit) % 10))
  const pages = new Set()
  const matches = [...input.matchAll(/(?:\bpages?|(?:ال)?صفح[هة]|(?:ال)?صفحات)\s*(?:رقم\s*)?(\d{1,6})(?:\s*(?:-|–|to|إلى|الى|لحد)\s*(\d{1,6}))?/giu)]
  for (const [, start, end] of matches) {
    if (Number(start) < 1 || Number(start) > total) continue
    const last = Math.min(total, Math.max(Number(start), Number(end || start)), Number(start) + 31)
    for (let page = Number(start); page <= last && pages.size < 32; page++) pages.add(page)
  }
  return { requested: matches.map(([, start, end]) => end ? start + '–' + end : start).slice(0, 10),
    indexes: pages.size ? [...pages] : Array.from({ length: Math.min(total, 32) }, (_, index) => index + 1) }
}

async function pageText(page, maximum) {
  const reader = page.streamTextContent().getReader()
  let text = ''
  try {
    while (text.length <= maximum) {
      const { done, value } = await reader.read()
      if (done) break
      for (const item of value.items) {
        if (typeof item.str === 'string') text += item.str + (item.hasEOL ? '\n' : ' ')
        if (text.length > maximum) break
      }
    }
    return text.trim().slice(0, maximum + 1)
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

async function scannedPage(pdf, page) {
  const original = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(2, 1_850 / Math.max(original.width, original.height)) })
  const canvas = pdf.canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height))
  try {
    await page.render({ canvasContext: canvas.context, viewport }).promise
    return await recognizeImage(canvas.canvas.toBuffer('image/png'))
  } finally {
    pdf.canvasFactory.destroy(canvas)
  }
}

async function pdfText() {
  const initial = await readBytes(0, Math.min(size, 65_536))
  if (!Buffer.from(initial.subarray(0, 1_024)).includes('%PDF-')) throw Error('Invalid PDF')
  const { getDocument, PDFDataRangeTransport } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const packagePath = dirname(require.resolve('pdfjs-dist/package.json'))
  let rejectRange
  const rangeFailure = new Promise((_, reject) => { rejectRange = reject })
  const range = new PDFDataRangeTransport(size, initial)
  let totalRead = initial.length
  let closed = false
  range.abort = () => { closed = true }
  range.requestDataRange = (begin, end) => {
    if (closed) return
    totalRead += end - begin
    if (begin < 0 || end > size || end <= begin || totalRead > 96 * 1024 * 1024) {
      rejectRange(Error('PDF read limit reached'))
      return
    }
    void readBytes(begin, end - begin).then((part) => {
      if (!closed) range.onDataRange(begin, part)
    }).catch(rejectRange)
  }
  const task = getDocument({
    range, length: size, disableStream: true, disableAutoFetch: true, rangeChunkSize: 65_536,
    isEvalSupported: false, maxImageSize: 18_000_000, useSystemFonts: false, enableXfa: false, useWorkerFetch: false,
    cMapUrl: pathToFileURL(join(packagePath, 'cmaps') + sep).href, cMapPacked: true,
    standardFontDataUrl: pathToFileURL(join(packagePath, 'standard_fonts') + sep).href,
  })
  const read = (operation) => Promise.race([operation, rangeFailure])
  try {
    const pdf = await read(task.promise)
    const { indexes, requested } = pdfPages(pdf.numPages)
    const excerpts = []
    const pagesRead = []
    let ocrCount = 0
    let remaining = attachmentTextMaximum
    let clipped = false
    const stopAt = Date.now() + 41_000
    for (const index of indexes) {
      if (remaining < 60 || Date.now() > stopAt) break
      let page
      try {
        page = await read(pdf.getPage(index))
        let text = await read(pageText(page, remaining))
        if (!/[\p{L}\p{N}]/u.test(text) && ocrCount < 3 && Date.now() < stopAt - 6_000) {
          ocrCount++
          text = (await read(scannedPage(pdf, page)).catch(() => '')).trim()
        }
        if (!/[\p{L}\p{N}]/u.test(text)) continue
        const heading = 'Page ' + index + '\n'
        clipped ||= text.length + heading.length > remaining
        const excerpt = heading + text.slice(0, remaining - heading.length)
        excerpts.push(excerpt)
        pagesRead.push(index)
        remaining -= excerpt.length + 2
      } catch (error) {
        if (totalRead > 96 * 1024 * 1024) {
          if (!excerpts.length) throw error
          break
        }
      } finally {
        page?.cleanup()
      }
    }
    return { text: excerpts.join('\n\n'), partial: clipped || pagesRead.length < pdf.numPages,
      kind: ocrCount ? 'ocr' : 'text', pages: { total: pdf.numPages, read: pagesRead, ...(requested.length && { requested }) } }
  } finally {
    closed = true
    await task.destroy().catch(() => {})
  }
}

async function imageText() {
  const { default: sharp } = await import('sharp')
  const input = await sharp(source, { limitInputPixels: 20_000_000 }).rotate()
    .resize({ width: 2300, height: 2300, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).png().toBuffer()
  let preview
  for (const width of [900, 580, 380]) {
    const image = await sharp(input).resize({ width, height: width, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: width === 380 ? 45 : 70 }).toBuffer()
    if (image.length <= 64 * 1024) {
      preview = image.toString('base64')
      break
    }
  }
  if (!preview) throw Error('Image preview is too large')
  const text = await recognizeImage(input).catch(() => '')
  return { text, partial: true, kind: 'ocr', preview }
}

async function recognizeImage(input) {
  ocr ??= createOcr()
  const { worker } = await ocr
  return (await worker.recognize(input)).data.text
}

async function createOcr() {
  const { createWorker, OEM } = await import('tesseract.js')
  const languages = ['ara', 'eng']
  const langPath = await mkdtemp(join(tmpdir(), 'unimate-ocr-'))
  const cleanup = async () => {
    await Promise.allSettled(languages.map((code) => rm(join(langPath, code + '.traineddata.gz'), { force: true })))
    await rmdir(langPath).catch(() => {})
  }
  try {
    await Promise.all(languages.map((code) => {
      const packageRoot = require.resolve('@tesseract.js-data/' + code + '/package.json')
      const file = code + '.traineddata.gz'
      return copyFile(join(packageRoot, '..', '4.0.0_best_int', file), join(langPath, file))
    }))
    const worker = await createWorker(languages, OEM.LSTM_ONLY, { langPath, cacheMethod: 'none' })
    return { worker, cleanup }
  } catch (error) {
    await cleanup()
    throw error
  }
}

async function extract() {
  if (extension === 'pdf') return pdfText()
  const category = attachmentCategory(name)
  if (category === 'text') {
    const sample = await readBytes(0, Math.min(size, textSampleMaximum))
    try {
      return { ...decodeAttachmentText(sample, size), plainText: true, kind: 'text' }
    } catch {
      return { error: 'attachmentUnsupported' }
    }
  }
  if (extension === 'doc') {
    if (size > 32 * 1024 * 1024) return { error: 'attachmentLegacyLarge' }
    if (Buffer.from(await readBytes(0, Math.min(size, 8))).toString('hex') !== 'd0cf11e0a1b11ae1') throw Error('Invalid DOC')
    const { default: WordExtractor } = await import('word-extractor')
    return { text: (await new WordExtractor().extract(source)).getBody(), partial: true, kind: 'text' }
  }
  if (zipFormat.test(extension)) return officeText()
  if (category === 'image') return imageText()
  return { error: 'attachmentVideoUnsupported' }
}

let reply
try {
  if (filePath) file = await open(filePath, 'r')
  const extracted = await extract()
  const text = extracted.plainText ? extracted.text : (extracted.text ?? '').replace(/\u0000/g, '').trim()
  const readable = extracted.plainText ? text.length > 0 : /[\p{L}\p{N}]/u.test(text.replace(/(?:Page|Slide|Sheet) \d+\s*/g, ''))
  if (extracted.error || (!readable && !extracted.preview && !extracted.pages)) {
    reply = { error: extracted.error ?? 'attachmentNoText' }
  } else {
    reply = { text: readable ? text.slice(0, attachmentTextMaximum) : '',
      partial: extracted.partial || text.length > attachmentTextMaximum, kind: extracted.kind,
      ...(extracted.pages && { pages: extracted.pages }),
      ...(extracted.preview && { preview: extracted.preview }) }
  }
} catch {
  reply = { error: 'attachmentReadFailed' }
} finally {
  await file?.close().catch(() => {})
  if (ocr) {
    const session = await ocr.catch(() => null)
    await session?.worker.terminate().catch(() => {})
    await session?.cleanup().catch(() => {})
  }
}
parentPort.postMessage(reply)
