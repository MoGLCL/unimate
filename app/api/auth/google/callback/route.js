import { NextResponse } from 'next/server'
import { authCookie, cookieOptions, equalOpaque, oauthClient, sessionToken, verifyGoogleAccount } from '../../../../../lib/auth.js'
import { consumeChallenge, establishSession, sessionSeconds } from '../../../../../lib/db.js'
import { appOrigin, RequestError } from '../../../../../lib/http.js'

function redirect(path, locale, error, token) {
  const url = new URL(path, appOrigin())
  if (locale === 'ar') url.searchParams.set('lang', 'ar')
  if (error) {
    url.searchParams.set('error', error)
    if (error === 'needsProfile') url.searchParams.set('mode', 'signup')
  }
  const response = NextResponse.redirect(url, 303)
  response.headers.set('Cache-Control', 'private, no-store')
  response.cookies.set(authCookie('oauth'), '', cookieOptions(0))
  if (token) response.cookies.set(authCookie('session'), token, cookieOptions(sessionSeconds))
  return response
}

export async function GET(request) {
  const state = request.nextUrl.searchParams.get('state')
  const browserState = request.cookies.get(authCookie('oauth'))?.value
  if (!equalOpaque(state, browserState)) {
    const response = NextResponse.redirect(new URL('/login?error=oauthFailed', appOrigin()), 303)
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  }
  const challenge = consumeChallenge(state)
  const code = request.nextUrl.searchParams.get('code')
  if (!challenge || !code || code.length > 2_048 || request.nextUrl.searchParams.has('error')) {
    return redirect('/login', challenge?.locale, 'oauthFailed')
  }
  try {
    const sub = await verifyGoogleAccount(oauthClient(), code, challenge)
    const token = establishSession({ sub, challenge, previous: sessionToken(request.cookies) })
    return redirect('/chat', challenge.locale, null, token)
  } catch (error) {
    return redirect('/login', challenge.locale, error instanceof RequestError ? error.message : 'oauthFailed')
  }
}
