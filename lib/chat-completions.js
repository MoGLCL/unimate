import OpenAI from 'openai'
import { RequestError } from './http.js'
import { modelMessages, summaryMessages } from './model-messages.js'

const maxTokens = { quick: 2_048, deep: 4_096, extended: 8_192 }

export function createChatCompletionProvider({ name, baseURL, model, readKey, keyVariable, minimumContextTokens = 0 }) {
  let client

  function completions() {
    const apiKey = readKey()
    if (!apiKey) throw new RequestError('modelUnavailable', 503)
    if (client?.apiKey !== apiKey) {
      client = new OpenAI({ baseURL, apiKey, maxRetries: 0, timeout: 55_000 })
    }
    return client.chat.completions
  }

  return {
    name,
    keyVariable,
    configured: () => Boolean(readKey()),

    async stream(previous, prompt, signal, context) {
      const mode = context?.thinkingMode ?? 'quick'
      const richContext = previous.length || context?.earlierInChat || context?.pastChats?.length ||
        context?.university?.directory || context?.attachment
      const maxOutput = richContext ? Math.max(maxTokens[mode], minimumContextTokens) : maxTokens[mode]
      const messages = completionMessages(previous, prompt, context)
      const open = (limit) => completions().create({
        model,
        messages,
        temperature: 0.7,
        max_tokens: limit,
        stream: true,
      }, { signal, ...(mode === 'extended' && { timeout: 90_000 }) })
      const stream = await open(maxOutput)
      return completionEvents(stream, minimumContextTokens > 0 && maxOutput < maxTokens.extended
        ? () => open(maxTokens.extended) : undefined)
    },

    async summarize(plan) {
      const response = await completions().create({
        model,
        messages: summaryMessages(plan),
        temperature: 0.2,
        max_tokens: 1_600,
      }, { signal: AbortSignal.timeout(17_000), timeout: 16_000 })
      return response.choices?.[0]?.message?.content || ''
    },
  }
}

function completionMessages(previous, prompt, context) {
  return modelMessages(previous, prompt, context).map((message) => Array.isArray(message.content)
    ? { ...message, content: message.content.map((part) => part.type === 'input_text'
      ? { type: 'text', text: part.text }
      : { type: 'image_url', image_url: { url: part.image_url } }) }
    : message)
}

async function* completionEvents(stream, retry) {
  let hasText = false
  for await (const event of stream) {
    if (event.error) {
      yield { type: 'error', error: event.error }
      return
    }
    const choice = event.choices?.[0]
    const delta = choice?.delta?.content
    if (typeof delta === 'string' && delta) {
      hasText ||= Boolean(delta.trim())
      yield { type: 'response.output_text.delta', delta }
    }
    if (choice?.finish_reason === 'stop') {
      if (!hasText && retry) break
      yield { type: 'response.completed' }
      return
    }
    if (choice?.finish_reason === 'length') {
      if (!hasText && retry) break
      yield { type: 'response.incomplete', response: { incomplete_details: { reason: 'max_output_tokens' } } }
      return
    }
    if (choice?.finish_reason) {
      yield { type: 'response.failed', response: { error: { code: 'provider_finish_' + choice.finish_reason } } }
      return
    }
  }
  if (!hasText && retry) yield* completionEvents(await retry())
}

