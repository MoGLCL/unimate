import { authorized } from '../../../../../../lib/auth.js'
import { getChatAttachmentText } from '../../../../../../lib/conversations.js'
import { errorResponse, json, RequestError, validId } from '../../../../../../lib/http.js'

export async function GET(request, { params }) {
  try {
    const account = authorized(request)
    const { id, turnId } = await params
    if (!validId(id) || !validId(turnId)) throw new RequestError('chatNotFound', 404)
    return json(getChatAttachmentText(account.id, id, turnId))
  } catch (error) {
    return errorResponse(error)
  }
}
