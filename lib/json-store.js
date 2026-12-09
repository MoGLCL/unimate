import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { readLegacySqlite } from './legacy-sqlite.js'
import { RequestError } from './http.js'

const stores = globalThis[Symbol.for('unimate.json.stores')] ??= new Map()

function filePaths() {
  const configured = resolve(/* turbopackIgnore: true */ process.env.UNIMATE_DB_PATH?.trim() || '.data/unimate.json')
  const extension = extname(configured)
  const basename = extension ? configured.slice(0, -extension.length) : configured
  const useJson = extension.toLowerCase() === '.json'
  const file = useJson ? configured : basename + '.json'
  const publicRelative = relative(resolve('public'), file)
  if (!publicRelative || (!isAbsolute(publicRelative) && publicRelative !== '..' && !publicRelative.startsWith('..' + sep))) {
    throw new RequestError('dbPathInvalid', 503)
  }
  return { file, legacy: useJson ? basename + '.sqlite' : configured }
}

export function privateDataDirectory() {
  return dirname(filePaths().file)
}

function emptyStore() {
  return { version: 1, nextAccountId: 1, accounts: [], sessions: {}, oauthChallenges: {}, rateLimits: {}, chats: [] }
}

function storageFailure(code, error) {
  console.error('UniMate database:', code, error?.code ?? error?.name)
  return new RequestError(code, 503)
}

function readJson(file) {
  let source
  try {
    source = readFileSync(/* turbopackIgnore: true */ file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw storageFailure('dbReadFailed', error)
  }
  let data
  try {
    data = JSON.parse(source.replace(/^\uFEFF/u, ''))
  } catch (error) {
    throw storageFailure('dbFileInvalid', error)
  }
  const validMap = (value) => value && typeof value === 'object' && !Array.isArray(value)
  if (data?.version !== 1 || !Number.isSafeInteger(data.nextAccountId) || data.nextAccountId < 1 ||
      !Array.isArray(data.accounts) || !Array.isArray(data.chats) || !validMap(data.sessions) ||
      !validMap(data.oauthChallenges) || !validMap(data.rateLimits)) {
    throw storageFailure('dbFileInvalid')
  }
  return data
}

function legacyExists(file) {
  try {
    return statSync(/* turbopackIgnore: true */ file).isFile()
  } catch (error) {
    if (error?.code === 'ENOENT') return false
    throw storageFailure('dbReadFailed', error)
  }
}

function saveJson(file, data) {
  const temporary = file + '.' + randomUUID() + '.tmp'
  try {
    mkdirSync(/* turbopackIgnore: true */ dirname(file), { recursive: true, mode: 0o700 })
    writeFileSync(/* turbopackIgnore: true */ temporary, JSON.stringify(data), {
      encoding: 'utf8', mode: 0o600, flag: 'wx', flush: true,
    })
    renameSync(/* turbopackIgnore: true */ temporary, file)
  } catch (error) {
    try { rmSync(/* turbopackIgnore: true */ temporary, { force: true }) } catch {}
    throw storageFailure('dbWriteFailed', error)
  }
}

function openStore() {
  const { file, legacy } = filePaths()
  const cached = stores.get(file)
  if (cached) return cached

  let data = readJson(file)
  if (!data) {
    data = emptyStore()
    if (legacyExists(legacy)) {
      try { data = readLegacySqlite(legacy, data) } catch (error) {
        throw storageFailure('dbFileInvalid', error)
      }
    }
    saveJson(file, data)
  }
  const opened = { file, data }
  stores.set(file, opened)
  return opened
}

export function readStore() {
  return openStore().data
}

export function transaction(change) {
  const store = openStore()
  // Mutations stay synchronous so two requests cannot publish drafts from the same snapshot.
  const draft = structuredClone(store.data)
  const result = change(draft)
  saveJson(store.file, draft)
  store.data = draft
  return result
}
