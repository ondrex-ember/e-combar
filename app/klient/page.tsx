'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'

export default function ClientZonePage() {
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState('')

  // --- STAVY PRO TIER 4 DASHBOARDY ---
  const [multiTitle, setMultiTitle] = useState('')
  const [multiSlug, setMultiSlug] = useState('')
  const [multiItems, setMultiItems] = useState<any[]>([])
  const [multiEshop, setMultiEshop] = useState('')
  const [multiSource, setMultiSource] = useState('')

  // Data pro roletky
  const [eshops, setEshops] = useState<any[]>([])
  const [aggregators, setAggregators] = useState<any[]>([])

  // Klientský stav
  const [myDashboard, setMyDashboard] = useState<any>(null)
  
  // Formulář
  const [selectedEshop, setSelectedEshop] = useState('')
  const [selectedAggregator, setSelectedAggregator] = useState('')
  const [customSlug, setCustomSlug] = useState('')

  useEffect(() => {
    async function initClient() {
      // 1. Zjistíme, kdo je přihlášený
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setLoading(false)
        return
      }
      setUser(user)

      // 2. Načteme dostupné E-shopy a Zdroje (stejně jako v adminu)
      const { data: eData } = await supabase.from('eshops').select('*').order('name')
      setEshops(eData || [])
      const { data: aData } = await supabase.from('aggregators').select('*').order('name')
      setAggregators(aData || [])

      // 3. Podíváme se, jestli už má klient svůj dashboard
      const { data: dashData } = await supabase
        .from('shared_dashboards')
        .select('*')
        .eq('profile_id', user.id)
        .single()

      if (dashData) {
        setMyDashboard(dashData)
        setSelectedEshop(dashData.config?.eshop_id?.toString() || '')
        setSelectedAggregator(dashData.config?.source || '')
      }
      
      setLoading(false)
    }

    initClient()
  }, [])

  // --- ULOŽENÍ / AKTUALIZACE DASHBOARDU ---
  const handleSaveDashboard = async () => {
    if (!selectedEshop || !selectedAggregator) {
      setStatus("❌ Prosím vyberte E-shop i Zdroj dat.");
      return;
    }

    setStatus("💾 Ukládám...");
    const currentFilters = {
      eshop_id: parseInt(selectedEshop), 
      source: selectedAggregator  
    };

    // SCÉNÁŘ A: Klient už dashboard má -> Pouze AKTUALIZUJEME filtry (UPSERT/UPDATE)
    if (myDashboard) {
      const { error } = await supabase
        .from('shared_dashboards')
        .update({ config: currentFilters })
        .eq('id', myDashboard.id);

      if (error) {
        setStatus(`❌ Chyba: ${error.message}`);
      } else {
        setStatus("✅ Úspěch! Vaše výloha byla aktualizována novými daty.");
      }
      return;
    }

    // SCÉNÁŘ B: Klient dashboard ještě nemá -> VYTVÁŘÍME první a jediný záznam
    if (!customSlug) {
      setStatus("❌ Pro první vytvoření musíte zadat požadovanou URL adresu.");
      return;
    }

    const safeSlug = customSlug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');

    const { data: newDash, error } = await supabase
      .from('shared_dashboards')
      .insert({
        profile_id: user.id, // Pevné svázání s klientem!
        slug: safeSlug,
        config: currentFilters,
        is_published: true
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') setStatus(`❌ Adresa /d/${safeSlug} je již obsazená jiným klientem.`);
      else setStatus(`❌ Chyba: ${error.message}`);
    } else {
      setMyDashboard(newDash);
      setStatus(`🎉 Úspěch! Váš osobní dashboard byl vytvořen na adrese /d/${safeSlug}`);
    }
  }

  // --- TVORBA MULTI-DASHBOARDŮ (TIER 4) ---
  const handleAddMultiItem = () => {
    if (!multiEshop || !multiSource) return;
    const eshopName = eshops.find(e => e.id.toString() === multiEshop)?.name || 'Neznámý';
    setMultiItems([...multiItems, { eshop_id: parseInt(multiEshop), source: multiSource, name: eshopName }]);
    setMultiEshop(''); 
  }

  const handlePublishMulti = async () => {
    if (!multiTitle || !multiSlug || multiItems.length === 0) {
      setStatus('❌ Vyplňte Název, URL adresu a přidejte alespoň jeden e-shop.');
      return;
    }

    setStatus('💾 Ukládám Elite Dashboard...');
    const safeSlug = multiSlug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');

    const config = {
      type: 'multi',
      title: multiTitle,
      items: multiItems.map(item => ({ eshop_id: item.eshop_id, source: item.source }))
    };

    // MAGIE ZDE: Přiřazujeme dashboard konkrétnímu klientovi!
    const { error } = await supabase.from('shared_dashboards').insert({
      slug: safeSlug,
      config: config,
      is_published: true,
      profile_id: profile.id 
    });

    if (error) {
      if (error.code === '23505') setStatus('❌ Tato adresa už je zabraná. Zkuste jinou.');
      else setStatus(`❌ Chyba DB: ${error.message}`);
    } else {
      setStatus(`🎉 Úspěch! Váš Elite Dashboard žije na: /d/${safeSlug}`);
      setMultiTitle(''); setMultiSlug(''); setMultiItems([]);
      fetchData(); // Obnoví klientovi seznam jeho dashboardů
    }
  }

// --- RENDER ---
  if (loading) return <div className="min-h-screen bg-slate-950 text-white p-10 flex items-center justify-center">Načítám klientskou zónu...</div>
  if (!user) return <div className="min-h-screen bg-slate-950 text-white p-10 flex items-center justify-center text-xl text-rose-500 font-bold">❌ Přístup odepřen. Nejste přihlášeni.</div>

  const inputCls = "w-full p-3 rounded-lg border bg-slate-900 border-slate-700 text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 font-sans p-4 md:p-10">
      <div className="max-w-4xl mx-auto">
        
        <header className="mb-10 text-center">
          <span className="text-amber-500 font-black tracking-widest uppercase text-sm border border-amber-500/30 px-3 py-1 rounded-full bg-amber-500/10">
            {profile?.subscription_tier === 'elite' ? 'Elite Účet' : 'Premium Účet'}
          </span>
          <h1 className="text-4xl font-extrabold text-white mt-4">Klientská Zóna</h1>
          <p className="text-slate-400 mt-2">Spravujte svůj veřejný AI Barometr pro investory a zákazníky.</p>
        </header>

        {/* ======================================================== */}
        {/* SEKCE A: TIER 3 (PŮVODNÍ DETAILNÍ VÝLOHA PRO 1 E-SHOP)   */}
        {/* ======================================================== */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 md:p-8 shadow-2xl mb-8">
          
          {myDashboard ? (
            <div className="mb-8 p-6 bg-emerald-950/20 border border-emerald-900/50 rounded-xl text-center">
              <h3 className="text-emerald-500 font-bold mb-2">Vaše veřejná Detailní Karta je aktivní:</h3>
              <a href={`/d/${myDashboard.slug}`} target="_blank" rel="noopener noreferrer" className="text-2xl md:text-3xl font-black text-white hover:text-emerald-400 transition-colors break-all">
                /d/{myDashboard.slug}
              </a>
              <p className="text-sm text-slate-500 mt-4">Tento odkaz je neměnný. Níže můžete kdykoliv změnit, jaká data se na něm zobrazují.</p>
            </div>
          ) : (
            <div className="mb-8">
              <label className="block text-sm font-bold mb-2 text-amber-400">1. Zvolte si unikátní URL pro Detailní Kartu (Lze nastavit pouze jednou!)</label>
              <div className="flex items-center gap-2">
                <span className="text-slate-500 font-mono">/d/</span>
                <input type="text" placeholder="napr: cewe-report" className={inputCls} value={customSlug} onChange={e => setCustomSlug(e.target.value)} />
              </div>
            </div>
          )}

          <h2 className="text-lg font-bold text-slate-300 mb-4 border-b border-slate-800 pb-2">
            {myDashboard ? 'Změna zobrazovaných dat na Kartě' : '2. Vyberte výchozí data k zobrazení'}
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
            <div>
              <label className="block text-sm font-bold mb-2 text-slate-400">Sledovaný E-shop:</label>
              <select className={inputCls} value={selectedEshop} onChange={e => setSelectedEshop(e.target.value)}>
                <option value="">-- Vyberte firmu --</option>
                {eshops.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold mb-2 text-slate-400">Zdroj hodnocení:</label>
              <select className={inputCls} value={selectedAggregator} onChange={e => setSelectedAggregator(e.target.value)}>
                <option value="">-- Vyberte platformu --</option>
                {aggregators.map(a => <option key={a.id} value={a.name}>{a.name}</option>)}
              </select>
            </div>
          </div>

          <button 
            onClick={handleSaveDashboard}
            className="w-full bg-slate-800 hover:bg-slate-700 text-white font-black py-4 rounded-xl shadow-lg transition-all"
          >
            {myDashboard ? '🔄 Aktualizovat mou Kartu' : '🚀 Vytvořit mou Detailní Kartu'}
          </button>
        </div>

        {/* ======================================================== */}
        {/* SEKCE B: EXKLUZIVNÍ TIER 4 (SROVNÁVACÍ DASHBOARD)        */}
        {/* ======================================================== */}
        {profile?.subscription_tier === 'elite' && (
          <div className="p-6 md:p-8 rounded-2xl shadow-xl border border-amber-500/30 bg-gradient-to-br from-slate-900 to-slate-950 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-64 h-64 bg-amber-500/5 rounded-full blur-3xl"></div>
            
            <h2 className="font-extrabold text-2xl mb-2 text-transparent bg-clip-text bg-gradient-to-r from-amber-200 to-amber-500">
              👑 Elite Nástroj: Tvorba Srovnávacího Dashboardu
            </h2>
            <p className="text-slate-400 text-sm mb-6">Sestavte si vlastní analytickou mřížku trhu. Přidejte e-shopy a sledujte konkurenci na jedné obrazovce.</p>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6 relative z-10">
              <div>
                <label className="block text-xs font-bold mb-2 text-amber-500/70 uppercase tracking-wider">Hlavní nadpis stránky</label>
                <input type="text" placeholder="Např. Srovnání Fotolabů 2026" className={inputCls} value={multiTitle} onChange={e => setMultiTitle(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-bold mb-2 text-amber-500/70 uppercase tracking-wider">Nová URL Adresa</label>
                <div className="flex items-center">
                  <span className="px-4 py-3 text-sm border border-r-0 border-slate-700 rounded-l-lg bg-slate-900 text-slate-500 font-mono">/d/</span>
                  <input type="text" placeholder="muj-report-trhu" className={`${inputCls} rounded-l-none`} value={multiSlug} onChange={e => setMultiSlug(e.target.value)} />
                </div>
              </div>
            </div>

            <div className="p-5 rounded-xl mb-6 border border-slate-800 bg-slate-900/50 relative z-10">
              <h3 className="text-sm font-bold mb-4 text-slate-300">🛒 Nákupní košík e-shopů do mřížky</h3>
              <div className="flex flex-col md:flex-row gap-4 items-end mb-4">
                <div className="flex-1 w-full">
                  <select className={inputCls} value={multiEshop} onChange={e => setMultiEshop(e.target.value)}>
                    <option value="">-- Vyber E-shop --</option>
                    {eshops.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                  </select>
                </div>
                <div className="flex-1 w-full">
                  <select className={inputCls} value={multiSource} onChange={e => setMultiSource(e.target.value)}>
                    <option value="">-- Vyber Zdroj --</option>
                    {aggregators.map(a => <option key={a.id} value={a.name}>{a.name}</option>)}
                  </select>
                </div>
                <button onClick={handleAddMultiItem} className="bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white px-6 py-3 rounded-lg font-bold transition-colors">
                  + Přidat
                </button>
              </div>

              <div className="space-y-2">
                {multiItems.map((item, idx) => (
                  <div key={idx} className="flex justify-between items-center p-3 rounded-lg border border-slate-800 bg-slate-950">
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-slate-200">{item.name}</span>
                      <span className="text-[10px] px-2 py-1 rounded-md uppercase font-bold bg-slate-800 text-slate-400">{item.source}</span>
                    </div>
                    <button onClick={() => setMultiItems(multiItems.filter((_, i) => i !== idx))} className="text-rose-500 hover:text-rose-400 font-bold px-3 py-1 bg-rose-500/10 rounded-lg">Odebrat</button>
                  </div>
                ))}
              </div>
            </div>

            <button onClick={handlePublishMulti} className="w-full bg-gradient-to-r from-amber-600 to-orange-500 hover:from-amber-500 hover:to-orange-400 text-white px-6 py-4 rounded-xl font-black text-lg transition-all shadow-lg shadow-amber-900/20 relative z-10">
              🚀 Vytvořit Elite Dashboard
            </button>
          </div>
        )}

        {/* ======================================================== */}
        {/* SPOLEČNÝ STATUS (Chybové a úspěšné hlášky)               */}
        {/* ======================================================== */}
        {status && (
          <div className={`mt-8 p-4 rounded-xl text-center font-bold border ${status.includes('❌') ? 'bg-rose-950/30 text-rose-400 border-rose-900' : 'bg-emerald-950/30 text-emerald-400 border-emerald-900'}`}>
            {status}
          </div>
        )}
        
      </div>
    </div>
  )
}
