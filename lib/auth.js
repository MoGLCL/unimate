import { createHash, timingSafeEqual } from 'node:crypto'
import { OAuth2Client } from 'google-auth-library'
import { accountForSession } from './db.js'
import { appOrigin, RequestError } from './http.js'
import { canonicalGmail } from './identity.js'

const opaqueToken = /^[A-Za-z0-9_-]{43}$/

export function authCookie(name) {
  return appOrigin().startsWith('https:') ? '__Host-unimate-' + name : 'unimate-' + name
}

export function cookieOptions(maxAge) {
  return {
    httpOnly: true,
    secure: appOrigin().startsWith('https:'),
    sameSite: 'lax',
    path: '/',
    maxAge,
  }
}

export function sessionToken(cookies) {
  return cookies.get(authCookie('session'))?.value
}

export function authorized(request) {
  const account = accountForSession(sessionToken(request.cookies))
  if (!account) throw new RequestError('unauthorized', 401)
  return account
}

export function equalOpaque(left, right) {
  return typeof left === 'string' && typeof right === 'string' &&
    opaqueToken.test(left) && opaqueToken.test(right) && timingSafeEqual(Buffer.from(left), Buffer.from(right))
}

let oauth

export function googleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim())
}

export function oauthClient() {
  if (oauth) return oauth
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()
  if (!clientId || !clientSecret) throw new RequestError('oauthUnavailable', 503)
  const redirectUri = new URL('/api/auth/google/callback', appOrigin()).href
  oauth = new OAuth2Client({
    clientId,
    clientSecret,
    redirectUri,
    transporterOptions: { fetchImplementation: (...args) => fetch(...args), timeout: 8_000 },
  })
  return oauth
}

export function googleAuthorization(client, gmail, state, nonce, verifier) {
  const url = new URL(client.generateAuthUrl({
    response_type: 'code',
    scope: ['openid', 'email'],
    state,
    login_hint: gmail,
    prompt: 'select_account',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }))
  url.searchParams.set('nonce', nonce)
  return url.href
}

export async function verifyGoogleAccount(client, code, challenge) {
  const { tokens } = await client.getToken({ code, codeVerifier: challenge.verifier })
  if (!tokens.id_token) throw new RequestError('oauthFailed', 400)
  const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: process.env.GOOGLE_CLIENT_ID.trim() })
  const payload = ticket.getPayload()
  if (payload?.email_verified !== true || !payload.sub || !equalOpaque(payload.nonce, challenge.nonce)) {
    throw new RequestError('oauthFailed', 400)
  }
  if (canonicalGmail(payload.email) !== challenge.gmail) throw new RequestError('wrongGmail', 400)
  return payload.sub
}
