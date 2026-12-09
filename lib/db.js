import { createHash, randomBytes } from 'node:crypto'
import { RequestError } from './http.js'
import { readStore, transaction } from './json-store.js'
import { pdfIds } from './pdf-storage.js'

export const sessionSeconds = 60 * 60 * 24 * 14
export const challengeSeconds = 60 * 10
const opaqueToken = /^[A-Za-z0-9_-]{43}$/

export function token() {
  return randomBytes(32).toString('base64url')
}

function digest(value) {
  return createHash('sha256').update(value).digest('base64url')
}

function removeExpired(items, now) {
  for (const [key, item] of Object.entries(items)) {
    if (item.expires <= now) delete items[key]
  }
}

export function charge(...limits) {
  transaction(({ rateLimits }) => {
    const now = Date.now()
    removeExpired(rateLimits, now)
    for (const [key, limit, seconds] of limits) {
      const id = digest(key)
      const previous = rateLimits[id]
      if (previous?.count >= limit) throw new RequestError('rateLimit', 429)
      rateLimits[id] = previous
        ? { count: previous.count + 1, expires: previous.expires }
        : { count: 1, expires: now + seconds * 1_000 }
    }
  })
}

export function storeChallenge({ state, verifier, nonce, gmail, username, phone, locale }) {
  transaction(({ oauthChallenges }) => {
    const now = Date.now()
    removeExpired(oauthChallenges, now)
    oauthChallenges[digest(state)] = {
      verifier, nonce, gmail, username: username ?? null, phone: phone ?? null, locale,
      expires: now + challengeSeconds * 1_000,
    }
  })
}

export function consumeChallenge(state) {
  const key = digest(state)
  if (!(readStore().oauthChallenges[key]?.expires > Date.now())) return null
  return transaction(({ oauthChallenges }) => {
    const challenge = oauthChallenges[key]
    delete oauthChallenges[key]
    return challenge
  })
}

function insertSession(data, accountId, previous) {
  const raw = token()
  const now = Date.now()
  removeExpired(data.sessions, now)
  if (typeof previous === 'string' && opaqueToken.test(previous)) delete data.sessions[digest(previous)]
  data.sessions[digest(raw)] = { accountId, expires: now + sessionSeconds * 1_000 }
  return raw
}

function addAccount(data, fields) {
  const account = { id: data.nextAccountId++, revision: 0, googleSub: null, passwordHash: null, ...fields }
  data.accounts.push(account)
  return account
}

export function passwordAccount(gmail) {
  const account = readStore().accounts.find((record) => record.gmail === gmail)
  return account && { id: account.id, passwordHash: account.passwordHash }
}

export function createPasswordAccount({ gmail, username, phone, passwordHash, previous }) {
  return transaction((data) => {
    if (data.accounts.some((account) => account.gmail === gmail)) throw new RequestError('emailTaken', 409)
    const account = addAccount(data, { gmail, username, phone, passwordHash })
    return insertSession(data, account.id, previous)
  })
}

export function startSession(accountId, previous, passwordHash) {
  return transaction((data) => {
    const account = data.accounts.find(({ id }) => id === accountId)
    if (!account || (passwordHash !== undefined && account.passwordHash !== passwordHash)) throw new RequestError('badCredentials', 401)
    return insertSession(data, accountId, previous)
  })
}

export function establishSession({ sub, challenge, previous }) {
  return transaction((data) => {
    const { gmail, username, phone } = challenge
    let account = data.accounts.find((record) => record.googleSub === sub)
    if (!account) {
      if (data.accounts.some((record) => record.gmail === gmail)) throw new RequestError('accountConflict', 409)
      if (!username || !phone) throw new RequestError('needsProfile', 400)
      account = addAccount(data, { googleSub: sub, gmail, username, phone })
    }
    if (account.gmail !== gmail) throw new RequestError('accountConflict', 409)
    return insertSession(data, account.id, previous)
  })
}

function sessionAccount(data, raw) {
  if (typeof raw !== 'string' || !opaqueToken.test(raw)) return null
  const session = data.sessions[digest(raw)]
  if (!session || session.expires <= Date.now()) return null
  const account = data.accounts.find((record) => record.id === session.accountId)
  return account ? { account, session } : null
}

function accountDetails(account) {
  return { username: account.username, email: account.gmail, hasPassword: Boolean(account.passwordHash), googleManaged: Boolean(account.googleSub) }
}

export function accountForSession(raw) {
  if (typeof raw !== 'string' || !opaqueToken.test(raw)) return null
  const found = sessionAccount(readStore(), raw)
  if (!found) return null
  const { account } = found
  return { id: account.id, revision: account.revision, profile: account.profile ?? {}, ...accountDetails(account) }
}

export function accountSettingsProof(raw) {
  const found = sessionAccount(readStore(), raw)
  if (!found) throw new RequestError('unauthorized', 401)
  return found.account.passwordHash ?? null
}

function removeAccountSessions(data, id) {
  for (const [key, session] of Object.entries(data.sessions)) {
    if (session.accountId === id) delete data.sessions[key]
  }
}

function removeAccountChallenges(data, gmail) {
  for (const [key, challenge] of Object.entries(data.oauthChallenges)) {
    if (challenge.gmail === gmail) delete data.oauthChallenges[key]
  }
}

export function changeAccountSettings(raw, action, value, expectedHash) {
  return transaction((data) => {
    const found = sessionAccount(data, raw)
    if (!found) throw new RequestError('unauthorized', 401)
    const { account, session } = found
    const hash = account.passwordHash ?? null
    if (action !== 'username' && hash !== expectedHash) throw new RequestError('accountReauthenticate', 403)
    if ((action === 'email' && account.googleSub) || (!hash && (action === 'email' || action === 'password'))) {
      throw new RequestError('accountGoogleManaged', 403)
    }
    if (action === 'delete') {
      if (!hash && session.expires - sessionSeconds * 1_000 < Date.now() - 600_000) {
        throw new RequestError('accountReauthenticate', 403)
      }
      const removedPdfs = pdfIds(data.chats.filter(({ accountId }) => accountId === account.id))
      data.accounts = data.accounts.filter(({ id }) => id !== account.id)
      data.chats = data.chats.filter(({ accountId }) => accountId !== account.id)
      removeAccountSessions(data, account.id)
      removeAccountChallenges(data, account.gmail)
      for (const label of ['send-minute:', 'send-day:', 'upload-account:', 'compact:', 'account-settings:']) {
        delete data.rateLimits[digest(label + account.id)]
      }
      delete data.rateLimits[digest('password-signin:' + account.gmail)]
      return { deleted: true, accountId: account.id, removedPdfs }
    }
    if (action === 'username') {
      account.username = value
      return { account: accountDetails(account) }
    }
    if (action === 'email') {
      if (data.accounts.some(({ id, gmail }) => id !== account.id && gmail === value)) throw new RequestError('emailTaken', 409)
      removeAccountChallenges(data, account.gmail)
      account.gmail = value
    } else if (action === 'password') {
      account.passwordHash = value
    } else {
      throw new RequestError('invalidRequest', 400)
    }
    removeAccountSessions(data, account.id)
    return { account: accountDetails(account), session: insertSession(data, account.id) }
  })
}

export function saveStudentProfile(id, profile) {
  return transaction((data) => {
    const account = data.accounts.find((student) => student.id === id)
    if (!account) throw new RequestError('unauthorized', 401)
    account.profile = profile
    return profile
  })
}

export function deleteSession(raw) {
  if (typeof raw !== 'string' || !opaqueToken.test(raw)) return
  const key = digest(raw)
  if (Object.hasOwn(readStore().sessions, key)) {
    transaction(({ sessions }) => { delete sessions[key] })
  }
}
