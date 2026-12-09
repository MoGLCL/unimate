import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { sessionToken } from '../../lib/auth.js'
import { accountForSession } from '../../lib/db.js'
import { listChats } from '../../lib/conversations.js'
import { selectedChatProvider } from '../../lib/chat-provider.js'
import Chat from '../../components/chat.jsx'
import '../../chat.css'
import './chat-ui.css'
import './message-markdown.css'
import './chat-cards.css'

export const metadata = { title: 'Chat' }

export default async function ChatPage({ searchParams }) {
  const params = await searchParams
  const locale = params.lang === 'ar' ? 'ar' : 'en'
  const account = accountForSession(sessionToken(await cookies()))
  if (!account) redirect(locale === 'ar' ? '/login?lang=ar' : '/login')
  const { username, email, hasPassword, googleManaged } = account
  return <Chat initialLocale={locale} initialAccount={{ username, email, hasPassword, googleManaged }} initialProfile={account.profile} initialChats={listChats(account.id)}
    initialRevision={account.revision} modelConfigured={Boolean(selectedChatProvider()?.configured())} />
}
