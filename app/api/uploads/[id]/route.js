import { authorized } from '../../../../lib/auth.js'
import { errorResponse, json, RequestError, sameOrigin } from '../../../../lib/http.js'
import { cancelUpload, writeUploadChunk } from '../../../../lib/upload-store.js'

export async function PUT(request, { params }) {
  try {
    sameOrigin(request)
    const account = authorized(request)
    if (request.headers.get('content-type')?.toLowerCase() !== 'application/octet-stream') {
      throw new RequestError('attachmentUnsupported', 415)
    }
    const { id } = await params
    return json({ received: await writeUploadChunk(account.id, id, request) })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE(request, { params }) {
  try {
    sameOrigin(request)
    const account = authorized(request)
    await cancelUpload(account.id, (await params).id)
    return json({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}
