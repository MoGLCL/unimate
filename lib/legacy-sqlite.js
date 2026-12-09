import { DatabaseSync } from 'node:sqlite'

export function readLegacySqlite(file, data) {
  const sqlite = new DatabaseSync(file, { readOnly: true })
  try {
    sqlite.exec('BEGIN')
    const tables = new Set(sqlite.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map((row) => row.name))
    const rows = (table) => tables.has(table) ? sqlite.prepare('SELECT * FROM ' + table).all() : []
    if (!tables.has('accounts') && tables.size) throw new Error('Expected a UniMate SQLite database')

    for (const account of rows('accounts')) {
      data.accounts.push({
        id: account.id, googleSub: account.google_sub ?? null, gmail: account.gmail,
        username: account.username, phone: account.phone, revision: account.revision, passwordHash: account.password_hash ?? null,
      })
      data.nextAccountId = Math.max(data.nextAccountId, account.id + 1)
    }
    const now = Date.now()
    for (const session of rows('sessions')) {
      if (session.expires > now) data.sessions[session.token] = { accountId: session.account_id, expires: session.expires }
    }
    for (const { state, ...challenge } of rows('oauth_challenges')) {
      if (challenge.expires > now) data.oauthChallenges[state] = { ...challenge }
    }
    for (const { key, count, expires } of rows('rate_limits')) {
      if (expires > now) data.rateLimits[key] = { count, expires }
    }
    const chatsById = new Map()
    const chats = tables.has('chats') ? sqlite.prepare('SELECT * FROM chats ORDER BY rowid').all() : []
    for (const chat of chats) {
      const imported = { id: chat.id, accountId: chat.account_id, title: chat.title, updatedAt: chat.updated_at, turns: [] }
      data.chats.push(imported)
      chatsById.set(imported.id, imported)
    }
    const turns = tables.has('turns') ? sqlite.prepare('SELECT * FROM turns ORDER BY seq').iterate() : []
    for (const turn of turns) {
      const chat = chatsById.get(turn.chat_id)
      if (!chat) throw new Error('SQLite contains a message with no conversation')
      chat.turns.push({
        id: turn.id, prompt: turn.prompt, reply: turn.reply, status: turn.status, updatedAt: turn.updated_at,
        reaction: turn.reaction ?? 'smile',
      })
    }
    sqlite.exec('COMMIT')
    return data
  } finally {
    sqlite.close()
  }
}
