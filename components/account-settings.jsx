import { useId, useState } from 'react'
import { Icon } from './interface.jsx'
import { loginUrl } from './use-conversations.js'

const labels = {
  en: {
    username: 'Username', email: 'Gmail address', password: 'Password', delete: 'Delete account',
    newPassword: 'New password', repeatPassword: 'Confirm new password', currentPassword: 'Current password',
    passwordHint: 'Use at least 15 characters.', save: 'Save changes', saved: 'Your settings were saved.',
    deleteNote: 'This permanently deletes your account, chat history, and profile.',
    confirm: 'I want to permanently delete this account.', deleting: 'Deleting…', saving: 'Saving…',
    managed: 'This account uses Google for sign-in. You can change your username or delete your UniMate account.',
    googleDelete: 'For this action, sign in with Google again first if your session is older than 10 minutes.',
    errors: {
      accountPasswordIncorrect: 'The current password is incorrect.',
      accountReauthenticate: 'Sign in again and retry this change.', accountGoogleManaged: 'Google manages sign-in for this account.',
      accountConfirmDelete: 'Confirm you want to delete this account.',
      gmailInvalid: 'Enter a valid Gmail address.', emailTaken: 'That Gmail address is already used.',
      usernameInvalid: 'Enter a username of 2 to 50 letters, numbers, or common punctuation.',
      passwordInvalid: 'The password must be 15 to 128 characters.', passwordsMismatch: 'The new passwords do not match.',
      rateLimit: 'Too many attempts. Try again in a few minutes.', serverError: 'The settings could not be saved. Try again.',
    },
  },
  ar: {
    username: 'اسم المستخدم', email: 'عنوان Gmail', password: 'كلمة المرور', delete: 'حذف الحساب',
    newPassword: 'كلمة المرور الجديدة', repeatPassword: 'تأكيد كلمة المرور الجديدة', currentPassword: 'كلمة المرور الحالية',
    passwordHint: 'اكتب ١٥ حرف على الأقل.', save: 'حفظ التغيير', saved: 'التغيير اتحفظ.',
    deleteNote: 'هتحذف حسابك ومحادثاتك وملفك الشخصي نهائيًا.',
    confirm: 'عايز أحذف الحساب ده نهائيًا.', deleting: 'جارٍ الحذف…', saving: 'جارٍ الحفظ…',
    managed: 'الحساب ده بيسجّل الدخول بجوجل. تقدر تغيّر اسم المستخدم أو تحذف حساب UniMate.',
    googleDelete: 'لو فات أكتر من ١٠ دقايق على تسجيل الدخول، سجّل دخول بجوجل مرة تانية قبل الحذف.',
    errors: {
      accountPasswordIncorrect: 'كلمة المرور الحالية غلط.',
      accountReauthenticate: 'سجّل دخول من جديد وجرّب التغيير تاني.', accountGoogleManaged: 'الحساب ده بيسجّل الدخول بجوجل.',
      accountConfirmDelete: 'أكّد إنك عايز تحذف الحساب.',
      gmailInvalid: 'اكتب عنوان Gmail صحيح.', emailTaken: 'عنوان Gmail ده مستخدم بالفعل.',
      usernameInvalid: 'اكتب اسم مستخدم من حرفين لحد ٥٠ حرف.',
      passwordInvalid: 'كلمة المرور لازم تكون من ١٥ لحد ١٢٨ حرف.', passwordsMismatch: 'كلمتين المرور الجداد مختلفين.',
      rateLimit: 'محاولات كتير. جرّب بعد كام دقيقة.', serverError: 'التغيير متحفظش. جرّب تاني.',
    },
  },
}
const actions = [['username', 'user'], ['email', 'email'], ['password', 'lock'], ['delete', 'trash']]

export function AccountSettings({ locale, account, onUpdate }) {
  const t = labels[locale]
  const prefix = useId()
  const [action, setAction] = useState('username')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [confirm, setConfirm] = useState(false)
  const hasPassword = account.hasPassword
  const options = actions.filter(([name]) => name === 'username' || name === 'delete' ||
    (hasPassword && (name !== 'email' || !account.googleManaged)))

  function choose(name) {
    setAction(name)
    setNotice(null)
    setConfirm(false)
  }

  async function save(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    if (action === 'password' && values.password !== values.confirmPassword) {
      setNotice('passwordsMismatch')
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const response = await fetch('/api/account', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, action, confirm }),
      })
      if (response.status === 401) {
        window.location.replace(loginUrl(locale))
        return
      }
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        setNotice(result.error ?? 'serverError')
        return
      }
      form.reset()
      if (result.deleted) {
        window.location.replace(loginUrl(locale))
        return
      }
      onUpdate(result.account, action !== 'username')
      setNotice('saved')
    } catch {
      setNotice('serverError')
    } finally {
      setBusy(false)
    }
  }

  function field(name, label, options) {
    return <label className="profile-field" htmlFor={prefix + name}>
      {label}<input id={prefix + name} name={name} required {...options} />
    </label>
  }

  return <div className="account-settings">
    <div className="account-actions" role="group" aria-label={locale === 'ar' ? 'اختار إعداد الحساب' : 'Choose account setting'}>
      {options.map(([name, icon]) => <button type="button" key={name} className="glass-control" aria-pressed={action === name}
        disabled={busy} onClick={() => choose(name)}><Icon name={icon} />{t[name]}</button>)}
    </div>
    {account.googleManaged && !hasPassword && <p className="settings-note">{t.managed}</p>}
    <form key={action} className="account-form" onSubmit={save}>
      {action === 'username' && field('username', t.username, { autoComplete: 'username', defaultValue: account.username, minLength: 2, maxLength: 50, dir: 'auto' })}
      {action === 'email' && field('email', t.email, { type: 'email', autoComplete: 'email', defaultValue: account.email, maxLength: 254, dir: 'ltr' })}
      {action === 'password' && <>
        {field('password', t.newPassword, { type: 'password', autoComplete: 'new-password', minLength: 15, maxLength: 256, dir: 'ltr' })}
        {field('confirmPassword', t.repeatPassword, { type: 'password', autoComplete: 'new-password', maxLength: 256, dir: 'ltr' })}
        <small className="settings-note">{t.passwordHint}</small>
      </>}
      {action === 'delete' && <>
        <p className="settings-note">{t.deleteNote}</p>
        {!hasPassword && <p className="settings-note">{t.googleDelete}</p>}
        <label className="account-confirm">
          <input type="checkbox" required checked={confirm} onChange={(event) => setConfirm(event.target.checked)} />{t.confirm}
        </label>
      </>}
      {action !== 'username' && hasPassword && field('currentPassword', t.currentPassword,
        { type: 'password', autoComplete: 'current-password', maxLength: 256, dir: 'ltr' })}
      {notice && <p role={notice === 'saved' ? 'status' : 'alert'} className={notice === 'saved' ? 'settings-note' : 'settings-error'}>
        {notice === 'saved' ? t.saved : t.errors[notice] ?? t.errors.serverError}
      </p>}
      <div className="delete-actions">
        <button type="submit" className={'glass-control retry-button' + (action === 'delete' ? ' delete-confirm' : '')}
          disabled={busy || (action === 'delete' && !confirm)}>
          {busy ? (action === 'delete' ? t.deleting : t.saving) : (action === 'delete' ? t.delete : t.save)}
        </button>
      </div>
    </form>
  </div>
}
