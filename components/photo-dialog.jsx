import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from './interface.jsx'
import { uploadMaximum } from '../lib/attachment-formats.js'

export function usePhotoSource(file) {
  const [local, setLocal] = useState(null)
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setLocal({ file, url })
    return () => URL.revokeObjectURL(url)
  }, [file])
  return local?.file === file ? local?.url : null
}

function mark(ctx, stroke, from, to) {
  ctx.strokeStyle = stroke.color
  ctx.fillStyle = stroke.color
  ctx.lineWidth = stroke.width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  if (!from) {
    ctx.arc(to.x, to.y, stroke.width / 2, 0, 2 * Math.PI)
    ctx.fill()
  } else {
    ctx.moveTo(from.x, from.y)
    ctx.lineTo(to.x, to.y)
    ctx.stroke()
  }
}

function region(start, end) {
  return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
    width: Math.abs(start.x - end.x), height: Math.abs(start.y - end.y) }
}

function canvasBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

export default function PhotoDialog({ file, source, editing = false, copy: t, close, save }) {
  const local = usePhotoSource(file)
  const src = file ? local : source
  const dialog = useRef(null)
  const canvas = useRef(null)
  const gesture = useRef(null)
  const [image, setImage] = useState(null)
  const [error, setError] = useState(null)
  const [mode, setMode] = useState('draw')
  const [zoom, setZoom] = useState(1)
  const [color, setColor] = useState('#ff4661')
  const [edits, setEdits] = useState([])
  const [selection, setSelection] = useState(null)
  const [saving, setSaving] = useState(false)
  const crop = edits.findLast((edit) => edit.kind === 'crop')?.box
  const box = selection ?? crop
  const title = editing ? t.editPhoto : t.viewPhoto

  useLayoutEffect(() => {
    if (!dialog.current.open) dialog.current.showModal()
  }, [])

  useEffect(() => {
    if (!src) return
    const bitmap = new Image()
    bitmap.onload = () => {
      const ratio = Math.min(1, 2200 / Math.max(bitmap.naturalWidth, bitmap.naturalHeight))
      setImage({ bitmap, width: Math.max(1, Math.round(bitmap.naturalWidth * ratio)),
        height: Math.max(1, Math.round(bitmap.naturalHeight * ratio)) })
    }
    bitmap.onerror = () => setError('photoOpenFailed')
    bitmap.src = src
    return () => { bitmap.onload = null; bitmap.onerror = null }
  }, [src])

  useLayoutEffect(() => {
    if (!editing || !image || !canvas.current) return
    const ctx = canvas.current.getContext('2d')
    ctx.clearRect(0, 0, image.width, image.height)
    ctx.drawImage(image.bitmap, 0, 0, image.width, image.height)
    for (const edit of edits) {
      if (edit.kind === 'draw') edit.points.forEach((point, index) => mark(ctx, edit, edit.points[index - 1], point))
    }
  }, [editing, image, edits])

  function point(event) {
    const bounds = event.currentTarget.getBoundingClientRect()
    return {
      x: Math.round(Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)) * image.width),
      y: Math.round(Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height)) * image.height),
    }
  }

  function start(event) {
    if (mode === 'move' || saving || gesture.current || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const first = point(event)
    gesture.current = { kind: mode, pointer: event.pointerId, points: [first], color,
      width: Math.max(2, Math.min(image.width, image.height) * .012) }
    if (mode === 'draw') mark(canvas.current.getContext('2d'), gesture.current, null, first)
    else setSelection(region(first, first))
  }

  function move(event) {
    const current = gesture.current
    if (current?.pointer !== event.pointerId) return
    const next = point(event)
    const last = current.points.at(-1)
    if (last.x === next.x && last.y === next.y) return
    if (current.kind === 'draw') {
      current.points.push(next)
      mark(canvas.current.getContext('2d'), current, last, next)
    } else {
      setSelection(region(current.points[0], next))
    }
  }

  function finish(event, cancelled = false) {
    const current = gesture.current
    if (current?.pointer !== event.pointerId) return
    if (!cancelled) move(event)
    gesture.current = null
    setSelection(null)
    if (cancelled) {
      if (current.kind === 'draw') setEdits((items) => [...items])
      return
    }
    if (current.kind === 'draw') setEdits((items) => [...items, current])
    else {
      const selected = region(current.points[0], point(event))
      if (selected.width > 4 && selected.height > 4) setEdits((items) => [...items, { kind: 'crop', box: selected }])
    }
  }

  async function apply() {
    if (saving || !image || gesture.current) return
    if (!edits.length) {
      save(file)
      dialog.current.close()
      return
    }
    setSaving(true)
    setError(null)
    try {
      const { x, y, width, height } = crop ?? { x: 0, y: 0, width: image.width, height: image.height }
      const output = document.createElement('canvas')
      output.width = width
      output.height = height
      const ctx = output.getContext('2d')
      ctx.drawImage(canvas.current, x, y, width, height, 0, 0, width, height)
      let blob = await canvasBlob(output, 'image/webp', .91)
      if (blob && blob.size > uploadMaximum) {
        ctx.globalCompositeOperation = 'destination-over'
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, width, height)
        blob = await canvasBlob(output, 'image/jpeg', .86)
      }
      if (!blob?.size || blob.size > uploadMaximum) throw new Error('Could not export edit')
      const suffix = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/jpeg' ? 'jpg' : 'png'
      save(new File([blob], 'image.' + suffix, { type: blob.type }))
      dialog.current.close()
    } catch {
      setError('photoSaveFailed')
    } finally {
      setSaving(false)
    }
  }

  function tool(icon, label, onClick, options = {}) {
    return <button type="button" className="photo-tool" aria-label={label} title={label} onClick={onClick} {...options}>
      <Icon name={icon} />
    </button>
  }

  return <dialog ref={dialog} className="photo-dialog" aria-label={title} onClose={close}
    onCancel={(event) => { if (saving) event.preventDefault() }}
    onClick={(event) => { if (event.target === event.currentTarget && !saving) dialog.current.close() }}>
    <div className="photo-dialog-inner">
      <header className="photo-dialog-header">
        <h2>{title}</h2>
        {tool('close', t.close, () => dialog.current.close(), { disabled: saving, autoFocus: true })}
      </header>
      {image && <div className="photo-viewport" dir="ltr" tabIndex={0} aria-label={t.photo}>
        <div className="photo-stage" style={{ '--photo-width': image.width + 'px',
          '--photo-ratio': image.width / image.height, '--photo-zoom': zoom }}>
          {editing ? <>
            <canvas ref={canvas} width={image.width} height={image.height} data-mode={mode} aria-label={t.photo}
              onPointerDown={start} onPointerMove={move} onPointerUp={(event) => finish(event)}
              onPointerCancel={(event) => finish(event, true)} onLostPointerCapture={(event) => finish(event, true)} />
            {box && <span className="photo-crop-box" aria-hidden="true" style={{
              left: box.x / image.width * 100 + '%', top: box.y / image.height * 100 + '%',
              width: box.width / image.width * 100 + '%', height: box.height / image.height * 100 + '%',
            }} />}
          </> : <img src={src} alt={t.photo} draggable={false} />}
        </div>
      </div>}
      {!image && !error && <p className="photo-note" role="status">{t.photoLoading}</p>}
      {error && <p className="photo-note" role="alert">{t[error]}</p>}
      {image && <footer className="photo-dialog-footer">
        <div className="photo-toolbar liquid-menu">
          {editing && <>
            {tool('writing', t.drawPhoto, () => setMode('draw'), { 'aria-pressed': mode === 'draw', disabled: saving })}
            {tool('crop', t.cropPhoto, () => setMode('crop'), { 'aria-pressed': mode === 'crop', disabled: saving })}
            {tool('undo', t.undoPhoto, () => setEdits((items) => items.slice(0, -1)), { disabled: !edits.length || saving })}
            <span className="photo-colors" role="group" aria-label={t.penColor}>
              {['#ff4661', '#26c6f8', '#ffd33d'].map((ink, index) => <button key={ink} type="button" aria-pressed={color === ink}
                aria-label={t.inkColors[index]} title={t.inkColors[index]} style={{ '--pen-ink': ink }} disabled={saving}
                onClick={() => { setColor(ink); setMode('draw') }} />)}
            </span>
          </>}
          <span className="photo-zoom" role="group" aria-label={t.photoZoom}>
            {tool('minus', t.zoomOut, () => setZoom((value) => Math.max(1, value - .5)), { disabled: zoom === 1 })}
            <button className="photo-tool zoom-level" type="button" aria-label={t.resetZoom} title={t.resetZoom}
              onClick={() => setZoom(1)} dir="ltr">{Math.round(zoom * 100)}%</button>
            {tool('plus', t.zoomIn, () => {
              setZoom((value) => Math.min(3, value + .5))
              if (editing) setMode('move')
            }, { disabled: zoom === 3 })}
          </span>
        </div>
        {editing && <>
          <p className="photo-note">{mode === 'crop' ? t.cropHint : mode === 'draw' ? t.drawHint : t.zoomHint}</p>
          <button className="glass-control photo-apply" type="button" disabled={saving} onClick={apply}>
            <Icon name="check" />{saving ? t.photoSaving : t.applyPhoto}
          </button>
        </>}
      </footer>}
    </div>
  </dialog>
}
