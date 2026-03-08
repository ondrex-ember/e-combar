'use client'
import Link from 'next/link'

type Evaluation = {
  id: number
  created_at: string
  score: number
  source_name: string | null
  source_url: string | null
  reviews_count: number | null
  top_pros: string[] | null
  top_cons: string[] | null
}

type Eshop = { id: number; name: string }

export default function EshopClient({
  eshop, evals, avgScore, totalReviews
}: {
  eshop: Eshop
  evals: Evaluation[]
  avgScore: string
  totalReviews: number
}) {
  return (
    <main className="min-h-screen bg-white dark:bg-slate-950 transition-colors duration-300">
    <div className="max-w-5xl mx-auto p-8 font-sans text-slate-800 dark:text-slate-200">
      <Link href="/" className="inline-flex items-center text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 font-bold mb-8 transition-colors">
        ← Zpět na hlavní žebříček
      </Link>

      {/* HLAVIČKA */}
      <div className="bg-white dark:bg-slate-900 p-8 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 mb-8 flex flex-col md:flex-row justify-between items-center gap-6">
        <div>
          <h1 className="text-4xl font-black text-slate-900 dark:text-slate-100 mb-2">{eshop.name}</h1>
          <p className="text-slate-500 dark:text-slate-400 font-medium">Nezávislý audit sentimentu</p>
          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            <span className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-4 py-1.5 rounded-full font-bold shadow-sm border border-slate-200 dark:border-slate-700">
              📊 Analyzovaný vzorek: {totalReviews} recenzí
            </span>
            <span className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-4 py-1.5 rounded-full font-bold shadow-sm border border-slate-200 dark:border-slate-700">
              🔍 Počet auditů: {evals.length}
            </span>
          </div>
        </div>
        <div className={`flex flex-col items-center justify-center w-28 h-28 rounded-full font-black text-4xl border-4 shadow-md shrink-0 ${
          parseFloat(avgScore) >= 8 ? 'border-emerald-400 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20'
          : parseFloat(avgScore) >= 5 ? 'border-amber-400 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20'
          : 'border-rose-400 text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-900/20'
        }`}>
          {avgScore}
        </div>
      </div>

      <h2 className="text-2xl font-bold mb-6 text-slate-800 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 pb-2">
        Log měření (Audit Trail)
      </h2>

      <div className="grid gap-6">
        {evals.map((ev) => (
          <div key={ev.id} className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden transition-all hover:shadow-md">

            <div className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 p-5 flex flex-wrap justify-between items-center gap-4">
              <div>
                <div className="font-black text-lg text-indigo-700 dark:text-indigo-400 uppercase tracking-wide flex items-center gap-2">
                  {ev.source_name || 'Neznámý zdroj'}
                  {ev.source_url && (
                    <span className="bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 text-[10px] uppercase px-2 py-0.5 rounded-full font-black border border-emerald-200 dark:border-emerald-700 flex items-center gap-1">
                      <span className="text-xs">✓</span> Trusted Signal
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 font-medium flex flex-wrap gap-3 items-center">
                  <span className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 shadow-sm flex items-center gap-1">
                    📅 {new Date(ev.created_at).toLocaleString('cs-CZ')}
                  </span>
                  <span className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 shadow-sm flex items-center gap-1">
                    📦 Vzorek: <span className="font-bold text-slate-700 dark:text-slate-300">{ev.reviews_count || '?'}</span> hodnocení
                  </span>
                  {ev.source_url && (
                    <a href={ev.source_url} target="_blank" className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1 rounded-md flex items-center gap-1.5 ml-1 font-bold shadow-sm transition-all text-[11px]">
                      🔗 Ověřit původní data
                    </a>
                  )}
                </div>
              </div>
              <div className={`text-2xl font-black px-5 py-2 rounded-lg border shadow-sm ${
                ev.score >= 8 ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-700'
                : ev.score >= 5 ? 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-700'
                : 'bg-rose-50 dark:bg-rose-900/20 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-700'
              }`}>
                {ev.score}
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-0 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800">
              <div className="p-6 bg-emerald-50/20 dark:bg-emerald-900/5">
                <h3 className="text-[10px] font-black text-emerald-800 dark:text-emerald-400 uppercase mb-4 flex items-center gap-2 tracking-widest">
                  <span className="rounded-full w-4 h-4 flex items-center justify-center text-[10px]">+</span>
                  Extrahovaná pozitiva
                </h3>
                <div className="space-y-3">
                  {ev.top_pros?.map((pro, i) => (
                    <div key={i} className="text-sm text-emerald-950 dark:text-emerald-200 bg-white dark:bg-slate-800 p-3.5 rounded-lg border border-emerald-100 dark:border-emerald-800 shadow-sm max-h-32 overflow-y-auto leading-relaxed border-l-4 border-l-emerald-400">
                      {pro}
                    </div>
                  ))}
                  {(!ev.top_pros || ev.top_pros.length === 0) && (
                    <div className="text-sm text-slate-400 dark:text-slate-600 italic font-medium">Z tohoto vzorku nebyla vytažena žádná výrazná pozitiva.</div>
                  )}
                </div>
              </div>

              <div className="p-6 bg-rose-50/20 dark:bg-rose-900/5">
                <h3 className="text-[10px] font-black text-rose-800 dark:text-rose-400 uppercase mb-4 flex items-center gap-2 tracking-widest">
                  <span className="bg-rose-600 text-white rounded-full w-4 h-4 flex items-center justify-center text-[10px]">-</span>
                  Extrahovaná negativa
                </h3>
                <div className="space-y-3">
                  {ev.top_cons?.map((con, i) => (
                    <div key={i} className="text-sm text-rose-950 dark:text-rose-200 bg-white dark:bg-slate-800 p-3.5 rounded-lg border border-rose-100 dark:border-rose-800 shadow-sm max-h-32 overflow-y-auto leading-relaxed border-l-4 border-l-rose-400">
                      {con}
                    </div>
                  ))}
                  {(!ev.top_cons || ev.top_cons.length === 0) && (
                    <div className="text-sm text-slate-400 dark:text-slate-600 italic font-medium">Z tohoto vzorku nebyla vytažena žádná výrazná negativa.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}

        {evals.length === 0 && (
          <div className="text-center text-slate-500 dark:text-slate-600 py-12 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 font-medium italic">
            Tento e-shop zatím nemá žádná naměřená data v auditu.
          </div>
        )}
      </div>
    </div>
    </main>
  )
}