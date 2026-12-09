import { createChatCompletionProvider } from './chat-completions.js'

export const kiosApi = createChatCompletionProvider({
  name: 'KiosAPI',
  baseURL: 'https://kiosapi.com/v1',
  model: 'glm-5.3-flash-free',
  keyVariable: 'KIOS_API_KEY',
  readKey: () => process.env.KIOS_API_KEY?.trim() || process.env.NEW_API_KEY?.trim(),
})
