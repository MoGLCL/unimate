import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { configuredAppUrl } from './lib/http.js'

export function proxy(request) {
  const nonce = randomBytes(16).toString('base64')
  const dev = process.env.NODE_ENV === 'development'
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'nonce-" + nonce + "'" + (dev ? " 'unsafe-eval'" : ''),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'" + (dev ? ' ws: wss:' : ''),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
  const headers = new Headers(request.headers)
  headers.set('x-nonce', nonce)
  headers.set('x-unimate-locale', request.nextUrl.searchParams.get('lang') === 'ar' ? 'ar' : 'en')
  headers.set('Content-Security-Policy', csp)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set('Content-Security-Policy', csp)
  response.headers.set('Cache-Control', 'private, no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('X-Frame-Options', 'DENY')
  response.headers.set('Permissions-Policy',
    request.nextUrl.pathname === '/chat' ? 'camera=(), microphone=(self), geolocation=()' : 'camera=(), microphone=(), geolocation=()')
  if (configuredAppUrl()?.protocol === 'https:') {
    response.headers.set('Strict-Transport-Security', 'max-age=31536000')
  }
  return response
}

export const config = {
  matcher: ['/', '/login', '/chat', '/api/:path*'],
}
