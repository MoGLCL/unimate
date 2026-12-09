export function canonicalGmail(input) {
  if (typeof input !== 'string' || input.length > 254) return null
  const match = /^([a-z0-9]+(?:\.[a-z0-9]+)*)(?:\+[a-z0-9._+-]+)?@gmail\.com$/i.exec(input.trim())
  if (!match || match[1].length > 64) return null
  return match[1].toLowerCase().replaceAll('.', '') + '@gmail.com'
}

export function normalizePhoneDigits(value) {
  return value
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
}

export function egyptPhone(input) {
  if (typeof input !== 'string' || input.length !== 10) return null
  const value = normalizePhoneDigits(input)
  return /^1[0125][0-9]{8}$/.test(value) ? '+20' + value : null
}

export function validUsername(value) {
  const username = typeof value === 'string' ? value.trim().normalize('NFC') : ''
  return username.length >= 2 && username.length <= 50 &&
    /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._'-]*$/u.test(username) ? username : null
}

export function profileFields(input) {
  return {
    username: validUsername(input?.username),
    phone: egyptPhone(input?.phone),
  }
}

export const minimumPasswordLength = 15
export const maximumPasswordLength = 128

export function validPassword(value) {
  if (typeof value !== 'string' || value.length > maximumPasswordLength * 2 ||
      /[\uD800-\uDFFF]/u.test(value) || !/\S/u.test(value)) return false
  const length = Array.from(value).length
  return length >= minimumPasswordLength && length <= maximumPasswordLength
}
