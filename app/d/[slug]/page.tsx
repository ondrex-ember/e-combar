import { supabase } from '@/lib/supabase';
import { notFound } from 'next/navigation';
import Link from 'next/link'; // PŘIDÁNO PRO PŘECHODY

export default async function SharedDashboardPage({ 
  params,
  searchParams 
}: { 
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ detail?: string }>;
}) {
  const { slug } = await params; 
  // Načteme query parametry (jestli uživatel nechce detail konkrétního e-shopu)
  const resolvedSearchParams = await searchParams;
  const detailId = resolvedSearchParams?.detail;

  // 1. Přečteme konfiguraci z databáze
  const { data: dashboard, error: dashError } = await supabase
    .from('shared_dashboards')
    .select('*')
    .eq('slug', slug)
    .eq('is_published', true)
    .single();

  if (dashError || !dashboard) {
    notFound(); 
  }

  const config = dashboard.config;
  const isMulti = config.type === 'multi';

  // ==========================================
  // REŽIM A: TIER 4 DASHBOARD (HLAVNÍ MŘÍŽKA)
  // ==========================================
  if (isMulti && !detailId) {
    const items = config.items || [];
    const title = config.title || 'Srovnávací Dashboard';

    const fetchedItems = await Promise.all(items.map(async (item: any) => {
      const { data: eshop } = await supabase.from('eshops').select('name, logo_url').eq('id', item.eshop_id).single();
      const { data: evaluation } = await supabase.from('evaluations').select('score, top_pros, top_cons').eq('eshop_id', item.eshop_id).eq('source_name', item.source).single();
      return { eshop, evaluation, source: item.source, eshop_id: item.eshop_id };
    }));

    return (
      <main className="min-h-screen bg-slate-950 text-slate-200 p-4 md:p-10 font-sans">
        <div className="max-w-7xl mx-auto">
          <header className="mb-10 text-center border-b border-slate-800 pb-8">
            <h1 className="text-4xl md:text-5xl font-extrabold text-white mb-4 bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 to-purple-400">
              {title}
            </h1>
            <p className="text-slate-400 text-lg">Komplexní AI přehled sentimentu trhu</p>
          </header>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {fetchedItems.map((item, idx) => {
              if (!item.evaluation) return (
                <div key={idx} className="bg-slate-900 border border-slate-800 rounded-3xl p-6 text-center text-slate-500 italic flex items-center justify-center">
                  Data pro {item.eshop?.name || 'ID '+item.eshop_id} zatím chybí.
                </div>
              );

              const score = parseFloat(item.evaluation.score);
              const scoreColor = score >= 8 ? 'text-emerald-400' : score >= 5 ? 'text-amber-400' : 'text-rose-500';
              const topPro = item.evaluation.top_pros?.[0] || 'Bez výrazných kladů';
              const topCon = item.evaluation.top_cons?.[0] || 'Bez negativ';

              return (
                <div key={idx} className="bg-slate-900 border border-slate-800 rounded-3xl p-6 flex flex-col shadow-xl hover:border-indigo-500/50 transition-colors">
                  <div className="flex justify-between items-start mb-6">
                    <div className="flex items-center gap-3">
                      {item.eshop?.logo_url ? (
                        <img src={item.eshop.logo_url} alt="Logo" className="w-12 h-12 rounded-lg border border-slate-700 bg-white object-contain p-1" />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-xl">🏪</div>
                      )}
                      <div>
                        <h2 className="text-xl font-bold text-white">{item.eshop?.name}</h2>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-bold uppercase tracking-wider">
                          {item.source}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-center mb-8">
                    <div className={`text-6xl font-black tracking-tighter ${scoreColor}`}>
                      {score.toFixed(1)}
                    </div>
                    <div className="text-slate-500 text-sm mt-1">AI Skóre spokojenosti</div>
                  </div>

                  <div className="flex-1 space-y-3 text-sm mb-6">
                    <div className="bg-emerald-950/20 border border-emerald-900/50 p-3 rounded-xl">
                      <strong className="text-emerald-500 block mb-1">👍 Hlavní klad:</strong>
                      <span className="text-slate-300 line-clamp-2">{topPro}</span>
                    </div>
                    <div className="bg-rose-950/20 border border-rose-900/50 p-3 rounded-xl">
                      <strong className="text-rose-500 block mb-1">⚠️ Hlavní zápor:</strong>
                      <span className="text-slate-300 line-clamp-2">{topCon}</span>
                    </div>
                  </div>
                  
                  {/* MAGIE: Proklik přidá parametr do URL a zůstane na stejné stránce */}
                  <Link href={`/d/${slug}?detail=${item.eshop_id}`} className="w-full bg-slate-800 hover:bg-indigo-600 text-white font-bold py-3 rounded-xl transition-colors text-sm text-center block">
                    Detailní analýza
                  </Link>
                </div>
              )
            })}
          </div>
          <footer className="mt-16 text-center text-xs text-slate-600">
            Generováno technologií E-comBar AI Barometr
          </footer>
        </div>
      </main>
    );
  }

  // ==========================================
  // REŽIM B: DETAILNÍ KARTA (Z Tier 3 nebo po prokliku z Mřížky)
  // ==========================================
  
  let targetConfig;
  
  // Zjistíme, koho vlastně chceme zobrazit
  if (isMulti && detailId) {
    // Bezpečnostní pojistka: Detail jde otevřít jen u těch, co jsou v seznamu!
    const found = config.items.find((i: any) => i.eshop_id.toString() === detailId);
    if (!found) return <div className="p-10 text-white text-center">Tento e-shop není součástí dashboardu.</div>;
    targetConfig = found;
  } else {
    // Klasická Tier 3 karta s jedním e-shopem
    targetConfig = config;
  }

  const { eshop_id, source } = targetConfig;

  const { data: evaluation } = await supabase.from('evaluations').select('*').eq('eshop_id', eshop_id).eq('source_name', source).single();
  const { data: eshop } = await supabase.from('eshops').select('name, logo_url').eq('id', eshop_id).single();

  if (!evaluation) {
    return (
      <main className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-8">
        <div className="text-center p-10 bg-slate-900 rounded-2xl border border-slate-800 mb-6">
          <h2 className="text-2xl font-bold text-amber-500 mb-2">⏳ Čekáme na data</h2>
          <p className="text-slate-400">Pro {eshop?.name || 'tento e-shop'} zatím nebyla vypočítána žádná analýza.</p>
        </div>
        {isMulti && (
          <Link href={`/d/${slug}`} className="text-indigo-400 hover:text-indigo-300 font-bold">
            ← Zpět na přehled
          </Link>
        )}
      </main>
    );
  }

  const score = parseFloat(evaluation.score);
  const scoreColor = score >= 8 ? 'text-emerald-400' : score >= 5 ? 'text-amber-400' : 'text-rose-500';
  const lastUpdated = new Date(evaluation.created_at).toLocaleDateString('cs-CZ');

  return (
    <main className="min-h-screen bg-slate-950 text-slate-200 p-4 md:p-8 font-sans">
      <div className="max-w-4xl mx-auto">
        
        {/* Pokud jsme tu přes proklik z dashboardu, ukážeme tlačítko Zpět */}
        {isMulti && (
          <div className="mb-8">
            <Link href={`/d/${slug}`} className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-xl text-slate-300 font-bold transition-colors shadow-lg">
              ← Zpět na srovnávací Dashboard
            </Link>
          </div>
        )}

        <header className="mb-8 flex flex-col md:flex-row items-center justify-between border-b border-slate-800 pb-6">
          <div className="flex items-center gap-4 mb-4 md:mb-0">
            {eshop?.logo_url ? (
              <img src={eshop.logo_url} alt="Logo" className="w-16 h-16 rounded-xl border border-slate-700 bg-white object-contain p-1" />
            ) : (
              <div className="w-16 h-16 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-2xl">🏪</div>
            )}
            <div>
              <h1 className="text-3xl font-extrabold text-white">{eshop?.name || 'Neznámý e-shop'}</h1>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs px-2 py-1 rounded bg-indigo-900/50 text-indigo-300 font-bold uppercase tracking-wider border border-indigo-800/50">
                  {source}
                </span>
                <span className="text-sm text-slate-500">• Založeno na {evaluation.reviews_count} recenzích</span>
              </div>
            </div>
          </div>
          <div className="text-right text-sm text-slate-500">
            Poslední AI analýza:<br/>
            <strong className="text-slate-300">{lastUpdated}</strong>
          </div>
        </header>

        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 mb-8 shadow-2xl relative overflow-hidden text-center">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-500 via-indigo-500 to-emerald-500 opacity-50"></div>
          <h2 className="text-slate-400 font-bold tracking-widest uppercase text-sm mb-4">Celkové AI Skóre Spokojenosti</h2>
          <div className="flex items-center justify-center gap-4">
            <span className={`text-8xl md:text-[120px] font-black tracking-tighter ${scoreColor}`}>
              {score.toFixed(1)}
            </span>
            <span className="text-4xl md:text-6xl font-bold text-slate-700 self-end mb-4">/10</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="bg-emerald-950/20 border border-emerald-900/50 rounded-2xl p-6 shadow-lg">
            <h3 className="text-xl font-bold text-emerald-400 mb-4 flex items-center gap-2">
              <span className="bg-emerald-900/50 p-2 rounded-lg">👍</span> Co zákazníci nejvíce chválí
            </h3>
            <ul className="space-y-4">
              {(evaluation.top_pros || []).map((pro: string, idx: number) => (
                <li key={idx} className="flex items-start gap-3 text-slate-300">
                  <span className="text-emerald-500 mt-1 shrink-0">✓</span>
                  <span className="leading-relaxed line-clamp-5 text-ellipsis overflow-hidden">
                    {pro.length > 800 ? pro.substring(0, 800) + '...' : pro}
                  </span>
                </li>
              ))}
              {(!evaluation.top_pros || evaluation.top_pros.length === 0) && (
                <li className="text-slate-500 italic">Zatím nebyly detekovány jasné klady.</li>
              )}
            </ul>
          </div>

          <div className="bg-rose-950/20 border border-rose-900/50 rounded-2xl p-6 shadow-lg">
            <h3 className="text-xl font-bold text-rose-400 mb-4 flex items-center gap-2">
              <span className="bg-rose-900/50 p-2 rounded-lg">⚠️</span> Prostor pro zlepšení
            </h3>
            <ul className="space-y-4">
              {(evaluation.top_cons || []).map((con: string, idx: number) => (
                <li key={idx} className="flex items-start gap-3 text-slate-300">
                  <span className="text-rose-500 mt-1 shrink-0">✗</span>
                  <span className="leading-relaxed line-clamp-5 text-ellipsis overflow-hidden">
                    {con.length > 800 ? con.substring(0, 800) + '...' : con}
                  </span>
                </li>
              ))}
              {(!evaluation.top_cons || evaluation.top_cons.length === 0 || evaluation.top_cons[0] === 'Bez negativ') && (
                <li className="text-emerald-500/70 italic flex items-center gap-2">
                  <span>🎉</span> AI nenašla žádné opakující se problémy.
                </li>
              )}
            </ul>
          </div>
        </div>

        <footer className="mt-12 text-center text-xs text-slate-600">
          Generováno technologií E-comBar AI Barometr • Právo na změnu dat vyhrazeno.
        </footer>
      </div>
    </main>
  );
}
