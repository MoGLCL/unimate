import { inlineUploadMaximum } from './attachment-formats.js'
import { parseJsonObject, readBoundedBody, readJson, RequestError } from './http.js'

export async function readChatInput(request) {
  const type = request.headers.get('content-type')
  if (!type?.toLowerCase().startsWith('multipart/form-data;')) {
    return { body: await readJson(request, 32_000) }
  }
  const bytes = await readBoundedBody(request, inlineUploadMaximum + 48_000)
  const form = await new Response(bytes, { headers: { 'Content-Type': type } }).formData().catch(() => null)
  const payload = form?.get('payload')
  const file = form?.get('attachment')
  if (!form || form.getAll('attachment').length !== 1 || form.getAll('payload').length !== 1 ||
      typeof payload !== 'string' || payload.length > 32_000 || !(file instanceof File)) {
    throw new RequestError('invalidRequest', 400)
  }
  return { body: parseJsonObject(payload), file }
}
