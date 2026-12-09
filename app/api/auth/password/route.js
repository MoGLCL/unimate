import { NextResponse } from 'next/server'
import { authCookie, cookieOptions, sessionToken } from '../../../../lib/auth.js'
import { charge, createPasswordAccount, passwordAccount, sessionSeconds, startSession } from '../../../../lib/db.js'
import { clientKey, errorResponse, readJson, RequestError, sameOrigin } from '../../../../lib/http.js'
import { canonicalGmail, profileFields, validPassword } from '../../../../lib/identity.js'
import { checkPassword, hashPassword } from '../../../../lib/passwords.js'

export async function POST(request) {
  try {
    sameOrigin(request)
    const body = await readJson(request, 6_144)
    const { mode, password } = body
    if (mode !== 'signup' && mode !== 'signin') throw new RequestError('invalidRequest', 400)
    const gmail = canonicalGmail(body.email)
    if (!gmail) throw new RequestError('gmailInvalid', 400)
    if (!validPassword(password)) {
      throw new RequestError(mode === 'signup' ? 'passwordInvalid' : 'badCredentials', mode === 'signup' ? 400 : 401)
    }

    const browser = clientKey(request)
    const browserLimit = ['password:' + browser, 60, 60]
    const previous = sessionToken(request.cookies)
    let session
    if (mode === 'signup') {
      const profile = profileFields(body)
      if (!profile.username) throw new RequestError('usernameInvalid', 400)
      if (!profile.phone) throw new RequestError('phoneInvalid', 400)
      charge(browserLimit, ['password-signup:' + browser, 20, 600])
      if (passwordAccount(gmail)) throw new RequestError('emailTaken', 409)
      const passwordHash = await hashPassword(password)
      session = createPasswordAccount({ gmail, ...profile, passwordHash, previous })
    } else {
      charge(browserLimit, ['password-signin:' + gmail, 10, 300])
      const account = passwordAccount(gmail)
      if (!await checkPassword(password, account?.passwordHash)) throw new RequestError('badCredentials', 401)
      session = startSession(account.id, previous, account.passwordHash)
    }

    const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'private, no-store' } })
    response.cookies.set(authCookie('session'), session, cookieOptions(sessionSeconds))
    return response
  } catch (error) {
    return errorResponse(error)
  }
}
