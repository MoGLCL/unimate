import OpenAI from 'openai'
import { RequestError } from './http.js'
import { modelMessages, summaryMessages } from './model-messages.js'

let client

export function pixRouter() {
  const apiKey = process.env.PIXROUTER_API_KEY?.trim()
  if (!apiKey) throw new RequestError('modelUnavailable', 503)
  if (client?.apiKey !== apiKey) {
    client = new OpenAI({ baseURL: 'https://pixrouter.com/v1', apiKey, maxRetries: 0, timeout: 55_000 })
  }
  return client
}

export async function summarizeChat(client, plan) {
  const response = await client.responses.create({
    model: 'google/gemma-4-31b-it:free',
    input: summaryMessages(plan),
    store: false,
    reasoning: { effort: 'low' },
    max_output_tokens: 1_600,
  }, { signal: AbortSignal.timeout(17_000), timeout: 16_000 })
  return response.output_text || response.output?.flatMap((item) => item.content ?? [])
    .filter((part) => part.type === 'output_text').map((part) => part.text).join('\n') || ''
}

export function streamResponse(client, previous, prompt, signal, context) {
  const mode = context?.thinkingMode ?? 'quick'
  const maxTokens = { quick: 2_048, deep: 4_096, extended: 8_192 }
  return client.responses.create({
    model: 'google/gemma-4-31b-it:free',
    input: modelMessages(previous, prompt, context),
    stream: true,
    store: false,
    max_output_tokens: maxTokens[mode],
    reasoning: { effort: mode === 'quick' ? 'low' : 'high' },
  }, { signal, ...(mode === 'extended' && { timeout: 90_000 }) })
}
