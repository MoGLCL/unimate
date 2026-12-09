import { authorized } from '../../../../../../lib/auth.js'
import { getChatImage } from '../../../../../../lib/conversations.js'
import { errorResponse, RequestError, validId } from '../../../../../../lib/http.js'

export async function GET(request, { params }) {
  try {
    const account = authorized(request)
    const { id, turnId } = await params
    if (!validId(id) || !validId(turnId)) throw new RequestError('chatNotFound', 404)
    return new Response(getChatImage(account.id, id, turnId), {
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store' },
    })
  } catch (error) {
    return errorResponse(error)
  }
}
