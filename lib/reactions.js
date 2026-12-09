const tags = [
  { tag: '[[smile]]', reaction: 'smile' },
  { tag: '[[surprise]]', reaction: 'surprise' },
  { tag: '[[angry]]', reaction: 'angry' },
]

export function replyDecoder(emitReaction, emitText, emitCompare = () => {}) {
  let prefix = ''
  let ready = false
  const compare = '[[compare]]'

  function flush(final) {
    if (!prefix && final) return
    let start = prefix.trimStart()
    if (!final && prefix.length <= 48 && compare.startsWith(start)) return
    const hasCompare = start.startsWith(compare)
    if (hasCompare) start = start.slice(compare.length).trimStart()
    const match = tags.find(({ tag }) => start.startsWith(tag))
    const text = match ? start.slice(match.tag.length).trimStart() : hasCompare ? start : prefix
    if (!final && prefix.length <= 48) {
      if (match && !text) return
      if (!match && tags.some(({ tag }) => tag.startsWith(start))) return
    }
    ready = true
    if (hasCompare) emitCompare()
    emitReaction(match?.reaction ?? 'smile')
    if (text) emitText(text)
    prefix = ''
  }

  return {
    write(chunk) {
      if (ready) {
        emitText(chunk)
        return
      }
      prefix += chunk
      flush(false)
    },
    end() {
      if (!ready) flush(true)
    },
  }
}
