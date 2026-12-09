import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { RequestError } from './http.js'

const derive = promisify(scrypt)
const parameters = { N: 32_768, r: 8, p: 3, maxmem: 40 * 1024 * 1024 }
const slots = globalThis[Symbol.for('unimate.password.slots')] ??= { active: 0 }
const dummySalt = randomBytes(16)
const dummyHash = Buffer.alloc(32)

async function passwordKey(password, salt) {
  if (slots.active >= 4) throw new RequestError('rateLimit', 429)
  slots.active++
  try {
    return await derive(password, salt, 32, parameters)
  } finally {
    slots.active--
  }
}

export async function hashPassword(password) {
  const salt = randomBytes(16)
  const key = await passwordKey(password, salt)
  return 'scrypt$' + salt.toString('base64url') + '$' + key.toString('base64url')
}

export async function checkPassword(password, stored) {
  const parts = /^scrypt\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{43})$/.exec(stored ?? '')
  const salt = parts ? Buffer.from(parts[1], 'base64url') : dummySalt
  const expected = parts ? Buffer.from(parts[2], 'base64url') : dummyHash
  const actual = await passwordKey(password, salt)
  return timingSafeEqual(actual, expected) && Boolean(parts)
}
