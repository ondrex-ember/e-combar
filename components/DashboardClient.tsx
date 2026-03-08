'use client'
import Link from 'next/link'

type Row = {
  id: number
  name: string
  logo_url: string | null
  homepage_url: string | null
  score: number
  evaluationsCount: number
  sourcesLabel: string
  topPros: string[]
  topCons: string[]
}

type Dict = {
  title: string
  subtitle: string
  rank: string
  subject: string
  score: string
  pros: string
  cons: string
  missing: string
  empty: string
  footer: string
}

export default function DashboardClient({ rows, t }: { rows: Row[], t: Dict }) {
  return (
    <>
      <header className="mb-12 text-center mt-16">
        <h1 className="text-5xl font-extrabold text-indigo-600 dark:text-indigo-400 mb-3 tracking-tight italic font-serif">
          {t.title}
        </h1>
        <p className="text-slate-500 dark:text-slate-400 font-medium text-lg max-w-2xl mx-auto italic">
          {t.subtitle}
        </p>
      </header>

      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-100 dark:border-slate-800 overflow-hidden">

        {/* Záhlaví tabulky */}
        <div className="grid grid-cols-12 gap-4 bg-slate-50 dark:bg-slate-800 p-5 font-black text-[10px] text-slate-400 dark:text-slate-500 uppercase tracking-[0.2em] border-b border-slate-200 dark:border-slate-700">
          <div className="col-span-1 text-center">{t.rank}</div>
          <div className="col-span-3">{t.subject}</div>
          <div className="col-span-2 text-center">{t.score}</div>
          <div className="col-span-3">{t.pros}</div>
          <div className="col-span-3 text-right pr-4">{t.cons}</div>
        </div>

        {/* Řádky */}
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((row, index) => (
            <div
              key={row.id}
              className="grid grid-cols-12 gap-4 p-6 items-center hover:bg-indigo-50/30 dark:hover:bg-indigo-900/10 transition-all duration-300 group"
            >
              {/* Pořadí */}
              <div className="col-span-1 text-center">
                <span className="font-black text-slate-200 dark:text-slate-700 text-3xl group-hover:text-indigo-200 dark:group-hover:text-indigo-800 transition-colors">
                  {index + 1}.
                </span>
              </div>

              {/* Identita */}
              <div className="col-span-3 flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center overflow-hidden flex-shrink-0 shadow-sm group-hover:border-indigo-200 dark:group-hover:border-indigo-700 transition-colors">
                  {row.logo_url ? (
                    <img src={row.logo_url} alt="" className="w-full h-full object-contain p-1" />
                  ) : (
                    <span className="text-xl font-bold text-slate-300 dark:text-slate-600">{row.name[0]}</span>
                  )}
                </div>
                <div className="flex flex-col">
                  <Link
                    href={`/eshop/${row.id}`}
                    className="font-black text-lg text-slate-800 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors leading-tight"
                  >
                    {row.name}
                  </Link>
                  <div className="flex flex-col mt-1 gap-1">
                    {row.homepage_url && (
                      <a
                        href={row.homepage_url}
                        target="_blank"
                        className="text-[10px] font-bold text-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 flex items-center gap-1 uppercase tracking-wider transition-colors"
                      >
                        🌐 {new URL(row.homepage_url).hostname.replace('www.', '')}
                      </a>
                    )}
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                      {row.evaluationsCount} {row.sourcesLabel}
                    </div>
                  </div>
                </div>
              </div>

              {/* Skóre */}
              <div className="col-span-2 text-center">
                <div className={`inline-flex items-center justify-center w-16 h-16 rounded-2xl font-black text-2xl border-2 transform group-hover:scale-110 transition-transform shadow-sm ${
                  row.score >= 8 ? 'border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20'
                  : row.score >= 5 ? 'border-amber-200 dark:border-amber-700 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20'
                  : 'border-rose-200 dark:border-rose-700 text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-900/20'
                }`}>
                  {row.score.toFixed(1)}
                </div>
              </div>

              {/* Pozitiva */}
              <div className="col-span-3">
                <div className="flex flex-col gap-1.5">
                  {row.topPros.length > 0 ? row.topPros.slice(0, 2).map((pro, i) => (
                    <div key={i} className="text-[11px] leading-tight font-bold bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 px-2.5 py-1.5 rounded-md border border-emerald-100 dark:border-emerald-800 shadow-sm flex items-start gap-2 border-l-4 border-l-emerald-400">
                      <span className="text-emerald-400">+</span>
                      <span className="truncate" title={pro}>{pro}</span>
                    </div>
                  )) : <span className="text-[10px] text-slate-300 dark:text-slate-600 italic">{t.missing}</span>}
                </div>
              </div>

              {/* Negativa */}
              <div className="col-span-3 pr-4">
                <div className="flex flex-col gap-1.5">
                  {row.topCons.length > 0 ? row.topCons.slice(0, 2).map((con, i) => (
                    <div key={i} className="text-[11px] leading-tight font-bold bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 px-2.5 py-1.5 rounded-md border border-rose-100 dark:border-rose-900 shadow-sm flex items-start gap-2 border-l-4 border-l-rose-400 justify-end">
                      <span className="truncate text-right" title={con}>{con}</span>
                      <span className="text-rose-400">-</span>
                    </div>
                  )) : <span className="text-[10px] text-slate-300 dark:text-slate-600 italic text-right block w-full">{t.missing}</span>}
                </div>
              </div>
            </div>
          ))}

          {rows.length === 0 && (
            <div className="p-20 text-center text-slate-400 dark:text-slate-600 font-serif italic bg-slate-50 dark:bg-slate-800/50">
              {t.empty}
            </div>
          )}
        </div>
      </div>

      <footer className="mt-12 text-center text-slate-400 dark:text-slate-600 text-xs tracking-widest uppercase">
        © {new Date().getFullYear()} {t.footer}
      </footer>
    </>
  )
}