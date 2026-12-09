import { authorized, sessionToken } from '../../../../lib/auth.js'
import { subscribeToChats } from '../../../../lib/conversations.js'
import { accountForSession } from '../../../../lib/db.js'
import { errorResponse } from '../../../../lib/http.js'

export function GET(request) {
  try {
    const account = authorized(request)
    const token = sessionToken(request.cookies)
    const encoder = new TextEncoder()
    let controller
    let heartbeat
    let expires
    let closed = false
    const unsubscribe = subscribeToChats(account.id, (change) => {
      if (!closed && controller) sendChange(change)
    })

    function send(message) {
      controller.enqueue(encoder.encode(message))
    }

    function sendChange(change) {
      send('id: ' + change.revision + '\ndata: ' + JSON.stringify(change) + '\n\n')
    }

    function cleanup(closeStream = true) {
      if (closed) return
      closed = true
      unsubscribe()
      clearInterval(heartbeat)
      clearTimeout(expires)
      request.signal.removeEventListener('abort', cleanup)
      if (closeStream) controller?.close()
    }

    const stream = new ReadableStream({
      start(destination) {
        controller = destination
        if (request.signal.aborted) return cleanup()
        request.signal.addEventListener('abort', cleanup, { once: true })
        send('retry: 3500\n\n')
        sendChange({ revision: account.revision })
        heartbeat = setInterval(() => {
          if (!accountForSession(token)) {
            send('event: unauthorized\ndata: expired\n\n')
            cleanup()
          } else {
            send(': heartbeat\n\n')
          }
        }, 20_000)
        expires = setTimeout(cleanup, 180_000)
      },
      cancel() {
        cleanup(false)
      },
    })

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'private, no-store, no-transform',
        'X-Accel-Buffering': 'no',
      },
    })
  } catch (error) {
    return errorResponse(error)
  }
}
