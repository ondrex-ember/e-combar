'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { dictionaries, LanguageCode } from '@/lib/dictionaries'
import LanguageSwitcher from '@/components/LanguageSwitcher'

export default function PrivateDashboardClient({ lang }: { lang: LanguageCode }) {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<any>(null)
  const [profile, setProfile] = useState<any>(null)
  const [eshop, setEshop] = useState<any>(null)
  const [evals, setEvals] = useState<any[]>([])
  const [scoreInfo, setScoreInfo] = useState({ score: 'N/A', totalReviews: 0, audits: 0 })
  
  const [allEshops, setAllEshops] = useState<any[]>([])
  const [trackedShopsData, setTrackedShopsData] = useState<any[]>([])
  const [selectedNewTrack, setSelectedNewTrack] = useState('')
  // --- NOVÉ VIP STAVY ---
  const [vipUrl, setVipUrl] = useState('')
  const [isScraping, setIsScraping] = useState(false)

  const loadDashboardData = async (currentUser?: any) => {
    setLoading(true)
    const activeUser = currentUser || user
    if (!activeUser) return

    const { data: prof } = await supabase.from('profiles').select('*').eq('id', activeUser.id).single()
    setProfile(prof)

    const { data: catalog } = await supabase.from('eshops').select('*').order('name')
    if (catalog) setAllEshops(catalog)

    const { data: allEvals } = await supabase.from('evaluations').select('*')

    const calculateScore = (shopId: number) => {
      const shopEvals = allEvals?.filter(e => e.eshop_id === shopId) || []
      let totalWeight = 0; let weightedScoreSum = 0; let totalReviews = 0;
      shopEvals.forEach(ev => {
        const weight = ev.reviews_count && ev.reviews_count > 0 ? ev.reviews_count : 1
        totalReviews += (ev.reviews_count || 0)
        totalWeight += weight
        weightedScoreSum += (ev.score * weight)
      })
      return {
        score: totalWeight > 0 ? (weightedScoreSum / totalWeight).toFixed(1) : 'N/A',
        totalReviews,
        audits: shopEvals.length
      }
    }

    if (prof && prof.eshop_id && catalog) {
      const mainShop = catalog.find(s => s.id === prof.eshop_id)
      setEshop(mainShop)
      setScoreInfo(calculateScore(prof.eshop_id))
    }

    if (prof && prof.tracked_eshops && prof.tracked_eshops.length > 0 && catalog) {
      const trackedData = prof.tracked_eshops.map((id: number) => {
        const shop = catalog.find(s => s.id === id)
        if (!shop) return null
        return { ...shop, metrics: calculateScore(id) }
      }).filter(Boolean)
      
      trackedData.sort((a: any, b: any) => parseFloat(b.metrics.score) - parseFloat(a.metrics.score))
      setTrackedShopsData(trackedData)
    }
    setLoading(false)
  }

  useEffect(() => {
    const initAuth = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/login'); return }
      setUser(user)
      await loadDashboardData(user)
    }
    initAuth()
  }, [router])

  const handleAddTracked = async () => {
    if (!selectedNewTrack || !profile || !user) return
    const shopId = parseInt(selectedNewTrack)
    
    if (shopId === profile.eshop_id || (profile.tracked_eshops || []).includes(shopId)) {
      setSelectedNewTrack('')
      return
    }

    const newTrackedArray = [...(profile.tracked_eshops || []), shopId]
    const { error } = await supabase.from('profiles').update({ tracked_eshops: newTrackedArray }).eq('id', user.id)

    if (!error) {
      setSelectedNewTrack('')
      await loadDashboardData()
    }
  }

  // --- VIP BLESKOVÝ GOLEM ---
  const handleVipScrape = async () => {
    if (!vipUrl || !user || !profile) return
    setIsScraping(true)
    
    try {
      const res = await fetch('/api/vip-scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: vipUrl, userId: user.id })
      })
      
      const data = await res.json()

      if (!res.ok) {
        alert(`Chyba: ${data.error}`)
        setIsScraping(false)
        return
      }

      const newTrackedArray = [...(profile.tracked_eshops || []), data.newEshopId]
      const { error } = await supabase.from('profiles').update({ tracked_eshops: newTrackedArray }).eq('id', user.id)

      if (!error) {
        setVipUrl('') 
        await loadDashboardData() 
      }
    } catch (err) {
      alert("Došlo k chybě při komunikaci se serverem.")
    }
    setIsScraping(false)
  }

  const handleRemoveTracked = async (shopId: number) => {
    if (!profile || !user) return
    const newTrackedArray = profile.tracked_eshops.filter((id: number) => id !== shopId)
    const { error } = await supabase.from('profiles').update({ tracked_eshops: newTrackedArray }).eq('id', user.id)
    
    if (!error) {
      await loadDashboardData() 
    }
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/login')
  }

  if (loading && !profile) return <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500 font-bold">Načítám laboratoř...</div>

  // OPRAVA LOGIKY PRO PREMIUM TIER
  const isElite = profile?.subscription_tier === 'elite';
  const isPremium = profile?.subscription_tier === 'premium' || isElite;
  const isPro = profile?.subscription_tier === 'pro' || isPremium;
  const t = dictionaries[lang] || dictionaries['cs']

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors py-12 px-4 sm:px-6 lg:px-8 relative">
      <div className="absolute top-6 right-8 z-50">
        <LanguageSwitcher currentLang={lang} />
      </div>

      <div className="max-w-5xl mx-auto pt-8">
        <div className="flex flex-col md:flex-row justify-between items-center bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 mb-8 gap-4">
          <div>
            <h1 className="text-2xl font-black text-slate-800 dark:text-slate-100">{t.dash_welcome || 'Vítejte'}</h1>
            <div className="flex items-center gap-3 mt-2">
              <span className="text-slate-500 dark:text-slate-400 text-sm">{user?.email}</span>
              
              {/* VYLEPŠENÁ CEDULKA */}
              <span className={`px-2 py-0.5 rounded text-xs font-black uppercase tracking-wider ${
                isPremium ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400 border border-amber-200 dark:border-amber-800' :
                isPro ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800' : 
                'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
              }`}>
              {isElite ? (
  <span className="inline-flex items-center whitespace-nowrap text-xs font-black bg-amber-500/20 text-amber-500 px-3 py-1 rounded-full border border-amber-500/50 shadow-sm shadow-amber-500/10">
    LEVEL 4 (ELITE)
        </span>
      ) : isPremium ? (
        <span className="inline-flex items-center whitespace-nowrap text-xs font-black bg-amber-900/50 text-amber-400 px-3 py-1 rounded-full border border-amber-700/50">
          LEVEL 3 (PREMIUM)
        </span>
      ) : isPro ? (
        <span className="inline-flex items-center whitespace-nowrap text-xs font-black bg-indigo-900/50 text-indigo-400 px-3 py-1 rounded-full border border-indigo-700/50">
          LEVEL 2 (PRO)
        </span>
      ) : (
        <span className="inline-flex items-center whitespace-nowrap text-xs font-black bg-slate-800 text-slate-400 px-3 py-1 rounded-full border border-slate-700">
          LEVEL 1 (BASIC)
        </span>
      )}
              </span>
            </div>
          </div>
          <button onClick={handleLogout} className="bg-rose-100 hover:bg-rose-200 dark:bg-rose-900/30 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-400 px-4 py-2 rounded-lg font-bold text-sm transition-colors border border-rose-200 dark:border-rose-800">
            Odhlásit
          </button>
        </div>

        <div className="mb-12">
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-200 mb-4 pl-2">{t.dash_my_shop || 'Můj hlavní E-shop'}</h2>
          {eshop && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 shadow-sm border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-6">
                {eshop.logo_url && <img src={eshop.logo_url} alt="" className="w-16 h-16 rounded-xl border border-slate-200 dark:border-slate-700 object-contain bg-white dark:bg-slate-800 p-2" />}
                <div>
                  <h3 className="text-2xl font-black text-slate-800 dark:text-slate-100">{eshop.name}</h3>
                  <div className="text-sm text-slate-500 mt-1">Vzorek: {scoreInfo.totalReviews} recenzí ({scoreInfo.audits} auditů)</div>
                </div>
              </div>
              <div className={`text-4xl font-black ${parseFloat(scoreInfo.score) >= 8 ? 'text-emerald-500' : parseFloat(scoreInfo.score) >= 5 ? 'text-amber-500' : 'text-rose-500'}`}>
                {scoreInfo.score}
              </div>
            </div>
          )}
        </div>

        {/* --- NOVÝ VSTUP DO KLIENTSKÉ ZÓNY --- */}
        {isPremium && (
          <div className="mb-12 bg-gradient-to-r from-amber-900/40 to-orange-900/40 border border-amber-700/50 rounded-2xl p-8 shadow-lg flex flex-col md:flex-row items-center justify-between gap-6">
            <div>
              <h2 className="text-2xl font-black text-amber-400 mb-2 flex items-center gap-3">
                👑 Správa Veřejného Dashboardu
              </h2>
              <p className="text-amber-200/70 text-sm">Spravujte svůj fixní odkaz pro investory a zákazníky, vybírejte data k zobrazení.</p>
            </div>
            <Link href="/klient" className="bg-amber-500 hover:bg-amber-400 text-amber-950 px-8 py-4 rounded-xl font-black shadow-xl transition-transform hover:scale-105 whitespace-nowrap">
              Otevřít Klientskou zónu
            </Link>
          </div>
        )}

        <div className="relative">
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-200 mb-4 pl-2 flex items-center gap-2">
            {t.dash_tracked || 'Sledování konkurence'}
            {!isPro && <span className="text-xs bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 px-2 py-0.5 rounded font-black uppercase">{t.dash_pro_badge || 'PRO'}</span>}
          </h2>

          <div className={`bg-white dark:bg-slate-900 rounded-2xl p-8 shadow-sm border border-slate-200 dark:border-slate-800 min-h-[300px] ${!isPro ? 'overflow-hidden' : ''}`}>
            {isPro ? (
              <div>
                <div className="flex justify-between items-center mb-6">
                  <div className="flex gap-2 w-full max-w-md">
                  <select 
                  value={selectedNewTrack} 
                  onChange={(e) => setSelectedNewTrack(e.target.value)}
                  className="flex-1 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                  <option value="">-- Vyberte e-shop z katalogu --</option>
                  {allEshops
                  .filter(s => s.is_public !== false || s.id === profile?.eshop_id)
                  .map(s => (
                  <option 
                  key={s.id} 
                  value={s.id} 
                  disabled={s.id === profile?.eshop_id || (profile?.tracked_eshops || []).includes(s.id)}
                  >
                  {s.name} {s.id === profile?.eshop_id ? '(Váš)' : ''}
                  </option>
                  ))
                  }           
                  </select>
                    <button onClick={handleAddTracked} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg font-bold shadow-md transition-all">
                      {t.dash_add_competitor || '+ Přidat'}
                    </button>
                  </div>
                </div>

                <div className="mb-6 pt-6 border-t border-slate-200 dark:border-slate-800">
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                    Nebo vložte URL cizího e-shopu z Trustpilotu (VIP Blesková analýza ⚡)
                  </label>
                  
                  {isPremium ? (
                    <div className="flex gap-2 w-full max-w-2xl">
                      <input 
                        type="url"
                        placeholder="např. https://www.trustpilot.com/review/alza.cz"
                        value={vipUrl}
                        onChange={(e) => setVipUrl(e.target.value)}
                        className="flex-1 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        disabled={isScraping}
                      />
                      <button 
                        onClick={handleVipScrape} 
                        disabled={isScraping || !vipUrl}
                        className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-800 disabled:opacity-50 text-white px-6 py-2 rounded-lg font-bold shadow-md transition-all flex items-center gap-2 whitespace-nowrap"
                      >
                        {isScraping ? '⚙️ Analyzuji...' : '⚡ Bleskově analyzovat'}
                      </button>
                    </div>
                  ) : (
                    <div className="bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 rounded-xl p-4 flex items-center justify-between">
                      <span className="text-indigo-800 dark:text-indigo-300 font-medium">
                        Tato funkce je dostupná pouze v <strong>LEVEL 3 (PREMIUM)</strong>.
                      </span>
                      <button className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg font-bold text-sm shadow-md transition-all">
                        Odemknout bleskovou analýzu
                      </button>
                    </div>
                  )}
                </div>

                {trackedShopsData.length > 0 ? (
                  <div className="grid gap-4 mt-8">
                    {trackedShopsData.map((shop, index) => (
                      <div key={shop.id} className="flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-700 group">
                        <div className="flex items-center gap-4">
                          <span className="font-black text-slate-300 dark:text-slate-600 w-6 text-right">{index + 1}.</span>
                          <div>
                            <div className="font-bold text-slate-800 dark:text-slate-200">{shop.name}</div>
                            <div className="text-xs text-slate-500">Vzorek: {shop.metrics.totalReviews}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-6">
                           <div className={`text-2xl font-black ${parseFloat(shop.metrics.score) >= 8 ? 'text-emerald-500' : parseFloat(shop.metrics.score) >= 5 ? 'text-amber-500' : 'text-rose-500'}`}>
                            {shop.metrics.score}
                          </div>
                          <button onClick={() => handleRemoveTracked(shop.id)} className="text-slate-400 hover:text-rose-500 opacity-0 group-hover:opacity-100 transition-opacity font-bold text-sm">
                            Odstranit
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-12 text-center text-slate-400 dark:text-slate-500 font-medium italic mt-6">
                    {t.dash_no_competitors || 'Zatím nesledujete žádnou konkurenci.'}
                  </div>
                )}
              </div>
            ) : (
              <div className="relative h-full">
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center z-10">
                  <div className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-md p-8 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 max-w-md">
                    <div className="text-4xl mb-4">🚀</div>
                    <h3 className="text-2xl font-black text-slate-800 dark:text-slate-100 mb-2 font-serif italic">Level 2: Custom Velín</h3>
                    <button className="w-full mt-6 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-black py-3 px-6 rounded-lg shadow-lg transition-all transform hover:scale-105">
                      Zjistit více
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}
