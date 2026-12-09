const stopWords = new Set(('انت إنت انا أنا كان كنت كنتي لسه ازاي ايه إيه فين ليه ده دي كده بتاع اللي الليلي معايا عايز عاوز احنا عندي ممكن من عن على في ده دي كان تكون فيه دلوقتي the and what when where who why can you could would with this that from about was were had have did remember chat please tell your our previous').split(' '))
const recall = /فاكر|فاكره|تفتكر|افتكر|فكرن[يي]|قبل كده|قبل كدا|محادثاتنا|الشات القديم|الشاتات القديمه|اخر مره|آخر مرة|remember|last time|previous (?:chat|conversation)|earlier (?:chat|conversation)/i

function normalize(value) {
  return value.toLowerCase().normalize('NFKC').replace(/[\u064b-\u065f\u0670\u0640]/gu, '')
    .replace(/[أإآٱ]/gu, 'ا').replace(/ى/gu, 'ي').replace(/ة/gu, 'ه')
}

const ignored = new Set([...stopWords].map(normalize))

function words(value) {
  return new Set((normalize(value).match(/[\p{L}\p{N}]{2,}/gu) ?? [])
    .filter((word) => !ignored.has(word)).slice(0, 24))
}

function clip(value, limit) {
  if (typeof value !== 'string') return ''
  const text = value.replace(/\s+/g, ' ').trim()
  return text.length > limit ? text.slice(0, limit - 1) + '…' : text
}

function matches(query, title, prompt, reply) {
  const titleWords = words(title)
  const promptWords = words(prompt)
  const replyWords = words(reply)
  return [...query].reduce((score, word) => score +
    (titleWords.has(word) ? 3 : 0) + (promptWords.has(word) ? 4 : 0) + (replyWords.has(word) ? 1 : 0), 0)
}

function completed(turns) {
  return turns.filter((turn) => turn.status === 'complete' && typeof turn.reply === 'string' && turn.reply.trim())
}

export function recallPastChats(chats, accountId, excludedIds, prompt) {
  const query = words(prompt)
  const wantsRecall = recall.test(prompt)
  if (!query.size && !wantsRecall) return []
  return chats.filter((chat) => chat.accountId === accountId && !excludedIds.has(chat.id))
    .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 80)
    .flatMap((chat) => completed(chat.turns).slice(-80).map((turn) => {
      const question = clip(turn.prompt, 360)
      const answer = clip(turn.reply, 460)
      return { title: clip(chat.title, 80), question, answer, time: turn.updatedAt,
        score: matches(query, chat.title, question, answer) }
    }))
    .filter((entry) => wantsRecall || entry.score >= 4)
    .sort((a, b) => b.score - a.score || b.time - a.time)
    .slice(0, 3).map(({ title, question, answer }) => ({ title, question, answer }))
}

export function compactionPlan(chat, manual = false) {
  const turns = completed(chat.turns)
  const covered = turns.findIndex((turn) => turn.id === chat.compact?.throughTurnId) + 1
  const remaining = turns.slice(covered)
  const size = remaining.reduce((sum, turn) => sum + (turn.prompt?.length ?? 0) + turn.reply.length +
    (turn.attachment?.text?.length ?? 0), 0)
  if (!manual && remaining.length < 22 && size < 28_000) return null
  const keep = manual ? 4 : size >= 28_000 ? 5 : 10
  const old = remaining.slice(0, Math.min(Math.max(0, remaining.length - keep), 22))
  if (!old.length) return null
  return { previous: covered ? chat.compact.text : '', checkpoint: covered ? chat.compact.throughTurnId : null,
    throughTurnId: old.at(-1).id, covered: covered + old.length,
    entries: old.map((turn) => ({ question: clip(turn.prompt, 500), answer: clip(turn.reply, 670),
      ...(turn.attachment?.text && { attachment: clip(turn.attachment.text, 180) }) })) }
}

export function extractiveContext(entries, previous = '', query = '') {
  const terms = words(query)
  const chosen = entries.map((entry, index) => ({ entry, index,
    score: matches(terms, '', entry.question ?? '', entry.answer ?? '') }))
    .sort((a, b) => b.score - a.score || b.index - a.index).slice(0, 7)
    .sort((a, b) => a.index - b.index)
    .map(({ entry }) => JSON.stringify({ question: clip(entry.question, 170), answer: clip(entry.answer, 220),
      ...(entry.attachment && { attachment: clip(entry.attachment, 80) }) }))
  return [clip(previous, 1150), ...chosen].filter(Boolean).join('\n').slice(0, 3000)
}

export function contextForChat(chat, prompt) {
  const turns = completed(chat.turns)
  const covered = turns.findIndex((turn) => turn.id === chat.compact?.throughTurnId) + 1
  const current = turns.slice(covered)
  let remaining = 22_000
  let start = current.length
  while (start > Math.max(0, current.length - 14)) {
    const next = current[start - 1]
    const size = (next.prompt?.length ?? 0) + next.reply.length + (next.attachment?.text?.length ?? 0)
    if (size > remaining) break
    remaining -= size
    start--
  }
  const older = current.slice(0, start).map(({ prompt: question, reply: answer }) => ({ question, answer }))
  const checkpoint = covered ? chat.compact.text : ''
  return {
    previous: current.slice(start).reverse().map(({ prompt: question, reply, reaction, attachment }) => ({
      prompt: question, reply, reaction, attachment,
    })),
    earlierInChat: older.length ? extractiveContext(older, checkpoint, prompt) : checkpoint,
  }
}
