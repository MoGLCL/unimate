import { attachmentExtension, isMarkdown, photoName } from '../lib/attachment-formats.js'

const kinds = {
  pdf: ['pdf', 'M14 22c5-3 7-8 7-11 0 5 4 9 9 10-7 0-12 1-16 3'],
  doc: ['word', 'M13 13h9m-9 5h16m-16 5h16'],
  docx: ['word', 'M13 13h9m-9 5h16m-16 5h16'],
  pptx: ['slides', 'M13 13h15v11H13zm3 7 4-4 3 2 2-2'],
  xlsx: ['sheets', 'M13 13h15v11H13zm0 5h15m-10-5v11m5-11v11'],
  csv: ['sheets', 'M13 13h15v11H13zm0 5h15m-10-5v11m5-11v11'],
}

export function FileExtensionIcon({ name, extension = attachmentExtension(name), className = '' }) {
  const [family, marks] = Object.hasOwn(kinds, extension) ? kinds[extension] : (photoName(name)
    ? ['image', 'M13 13h15v11H13zm1 9 5-5 3 3 2-2 4 4m-11-6h.1']
    : ['text', 'M13 13h9m-9 5h16m-16 5h12'])
  return <svg viewBox="0 0 42 45" className={'file-extension-icon ' + className} data-family={family} aria-hidden="true" focusable="false">
    <path d="M10 2.5h15l10 10v26a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3v-33a3 3 0 0 1 3-3Z" className="file-paper" />
    <path d="M25 3v7.5a2 2 0 0 0 2 2h7" className="file-fold" />
    <path d={marks} className="file-marks" />
    <rect x="2" y="27" width="38" height="12" rx="4.5" className="file-tag" />
    <text x="21" y="35.9" textAnchor="middle" className="file-label">
      {isMarkdown(name) ? 'MD' : (extension && extension.length <= 5 ? extension : 'TXT').toUpperCase()}
    </text>
  </svg>
}

export function UploadWater({ value, label }) {
  return <span className="upload-water" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100}
    aria-valuenow={value} data-empty={value === 0 ? '' : undefined} style={{ '--upload-level': value + '%' }}>
    <span className="upload-water-fill" aria-hidden="true" />
    <bdi>{value}%</bdi>
  </span>
}

export function attachmentSize(size, locale) {
  if (!Number.isFinite(size)) return ''
  const unit = size >= 1024 ** 3 ? 'GB' : size >= 1024 ** 2 ? 'MB' : size >= 1024 ? 'KB' : 'B'
  const divisor = { GB: 1024 ** 3, MB: 1024 ** 2, KB: 1024, B: 1 }[unit]
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(size / divisor) + ' ' + unit
}
