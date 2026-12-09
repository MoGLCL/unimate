import { authorized } from '../../../../../lib/auth.js'
import { compactConversation } from '../../../../../lib/conversations.js'
import { charge } from '../../../../../lib/db.js'
import { errorResponse, json, RequestError, sameOrigin, validId } from '../../../../../lib/http.js'
import { configuredChatProvider } from '../../../../../lib/chat-provider.js'

export async function POST(request, { params }) {
  try {
    sameOrigin(request)
    const account = authorized(request)
    const { id } = await params
    if (!validId(id)) throw new RequestError('chatNotFound', 404)
    charge(['compact:' + account.id, 4, 60], ['compact-site', 20, 60])
    const result = await compactConversation(account.id, id, async (plan) => configuredChatProvider().summarize(plan), true)
    if (!result) throw new RequestError('nothingToCompact', 409)
    return json({ compact: result })
  } catch (error) {
    return errorResponse(error)
  }
}
