import { NextResponse } from 'next/server'
import { authCookie, cookieOptions, googleAuthorization, oauthClient } from '../../../../../lib/auth.js'
import { challengeSeconds, charge, storeChallenge, token } from '../../../../../lib/db.js'
import { clientKey, errorResponse, readJson, RequestError, sameOrigin } from '../../../../../lib/http.js'
import { canonicalGmail, profileFields } from '../../../../../lib/identity.js'

export async function POST(request) {
  try {
    sameOrigin(request)
    charge(['oauth:' + clientKey(request), 60, 300])
    const body = await readJson(request, 4_096)
    if (body.mode !== 'signup' && body.mode !== 'signin') throw new RequestError('invalidRequest', 400)
    const gmail = canonicalGmail(body.email)
    if (!gmail) throw new RequestError('gmailInvalid', 400)
    const profile = body.mode === 'signup' ? profileFields(body) : {}
    if (body.mode === 'signup' && !profile.username) throw new RequestError('usernameInvalid', 400)
    if (body.mode === 'signup' && !profile.phone) throw new RequestError('phoneInvalid', 400)
    const client = oauthClient()
    const state = token()
    const verifier = token()
    const nonce = token()
    const url = googleAuthorization(client, gmail, state, nonce, verifier)
    storeChallenge({ state, verifier, nonce, gmail, ...profile, locale: body.locale === 'ar' ? 'ar' : 'en' })
    const response = NextResponse.json({ url }, { headers: { 'Cache-Control': 'private, no-store' } })
    response.cookies.set(authCookie('oauth'), state, cookieOptions(challengeSeconds))
    return response
  } catch (error) {
    return errorResponse(error)
  }
}
