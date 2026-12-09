import { authorized } from '../../../../../../lib/auth.js'
import { getChatPdfId } from '../../../../../../lib/conversations.js'
import { errorResponse, RequestError, validId } from '../../../../../../lib/http.js'
import { pdfResponse } from '../../../../../../lib/pdf-storage.js'

export async function GET(request, { params }) {
  try {
    const account = authorized(request)
    const { id, turnId } = await params
    if (!validId(id) || !validId(turnId)) throw new RequestError('chatNotFound', 404)
    return await pdfResponse(getChatPdfId(account.id, id, turnId), request)
  } catch (error) {
    return errorResponse(error)
  }
}

export const HEAD = GET
