'use client'
import { useState, useCallback, useRef } from 'react'

// ─── TYPES ────────────────────────────────────────────────────────────────────

interface ParsedRow {
  term: string
  matchType: string
  addedExcluded: string
  campaign: string
  adGroup: string
  clicks: number
  impr: number
  cost: number
  roas: number
  convValue: number
  convRate: number
  conversions: number
  costPerConv: number
  currency: string
}

interface NGram {
  token: string
  type: 'unigram' | 'bigram' | 'trigram'
  clicks: number
  impr: number
  cost: number
  conversions: number
  convValue: number
  termCount: number
  ctr: number
  cpc: number
  cpa: number
  roas: number
  convRate: number
}

type SortKey = 'cost' | 'clicks' | 'impr' | 'conversions' | 'roas' | 'cpa' | 'ctr' | 'convRate' | 'termCount'
type SortDir = 'asc' | 'desc'
type TabKey = 'unigram' | 'bigram' | 'trigram'
type ViewMode = 'all' | 'wasted' | 'winners'

// ─── STOP WORDS ───────────────────────────────────────────────────────────────

const STOP_WORDS = new Set([
  // CZ
  'a','aby','aj','ale','ani','az','bez','bude','by','byl','byla','bylo','byli',
  'co','coz','cu','dal','dalsi','do','ho','i','jak','jako','je','jeho','jej',
  'jeji','jejich','jen','jenz','ji','jich','jim','jimi','jine','jiz','jsem',
  'jsi','jsme','jsou','jste','k','ke','kdo','kdyz','ktera','ktere','kteri',
  'kterou','ktery','ktez','ma','me','mezi','mi','mne','mnou','muj','mu','my',
  'na','nad','nam','nas','nase','nasi','ne','nebo','neni','ni','nic','nim',
  'niz','no','o','od','on','ona','oni','ono','ony','pak','po','pod','pokud',
  'pro','proc','pri','pres','pred','primo','proto','prvni','pri','s','se',
  'si','sice','skrz','jsou','ta','tak','take','takze','tam','tato','te',
  'ten','ti','tim','to','toho','tom','toto','tu','tuto','ty','u','uz','v',
  've','vice','vs','vsak','vse','vsechny','z','za','ze','zda','zde','zpet',
  // SK
  'aj','ale','ani','az','bez','bo','bol','bola','boli','bude','by','co',
  'da','do','ho','i','ich','im','je','jeho','jej','jej','jen','ju','k','ke',
  'kto','lebo','len','ma','mi','mo','my','na','nad','nam','nas','nase','ne',
  'nebo','nie','nim','no','o','od','on','ona','oni','po','pod','pre','pri',
  'sa','si','sme','so','som','ste','su','ta','tak','tam','te','ten','ti',
  'to','tu','ty','u','uz','v','vam','vas','vase','vo','vsak','z','za','ze',
  // PL
  'a','aby','ale','ani','az','bez','bo','by','byl','byla','byli','co','czy',
  'dla','do','go','i','ich','im','ja','jak','jako','je','jego','jej','jest',
  'jeszcze','juz','k','kto','ku','lecz','mi','mnie','mo','my','na','nad',
  'nam','nas','ne','ni','nie','nim','no','o','od','on','ona','oni','ono',
  'po','pod','przed','przy','sie','so','su','ta','tak','tam','te','ten',
  'to','tu','ty','u','w','we','wiec','wszystko','z','za','ze','zo',
  // EN
  'a','an','and','are','as','at','be','been','by','for','from','had','has',
  'have','he','her','him','his','how','i','if','in','is','it','its','me',
  'my','of','on','or','our','out','she','so','than','that','the','their',
  'them','then','there','they','this','to','up','us','was','we','were',
  'what','when','which','who','will','with','you','your',
])

// ─── CSV PARSER ───────────────────────────────────────────────────────────────

function parseCSVLine(line: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      inQuotes = !inQuotes
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current.trim())
  return result
}

function parseNum(s: string): number {
  if (!s) return 0
  // remove thousand separators, handle % sign
  const cleaned = s.replace(/,/g, '').replace(/%/g, '').trim()
  const n = parseFloat(cleaned)
  return isNaN(n) ? 0 : n
}

function parseCSV(text: string): { rows: ParsedRow[]; dateRange: string; currency: string } {
  const lines = text.split('\n').map(l => l.replace(/\r$/, ''))
  let dateRange = ''
  let headerIdx = -1

  // Find header row — must contain both 'search term' AND 'clicks' to avoid matching the report title
  for (let i = 0; i < Math.min(10, lines.length); i++) {
    const lower = lines[i].toLowerCase()
    if (lower.includes('search term') && lower.includes('clicks') && lower.includes('match type')) {
      headerIdx = i
      break
    }
    if (lines[i].match(/^\d+ \w+ \d{4}/)) {
      dateRange = lines[i].trim()
    }
  }

  if (headerIdx === -1) throw new Error('Could not find header row. Make sure this is a Google Ads Search Terms report.')

  const headers = parseCSVLine(lines[headerIdx]).map(h => h.toLowerCase().trim())

  const col = (name: string) => headers.findIndex(h => h.includes(name))

  const idxTerm = col('search term')
  const idxMatch = col('match type')
  const idxAddedEx = col('added/excluded')
  const idxCampaign = col('campaign')
  const idxAdGroup = col('ad group')
  const idxClicks = col('clicks')
  const idxImpr = col('impr')
  const idxCost = col('cost')
  const idxRoas = col('roas')
  const idxConvValue = col('conv. value')
  const idxConvRate = col('conv. rate')
  const idxConversions = col('conversions')
  const idxCostPerConv = col('cost / conv')
  const idxCurrency = col('currency')

  if (idxTerm === -1) throw new Error('Search term column not found.')

  const rows: ParsedRow[] = []
  let currency = 'CZK'

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    const cells = parseCSVLine(line)
    if (cells.length < 3) continue

    const term = cells[idxTerm] || ''
    if (!term) continue

    const addedExcluded = idxAddedEx >= 0 ? cells[idxAddedEx] : 'None'

    const cur = idxCurrency >= 0 ? cells[idxCurrency] : 'CZK'
    if (cur) currency = cur

    rows.push({
      term: term.toLowerCase(),
      matchType: idxMatch >= 0 ? cells[idxMatch] : '',
      addedExcluded,
      campaign: idxCampaign >= 0 ? cells[idxCampaign] : '',
      adGroup: idxAdGroup >= 0 ? cells[idxAdGroup] : '',
      clicks: idxClicks >= 0 ? parseNum(cells[idxClicks]) : 0,
      impr: idxImpr >= 0 ? parseNum(cells[idxImpr]) : 0,
      cost: idxCost >= 0 ? parseNum(cells[idxCost]) : 0,
      roas: idxRoas >= 0 ? parseNum(cells[idxRoas]) : 0,
      convValue: idxConvValue >= 0 ? parseNum(cells[idxConvValue]) : 0,
      convRate: idxConvRate >= 0 ? parseNum(cells[idxConvRate]) : 0,
      conversions: idxConversions >= 0 ? parseNum(cells[idxConversions]) : 0,
      costPerConv: idxCostPerConv >= 0 ? parseNum(cells[idxCostPerConv]) : 0,
      currency: cur || 'CZK',
    })
  }

  return { rows, dateRange, currency }
}

// ─── TOKENIZER ────────────────────────────────────────────────────────────────

function tokenize(term: string): string[] {
  return term
    .toLowerCase()
    .split(/[\s\-_\/]+/)
    .map(t => t.replace(/[^a-záčďéěíňóřšťúůýžа-яёąćęłńóśźżа-яіїєґ0-9]/gi, ''))
    .filter(t => t.length >= 2 && !STOP_WORDS.has(t))
}

function buildNGrams(tokens: string[]): { unigrams: string[]; bigrams: string[]; trigrams: string[] } {
  const unigrams = tokens
  const bigrams = tokens.length >= 2 ? tokens.slice(0, -1).map((t, i) => `${t} ${tokens[i + 1]}`) : []
  const trigrams = tokens.length >= 3 ? tokens.slice(0, -2).map((t, i) => `${t} ${tokens[i + 1]} ${tokens[i + 2]}`) : []
  return { unigrams, bigrams, trigrams }
}

// ─── AGGREGATION ─────────────────────────────────────────────────────────────

function aggregateNGrams(rows: ParsedRow[], includeExcluded: boolean): Map<string, NGram> {
  const map = new Map<string, NGram>()

  for (const row of rows) {
    if (!includeExcluded && row.addedExcluded === 'Excluded') continue

    const tokens = tokenize(row.term)
    const { unigrams, bigrams, trigrams } = buildNGrams(tokens)

    const addToMap = (token: string, type: NGram['type']) => {
      const key = `${type}::${token}`
      const existing = map.get(key)
      if (existing) {
        existing.clicks += row.clicks
        existing.impr += row.impr
        existing.cost += row.cost
        existing.conversions += row.conversions
        existing.convValue += row.convValue
        existing.termCount += 1
      } else {
        map.set(key, {
          token,
          type,
          clicks: row.clicks,
          impr: row.impr,
          cost: row.cost,
          conversions: row.conversions,
          convValue: row.convValue,
          termCount: 1,
          ctr: 0, cpc: 0, cpa: 0, roas: 0, convRate: 0,
        })
      }
    }

    unigrams.forEach(t => addToMap(t, 'unigram'))
    bigrams.forEach(t => addToMap(t, 'bigram'))
    trigrams.forEach(t => addToMap(t, 'trigram'))
  }

  // Calculate derived metrics
  for (const ng of map.values()) {
    ng.ctr = ng.impr > 0 ? (ng.clicks / ng.impr) * 100 : 0
    ng.cpc = ng.clicks > 0 ? ng.cost / ng.clicks : 0
    ng.cpa = ng.conversions > 0 ? ng.cost / ng.conversions : 0
    ng.roas = ng.cost > 0 ? (ng.convValue / ng.cost) * 100 : 0
    ng.convRate = ng.clicks > 0 ? (ng.conversions / ng.clicks) * 100 : 0
  }

  return map
}

// ─── FORMATTING ──────────────────────────────────────────────────────────────

function fmt(n: number, type: 'num' | 'curr' | 'pct' | 'roas' | 'x', currency = 'CZK'): string {
  if (type === 'num') return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : n.toFixed(0)
  if (type === 'curr') return `${currency} ${n >= 1000 ? (n / 1000).toFixed(1) + 'k' : n.toFixed(0)}`
  if (type === 'pct') return `${n.toFixed(2)}%`
  if (type === 'roas') return `${n.toFixed(0)}%`
  if (type === 'x') return `${(n / 100).toFixed(2)}x`
  return n.toFixed(2)
}

// ─── EXPORT ───────────────────────────────────────────────────────────────────

function exportCSV(ngrams: NGram[], currency: string) {
  const header = 'Token,Type,Term Count,Clicks,Impressions,CTR,Cost,CPC,Conversions,Conv Rate,CPA,ROAS,Conv Value'
  const rows = ngrams.map(ng =>
    [
      `"${ng.token}"`,
      ng.type,
      ng.termCount,
      ng.clicks,
      ng.impr,
      ng.ctr.toFixed(2) + '%',
      ng.cost.toFixed(2),
      ng.cpc.toFixed(2),
      ng.conversions.toFixed(2),
      ng.convRate.toFixed(2) + '%',
      ng.cpa > 0 ? ng.cpa.toFixed(2) : '—',
      ng.roas.toFixed(0) + '%',
      ng.convValue.toFixed(2),
    ].join(',')
  )
  const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `ngram_cruncher_export_${Date.now()}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

function exportNegatives(ngrams: NGram[]) {
  const header = 'Keyword,Match Type,Campaign,Ad Group'
  const rows = ngrams.map(ng => `"${ng.token}",Broad Match,,`)
  const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `negative_keywords_${Date.now()}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

// ─── COMPONENT ────────────────────────────────────────────────────────────────

export default function NGramCruncherPage() {
  const [status, setStatus] = useState<'idle' | 'parsing' | 'done' | 'error'>('idle')
  const [error, setError] = useState('')
  const [dateRange, setDateRange] = useState('')
  const [currency, setCurrency] = useState('CZK')
  const [totalRows, setTotalRows] = useState(0)
  const [includeExcluded, setIncludeExcluded] = useState(false)
  const [minClicks, setMinClicks] = useState(0)
  const [minCost, setMinCost] = useState(0)
  const [activeTab, setActiveTab] = useState<TabKey>('unigram')
  const [viewMode, setViewMode] = useState<ViewMode>('all')
  const [sortKey, setSortKey] = useState<SortKey>('cost')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [search, setSearch] = useState('')
  const [allNGrams, setAllNGrams] = useState<Map<string, NGram>>(new Map())
  const [isDragging, setIsDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  // Summary stats
  const [summary, setSummary] = useState({ totalCost: 0, totalClicks: 0, totalConversions: 0, totalConvValue: 0 })

  const processFile = useCallback((file: File) => {
    if (!file.name.endsWith('.csv')) {
      setError('Please upload a .csv file')
      setStatus('error')
      return
    }
    setStatus('parsing')
    setError('')

    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string
        const { rows, dateRange: dr, currency: cur } = parseCSV(text)

        setDateRange(dr)
        setCurrency(cur)
        setTotalRows(rows.length)

        const totalCost = rows.reduce((s, r) => s + r.cost, 0)
        const totalClicks = rows.reduce((s, r) => s + r.clicks, 0)
        const totalConversions = rows.reduce((s, r) => s + r.conversions, 0)
        const totalConvValue = rows.reduce((s, r) => s + r.convValue, 0)
        setSummary({ totalCost, totalClicks, totalConversions, totalConvValue })

        const ngrams = aggregateNGrams(rows, includeExcluded)
        setAllNGrams(ngrams)
        setStatus('done')
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Parsing failed')
        setStatus('error')
      }
    }
    reader.readAsText(file, 'UTF-8')
  }, [includeExcluded])

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) processFile(file)
  }, [processFile])

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) processFile(file)
  }

  // Filter + sort ngrams for active tab
  const getFiltered = (tab: TabKey): NGram[] => {
    const result: NGram[] = []
    for (const ng of allNGrams.values()) {
      if (ng.type !== tab) continue
      if (ng.clicks < minClicks) continue
      if (ng.cost < minCost) continue
      if (search && !ng.token.includes(search.toLowerCase())) continue
      if (viewMode === 'wasted' && (ng.conversions > 0 || ng.cost < 10)) continue
      if (viewMode === 'winners' && ng.convRate < 1) continue
      result.push(ng)
    }
    result.sort((a, b) => {
      const av = a[sortKey] as number
      const bv = b[sortKey] as number
      return sortDir === 'desc' ? bv - av : av - bv
    })
    return result
  }

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(d => d === 'desc' ? 'asc' : 'desc')
    } else {
      setSortKey(key)
      setSortDir('desc')
    }
  }

  const filtered = status === 'done' ? getFiltered(activeTab) : []
  const wastedCount = status === 'done' ? [...allNGrams.values()].filter(ng => ng.cost > 50 && ng.conversions === 0).length : 0
  const winnersCount = status === 'done' ? [...allNGrams.values()].filter(ng => ng.convRate >= 2).length : 0

  const SortIcon = ({ k }: { k: SortKey }) => (
    <span className="ml-1 opacity-40 group-hover:opacity-100 transition-opacity">
      {sortKey === k ? (sortDir === 'desc' ? '↓' : '↑') : '↕'}
    </span>
  )

  const tabs: { key: TabKey; label: string; emoji: string }[] = [
    { key: 'unigram', label: 'Unigrams', emoji: '1️⃣' },
    { key: 'bigram', label: 'Bigrams', emoji: '2️⃣' },
    { key: 'trigram', label: 'Trigrams', emoji: '3️⃣' },
  ]

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans">
      
      {/* HEADER */}
      <div className="border-b border-slate-800 bg-slate-950/80 backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🍹</span>
            <div>
              <h1 className="text-lg font-bold text-white leading-none">Singapore Sling</h1>
              <p className="text-xs text-slate-500 mt-0.5">N-Gram Search Term Cruncher</p>
            </div>
          </div>
          {status === 'done' && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => exportCSV(filtered, currency)}
                className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors border border-slate-700"
              >
                ↓ Export CSV
              </button>
              <button
                onClick={() => exportNegatives(getFiltered(activeTab).filter(ng => ng.conversions === 0 && ng.cost > 20))}
                className="px-3 py-1.5 text-xs font-medium bg-red-950 hover:bg-red-900 text-red-300 rounded-lg transition-colors border border-red-900"
              >
                🚫 Export Negatives
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">

        {/* UPLOAD ZONE */}
        {status === 'idle' || status === 'error' ? (
          <div className="space-y-4">
            {/* Info banner */}
            <div className="p-4 bg-blue-950/40 border border-blue-900/50 rounded-xl text-sm text-blue-300 flex gap-3">
              <span className="text-lg shrink-0">💡</span>
              <div>
                <strong className="text-blue-200">Recommended: 90+ days</strong> — shorter periods may underrepresent low-volume n-grams. 
                Export from Google Ads UI → Reports → Search terms. Include: Search term, Match type, Clicks, Impr., Cost, Conversions, Conv. value.
              </div>
            </div>

            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={onDrop}
              onClick={() => fileRef.current?.click()}
              className={`
                relative border-2 border-dashed rounded-2xl p-16 text-center cursor-pointer transition-all
                ${isDragging
                  ? 'border-emerald-500 bg-emerald-950/20'
                  : 'border-slate-700 hover:border-slate-500 bg-slate-900/50 hover:bg-slate-900'
                }
              `}
            >
              <input ref={fileRef} type="file" accept=".csv" onChange={onFileChange} className="hidden" />
              <div className="text-5xl mb-4">📂</div>
              <p className="text-lg font-semibold text-slate-200">Drop your Search Terms CSV here</p>
              <p className="text-sm text-slate-500 mt-2">or click to browse · Google Ads EN export · All data stays in your browser</p>

              {/* Options */}
              <div className="mt-8 flex items-center justify-center gap-6 text-sm" onClick={e => e.stopPropagation()}>
                <label className="flex items-center gap-2 text-slate-400 cursor-pointer hover:text-slate-200 transition-colors">
                  <input
                    type="checkbox"
                    checked={includeExcluded}
                    onChange={e => setIncludeExcluded(e.target.checked)}
                    className="w-4 h-4 rounded accent-emerald-500"
                  />
                  Include Excluded terms
                </label>
                <div className="flex items-center gap-2 text-slate-400">
                  <span>Min clicks:</span>
                  <input
                    type="number"
                    value={minClicks}
                    onChange={e => setMinClicks(Number(e.target.value))}
                    className="w-16 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-white text-center text-sm"
                    min={0}
                  />
                </div>
                <div className="flex items-center gap-2 text-slate-400">
                  <span>Min cost:</span>
                  <input
                    type="number"
                    value={minCost}
                    onChange={e => setMinCost(Number(e.target.value))}
                    className="w-20 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-white text-center text-sm"
                    min={0}
                  />
                </div>
              </div>
            </div>

            {status === 'error' && (
              <div className="p-4 bg-red-950/40 border border-red-900 rounded-xl text-red-400 text-sm">
                ⚠️ {error}
              </div>
            )}
          </div>
        ) : status === 'parsing' ? (
          <div className="flex flex-col items-center justify-center py-32 gap-4">
            <div className="w-10 h-10 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-slate-400 text-sm">Crunching your search terms...</p>
          </div>
        ) : (
          <>
            {/* SUMMARY CARDS */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total Spend', value: fmt(summary.totalCost, 'curr', currency), sub: `${totalRows.toLocaleString()} rows` },
                { label: 'Total Clicks', value: fmt(summary.totalClicks, 'num'), sub: `${(summary.totalCost / summary.totalClicks).toFixed(2)} avg CPC` },
                { label: 'Conversions', value: summary.totalConversions.toFixed(1), sub: `${((summary.totalConversions / summary.totalClicks) * 100).toFixed(2)}% conv rate` },
                { label: 'Conv. Value / ROAS', value: fmt(summary.totalConvValue, 'curr', currency), sub: `${(summary.totalConvValue / summary.totalCost * 100).toFixed(0)}% ROAS` },
              ].map((card, i) => (
                <div key={i} className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                  <div className="text-xs text-slate-500 mb-1">{card.label}</div>
                  <div className="text-2xl font-bold text-white">{card.value}</div>
                  <div className="text-xs text-slate-500 mt-1">{card.sub}</div>
                </div>
              ))}
            </div>

            {/* DATE RANGE BADGE */}
            {dateRange && (
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 bg-slate-800 border border-slate-700 rounded-full text-xs text-slate-400">
                  📅 {dateRange}
                </span>
                {dateRange.includes('30') || dateRange.match(/\d+ days/) ? (
                  <span className="px-3 py-1 bg-amber-950/50 border border-amber-900/50 rounded-full text-xs text-amber-400">
                    ⚠️ Under 90 days — results may be statistically unreliable for low-volume n-grams
                  </span>
                ) : null}
              </div>
            )}

            {/* FILTERS ROW */}
            <div className="flex flex-wrap items-center gap-3">
              {/* Search */}
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm">🔍</span>
                <input
                  type="text"
                  placeholder="Filter tokens..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="pl-8 pr-4 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-slate-500"
                />
              </div>

              {/* Min clicks */}
              <div className="flex items-center gap-2 text-sm text-slate-400">
                <span>Min clicks:</span>
                <input
                  type="number"
                  value={minClicks}
                  onChange={e => setMinClicks(Number(e.target.value))}
                  className="w-16 px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white text-center text-sm focus:outline-none focus:border-slate-500"
                  min={0}
                />
              </div>

              {/* Min cost */}
              <div className="flex items-center gap-2 text-sm text-slate-400">
                <span>Min cost:</span>
                <input
                  type="number"
                  value={minCost}
                  onChange={e => setMinCost(Number(e.target.value))}
                  className="w-20 px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white text-center text-sm focus:outline-none focus:border-slate-500"
                  min={0}
                />
              </div>

              {/* View mode */}
              <div className="ml-auto flex rounded-lg overflow-hidden border border-slate-700">
                {([
                  { key: 'all', label: 'All' },
                  { key: 'wasted', label: `🔥 Wasted (${wastedCount})` },
                  { key: 'winners', label: `🏆 Winners (${winnersCount})` },
                ] as { key: ViewMode; label: string }[]).map(v => (
                  <button
                    key={v.key}
                    onClick={() => setViewMode(v.key)}
                    className={`px-3 py-2 text-xs font-medium transition-colors ${
                      viewMode === v.key
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            {/* TABS */}
            <div className="border-b border-slate-800">
              <div className="flex gap-1">
                {tabs.map(tab => {
                  const count = [...allNGrams.values()].filter(ng => ng.type === tab.key).length
                  return (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={`px-5 py-3 text-sm font-medium border-b-2 transition-colors ${
                        activeTab === tab.key
                          ? 'border-emerald-500 text-emerald-400'
                          : 'border-transparent text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {tab.emoji} {tab.label}
                      <span className="ml-2 text-xs opacity-60">{count.toLocaleString()}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* TABLE */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-950/60 text-slate-500 text-xs">
                    <tr>
                      <th className="p-3 text-left font-semibold w-8">#</th>
                      <th className="p-3 text-left font-semibold">Token</th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('termCount')}>
                        Terms <SortIcon k="termCount" />
                      </th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('cost')}>
                        Cost <SortIcon k="cost" />
                      </th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('clicks')}>
                        Clicks <SortIcon k="clicks" />
                      </th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('impr')}>
                        Impr. <SortIcon k="impr" />
                      </th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('ctr')}>
                        CTR <SortIcon k="ctr" />
                      </th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('cpa')}>
                        CPC <SortIcon k="cpa" />
                      </th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('conversions')}>
                        Conv. <SortIcon k="conversions" />
                      </th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('convRate')}>
                        Conv. Rate <SortIcon k="convRate" />
                      </th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('cpa')}>
                        CPA <SortIcon k="cpa" />
                      </th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('roas')}>
                        ROAS <SortIcon k="roas" />
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {filtered.slice(0, 500).map((ng, idx) => {
                      const isWasted = ng.cost > 50 && ng.conversions === 0
                      const isWinner = ng.convRate >= 2 && ng.conversions > 0
                      return (
                        <tr
                          key={ng.token}
                          className={`transition-colors hover:bg-slate-800/30 ${
                            isWasted ? 'bg-red-950/10' : isWinner ? 'bg-emerald-950/10' : ''
                          }`}
                        >
                          <td className="p-3 text-slate-600 text-xs">{idx + 1}</td>
                          <td className="p-3">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-slate-100">{ng.token}</span>
                              {isWasted && <span className="px-1.5 py-0.5 bg-red-500/20 text-red-400 rounded text-[10px] font-bold">WASTED</span>}
                              {isWinner && <span className="px-1.5 py-0.5 bg-emerald-500/20 text-emerald-400 rounded text-[10px] font-bold">WINNER</span>}
                            </div>
                          </td>
                          <td className="p-3 text-right text-slate-400">{ng.termCount}</td>
                          <td className="p-3 text-right font-semibold text-white">{fmt(ng.cost, 'curr', currency)}</td>
                          <td className="p-3 text-right text-slate-300">{fmt(ng.clicks, 'num')}</td>
                          <td className="p-3 text-right text-slate-400">{fmt(ng.impr, 'num')}</td>
                          <td className="p-3 text-right text-slate-300">{fmt(ng.ctr, 'pct')}</td>
                          <td className="p-3 text-right text-slate-400">{ng.clicks > 0 ? fmt(ng.cpc, 'curr', currency) : '—'}</td>
                          <td className="p-3 text-right text-slate-300">{ng.conversions.toFixed(1)}</td>
                          <td className={`p-3 text-right font-semibold ${ng.convRate >= 2 ? 'text-emerald-400' : ng.convRate > 0 ? 'text-slate-300' : 'text-slate-600'}`}>
                            {ng.clicks > 0 ? fmt(ng.convRate, 'pct') : '—'}
                          </td>
                          <td className={`p-3 text-right ${ng.cpa > 0 ? 'text-white' : 'text-slate-600'}`}>
                            {ng.cpa > 0 ? fmt(ng.cpa, 'curr', currency) : '—'}
                          </td>
                          <td className={`p-3 text-right font-bold ${ng.roas >= 400 ? 'text-emerald-400' : ng.roas > 0 ? 'text-slate-300' : 'text-slate-600'}`}>
                            {ng.roas > 0 ? fmt(ng.roas, 'x') : '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {filtered.length > 500 && (
                  <div className="p-4 text-center text-slate-500 text-xs border-t border-slate-800">
                    Showing top 500 of {filtered.length.toLocaleString()} results — use filters or export CSV for full dataset
                  </div>
                )}
                {filtered.length === 0 && (
                  <div className="p-12 text-center text-slate-500 text-sm">
                    No results match current filters
                  </div>
                )}
              </div>
            </div>

            {/* RESET */}
            <div className="flex justify-center pt-2">
              <button
                onClick={() => { setStatus('idle'); setAllNGrams(new Map()); setSearch('') }}
                className="px-4 py-2 text-sm text-slate-500 hover:text-slate-300 transition-colors"
              >
                ↩ Upload a different file
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
