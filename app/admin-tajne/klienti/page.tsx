'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'

export default function AdminClientsPage() {
  const [loading, setLoading] = useState(true)
  const [profiles, setProfiles] = useState<any[]>([])
  const [dashboards, setDashboards] = useState<any[]>([])
  const [eshops, setEshops] = useState<any[]>([])
  const [status, setStatus] = useState('')

  useEffect(() => {
    fetchData()
  }, [])

const fetchData = async () => {
    setLoading(true)
    
    try {
      // 1. PŘIDÁNO: ?t=... a { cache: 'no-store' } brutálně zničí jakoukoliv cache
      const res = await fetch('/api/admin-crm?t=' + new Date().getTime(), { cache: 'no-store' })
      const data = await res.json()

      if (data.error) {
        setStatus(`❌ Chyba API: ${data.error}`)
      } else {
        if (data.profiles) setProfiles(data.profiles)
        if (data.dashboards) setDashboards(data.dashboards)
        if (data.eshops) setEshops(data.eshops)
        setStatus("") 
      }
    } catch (err: any) {
      setStatus(`❌ Selhalo spojení se serverem: ${err.message}`)
    }
      
    setLoading(false)
  }

  // --- NÁSTROJE PRO ADMINA ---
  const handleDeleteDashboard = async (dashId: string, slug: string) => {
    const heslo = window.prompt(`⚠️ POZOR! Mažete klientskou výlohu (/d/${slug}).\nPro potvrzení napište: SMAZAT`);
    if (heslo !== "SMAZAT") return;

    const { error } = await supabase.from('shared_dashboards').delete().eq('id', dashId)
    if (error) {
      setStatus(`❌ Chyba při mazání: ${error.message}`)
    } else {
      setStatus(`🗑️ Dashboard /d/${slug} byl trvale smazán.`)
      fetchData()
    }
  }

  const handleTogglePublish = async (dashId: string, currentStatus: boolean) => {
    const { error } = await supabase.from('shared_dashboards').update({ is_published: !currentStatus }).eq('id', dashId)
    if (!error) fetchData()
  }

  if (loading) return <div className="min-h-screen bg-slate-950 text-white p-10 flex items-center justify-center">Načítám CRM...</div>

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 font-sans p-8">
      <div className="max-w-7xl mx-auto">
        
        {/* HLAVIČKA A NAVIGACE */}
        <div className="flex items-center justify-between mb-8 pb-6 border-b border-slate-800">
          <div>
            <h1 className="text-3xl font-extrabold text-white">👥 Klientské CRM</h1>
            <p className="text-slate-400 mt-2">Přehled uživatelů, jejich tarifů a veřejných dashboardů.</p>
          </div>
          <Link href="/admin-tajne" className="bg-slate-800 hover:bg-slate-700 text-white px-6 py-3 rounded-xl font-bold transition-colors border border-slate-700">
            ← Zpět do Hlavního Velína
          </Link>
        </div>

    {status && (
          <div className={`mb-6 p-4 rounded-lg font-bold text-center border ${status.includes('❌') ? 'bg-rose-950/30 text-rose-400 border-rose-900' : 'bg-emerald-950/30 text-emerald-400 border-emerald-900'}`}>
            {status}
          </div>
        )}

        {/* TABULKA UŽIVATELŮ */}
        <div className="bg-slate-900 rounded-2xl shadow-xl border border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950 text-slate-400 uppercase font-bold text-xs tracking-wider">
                <tr>
                  <th className="px-6 py-4">Klient (E-mail)</th>
                  <th className="px-6 py-4">Tarif (Level)</th>
                  <th className="px-6 py-4">Hlavní E-shop</th>
                  <th className="px-6 py-4">Veřejný Dashboard (Výloha)</th>
                  <th className="px-6 py-4 text-right">Akce</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {profiles.map(prof => {
                  // Najdeme data klienta
                  const dash = dashboards.find(d => d.profile_id === prof.id)
                  const mainShop = eshops.find(e => e.id === prof.eshop_id)
                  
                  // Barvičky pro tarify
                  const isPremium = prof.subscription_tier === 'premium'
                  const isPro = prof.subscription_tier === 'pro'
                  
                  return (
                    <tr key={prof.id} className="hover:bg-slate-800/50 transition-colors">
                      <td className="px-6 py-4 font-medium text-white">{prof.email}</td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 rounded text-[10px] font-black uppercase tracking-widest ${
                          isPremium ? 'bg-amber-900/50 text-amber-400 border border-amber-700/50' : 
                          isPro ? 'bg-indigo-900/50 text-indigo-400 border border-indigo-700/50' : 
                          'bg-slate-800 text-slate-400 border border-slate-700'
                        }`}>
                          {prof.subscription_tier || 'basic'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-slate-400">
                        {mainShop ? mainShop.name : <span className="italic opacity-50">Nenastaveno</span>}
                      </td>
                      <td className="px-6 py-4">
                        {dash ? (
                          <div>
                            <a href={`/d/${dash.slug}`} target="_blank" rel="noopener noreferrer" className="font-bold text-indigo-400 hover:underline">
                              /d/{dash.slug}
                            </a>
                            <div className="text-xs text-slate-500 mt-1">
                              Zdroj: {dash.config?.source}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-600 italic">Nemá výlohu</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right">
                        {dash && (
                          <div className="flex items-center justify-end gap-3">
                            <button 
                              onClick={() => handleTogglePublish(dash.id, dash.is_published)}
                              className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition-all ${
                                dash.is_published 
                                ? 'bg-emerald-900/30 text-emerald-400 border-emerald-800 hover:bg-emerald-900/50' 
                                : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700'
                              }`}
                            >
                              {dash.is_published ? '🟢 ON' : '🔴 OFF'}
                            </button>
                            <button 
                              onClick={() => handleDeleteDashboard(dash.id, dash.slug)}
                              className="text-rose-500 hover:text-white hover:bg-rose-600 px-3 py-1.5 rounded-lg border border-transparent hover:border-rose-500 transition-all font-bold text-xs"
                              title="Smazat dashboard"
                            >
                              Smazat
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {profiles.length === 0 && (
            <div className="p-8 text-center text-slate-500 italic">
              V databázi zatím nejsou žádní klienti.
            </div>
          )}
        </div>

      </div>
    </div>
  )
}
