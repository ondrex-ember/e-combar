import { supabase } from '@/lib/supabase'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import { cookies } from 'next/headers'
import { dictionaries, LanguageCode } from '@/lib/dictionaries'
import EshopClient from '@/components/EshopClient'

export const revalidate = 0

export default async function EshopDetail({ params }: { params: { id: string } }) {
  const resolvedParams = await params
  const eshopId = resolvedParams.id

  const cookieStore = await cookies()
  const localeCookie = cookieStore.get('NEXT_LOCALE')?.value as LanguageCode
  const lang = localeCookie && dictionaries[localeCookie] ? localeCookie : 'cs'

  const { data: eshop } = await supabase.from('eshops').select('*').eq('id', eshopId).single()
  const { data: evals } = await supabase.from('evaluations').select('*').eq('eshop_id', eshopId).order('created_at', { ascending: false })

  if (!eshop) return <div className="p-8 text-center text-red-500 font-bold">E-shop nenalezen.</div>

  let totalWeight = 0
  let weightedScoreSum = 0
  evals?.forEach(ev => {
    const weight = ev.reviews_count && ev.reviews_count > 0 ? ev.reviews_count : 1
    totalWeight += weight
    weightedScoreSum += (ev.score * weight)
  })
  const avgScore = totalWeight > 0 ? (weightedScoreSum / totalWeight).toFixed(1) : 'N/A'
  const totalReviews = evals?.reduce((sum, ev) => sum + (ev.reviews_count || 0), 0) || 0

  return (
    <div className="relative">
      <div className="absolute top-0 right-0 z-50">
        <LanguageSwitcher currentLang={lang} />
      </div>
      <EshopClient eshop={eshop} evals={evals || []} avgScore={avgScore} totalReviews={totalReviews} />
    </div>
  )
}