import { authorized } from '../../../../../lib/auth.js'
import { forkChat } from '../../../../../lib/conversations.js'
import { charge } from '../../../../../lib/db.js'
import { errorResponse, json, readJson, RequestError, sameOrigin, validId } from '../../../../../lib/http.js'

export async function POST(request, { params }) {
  try {
    sameOrigin(request)
    const account = authorized(request)
    const { id } = await params
    if (!validId(id)) throw new RequestError('chatNotFound', 404)
    const { turnId } = await readJson(request, 1024)
    if (turnId !== undefined && !validId(turnId)) throw new RequestError('invalidRequest', 400)
    charge(['fork:' + account.id, 8, 60], ['fork-site', 40, 60])
    return json(forkChat(account.id, id, turnId), 201)
  } catch (error) {
    return errorResponse(error)
  }
}
