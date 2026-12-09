export const thinkingModes = ['quick', 'deep', 'extended']

export function storedThinkingMode(turn) {
  return turn?.thinkingMode === 'extended' ? 'extended' : turn?.deepThinking ? 'deep' : 'quick'
}
