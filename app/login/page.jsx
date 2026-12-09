import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { sessionToken } from '../../lib/auth.js'
import { accountForSession } from '../../lib/db.js'
import { RequestError } from '../../lib/http.js'
import Login from '../../components/login.jsx'
import '../../login.css'
import './login-ui.css'

export const metadata = { title: 'Log in' }

export default async function LoginPage({ searchParams }) {
  const params = await searchParams
  const locale = params.lang === 'ar' ? 'ar' : 'en'
  let account
  let initialError = typeof params.error === 'string' ? params.error : null
  try {
    account = accountForSession(sessionToken(await cookies()))
  } catch (error) {
    if (!(error instanceof RequestError) || error.status !== 503) throw error
    initialError = error.message
  }
  if (account) redirect(locale === 'ar' ? '/chat?lang=ar' : '/chat')
  return <Login initialLocale={locale} initialMode={params.mode === 'signup' ? 'signup' : 'signin'}
    initialError={initialError} />
}
