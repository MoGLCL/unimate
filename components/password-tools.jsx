import { useEffect, useRef, useState } from 'react'
import { validPassword } from '../lib/identity.js'
import { Icon } from './interface.jsx'

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

export function PasswordTools({ password, copy: t, apply, disabled }) {
  const [estimate, setEstimate] = useState(null)
  const [candidate, setCandidate] = useState('')
  const [copied, setCopied] = useState(false)
  const [clipboardFailed, setClipboardFailed] = useState(false)
  const preview = useRef(null)
  const generated = useRef('')
  useEffect(() => {
    let current = true
    import('zxcvbn').then(({ default: check }) => {
      if (current) setEstimate(() => check)
    }).catch(() => {})
    return () => { current = false }
  }, [])

  const level = !password ? 0 : password === generated.current && password
    ? 4 : estimate ? Math.min(estimate(Array.from(password).slice(0, 128).join('')).score, validPassword(password) ? 4 : 2) : null
  const percent = level === null ? null : level * 25

  function generate() {
    const next = Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) => alphabet[byte & 63]).join('')
    generated.current = next
    setCandidate(next)
    setCopied(false)
    setClipboardFailed(false)
  }

  async function copy() {
    const value = candidate
    try {
      await navigator.clipboard.writeText(value)
      if (generated.current === value) setCopied(true)
    } catch {
      if (generated.current !== value) return
      preview.current?.focus()
      preview.current?.select()
      setClipboardFailed(true)
    }
  }

  return <div className="password-tools">
    <div className="password-strength">
      <span id="password-strength-label">{t.strength}</span>
      <span className="password-strength-value" id="password-strength-value" data-strength={level ?? 0}>
        {percent === null ? '…' : <><bdi>{percent}%</bdi>{password && ' · ' + t.strengthLevels[level]}</>}
      </span>
      <meter max={100} value={percent ?? 0} low={50} high={75} optimum={100}
        aria-labelledby="password-strength-label" data-strength={level ?? 0} />
    </div>
    <button type="button" className="password-tool-button" onClick={generate} disabled={disabled}>
      <Icon name="lock" />{candidate ? t.regeneratePassword : t.generatePassword}
    </button>
    {candidate && <div className="password-generator liquid-menu">
      <input ref={preview} dir="ltr" type="text" aria-label={t.generatedPassword} readOnly value={candidate}
        autoComplete="off" spellCheck={false} onCopy={() => {
          if (preview.current?.selectionStart === 0 && preview.current.selectionEnd === candidate.length) setCopied(true)
        }} />
      <div className="password-generator-actions">
        <button type="button" className="password-tool-button" onClick={copy} disabled={disabled}>
          <Icon name={copied ? 'check' : 'copy'} />{copied ? t.passwordCopied : t.copyPassword}
        </button>
        <button type="button" className="password-tool-button use-password" disabled={disabled || !copied} onClick={() => {
          apply(candidate)
          setCandidate('')
          setCopied(false)
          setClipboardFailed(false)
        }}>{t.usePassword}</button>
      </div>
      <p role="status">{clipboardFailed && !copied ? t.copyPasswordManually : copied ? t.passwordCopied : t.copyPasswordFirst}</p>
    </div>}
  </div>
}
