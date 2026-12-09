import { useEffect, useRef, useState } from 'react'
import { getDocument, GlobalWorkerOptions, PDFDataRangeTransport, version } from 'pdfjs-dist'
import { Icon } from './interface.jsx'

const chunkSize = 65_536
const zoomLevels = [.5, .75, 1, 1.25, 1.5, 2, 2.5, 3]
const fit = zoomLevels.indexOf(1)

async function readRemoteRange(url, start, end, signal) {
  const response = await fetch(url, { signal, cache: 'no-store', headers: { Range: `bytes=${start}-${end - 1}` } })
  const [, first, last, length] = /^bytes (\d+)-(\d+)\/(\d+)$/iu.exec(response.headers.get('content-range') ?? '') ?? []
  const size = Number(length)
  const limit = Math.min(end, size)
  if (response.status !== 206 || !Number.isSafeInteger(size) || Number(first) !== start || Number(last) !== limit - 1) {
    void response.body?.cancel().catch(() => {})
    throw new Error('PDF range unavailable')
  }
  const data = new Uint8Array(await response.arrayBuffer())
  if (data.length !== limit - start) throw new Error('Incomplete PDF range')
  return { data, size }
}

async function pdfSource(file, url, controller, onError) {
  const { signal } = controller
  const read = file ? async (start, end) => ({
    data: new Uint8Array(await file.slice(start, end).arrayBuffer()), size: file.size,
  }) : (start, end) => readRemoteRange(url, start, end, signal)
  const { data: initial, size } = await read(0, chunkSize)
  if (initial.length === size) return { data: initial }
  const range = new PDFDataRangeTransport(size, initial)
  range.abort = () => controller.abort()
  range.requestDataRange = (start, end) => {
    void read(start, end).then(({ data, size: currentSize }) => {
      if (signal.aborted) return
      if (currentSize !== size || data.length !== end - start) throw new Error('PDF range changed')
      range.onDataRange(start, data)
    }).catch(() => { if (!signal.aborted) onError() })
  }
  return { range }
}

function PdfPage({ pdf, number, width, zoom, copy: t }) {
  const canvas = useRef(null)
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    if (width <= 24) return
    let active = true
    let render
    let page
    setStatus('loading')

    async function draw() {
      try {
        page = await pdf.getPage(number)
        if (!active) return
        const original = page.getViewport({ scale: 1 })
        const scale = Math.min((width - 24) * zoom / original.width, 6_000 / Math.max(original.width, original.height))
        const viewport = page.getViewport({ scale })
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2, 4_096 / Math.max(viewport.width, viewport.height),
          Math.sqrt(10_000_000 / (viewport.width * viewport.height)))
        const target = canvas.current
        target.width = Math.ceil(viewport.width * pixelRatio)
        target.height = Math.ceil(viewport.height * pixelRatio)
        target.style.width = `${viewport.width}px`
        target.style.height = `${viewport.height}px`
        render = page.render({ canvas: target, viewport, transform: [pixelRatio, 0, 0, pixelRatio, 0, 0] })
        await render.promise
        if (active) setStatus('ready')
      } catch {
        if (active) setStatus('error')
      } finally {
        if (active) page?.cleanup()
      }
    }

    void draw()
    return () => {
      active = false
      render?.cancel()
      page?.cleanup()
    }
  }, [number, pdf, width, zoom])

  return <>
    {status !== 'ready' && <p className="pdf-notice" dir="auto" role={status === 'error' ? 'alert' : 'status'}>
      {status === 'error' ? t.pdfPageUnavailable : t.filePreviewLoading}
    </p>}
    <div className="pdf-paper-rail" hidden={status !== 'ready'}>
      <canvas ref={canvas} role="img" aria-label={t.pdfPage + ' ' + number} />
    </div>
  </>
}

export default function PdfViewer({ file, url, copy: t }) {
  const [pdf, setPdf] = useState(null)
  const [error, setError] = useState(null)
  const [page, setPage] = useState(1)
  const [pageInput, setPageInput] = useState('1')
  const [zoom, setZoom] = useState(fit)
  const [width, setWidth] = useState(0)
  const scroll = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    let task
    const fail = (reason = 'attachmentPreviewUnavailable') => {
      if (active) setError(reason)
    }

    async function load() {
      try {
        const source = await pdfSource(file, url, controller, () => {
          fail()
          void task?.destroy().catch(() => {})
        })
        if (!active) return
        const assets = new URL('/pdf-assets/' + version + '/', window.location.href).href
        GlobalWorkerOptions.workerSrc = assets + 'build/pdf.worker.min.mjs'
        task = getDocument({ ...source, rangeChunkSize: chunkSize, disableStream: true, disableAutoFetch: true,
          cMapUrl: assets + 'cmaps/', cMapPacked: true, standardFontDataUrl: assets + 'standard_fonts/',
          wasmUrl: assets + 'wasm/', iccUrl: assets + 'iccs/', maxImageSize: 32_000_000, canvasMaxAreaInBytes: 48_000_000 })
        task.onPassword = () => {
          fail('pdfPasswordRequired')
          void task.destroy().catch(() => {})
        }
        const document = await task.promise
        if (active) setPdf(document)
      } catch {
        if (active) setError((current) => current ?? 'attachmentPreviewUnavailable')
      }
    }

    void load()
    return () => {
      active = false
      controller.abort()
      void task?.destroy().catch(() => {})
    }
  }, [file, url])

  useEffect(() => {
    const viewport = scroll.current
    const measure = () => setWidth(viewport.clientWidth)
    const observer = new ResizeObserver(measure)
    observer.observe(viewport)
    measure()
    return () => observer.disconnect()
  }, [])

  function goToPage(value) {
    const requested = Number(value)
    const target = Number.isInteger(requested) && value !== '' ? Math.min(pdf.numPages, Math.max(1, requested)) : page
    setPageInput(String(target))
    if (target !== page) scroll.current.scrollTo(0, 0)
    setPage(target)
  }

  return <section className="pdf-viewer" aria-label={t.pdfViewer}>
    {pdf && !error && <div className="pdf-controls">
      <form dir="ltr" className="pdf-control-group" aria-label={t.pdfPages} onSubmit={(event) => {
        event.preventDefault()
        goToPage(pageInput)
      }}>
        <button className="glass-control pdf-button" type="button" aria-label={t.pdfPrevious} title={t.pdfPrevious}
          disabled={page === 1} onClick={() => goToPage(page - 1)}><Icon name="chevron" className="pdf-prev-icon" /></button>
        <input className="glass-control pdf-page-number" type="text" inputMode="numeric" aria-label={t.pdfPage}
          value={pageInput} onChange={(event) => setPageInput(event.target.value.replace(/[٠-٩۰-۹]/gu, (digit) =>
            String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(digit) % 10)).replace(/\D/g, '').slice(0, String(pdf.numPages).length))}
          onFocus={(event) => event.currentTarget.select()} onBlur={() => setPageInput(String(page))} />
        <span className="pdf-page-count">/ {pdf.numPages}</span>
        <button className="glass-control pdf-button" type="button" aria-label={t.pdfNext} title={t.pdfNext}
          disabled={page === pdf.numPages} onClick={() => goToPage(page + 1)}><Icon name="chevron" className="pdf-next-icon" /></button>
      </form>
      <div className="pdf-control-group" dir="ltr" role="group" aria-label={t.pdfZoom}>
        <button className="glass-control pdf-button" type="button" aria-label={t.zoomOut} title={t.zoomOut}
          disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}><Icon name="minus" /></button>
        <span className="pdf-zoom-level">{zoomLevels[zoom] * 100}%</span>
        <button className="glass-control pdf-button" type="button" aria-label={t.zoomIn} title={t.zoomIn}
          disabled={zoom === zoomLevels.length - 1} onClick={() => setZoom(zoom + 1)}><Icon name="plus" /></button>
        <button className="glass-control pdf-button pdf-fit-button" type="button" aria-label={t.pdfFitWidth} title={t.pdfFitWidth}
          aria-pressed={zoom === fit} onClick={() => setZoom(fit)}><Icon name="fitWidth" /></button>
      </div>
    </div>}
    <div className="pdf-scroll" ref={scroll} tabIndex={0} aria-label={t.pdfPages}>
      {pdf && !error ? <PdfPage key={page} pdf={pdf} number={page} width={width} zoom={zoomLevels[zoom]} copy={t} />
        : <p className="pdf-notice" dir="auto" role={error ? 'alert' : 'status'}>{error ? t[error] : t.filePreviewLoading}</p>}
    </div>
  </section>
}
