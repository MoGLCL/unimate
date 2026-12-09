#!/bin/sh
set -eu

cd "$(dirname "$0")"
unimate_node="${UNIMATE_NODE_BIN:-/usr/bin/node}"
if [ -z "${UNIMATE_NODE_BIN:-}" ] && [ ! -x "$unimate_node" ]; then
  unimate_node="$(command -v node || true)"
fi
if [ -z "$unimate_node" ] || [ ! -x "$unimate_node" ]; then
  printf '%s\n' 'Set UNIMATE_NODE_BIN to the full path of your Node.js executable.' >&2
  exit 127
fi

"$unimate_node" --input-type=module - "${1:-}" <<'NODE'
import nextEnv from '@next/env'
import nextConfig from './next.config.mjs'
import { describeModelFailure } from './lib/model-messages.js'
import { selectedChatProvider } from './lib/chat-provider.js'
import { appOrigin } from './lib/http.js'

process.env.NODE_ENV ||= 'production'
nextEnv.loadEnvConfig(process.cwd(), false)
process.env.UNIMATE_PRODUCTION_ORIGIN = nextConfig.env.UNIMATE_PRODUCTION_ORIGIN
try {
  console.log('UniMate startup origin: ' + appOrigin())
} catch {
  console.error('UniMate startup origin: invalid APP_URL')
}
const provider = selectedChatProvider()
const configured = Boolean(provider?.configured())
console.log('UniMate AI provider: ' + (provider?.name ?? 'invalid MODEL_PROVIDER'))
console.log('UniMate AI key: ' + (configured ? 'loaded' : 'missing'))

if (process.argv[2] === '--check-chat') {
  if (!configured) {
    console.error(provider ? 'Set ' + provider.keyVariable + ' in the site environment or .env.production.local.'
      : 'Set MODEL_PROVIDER to openrouter, gemini, or kiosapi.')
    process.exitCode = 1
  } else {
    try {
      const stream = await provider.stream([], 'Reply only with OK.', AbortSignal.timeout(25_000), { profile: {} })
      let text = ''
      let completed = false
      for await (const event of stream) {
        if (event.type === 'response.output_text.delta') text += event.delta ?? ''
        if (event.type === 'response.completed' || event.type === 'response.incomplete') {
          completed = event.type === 'response.completed' || event.response?.incomplete_details?.reason === 'max_output_tokens'
          break
        }
        if (event.type === 'response.failed' || event.type === 'error') {
          throw event.response?.error ?? event.error ?? { code: event.code ?? 'upstream_stream_failed' }
        }
      }
      if (!completed || !text.trim()) throw { code: 'empty_reply' }
      console.log('UniMate ' + provider.name + ' check: reply received')
    } catch (error) {
      console.error('UniMate ' + provider.name + ' check failed: ' + JSON.stringify(describeModelFailure(error)))
      process.exitCode = 1
    }
  }
}
NODE

if [ "${1:-}" = '--check-chat' ]; then exit 0; fi
exec "$unimate_node" ./node_modules/next/dist/bin/next start --hostname "${IP:-${HOST:-0.0.0.0}}" --port "${PORT:-3000}"
