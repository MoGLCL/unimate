import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { isMarkdown, pdfName, readAttachmentText } from '../lib/attachment-formats.js'
import { CodeBlock, sourceLanguage } from './code-block.jsx'
import { FileExtensionIcon } from './file-attachment.jsx'
import { Icon } from './interface.jsx'
import RichAnswer from './rich-answer.jsx'

const PdfViewer = dynamic(() => import('./pdf-viewer.jsx'), {
  ssr: false,
  loading: () => <div className="pdf-viewer" aria-busy="true" />,
})

export default function FilePreviewDialog({ name, file, url, pdfUrl, copy: t, close }) {
  const dialog = useRef(null)
  const title = useId()
  const [preview, setPreview] = useState(null)
  const [source, setSource] = useState(false)
  const markdown = isMarkdown(name)
  const pdf = pdfName(name)
  const showPdf = Boolean(pdfUrl || (pdf && file))
  const language = markdown ? 'markdown' : sourceLanguage(name)

  useLayoutEffect(() => {
    if (!dialog.current.open) dialog.current.showModal()
  }, [])

  useEffect(() => {
    if (showPdf) return
    const controller = new AbortController()
    async function load() {
      try {
        let result
        if (file) result = await readAttachmentText(file)
        else {
          const response = await fetch(url, { cache: 'no-store', signal: controller.signal })
          if (!response.ok) throw new Error('Preview unavailable')
          result = await response.json()
        }
        if (typeof result.text !== 'string' || !result.text) throw new Error('No text')
        if (!controller.signal.aborted) setPreview(result)
      } catch {
        if (!controller.signal.aborted) setPreview({ error: true })
      }
    }
    void load()
    return () => controller.abort()
  }, [file, showPdf, url])

  return <dialog ref={dialog} className={'chat-dialog file-preview-dialog' + (showPdf ? ' pdf-preview-dialog' : '')}
    aria-labelledby={title} onClose={close}>
    <header className="file-preview-header">
      <FileExtensionIcon name={name} />
      <h2 id={title}><bdi>{name}</bdi></h2>
      <button type="button" className="glass-control round-button icon-button" onClick={() => dialog.current.close()}
        aria-label={t.close} title={t.close} autoFocus><Icon name="close" /></button>
    </header>
    {showPdf && <PdfViewer file={file} url={pdfUrl} copy={t} />}
    {!showPdf && !preview && <p className="file-preview-status" role="status">{t.filePreviewLoading}</p>}
    {preview?.error && <p className="file-preview-status" role="alert">{t.attachmentPreviewUnavailable}</p>}
    {preview && !preview.error && <>
      {markdown && <div className="file-preview-modes" role="group" aria-label={t.openFile}>
        <button type="button" className="glass-control" aria-pressed={!source} onClick={() => setSource(false)}>{t.renderedFile}</button>
        <button type="button" className="glass-control" aria-pressed={source} onClick={() => setSource(true)}>{t.sourceFile}</button>
      </div>}
      {pdf && <p className="file-preview-status">{t.pdfTextOnly}</p>}
      {preview.partial && <p className="file-preview-status">{t.filePreviewPartial}</p>}
      {language && (!markdown || source) ? <CodeBlock text={preview.text} language={language} copy={t} />
        : <div className="file-preview-content" tabIndex={0} aria-label={t.openFile}>
          {markdown ? <div className="formatted-answer file-markdown" dir="auto"><RichAnswer text={preview.text} copy={t} /></div>
            : <pre className="file-source" dir="auto">{preview.text}</pre>}
        </div>}
    </>}
  </dialog>
}
