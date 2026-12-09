import { createChatCompletionProvider } from './chat-completions.js'
import { RequestError } from './http.js'
import { kiosApi } from './kiosapi.js'

const openRouter = createChatCompletionProvider({
  name: 'OpenRouter',
  baseURL: 'https://openrouter.ai/api/v1',
  model: 'meta/muse-ember-1.1:free',
  keyVariable: 'OPENROUTER_API_KEY',
  readKey: () => process.env.OPENROUTER_API_KEY?.trim(),
  minimumContextTokens: 6_144,
})

const gemini = createChatCompletionProvider({
  name: 'Gemini',
  baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai',
  model: 'gemini-3.5-flash-lite',
  keyVariable: 'GEMINI_API_KEY',
  readKey: () => process.env.GEMINI_API_KEY?.trim(),
})

const providers = { openrouter: openRouter, gemini, kiosapi: kiosApi }

export function selectedChatProvider() {
  const name = process.env.MODEL_PROVIDER?.trim().toLowerCase() || 'openrouter'
  return Object.hasOwn(providers, name) ? providers[name] : null
}

export function configuredChatProvider() {
  const provider = selectedChatProvider()
  if (!provider?.configured()) throw new RequestError('modelUnavailable', 503)
  return provider
}
