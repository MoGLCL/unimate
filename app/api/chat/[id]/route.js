import { authorized } from '../../../../lib/auth.js'
import { chooseAnswer, getChat, removeChat } from '../../../../lib/conversations.js'
import { charge } from '../../../../lib/db.js'
import { errorResponse, json, readJson, RequestError, sameOrigin, validId } from '../../../../lib/http.js'

async function chatId(params) {
  const { id } = await params
  if (!validId(id)) throw new RequestError('chatNotFound', 404)
  return id
}

export async function GET(request, { params }) {
  try {
    const account = authorized(request)
    return json({ chat: getChat(account.id, await chatId(params)) })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(request, { params }) {
  try {
    sameOrigin(request)
    const account = authorized(request)
    await removeChat(account.id, await chatId(params))
    return json({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function PATCH(request, { params }) {
  try {
    sameOrigin(request)
    const account = authorized(request)
    const id = await chatId(params)
    const { turnId, index } = await readJson(request, 1024)
    if (!validId(turnId) || (index !== 0 && index !== 1)) throw new RequestError('invalidRequest', 400)
    charge(['answer-choice:' + account.id, 40, 60])
    return json(chooseAnswer(account.id, id, turnId, index))
  } catch (error) {
    return errorResponse(error)
  }
}
