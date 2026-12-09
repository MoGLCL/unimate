import { authorized } from '../../../lib/auth.js'
import { saveStudentProfile } from '../../../lib/db.js'
import { errorResponse, json, readJson, RequestError, sameOrigin } from '../../../lib/http.js'
import { normalizeProfile } from '../../../lib/student-profile.js'

export async function PUT(request) {
  try {
    sameOrigin(request)
    const account = authorized(request)
    const profile = normalizeProfile(await readJson(request, 12_000))
    if (!profile) throw new RequestError('invalidProfile', 400)
    return json({ profile: saveStudentProfile(account.id, profile) })
  } catch (error) {
    return errorResponse(error)
  }
}
