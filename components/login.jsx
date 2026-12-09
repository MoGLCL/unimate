'use client'

import { useState } from 'react'
import { canonicalGmail, maximumPasswordLength, normalizePhoneDigits, profileFields, validPassword } from '../lib/identity.js'
import { BrandLogo, Icon, LanguageButton, ThemePicker, useLocale } from './interface.jsx'
import { PasswordTools } from './password-tools.jsx'
import { QuickAuth } from './quick-auth.jsx'

const titles = { en: 'Log in | UniMate', ar: 'تسجيل الدخول | UniMate' }
const translations = {
  en: {
    signin: 'Welcome back!', signup: 'Create your account',
    signinIntro: 'Sign in with your Gmail address and password.', signupIntro: 'Create an account to start chatting.',
    username: 'Username', phone: 'Phone number', phoneCountry: 'Egypt +20', email: 'Gmail address', password: 'Password',
    passwordHint: 'At least 15 characters',
    strength: 'Password strength', strengthLevels: ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'],
    generatePassword: 'Generate a strong password', regeneratePassword: 'Generate another password',
    generatedPassword: 'Generated password', copyPassword: 'Copy password', usePassword: 'Use password',
    passwordCopied: 'Password copied', copyPasswordFirst: 'Copy the password before using it.',
    copyPasswordManually: 'Copy the selected password with Ctrl+C or ⌘C.',
    signinButton: 'Log in', signupButton: 'Create account', loading: 'One moment…',
    quickAuth: 'Quick sign-in methods', continueWith: 'Continue with', comingSoon: 'Coming soon',
    switchSignup: 'Create an account', switchSignin: 'Already have an account? Log in',
    help: 'Need help?', helpText: 'Enter an Egyptian phone number. For example, type 1012345678 after +20.',
    greeting: 'Glad you’re here.',
    usernameInvalid: 'Enter a username between 2 and 50 characters.', phoneInvalid: 'Enter 10 digits after +20, starting with 10, 11, 12, or 15.',
    gmailInvalid: 'Enter a valid @gmail.com address.', passwordInvalid: 'Use a password with 15 to 128 characters.',
    badCredentials: 'The Gmail address or password is incorrect.', emailTaken: 'There is already an account with this Gmail address.',
    needsProfile: 'This Gmail needs a UniMate profile. Complete the form to create one.',
    wrongGmail: 'Choose the Google account that matches the Gmail address you entered.',
    oauthUnavailable: 'Google sign-in is currently unavailable.', oauthFailed: 'Google sign-in did not finish. Please try again.',
    rateLimit: 'Too many attempts. Try again in a few minutes.', accountConflict: 'This Google account could not be linked.', serverError: 'Something went wrong. Please try again.',
    origin: 'This site address does not match APP_URL in the hosting settings.',
    appUrlInvalid: 'Set APP_URL to the public HTTPS address of this site.',
    dbPathInvalid: 'Put the database in the private .data folder, outside the public folder.',
    dbReadFailed: 'The server cannot read the database. Check the file path and permissions.',
    dbFileInvalid: 'The database file is invalid. Restore a valid copy of unimate.json.',
    dbWriteFailed: 'The server cannot save the database. Make sure the app can write to the .data folder.',
    serviceUnavailable: 'The hosting server could not complete the request. Check its Node.js application logs.',
  },
  ar: {
    signin: 'أهلًا بعودتك!', signup: 'اعمل حساب جديد',
    signinIntro: 'سجّل الدخول ببريد Gmail وكلمة المرور.', signupIntro: 'اعمل حساب عشان تبدأ الشات.',
    username: 'اسم المستخدم', phone: 'رقم التليفون', phoneCountry: 'مصر، مفتاح الدولة ٢٠', email: 'بريد Gmail', password: 'كلمة المرور',
    passwordHint: '١٥ حرف على الأقل',
    strength: 'قوة كلمة المرور', strengthLevels: ['ضعيفة جدًا', 'ضعيفة', 'متوسطة', 'قوية', 'قوية جدًا'],
    generatePassword: 'ولّد كلمة مرور قوية', regeneratePassword: 'ولّد كلمة مرور تانية',
    generatedPassword: 'كلمة المرور المولّدة', copyPassword: 'انسخ كلمة المرور', usePassword: 'استخدم كلمة المرور',
    passwordCopied: 'كلمة المرور اتنسخت', copyPasswordFirst: 'انسخ كلمة المرور الأول عشان تستخدمها.',
    copyPasswordManually: 'انسخ كلمة المرور المحددة بـ Ctrl+C أو ⌘C.',
    signinButton: 'تسجيل الدخول', signupButton: 'إنشاء الحساب', loading: 'لحظة واحدة…',
    quickAuth: 'طرق الدخول السريع', continueWith: 'كمّل باستخدام', comingSoon: 'قريبًا',
    switchSignup: 'اعمل حساب جديد', switchSignin: 'عندك حساب؟ سجّل الدخول',
    help: 'تحتاج مساعدة؟', helpText: 'اكتب رقم تليفون مصري. مثلًا، اكتب ‎1012345678‎ بعد ‎+20‎.',
    greeting: 'أهلًا وسهلًا!',
    usernameInvalid: 'اكتب اسم مستخدم من حرفين لـ٥٠ حرف.', phoneInvalid: 'اكتب ١٠ أرقام بعد ‎+20‎، تبدأ بـ ‎10‎ أو ‎11‎ أو ‎12‎ أو ‎15‎.',
    gmailInvalid: 'اكتب عنوان بريد صحيح من Gmail.', passwordInvalid: 'اكتب كلمة مرور من ١٥ لـ١٢٨ حرف.',
    badCredentials: 'بريد Gmail أو كلمة المرور غلط.', emailTaken: 'فيه حساب مسجّل ببريد Gmail ده.',
    needsProfile: 'البريد ده محتاج حساب على UniMate. كمّل البيانات عشان تعمل حساب.',
    wrongGmail: 'اختار حساب جوجل اللي بيطابق بريد Gmail اللي كتبته.',
    oauthUnavailable: 'تسجيل الدخول بجوجل غير متاح حاليًا.', oauthFailed: 'تسجيل الدخول بجوجل ما اكتملش. جرّب تاني.',
    rateLimit: 'فيه محاولات كتير. جرّب بعد شوية.', accountConflict: 'تعذّر ربط حساب جوجل ده.', serverError: 'حصلت مشكلة. جرّب تاني.',
    origin: 'عنوان الموقع ده مختلف عن APP_URL في إعدادات الاستضافة.',
    appUrlInvalid: 'اضبط APP_URL على رابط الموقع العام بـ HTTPS.',
    dbPathInvalid: 'حط الداتا بيز في فولدر .data الخاص، برا فولدر public.',
    dbReadFailed: 'السيرفر مقدرش يقرا الداتا بيز. راجع مسار الملف وصلاحياته.',
    dbFileInvalid: 'ملف الداتا بيز مش صالح. رجّع نسخة سليمة من unimate.json.',
    dbWriteFailed: 'السيرفر مقدرش يحفظ الداتا بيز. اتأكد إن التطبيق يقدر يكتب في فولدر .data.',
    serviceUnavailable: 'الاستضافة مقدرتش تكمّل الطلب. راجع سجل تطبيق Node.js.',
  },
}
const fields = {
  username: { type: 'text', autoComplete: 'nickname', maxLength: 50, icon: 'user' },
  phone: { type: 'tel', inputMode: 'numeric', autoComplete: 'tel-national', dir: 'ltr', placeholder: '1012345678' },
  email: { type: 'email', autoComplete: 'username', maxLength: 254, icon: 'email', dir: 'ltr', placeholder: 'you@gmail.com' },
  password: { type: 'password', maxLength: maximumPasswordLength * 2, icon: 'lock' },
}

export default function Login({ initialLocale, initialMode, initialError }) {
  const { locale, toggleLocale } = useLocale(initialLocale, titles)
  const [mode, setMode] = useState(initialMode)
  const [error, setError] = useState(initialError)
  const [busy, setBusy] = useState(false)
  const [password, setPassword] = useState('')
  const [phoneDigits, setPhoneDigits] = useState('')
  const [phoneRejected, setPhoneRejected] = useState(false)
  const t = translations[locale]
  const signup = mode === 'signup'
  const names = signup ? ['username', 'phone', 'email', 'password'] : ['email', 'password']

  async function submit(form) {
    if (busy) return
    const data = Object.fromEntries(new FormData(form))
    let invalid = !validPassword(data.password) ? 'password' : null
    if (!canonicalGmail(data.email)) invalid = 'email'
    if (signup) {
      const { username, phone } = profileFields(data)
      if (!phone || phoneRejected) invalid = 'phone'
      if (!username) invalid = 'username'
    }
    if (invalid) {
      setError(invalid === 'email' ? 'gmailInvalid' : invalid === 'password' && !signup ? 'badCredentials' : invalid + 'Invalid')
      form.elements[invalid].focus()
      return
    }
    setError(null)
    setBusy(true)
    try {
      const response = await fetch('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, mode, locale }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || result?.ok !== true) throw new Error(result?.error || 'serviceUnavailable')
      window.location.assign(locale === 'ar' ? '/chat?lang=ar' : '/chat')
    } catch (error) {
      setError(error.message)
      setBusy(false)
    }
  }

  function updatePhone(event) {
    const value = normalizePhoneDigits(event.currentTarget.value)
    if (!/^(?:1(?:[0125][0-9]{0,8})?)?$/.test(value)) {
      setPhoneRejected(true)
      setError('phoneInvalid')
      return
    }
    setPhoneDigits(value)
    setPhoneRejected(false)
    if (error === 'phoneInvalid') setError(null)
  }

  return (
    <div className="login-page">
      <main className="login-shell">
        <div className="form-column">
          <div className="login-toolbar">
            <LanguageButton locale={locale} onClick={toggleLocale} />
            <ThemePicker locale={locale} showLabel />
          </div>
          <section className="form-content" aria-labelledby="login-heading">
            <h1 id="login-heading">{t[mode]}</h1>
            <p className="intro">{t[mode + 'Intro']}</p>
            <form id="login-form" method="post" action="/api/auth/password" noValidate onSubmit={(event) => {
              event.preventDefault()
              void submit(event.currentTarget)
            }}>
              {names.map((name) => {
                const { icon, ...props } = fields[name]
                const invalid = name === 'email' ? error === 'gmailInvalid' : error === name + 'Invalid'
                const autocomplete = name === 'password' ? (signup ? 'new-password' : 'current-password') : props.autoComplete
                const describedBy = [name === 'phone' && 'phone-prefix', name === 'password' && signup && 'password-strength-value',
                  error && 'login-error'].filter(Boolean).join(' ')
                return (
                  <div className="field" key={name}>
                    <label htmlFor={name}>{t[name]}</label>
                    <div className={'input-wrap' + (name === 'phone' ? ' phone-wrap' : '')} dir={name === 'phone' ? 'ltr' : undefined}>
                      {name === 'phone' ? <span id="phone-prefix" className="phone-prefix">
                        <img src="/assets/flag-eg.svg" width="24" height="16" alt="" />
                        <span aria-hidden="true">+20</span><span className="sr-only">{t.phoneCountry}</span>
                      </span> : <Icon name={icon} className="input-icon" />}
                      <input {...props} id={name} name={name} autoComplete={autocomplete} spellCheck="false" autoCapitalize="none" required
                        {...(name === 'password' && { value: password, onChange: (event) => setPassword(event.target.value) })}
                        {...(name === 'phone' && { value: phoneDigits, onChange: updatePhone })}
                        placeholder={name === 'password' && signup ? t.passwordHint : props.placeholder}
                        aria-invalid={invalid || undefined} aria-describedby={describedBy || undefined} />
                    </div>
                    {name === 'password' && signup && <PasswordTools password={password} copy={t} apply={setPassword} disabled={busy} />}
                  </div>
                )
              })}
              {error && <p className="field-error" id="login-error" role="alert">{Object.hasOwn(t, error) ? t[error] : t.serverError}</p>}
              <button className="login-button" type="submit" disabled={busy}>{busy ? t.loading : t[mode + 'Button']}</button>
              <QuickAuth label={t.quickAuth} continueWith={t.continueWith} soon={t.comingSoon} />
              <button className="account-switch" type="button" disabled={busy} onClick={() => {
                setPassword('')
                setPhoneDigits('')
                setPhoneRejected(false)
                setMode(signup ? 'signin' : 'signup')
                setError(null)
              }}>{signup ? t.switchSignin : t.switchSignup}</button>
            </form>
            <details className="login-help">
              <summary><Icon name="help" /><span>{t.help}</span></summary>
              <p className="liquid-menu">{t.helpText}</p>
            </details>
          </section>
        </div>
        <aside className="brand-panel" aria-label="UniMate">
          <div className="brand-greeting"><BrandLogo /></div>
          <div className="brand-copy">
            <p>{t.greeting}</p>
          </div>
        </aside>
      </main>
    </div>
  )
}
