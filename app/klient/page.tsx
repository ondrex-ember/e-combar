'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'

export default function ClientZonePage() {
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState('')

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

  // --- RENDER ---
  if (loading) return <div className="min-h-screen bg-slate-950 text-white p-10 flex items-center justify-center">Načítám klientskou zónu...</div>
  if (!user) return <div className="min-h-screen bg-slate-950 text-white p-10 flex items-center justify-center text-xl text-rose-500 font-bold">❌ Přístup odepřen. Nejste přihlášeni.</div>

  const inputCls = "w-full p-3 rounded-lg border bg-slate-900 border-slate-700 text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 font-sans p-4 md:p-10">
      <div className="max-w-3xl mx-auto">
        
        <header className="mb-10 text-center">
          <span className="text-amber-500 font-black tracking-widest uppercase text-sm border border-amber-500/30 px-3 py-1 rounded-full bg-amber-500/10">Premium Účet</span>
          <h1 className="text-4xl font-extrabold text-white mt-4">Klientská Zóna</h1>
          <p className="text-slate-400 mt-2">Spravujte svůj veřejný AI Barometr pro investory a zákazníky.</p>
        </header>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 md:p-8 shadow-2xl">
          
          {/* Pokud už má dashboard, ukážeme mu jeho fixní URL a skryjeme zadávání URL */}
          {myDashboard ? (
            <div className="mb-8 p-6 bg-emerald-950/20 border border-emerald-900/50 rounded-xl text-center">
              <h3 className="text-emerald-500 font-bold mb-2">Vaše veřejná adresa je aktivní:</h3>
              <a href={`/d/${myDashboard.slug}`} target="_blank" rel="noopener noreferrer" className="text-2xl md:text-3xl font-black text-white hover:text-emerald-400 transition-colors break-all">
                /d/{myDashboard.slug}
              </a>
              <p className="text-sm text-slate-500 mt-4">Tento odkaz je neměnný. Níže můžete kdykoliv změnit, jaká data se na něm zobrazují.</p>
            </div>
          ) : (
            <div className="mb-8">
              <label className="block text-sm font-bold mb-2 text-amber-400">1. Zvolte si svou unikátní URL adresu (Lze nastavit pouze jednou!)</label>
              <div className="flex items-center gap-2">
                <span className="text-slate-500 font-mono">/d/</span>
                <input type="text" placeholder="napr: cewe-report" className={inputCls} value={customSlug} onChange={e => setCustomSlug(e.target.value)} />
              </div>
            </div>
          )}

          <h2 className="text-lg font-bold text-slate-300 mb-4 border-b border-slate-800 pb-2">
            {myDashboard ? 'Změna zobrazovaných dat' : '2. Vyberte výchozí data k zobrazení'}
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
            className="w-full bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black py-4 rounded-xl shadow-lg transition-all transform hover:scale-[1.01]"
          >
            {myDashboard ? '🔄 Aktualizovat mou výlohu' : '🚀 Vytvořit můj Dashboard'}
          </button>

          {status && (
            <div className={`mt-6 p-4 rounded-lg text-center font-bold border ${status.includes('❌') ? 'bg-rose-950/30 text-rose-400 border-rose-900' : 'bg-emerald-950/30 text-emerald-400 border-emerald-900'}`}>
              {status}
            </div>
          )}
          
        </div>
      </div>
    </div>
  )
}
