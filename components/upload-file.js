function failure(code, status) {
  const error = new Error(code)
  error.status = status
  return error
}

function uploadChunk(path, chunk, offset, signal, update) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    const abort = () => request.abort()
    if (signal.aborted) {
      reject(signal.reason)
      return
    }
    request.open('PUT', path)
    request.responseType = 'json'
    request.timeout = 120_000
    request.setRequestHeader('Content-Type', 'application/octet-stream')
    request.setRequestHeader('X-Upload-Offset', String(offset))
    request.upload.onprogress = (event) => update(event.loaded)
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve(request.response?.received)
      else reject(failure(request.response?.error ?? (request.status === 413 ? 'attachmentSize' : 'attachmentUploadFailed'), request.status))
    }
    request.onerror = request.ontimeout = () => reject(failure('attachmentUploadFailed', 0))
    request.onabort = () => reject(signal.reason ?? failure('attachmentUploadFailed', 0))
    request.onloadend = () => signal.removeEventListener('abort', abort)
    signal.addEventListener('abort', abort, { once: true })
    request.send(chunk)
  })
}

export function cancelAttachmentUpload(id) {
  if (id) void fetch('/api/uploads/' + encodeURIComponent(id), { method: 'DELETE', keepalive: true }).catch(() => {})
}

export async function transferAttachment(api, file, signal, progress) {
  const response = await api('/api/uploads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ name: file.name, size: file.size, type: file.type }),
  })
  const { id, chunkSize } = await response.json()
  if (typeof id !== 'string' || !Number.isSafeInteger(chunkSize) || chunkSize < 1) throw failure('attachmentUploadFailed', 0)
  const path = '/api/uploads/' + encodeURIComponent(id)
  try {
    let received = 0
    let percent = 0
    function report(loaded) {
      const next = Math.min(99, Math.floor(loaded / file.size * 100))
      if (next > percent) {
        percent = next
        progress(percent)
      }
    }
    while (received < file.size) {
      signal.throwIfAborted()
      const offset = received
      const chunk = file.slice(offset, offset + chunkSize)
      const send = () => uploadChunk(path, chunk, offset, signal, (loaded) => report(offset + loaded))
      try {
        received = await send()
      } catch (error) {
        if (signal.aborted || (error.status !== 0 && error.message !== 'attachmentBusy')) throw error
        await new Promise((resolve) => setTimeout(resolve, 450))
        received = await send()
      }
      if (received !== offset + chunk.size) throw failure('attachmentUploadFailed', 0)
      report(received)
    }
    progress(100)
    return id
  } catch (error) {
    cancelAttachmentUpload(id)
    throw error
  }
}
