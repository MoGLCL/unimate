import { isIP } from 'node:net'

export class RequestError extends Error {
  constructor(code, status) {
    super(code)
    this.status = status
  }
}

export function json(value, status = 200, headers) {
  return Response.json(value, {
    status,
    headers: { 'Cache-Control': 'private, no-store', ...headers },
  })
}

export function errorResponse(error) {
  if (error instanceof RequestError) return json({ error: error.message }, error.status)
  const diagnostic = process.env.NODE_ENV === 'development' && error instanceof Error
    ? error.stack
    : error?.code ?? error?.name
  console.error('UniMate request failed', diagnostic)
  return json({ error: 'serverError' }, 500)
}

export function configuredAppUrl() {
  const productionOrigin = process.env.NODE_ENV === 'production' ? process.env.UNIMATE_PRODUCTION_ORIGIN : undefined
  return URL.parse(process.env.APP_URL?.trim() || productionOrigin || 'http://localhost:3000')
}

export function appOrigin() {
  const url = configuredAppUrl()
  if (!url) throw new RequestError('appUrlInvalid', 503)
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.username || url.password || (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))) {
    throw new RequestError('appUrlInvalid', 503)
  }
  return url.origin
}

export function sameOrigin(request) {
  if (request.headers.get('origin') !== appOrigin()) throw new RequestError('origin', 403)
}

export function clientKey(request) {
  // Only enable this when an upstream proxy replaces X-Real-IP and prevents direct access.
  if (process.env.TRUST_PROXY === '1') {
    const address = request.headers.get('x-real-ip')?.trim()
    if (address && isIP(address)) return address
  }
  return 'shared'
}

export async function readBoundedBody(request, maximum, signal = request.signal) {
  if (!request.body || Number(request.headers.get('content-length')) > maximum) {
    throw new RequestError('invalidRequest', 413)
  }
  const buffer = new Uint8Array(maximum)
  const reader = request.body.getReader()
  const abort = () => void reader.cancel().catch(() => {})
  let length = 0
  try {
    signal.throwIfAborted()
    signal.addEventListener('abort', abort, { once: true })
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (length + value.length > maximum) {
        void reader.cancel().catch(() => {})
        throw new RequestError('invalidRequest', 413)
      }
      buffer.set(value, length)
      length += value.length
    }
    signal.throwIfAborted()
    return buffer.subarray(0, length)
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof RequestError) throw error
    throw new RequestError('invalidRequest', 400)
  } finally {
    signal.removeEventListener('abort', abort)
    reader.releaseLock()
  }
}

export function parseJsonObject(value) {
  try {
    const body = JSON.parse(value)
    if (!body || Array.isArray(body) || typeof body !== 'object') throw new TypeError()
    return body
  } catch {
    throw new RequestError('invalidRequest', 400)
  }
}

export async function readJson(request, maximum = 20_000) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError('invalidRequest', 415)
  }
  const body = await readBoundedBody(request, maximum)
  try {
    return parseJsonObject(new TextDecoder('utf-8', { fatal: true }).decode(body))
  } catch {
    throw new RequestError('invalidRequest', 400)
  }
}

export function validId(id) {
  return typeof id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)
}
