import { supabase } from '@/lib/supabase'
import { cookies } from 'next/headers'
import { dictionaries, LanguageCode } from '@/lib/dictionaries'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import DashboardClient from '@/components/DashboardClient'

export const revalidate = 0

export default async function Home() {
  const cookieStore = await cookies()
  const localeCookie = cookieStore.get('NEXT_LOCALE')?.value as LanguageCode
  const lang = localeCookie && dictionaries[localeCookie] ? localeCookie : 'cs'
  const t = dictionaries[lang]

  const { data: eshops } = await supabase.from('eshops').select('*').is('is_public', true)
  const { data: evaluations } = await supabase.from('evaluations').select('*')

  if (!eshops || !evaluations) {
    return <div className="p-8 text-center mt-20">Načítám data...</div>
  }

  const aggregatedData = eshops.map(eshop => {
    const shopEvals = evaluations.filter(e => e.eshop_id === eshop.id)
    if (shopEvals.length === 0) return null

    let totalWeight = 0
    let weightedScoreSum = 0
    shopEvals.forEach(ev => {
      const weight = ev.reviews_count && ev.reviews_count > 0 ? ev.reviews_count : 1
      totalWeight += weight
      weightedScoreSum += (ev.score * weight)
    })
    const avgScore = totalWeight > 0 ? (weightedScoreSum / totalWeight).toFixed(1) : "0.0"
    const allPros = shopEvals.flatMap(ev => ev.top_pros || [])
    const allCons = shopEvals.flatMap(ev => ev.top_cons || [])

    const getTop3 = (arr: string[]) => {
      const counts: Record<string, number> = {}
      arr.forEach(item => { counts[item] = (counts[item] || 0) + 1 })
      return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0])
    }

    return {
      id: eshop.id,
      name: eshop.name,
      logo_url: eshop.logo_url,
      homepage_url: eshop.homepage_url,
      score: parseFloat(avgScore),
      evaluationsCount: shopEvals.length,
      sourcesLabel: t.sources(shopEvals.length), // vyřešíme funkci server-side
      topPros: getTop3(allPros),
      topCons: getTop3(allCons)
    }
  }).filter(Boolean) as any[]

  aggregatedData.sort((a, b) => b.score - a.score)

  // Předáváme pouze plain strings — žádné funkce
  const dict = {
    title: t.title,
    subtitle: t.subtitle,
    rank: t.rank,
    subject: t.subject,
    score: t.score,
    pros: t.pros,
    cons: t.cons,
    missing: t.missing,
    empty: t.empty,
    footer: t.footer,
  }

  return (
    <main className="min-h-screen bg-white dark:bg-slate-950 transition-colors duration-300">
    <div className="max-w-6xl mx-auto p-8 font-sans relative">
      <LanguageSwitcher currentLang={lang} />
      <DashboardClient rows={aggregatedData} t={dict} />
    </div>
    </main>
  )
}
