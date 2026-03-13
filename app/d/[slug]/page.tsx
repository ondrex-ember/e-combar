import { supabase } from '@/lib/supabase';
import { notFound } from 'next/navigation';

export default async function SharedDashboardPage({ params }: { params: { slug: string } }) {
  // V Next.js 15+ se params musí "awaitovat", pokud máte starší, await můžete smazat
  const { slug } = await params; 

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

  const { eshop_id, source } = dashboard.config;

  // 2. Vytáhneme reálná data z tabulky evaluations podle uložených filtrů!
  const { data: evaluation } = await supabase
    .from('evaluations')
    .select('*')
    .eq('eshop_id', eshop_id)
    .eq('source_name', source)
    .single();

  // 3. Vytáhneme detaily o e-shopu (jméno a logo) pro hezkou hlavičku
  const { data: eshop } = await supabase
    .from('eshops')
    .select('name, logo_url')
    .eq('id', eshop_id)
    .single();

  // 4. Bezpečnostní pojistka, pokud data ještě neexistují
  if (!evaluation) {
    return (
      <main className="min-h-screen bg-slate-950 flex items-center justify-center p-8">
        <div className="text-center p-10 bg-slate-900 rounded-2xl border border-slate-800">
          <h2 className="text-2xl font-bold text-amber-500 mb-2">⏳ Čekáme na data</h2>
          <p className="text-slate-400">Tento dashboard je nastaven pro e-shop ID: {eshop_id} ({source}), ale zatím pro něj nebyla vypočítána žádná AI analýza.</p>
        </div>
      </main>
    );
  }

  // 5. Příprava dat pro zobrazení
  const score = parseFloat(evaluation.score);
  // Barva skóre podle výše (zelená, oranžová, červená)
  const scoreColor = score >= 8 ? 'text-emerald-400' : score >= 5 ? 'text-amber-400' : 'text-rose-500';
  const lastUpdated = new Date(evaluation.created_at).toLocaleDateString('cs-CZ');

  return (
    <main className="min-h-screen bg-slate-950 text-slate-200 p-4 md:p-8 font-sans">
      <div className="max-w-4xl mx-auto">
        
        {/* HLAVIČKA REPORTU */}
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

        {/* HLAVNÍ METRIKA (BAROMETR) */}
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

    {/* KLADY */}
          <div className="bg-emerald-950/20 border border-emerald-900/50 rounded-2xl p-6 shadow-lg">
            <h3 className="text-xl font-bold text-emerald-400 mb-4 flex items-center gap-2">
              <span className="bg-emerald-900/50 p-2 rounded-lg">👍</span> Co zákazníci nejvíce chválí
            </h3>
            <ul className="space-y-4">
              {(evaluation.top_pros || []).map((pro: string, idx: number) => (
                <li key={idx} className="flex items-start gap-3 text-slate-300">
                  <span className="text-emerald-500 mt-1 shrink-0">✓</span>
                  {/* Zde je ta magie: line-clamp-5 omezí text na 5 řádků a štědrý limit 800 znaků nás chrání před kódem */}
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

          {/* ZÁPORY */}
          <div className="bg-rose-950/20 border border-rose-900/50 rounded-2xl p-6 shadow-lg">
            <h3 className="text-xl font-bold text-rose-400 mb-4 flex items-center gap-2">
              <span className="bg-rose-900/50 p-2 rounded-lg">⚠️</span> Prostor pro zlepšení
            </h3>
            <ul className="space-y-4">
              {(evaluation.top_cons || []).map((con: string, idx: number) => (
                <li key={idx} className="flex items-start gap-3 text-slate-300">
                  <span className="text-rose-500 mt-1 shrink-0">✗</span>
                  {/* Zde je ta magie: line-clamp-5 omezí text na 5 řádků a štědrý limit 800 znaků nás chrání před kódem */}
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
