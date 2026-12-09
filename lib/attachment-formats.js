export const uploadMaximum = 1024 * 1024 * 1024
export const uploadChunkSize = 4 * 1024 * 1024
export const inlineUploadMaximum = 5 * 1024 * 1024
const documentExtensions = ['pdf', 'docx', 'doc', 'pptx', 'xlsx']
export const imageExtensions = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'tif', 'tiff']
const videoExtensions = new Set(['mp4', 'm4v', 'm4p', 'mov', 'webm', 'mkv', 'avi', 'mpeg', 'mpg',
  'flv', 'f4v', 'wmv', 'asf', '3gp', '3g2', 'ogv', 'mts', 'm2ts', 'rm', 'rmvb'])
const markdownExtensions = new Set(['md', 'markdown', 'mdown', 'mkd', 'mkdn', 'mdx'])
export const attachmentTextMaximum = 12_000
export const textSampleMaximum = 96_000

export function attachmentExtension(name) {
  return name?.includes('.') ? name.split('.').at(-1).toLowerCase() : ''
}

export function photoName(name) {
  return imageExtensions.includes(attachmentExtension(name))
}

export function pdfName(name) {
  return attachmentExtension(name) === 'pdf'
}

export function isMarkdown(name) {
  return markdownExtensions.has(attachmentExtension(name))
}

export function attachmentCategory(name, mediaType = '') {
  const extension = attachmentExtension(name)
  const ambiguousTypeScript = extension === 'ts' && mediaType.toLowerCase() === 'video/mp2t'
  if (videoExtensions.has(extension) || (/^video\//i.test(mediaType) && !ambiguousTypeScript)) return 'video'
  if (imageExtensions.includes(extension)) return 'image'
  if (documentExtensions.includes(extension)) return 'document'
  return 'text'
}

export function decodeAttachmentText(bytes, size) {
  const sampled = bytes.length < size
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' :
    bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8'
  const text = new TextDecoder(encoding, { fatal: true }).decode(bytes, { stream: sampled })
  if (/[\u0000-\u0008\u000e-\u001f\u007f-\u009f]/u.test(text)) throw new TypeError('Not a text file')
  const excerpt = text.slice(0, attachmentTextMaximum).replace(/[\ud800-\udbff]$/u, '')
  return { text: excerpt, partial: sampled || text.length > excerpt.length }
}

export async function readAttachmentText(file) {
  const bytes = new Uint8Array(await file.slice(0, textSampleMaximum).arrayBuffer())
  return decodeAttachmentText(bytes, file.size)
}
