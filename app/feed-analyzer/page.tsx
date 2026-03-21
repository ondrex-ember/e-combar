'use client'
import { useState } from 'react'
import { FeedParser } from './lib/feedParser'
import { FeedAnalyzer } from './lib/feedAnalyzer'
import { ProductFeedItem, FeedHealthReport, ProductDistribution, TitleAnalysis } from './lib/feedTypes'

export default function FeedAnalyzerPage() {
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [health, setHealth] = useState<FeedHealthReport | null>(null)
  const [distribution, setDistribution] = useState<ProductDistribution | null>(null)
  const [titles, setTitles] = useState<TitleAnalysis | null>(null)

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setIsLoading(true); setError(''); setHealth(null); setDistribution(null); setTitles(null);

    try {
      const parser = new FeedParser();
      const analyzer = new FeedAnalyzer();
      
      // 1. Zpracování dat
      const products = await parser.parse(file);
      
      // 2. BI Analýza
      const healthReport = analyzer.analyze(products);
      const distReport = analyzer.analyzeDistribution(products);
      const titleReport = analyzer.analyzeTitles(products);

      setHealth(healthReport);
      setDistribution(distReport);
      setTitles(titleReport);
    } catch (err: any) {
      setError(err.message || 'Chyba při zpracování feedu.');
    } finally {
      setIsLoading(false);
    }
  }

  // Helper pro krásné grafy
  const renderBar = (label: string, value: number, max: number, color: string = 'bg-indigo-500', isCurrency = false) => {
    const pct = max > 0 ? (value / max) * 100 : 0;
    return (
      <div className="mb-3" key={label}>
        <div className="flex justify-between text-xs font-bold mb-1">
          <span className="text-slate-300 truncate pr-2">{label}</span>
          <span className="text-slate-400 shrink-0">{isCurrency ? `${value.toLocaleString('cs-CZ')} Kč` : value.toLocaleString('cs-CZ')}</span>
        </div>
        <div className="w-full bg-slate-800 rounded-full h-2">
          <div className={`h-2 rounded-full ${color} transition-all duration-1000`} style={{ width: `${Math.max(pct, 1)}%` }}></div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 p-8 font-sans">
      <div className="max-w-7xl mx-auto">
        
        {/* HEADER */}
        <div className="mb-8">
          <h1 className="text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-emerald-400 mb-2">
            Feed BI Analyzer
          </h1>
          <p className="text-slate-400">Nástroj pro hloubkovou datovou analýzu XML/CSV produktových feedů.</p>
        </div>

        {/* UPLOAD BOX */}
        <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl mb-8 shadow-xl">
          <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-slate-700 border-dashed rounded-xl cursor-pointer hover:bg-slate-800 transition-colors">
            <div className="flex flex-col items-center justify-center">
              <span className="text-4xl mb-2">{isLoading ? '⏳' : '📥'}</span>
              <p className="text-sm text-slate-400 font-bold">
                {isLoading ? 'Analyzuji miliony bajtů...' : 'Klikněte pro nahrání feedu (XML / CSV)'}
              </p>
            </div>
            <input type="file" accept=".xml,.csv" className="hidden" onChange={handleFileUpload} disabled={isLoading} />
          </label>
          {error && <div className="mt-4 p-4 bg-red-950/50 border border-red-800 text-red-400 rounded-lg text-sm font-bold text-center">🚨 {error}</div>}
        </div>

        {/* --- BI DASHBOARD --- */}
        {health && distribution && titles && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-6">
            
            {/* KPI KARTY */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800">
                <p className="text-xs text-slate-500 font-bold uppercase tracking-wider mb-1">Health Score</p>
                <p className={`text-4xl font-black ${health.overview.overallScore > 80 ? 'text-emerald-400' : health.overview.overallScore > 50 ? 'text-amber-400' : 'text-rose-400'}`}>
                  {health.overview.overallScore} / 100
                </p>
              </div>
              <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800">
                <p className="text-xs text-slate-500 font-bold uppercase tracking-wider mb-1">Celkem produktů</p>
                <p className="text-4xl font-black text-white">{health.overview.totalProducts.toLocaleString('cs-CZ')}</p>
              </div>
              <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800">
                <p className="text-xs text-slate-500 font-bold uppercase tracking-wider mb-1">Chybí obrázek</p>
                <p className="text-4xl font-black text-rose-400">{health.qualityIssues.imageIssues.missing}</p>
              </div>
              <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800">
                <p className="text-xs text-slate-500 font-bold uppercase tracking-wider mb-1">Průměrná délka názvu</p>
                <p className="text-4xl font-black text-blue-400">{Math.round(titles.averageLength)} znaků</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* DISTRIBUCE KATEGORIÍ (Top 5) */}
              <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800 lg:col-span-2">
                <h2 className="text-lg font-bold text-white mb-4">🗂️ Segmentace podle kategorií (Top)</h2>
                <div className="space-y-1">
                  {distribution.byCategory.slice(0, 6).map(cat => 
                    renderBar(cat.name || 'Nezařazeno', cat.count, distribution.byCategory[0]?.count || 1, 'bg-emerald-500')
                  )}
                </div>
              </div>

              {/* STAV ZÁSOB (Donut nahrazený progress bary pro čistotu) */}
              <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800">
                <h2 className="text-lg font-bold text-white mb-4">📦 Skladová dostupnost</h2>
                {renderBar('Skladem (In stock)', distribution.byAvailability['in stock'], health.overview.totalProducts, 'bg-emerald-500')}
                {renderBar('Vyprodáno (Out of stock)', distribution.byAvailability['out of stock'], health.overview.totalProducts, 'bg-rose-500')}
                {renderBar('Na cestě (Backorder)', distribution.byAvailability['backorder'], health.overview.totalProducts, 'bg-amber-500')}
                {renderBar('Předobjednávka', distribution.byAvailability['preorder'], health.overview.totalProducts, 'bg-blue-500')}
                {renderBar('Neznámé / Chybí tag', distribution.byAvailability['unknown'], health.overview.totalProducts, 'bg-slate-600')}
              </div>

            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              
              {/* ANALÝZA TITULKŮ (Histogram) */}
              <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800">
                <h2 className="text-lg font-bold text-white mb-4">📝 Distribuce délky titulků (Znaky)</h2>
                {titles.lengthDistribution.map(dist => {
                  const maxCount = Math.max(...titles.lengthDistribution.map(d => d.count));
                  // Červená barva pro nuly a extréměn dlouhé, modrá pro optimální
                  const color = (dist.range.includes('Chybí') || dist.range.includes('150+')) ? 'bg-rose-500' : 'bg-blue-500';
                  return renderBar(dist.range, dist.count, maxCount, color);
                })}
              </div>

              {/* CENOVÁ HLADINA */}
              <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800">
                <h2 className="text-lg font-bold text-white mb-4">💰 Rozložení cenových hladin</h2>
                {distribution.byPriceRange.map(range => {
                  const maxCount = Math.max(...distribution.byPriceRange.map(d => d.count));
                  return renderBar(`${range.range} Kč`, range.count, maxCount, 'bg-purple-500');
                })}
              </div>

            </div>

            {/* ACTIONABLE RECOMMENDATIONS */}
            <div className="bg-slate-900 p-6 rounded-2xl border border-slate-800">
              <h2 className="text-lg font-bold text-white mb-4">🎯 Akční doporučení (To-Do List)</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {health.recommendations.length === 0 ? (
                  <p className="text-emerald-400 font-bold p-4 bg-emerald-950/30 rounded-xl">Feed je v perfektní kondici! Žádná kritická doporučení.</p>
                ) : (
                  health.recommendations.map((rec, i) => (
                    <div key={i} className={`p-4 rounded-xl border-l-4 bg-slate-950/50 ${
                      rec.priority === 'critical' ? 'border-rose-500' : 
                      rec.priority === 'high' ? 'border-orange-500' : 'border-blue-500'
                    }`}>
                      <h3 className="font-bold text-white mb-1">{rec.issue}</h3>
                      <p className="text-sm text-slate-400 mb-2">{rec.action}</p>
                      <div className="flex justify-between items-center text-xs font-bold">
                        <span className="text-slate-500">Zasaženo: <span className="text-white">{rec.affectedProducts.toLocaleString('cs-CZ')} produktů</span></span>
                        <span className="text-emerald-400">Potenciál: {rec.estimatedRevenueLift}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>
        )}

      </div>
    </div>
  )
}
