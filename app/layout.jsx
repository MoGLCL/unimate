import { headers } from 'next/headers'
import '../theme.css'
import './layout.css'
import { themes } from '../components/themes.js'

export const metadata = {
  title: { default: 'UniMate', template: '%s | UniMate' },
  description: 'Your study assistant.',
  icons: { icon: '/assets/unimate-icon.png' },
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  interactiveWidget: 'resizes-content',
}

const themeScript = "try{var t=localStorage.getItem('unimate.theme');if(" + JSON.stringify(Object.keys(themes)) +
  ".includes(t))document.documentElement.dataset.theme=t}catch{}"

export default async function RootLayout({ children }) {
  const requestHeaders = await headers()
  const locale = requestHeaders.get('x-unimate-locale') === 'ar' ? 'ar' : 'en'
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} suppressHydrationWarning>
      <head><script nonce={requestHeaders.get('x-nonce') ?? undefined} dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}</body>
    </html>
  )
}
