'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { themes } from './themes.js'

const icons = {
  new: 'M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M11 14l1-4 6-6a1.4 1.4 0 0 1 2 2l-6 6z',
  library: 'M5 4h12a2 2 0 0 1 2 2v13a1 1 0 0 1-1 1H7a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2m13 12H7a3 3 0 0 0-3 3m4-10h7m-7 3h4',
  search: 'M21 21l-5.2-5.2M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  menu: 'M6 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm3 0v14',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  chat: 'M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.4-3a7.5 7.5 0 1 1 13.6-4.5Z M9 10h7m-7 3h4',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3c2.3 2.4 3.5 5.4 3.5 9S14.3 18.6 12 21c-2.3-2.4-3.5-5.4-3.5-9S9.7 5.4 12 3z',
  palette: 'M12 3a9 9 0 0 0 0 18h1.2a1.7 1.7 0 0 0 1.3-2.8 1.65 1.65 0 0 1 1.3-2.7H17a4 4 0 0 0 4-4C21 6.8 17 3 12 3Z M7.5 11h.01M10 7.5h.01m4.5 0h.01M17.5 11h.01',
  close: 'm7 7 10 10M17 7 7 17',
  plus: 'M5 12h14m-7-7v14',
  minus: 'M5 12h14',
  chevron: 'm6 9 6 6 6-6',
  crop: 'M7 3v13a1 1 0 0 0 1 1h13M3 7h13a1 1 0 0 1 1 1v13',
  undo: 'M9 4 4 9l5 5m-5-5h10a6 6 0 0 1 0 12',
  zoom: 'M21 21l-5-5M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-7-3v6m-3-3h6',
  fitWidth: 'M3 6v12M21 6v12M7 12h10m-8-2-2 2 2 2m6-4 2 2-2 2',
  photo: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm3 6h.01M4 16l4-4 4 4 4-5 4 4',
  deepThinking: 'M12 4v16m0-13a3 3 0 0 0-5.8 1 4 4 0 0 0-.7 6.8 3.2 3.2 0 0 0 6.5 1.3m0-9.1a3 3 0 0 1 5.8 1 4 4 0 0 1 .7 6.8 3.2 3.2 0 0 1-6.5 1.3M8 11l1 2m7-2-1 2',
  check: 'm5 12 4 4L19 6',
  mic: 'M9 7a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zm-3 4v1a6 6 0 0 0 12 0v-1m-6 7v3m-3 0h6',
  regenerate: 'M20 11a8 8 0 1 0-2 6m2-11v5h-5',
  fork: 'M6 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0ZM6 6a2 2 0 1 0 4 0 2 2 0 0 0-4 0Zm10 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0ZM8 8v8m10-8c0 5-10 2-10 8',
  compare: 'M4 6h16v12H4zM12 6v12M7 10h2m6 0h2M7 14h2m6 0h2',
  compact: 'M5 5h14M5 19h14m-7-11v8m-3-5 3 3 3-3',
  send: 'M12 19V5m-6 6 6-6 6 6',
  stop: 'M8 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  logout: 'M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6m2-8h6m-3-3 3 3-3 3',
  copy: 'M10 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zm6 0V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2',
  calendar: 'M6 6h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zm-2 4h16M8 4v4m8-4v4m-8 6h2m4 0h2m-8 3h2',
  writing: 'm5 16 1-4L16 3l5 5-10 9-6 2zm9-11 5 5M5 21h14',
  learn: 'm12 4 9 4.5-9 4.5-9-4.5L12 4Zm-6 6v6c3 2.7 9 2.7 12 0v-6m3-1.5V15',
  idea: 'M9 17v-1.5a6 6 0 1 1 6 0V17H9Zm1 3h4m-2-7v4',
  user: 'M15.5 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM5 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2z',
  settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM9.5 3.5h5l.6 2.2 2 .9 2.1-.7 2.5 4.4-1.5 1.6v2.2l1.5 1.6-2.5 4.4-2.1-.7-2 .9-.6 2.2h-5l-.6-2.2-2-.9-2.1.7-2.5-4.4 1.5-1.6v-2.2L2.3 10.3l2.5-4.4 2.1.7 2-.9.6-2.2Z',
  phone: 'M9 2.5h6A2.5 2.5 0 0 1 17.5 5v14a2.5 2.5 0 0 1-2.5 2.5H9A2.5 2.5 0 0 1 6.5 19V5A2.5 2.5 0 0 1 9 2.5ZM11 17.5h2',
  email: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm0 2 8 6 8-6',
  lock: 'M7 10V8a5 5 0 0 1 10 0v2M6 10h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Zm6 4v2',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9.4 9a2.6 2.6 0 0 1 5.2 0c0 1.7-2.6 2.1-2.6 3.9m0 3.8h.01',
  trash: 'M5 7h14m-9-3h4l1 3M7 7l1 13h8l1-13m-7 3v6m4-6v6',
}

export function Icon({ name, className = '' }) {
  return <svg className={'icon ' + className} viewBox="0 0 24 24" aria-hidden="true"><path d={icons[name]} /></svg>
}

export function BrandLogo() {
  return <img className="brand-logo" src="/assets/unimate-logo.webp" width="768" height="409" alt="UniMate" />
}

export function Bot({ size = 256, motion = false }) {
  if (!motion) return <img src="/assets/welcome-bot-still.webp" width={size} height={size} alt="" />
  return (
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcSet="/assets/welcome-bot-still.webp" />
      <img src="/bot-animations/bot-welcome.webp" width={size} height={size} alt="" fetchPriority="low" />
    </picture>
  )
}

export function ReactionBot({ reaction }) {
  const image = '/bot-animations/bot-' + reaction
  return (
    <span className="composer-bot" data-reaction={reaction} aria-hidden="true">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcSet={image + '-still.webp'} />
        <img src={image + '.webp'} width={72} height={72} alt="" decoding="async" />
      </picture>
    </span>
  )
}

export function useLocale(initialLocale, titles) {
  const [locale, setLocale] = useState(initialLocale)
  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr'
    document.title = titles[locale]
  }, [locale, titles])
  function toggleLocale() {
    const next = locale === 'ar' ? 'en' : 'ar'
    const url = new URL(window.location.href)
    if (next === 'ar') url.searchParams.set('lang', 'ar')
    else url.searchParams.delete('lang')
    window.history.replaceState(null, '', url)
    setLocale(next)
  }
  return { locale, toggleLocale }
}

export function LanguageButton({ locale, onClick }) {
  return (
    <button className="language-switch" type="button" role="switch" aria-checked={locale === 'ar'} aria-label={locale === 'ar' ? 'واجهة باللغة العربية' : 'Arabic interface'} onClick={onClick}>
      <Icon name="globe" />
      <span className="language-options" aria-hidden="true">
        <span className="language-option" lang="en">EN</span><span className="language-option" lang="ar">عربي</span>
      </span>
    </button>
  )
}

export function ThemePicker({ locale, showLabel = false }) {
  const details = useRef(null)
  const id = useId()
  const [theme, setTheme] = useState('light')
  const label = locale === 'ar' ? 'المظهر' : 'Theme'
  useEffect(() => {
    function syncTheme() {
      let saved
      try { saved = localStorage.getItem('unimate.theme') } catch {}
      const current = Object.hasOwn(themes, saved) ? saved : 'light'
      document.documentElement.dataset.theme = current
      setTheme(current)
    }
    function closeOutside(event) {
      if (details.current?.open && !details.current.contains(event.target)) details.current.open = false
    }
    syncTheme()
    window.addEventListener('storage', syncTheme)
    document.addEventListener('click', closeOutside)
    return () => {
      window.removeEventListener('storage', syncTheme)
      document.removeEventListener('click', closeOutside)
    }
  }, [])
  function changeTheme(next) {
    setTheme(next)
    document.documentElement.dataset.theme = next
    try { localStorage.setItem('unimate.theme', next) } catch {}
  }
  return (
    <details className="theme-picker" ref={details} onKeyDown={(event) => {
      if (event.key === 'Escape' && details.current.open) {
        event.stopPropagation()
        details.current.open = false
        details.current.querySelector('summary').focus()
      }
    }}>
      <summary className="theme-trigger" aria-label={label} title={label}><Icon name="palette" />{showLabel && <span>{label}</span>}</summary>
      <fieldset className="theme-menu liquid-menu">
        <legend>{label}</legend>
        {Object.entries(themes).map(([name, labels]) => (
          <label className="theme-option" key={name}>
            <input type="radio" name={id} checked={theme === name} onChange={() => changeTheme(name)} />
            <span className="theme-swatch" data-swatch={name} aria-hidden="true" /><span>{labels[locale]}</span>
          </label>
        ))}
      </fieldset>
    </details>
  )
}
