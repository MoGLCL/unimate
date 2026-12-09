import { NextResponse } from 'next/server'
import { authorized, authCookie, cookieOptions, sessionToken } from '../../../lib/auth.js'
import { accountSettingsProof, changeAccountSettings, charge, sessionSeconds } from '../../../lib/db.js'
import { errorResponse, readJson, RequestError, sameOrigin } from '../../../lib/http.js'
import { canonicalGmail, validPassword, validUsername } from '../../../lib/identity.js'
import { checkPassword, hashPassword } from '../../../lib/passwords.js'
import { removePdfs } from '../../../lib/pdf-storage.js'
import { discardAccountUploads } from '../../../lib/upload-store.js'

export async function PATCH(request) {
  try {
    sameOrigin(request)
    const account = authorized(request)
    const raw = sessionToken(request.cookies)
    const body = await readJson(request, 4_096)
    const { action } = body
    if (!['username', 'email', 'password', 'delete'].includes(action)) throw new RequestError('invalidRequest', 400)
    if (action === 'delete' && body.confirm !== true) throw new RequestError('accountConfirmDelete', 400)

    charge(['account-settings:' + account.id, 12, 300])
    const proof = accountSettingsProof(raw)
    if (action !== 'username' && proof &&
        (!validPassword(body.currentPassword) || !await checkPassword(body.currentPassword, proof))) {
      throw new RequestError('accountPasswordIncorrect', 403)
    }
    if ((action === 'password' && !proof) || (action === 'email' && (!proof || account.googleManaged))) {
      throw new RequestError('accountGoogleManaged', 403)
    }

    let value
    if (action === 'username') {
      value = validUsername(body.username)
      if (!value) throw new RequestError('usernameInvalid', 400)
    } else if (action === 'email') {
      value = canonicalGmail(body.email)
      if (!value) throw new RequestError('gmailInvalid', 400)
    } else if (action === 'password') {
      if (!validPassword(body.password)) throw new RequestError('passwordInvalid', 400)
      value = await hashPassword(body.password)
    }

    const result = changeAccountSettings(raw, action, value, proof)
    if (result.deleted) await Promise.all([discardAccountUploads(result.accountId), removePdfs(result.removedPdfs)])
    const response = NextResponse.json(result.deleted ? { deleted: true } : { account: result.account }, {
      headers: { 'Cache-Control': 'private, no-store' },
    })
    if (result.session || result.deleted) {
      response.cookies.set(authCookie('session'), result.session ?? '', cookieOptions(result.deleted ? 0 : sessionSeconds))
    }
    if (result.deleted) response.cookies.set(authCookie('oauth'), '', cookieOptions(0))
    return response
  } catch (error) {
    return errorResponse(error)
  }
}
