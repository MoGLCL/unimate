import { NextResponse } from 'next/server'
import { authCookie, cookieOptions, sessionToken } from '../../../../lib/auth.js'
import { deleteSession } from '../../../../lib/db.js'
import { errorResponse, sameOrigin } from '../../../../lib/http.js'

export async function POST(request) {
  try {
    sameOrigin(request)
    deleteSession(sessionToken(request.cookies))
    const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'private, no-store' } })
    response.cookies.set(authCookie('session'), '', cookieOptions(0))
    response.cookies.set(authCookie('oauth'), '', cookieOptions(0))
    return response
  } catch (error) {
    return errorResponse(error)
  }
}
