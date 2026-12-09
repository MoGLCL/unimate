import { redirect } from 'next/navigation'

export default async function Home({ searchParams }) {
  const params = await searchParams
  redirect(params.lang === 'ar' ? '/login?lang=ar' : '/login')
}
