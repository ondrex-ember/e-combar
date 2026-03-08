import { cookies } from 'next/headers'
import { LanguageCode } from '@/lib/dictionaries'
import PrivateDashboardClient from './PrivateDashboardClient'

export const revalidate = 0

export default async function DashboardPage() {
  const cookieStore = await cookies()
  const localeCookie = cookieStore.get('NEXT_LOCALE')?.value as LanguageCode
  const lang = localeCookie || 'cs'

  return <PrivateDashboardClient lang={lang} />
}