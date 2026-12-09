import { authorized } from '../../../lib/auth.js'
import { charge } from '../../../lib/db.js'
import { errorResponse, json, readJson, sameOrigin } from '../../../lib/http.js'
import { startUpload } from '../../../lib/upload-store.js'

export async function POST(request) {
  try {
    sameOrigin(request)
    const account = authorized(request)
    const { name, size, type } = await readJson(request, 4_096)
    charge(['upload-account:' + account.id, 6, 60], ['upload-site', 20, 60])
    return json(await startUpload(account.id, name, size, type), 201)
  } catch (error) {
    return errorResponse(error)
  }
}
