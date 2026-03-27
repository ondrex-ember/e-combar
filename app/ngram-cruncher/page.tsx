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
  costPct: number
  coverage: number
}

interface UserCategory {
  id: string
  name: string
  keywords: string[]
}

type SortKey = 'cost' | 'clicks' | 'impr' | 'conversions' | 'roas' | 'cpa' | 'ctr' | 'convRate' | 'termCount' | 'costPct' | 'coverage'
type SortDir = 'asc' | 'desc'
type TabKey = 'unigram' | 'bigram' | 'trigram'
type ViewMode = 'all' | 'wasted' | 'winners' | 'costly'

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
  'pro','proc','pri','pres','pred','primo','proto','prvni','s','se',
  'si','sice','skrz','ta','tak','take','takze','tam','tato','te',
  'ten','ti','tim','to','toho','tom','toto','tu','tuto','ty','u','uz','v',
  've','vice','vs','vsak','vse','vsechny','z','za','ze','zda','zde','zpet',
  // SK
  'aj','ale','ani','az','bez','bo','bol','bola','boli','bude','by','co',
  'da','do','ho','i','ich','im','je','jeho','jej','jen','ju','k','ke',
  'kto','lebo','len','ma','mi','mo','my','na','nad','nam','nas','nase','ne',
  'nebo','nie','nim','no','o','od','on','ona','oni','po','pod','pre','pri',
  'sa','si','sme','so','som','ste','su','ta','tak','tam','te','ten','ti',
  'to','tu','ty','u','uz','v','vam','vas','vase','vo','vsak','z','za','ze',
  // PL
  'aby','ale','ani','az','bez','bo','by','byl','byla','byli','co','czy',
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
  const cleaned = s.replace(/,/g, '').replace(/%/g, '').trim()
  const n = parseFloat(cleaned)
  return isNaN(n) ? 0 : n
}

function parseCSV(text: string): { rows: ParsedRow[]; dateRange: string; currency: string } {
  const lines = text.split('\n').map(l => l.replace(/\r$/, ''))
  let dateRange = ''
  let headerIdx = -1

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
    // Skip Google Ads footer summary rows (Total: Search terms, Total: Account, etc.)
    if (term.toLowerCase().startsWith('total:') || term.toLowerCase() === 'total') continue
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
    .map(t => t.replace(/[^a-záčďéěíňóřšťúůýžа-яёąćęłńóśźżіїєґ0-9]/gi, ''))
    .filter(t => t.length >= 2 && !STOP_WORDS.has(t))
}

function buildNGrams(tokens: string[]): { unigrams: string[]; bigrams: string[]; trigrams: string[] } {
  const unigrams = tokens
  const bigrams = tokens.length >= 2 ? tokens.slice(0, -1).map((t, i) => `${t} ${tokens[i + 1]}`) : []
  const trigrams = tokens.length >= 3 ? tokens.slice(0, -2).map((t, i) => `${t} ${tokens[i + 1]} ${tokens[i + 2]}`) : []
  return { unigrams, bigrams, trigrams }
}

// ─── AGGREGATION ─────────────────────────────────────────────────────────────

function aggregateNGrams(rows: ParsedRow[], includeExcluded: boolean, totalRows: number): Map<string, NGram> {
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
          token, type,
          clicks: row.clicks, impr: row.impr, cost: row.cost,
          conversions: row.conversions, convValue: row.convValue,
          termCount: 1,
          ctr: 0, cpc: 0, cpa: 0, roas: 0, convRate: 0, costPct: 0, coverage: 0,
        })
      }
    }

    unigrams.forEach(t => addToMap(t, 'unigram'))
    bigrams.forEach(t => addToMap(t, 'bigram'))
    trigrams.forEach(t => addToMap(t, 'trigram'))
  }

  // Total cost for % spend calc
  const totalCost = Array.from(map.values()).reduce((s, ng) => {
    // only sum unigrams to avoid double-counting — use raw row total instead
    return s
  }, 0)
  const rawTotalCost = rows.reduce((s, r) => s + r.cost, 0)

  for (const ng of map.values()) {
    ng.ctr = ng.impr > 0 ? (ng.clicks / ng.impr) * 100 : 0
    ng.cpc = ng.clicks > 0 ? ng.cost / ng.clicks : 0
    ng.cpa = ng.conversions > 0 ? ng.cost / ng.conversions : 0
    ng.roas = ng.cost > 0 ? (ng.convValue / ng.cost) * 100 : 0
    ng.convRate = ng.clicks > 0 ? (ng.conversions / ng.clicks) * 100 : 0
    ng.costPct = rawTotalCost > 0 ? (ng.cost / rawTotalCost) * 100 : 0
    ng.coverage = totalRows > 0 ? (ng.termCount / totalRows) * 100 : 0
  }

  return map
}

// ─── CATEGORY MATCHING ───────────────────────────────────────────────────────

function matchCategories(token: string, categories: UserCategory[]): UserCategory[] {
  return categories.filter(cat =>
    cat.name.trim() !== '' &&
    cat.keywords.some(kw => {
      const k = kw.trim().toLowerCase()
      return k !== '' && token.toLowerCase().includes(k)
    })
  )
}

// ─── FORMATTING ──────────────────────────────────────────────────────────────

function fmt(n: number, type: 'num' | 'curr' | 'pct' | 'x', currency = 'CZK'): string {
  if (type === 'num') return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : n.toFixed(0)
  if (type === 'curr') return `${currency} ${n >= 1000 ? (n / 1000).toFixed(1) + 'k' : n.toFixed(0)}`
  if (type === 'pct') return `${n.toFixed(2)}%`
  if (type === 'x') return `${(n / 100).toFixed(2)}x`
  return n.toFixed(2)
}

// ─── EXPORT ───────────────────────────────────────────────────────────────────

function exportCSV(ngrams: NGram[], currency: string) {
  const header = 'Token,Type,Term Count,Coverage %,Cost,% Spend,Clicks,Impressions,CTR,CPC,Conversions,Conv Rate,CPA,ROAS,Conv Value'
  const rows = ngrams.map(ng =>
    [
      `"${ng.token}"`,
      ng.type,
      ng.termCount,
      ng.coverage.toFixed(2) + '%',
      ng.cost.toFixed(2),
      ng.costPct.toFixed(2) + '%',
      ng.clicks,
      ng.impr,
      ng.ctr.toFixed(2) + '%',
      ng.cpc.toFixed(2),
      ng.conversions.toFixed(2),
      ng.convRate.toFixed(2) + '%',
      ng.cpa > 0 ? ng.cpa.toFixed(2) : '',
      ng.roas.toFixed(0) + '%',
      ng.convValue.toFixed(2),
    ].join(',')
  )
  const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `singapore_sling_export_${Date.now()}.csv`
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

const CATEGORY_COLORS = [
  { bg: 'bg-violet-500/20', text: 'text-violet-300', border: 'border-violet-500/30' },
  { bg: 'bg-sky-500/20', text: 'text-sky-300', border: 'border-sky-500/30' },
  { bg: 'bg-amber-500/20', text: 'text-amber-300', border: 'border-amber-500/30' },
  { bg: 'bg-rose-500/20', text: 'text-rose-300', border: 'border-rose-500/30' },
  { bg: 'bg-teal-500/20', text: 'text-teal-300', border: 'border-teal-500/30' },
]

export default function NGramCruncherPage() {
  const [status, setStatus] = useState<'idle' | 'parsing' | 'done' | 'error'>('idle')
  const [error, setError] = useState('')
  const [dateRange, setDateRange] = useState('')
  const [currency, setCurrency] = useState('CZK')
  const [totalRows, setTotalRows] = useState(0)
  const [includeExcluded, setIncludeExcluded] = useState(false)
  const [minClicks, setMinClicks] = useState(0)
  const [minCost, setMinCost] = useState(0)
  const [targetCpa, setTargetCpa] = useState<number | ''>('')
  const [targetRoas, setTargetRoas] = useState<number | ''>('')
  const [activeTab, setActiveTab] = useState<TabKey>('unigram')
  const [viewMode, setViewMode] = useState<ViewMode>('all')
  const [sortKey, setSortKey] = useState<SortKey>('cost')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [search, setSearch] = useState('')
  const [allNGrams, setAllNGrams] = useState<Map<string, NGram>>(new Map())
  const [isDragging, setIsDragging] = useState(false)
  const [showMethodology, setShowMethodology] = useState(false)
  const [showCategories, setShowCategories] = useState(false)
  const [categories, setCategories] = useState<UserCategory[]>([
    { id: '1', name: '', keywords: [] },
    { id: '2', name: '', keywords: [] },
    { id: '3', name: '', keywords: [] },
  ])
  const fileRef = useRef<HTMLInputElement>(null)
  const [summary, setSummary] = useState({ totalCost: 0, totalClicks: 0, totalConversions: 0, totalConvValue: 0 })

  // ─── Label logic ───────────────────────────────────────────────────────────

  const getLabel = (ng: NGram): 'wasted' | 'winner' | 'costly' | null => {
    const cpaTarget = typeof targetCpa === 'number' && targetCpa > 0 ? targetCpa : null
    const roasTarget = typeof targetRoas === 'number' && targetRoas > 0 ? targetRoas : null

    // WASTED: no conversions + meaningful spend
    const wastedThreshold = cpaTarget ? cpaTarget * 1.5 : 50
    if (ng.conversions === 0 && ng.cost >= wastedThreshold) return 'wasted'

    // COSTLY: has conversions but CPA > 3× target or ROAS < 0.3× target
    if (ng.conversions > 0) {
      if (cpaTarget && ng.cpa > cpaTarget * 3) return 'costly'
      if (roasTarget && ng.roas < roasTarget * 0.3) return 'costly'
    }

    // WINNER: conv rate ≥ threshold, and optionally within target
    const winnerRate = 2
    if (ng.convRate >= winnerRate && ng.conversions > 0) {
      if (cpaTarget && ng.cpa > cpaTarget) return null // good rate but over CPA
      if (roasTarget && ng.roas < roasTarget * 0.5) return null
      return 'winner'
    }

    return null
  }

  // ─── File processing ───────────────────────────────────────────────────────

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
        const ngrams = aggregateNGrams(rows, includeExcluded, rows.length)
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

  // ─── Filtering & sorting ───────────────────────────────────────────────────

  const getFiltered = (tab: TabKey): NGram[] => {
    const result: NGram[] = []
    for (const ng of allNGrams.values()) {
      if (ng.type !== tab) continue
      if (ng.clicks < minClicks) continue
      if (ng.cost < minCost) continue
      if (search && !ng.token.includes(search.toLowerCase())) continue
      const label = getLabel(ng)
      if (viewMode === 'wasted' && label !== 'wasted') continue
      if (viewMode === 'winners' && label !== 'winner') continue
      if (viewMode === 'costly' && label !== 'costly') continue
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

  const allArr = status === 'done' ? [...allNGrams.values()] : []
  const filtered = status === 'done' ? getFiltered(activeTab) : []
  const wastedCount = allArr.filter(ng => getLabel(ng) === 'wasted').length
  const winnersCount = allArr.filter(ng => getLabel(ng) === 'winner').length
  const costlyCount = allArr.filter(ng => getLabel(ng) === 'costly').length

  // ─── Category management ───────────────────────────────────────────────────

  const updateCategory = (id: string, field: 'name' | 'keywords', value: string) => {
    setCategories(prev => prev.map(cat =>
      cat.id === id
        ? { ...cat, [field]: field === 'keywords' ? value.split(',') : value }
        : cat
    ))
  }

  const addCategory = () => {
    if (categories.length >= 5) return
    setCategories(prev => [...prev, { id: Date.now().toString(), name: '', keywords: [] }])
  }

  const removeCategory = (id: string) => {
    setCategories(prev => prev.filter(c => c.id !== id))
  }

  const activeCategories = categories.filter(c => c.name.trim() !== '' && c.keywords.some(k => k.trim() !== ''))

  // ─── UI helpers ───────────────────────────────────────────────────────────

  const SortIcon = ({ k }: { k: SortKey }) => (
    <span className="ml-1 opacity-40 group-hover:opacity-100 transition-opacity">
      {sortKey === k ? (sortDir === 'desc' ? '↓' : '↑') : '↕'}
    </span>
  )

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'unigram', label: 'Unigrams' },
    { key: 'bigram', label: 'Bigrams' },
    { key: 'trigram', label: 'Trigrams' },
  ]

  // ─── RENDER ───────────────────────────────────────────────────────────────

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
          <div className="flex items-center gap-2">
            {status === 'done' && (
              <>
                <button
                  onClick={() => exportCSV(filtered, currency)}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors border border-slate-700"
                >
                  ↓ Export CSV
                </button>
                <button
                  onClick={() => exportNegatives(getFiltered(activeTab).filter(ng => getLabel(ng) === 'wasted'))}
                  className="px-3 py-1.5 text-xs font-medium bg-red-950 hover:bg-red-900 text-red-300 rounded-lg transition-colors border border-red-900"
                >
                  🚫 Export Negatives
                </button>
              </>
            )}
            <button
              onClick={() => setShowMethodology(v => !v)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-400 rounded-lg transition-colors border border-slate-700"
              title="Methodology & Sources"
            >
              ℹ️ Sources
            </button>
          </div>
        </div>

        {/* Methodology panel */}
        {showMethodology && (
          <div className="border-t border-slate-800 bg-slate-900/60 px-6 py-4 max-w-7xl mx-auto">
            <p className="text-xs text-slate-400 mb-2 font-semibold uppercase tracking-wider">Methodology & Research Sources</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-slate-500">
              {[
                { ref: 'Jurafsky & Martin, SLP3 Ch.3 (2026)', note: 'N-gram tokenization, MLE normalization, sparse data thresholds' },
                { ref: 'Setiawan, Maulidevi & Surendro — Data Science Journal (2024)', note: 'Min-DF/Max-DF optimization, term length impact on n-gram accuracy' },
                { ref: 'He, Jiang et al. — JCST (2022)', note: 'Hard matching vs semantic matching; user categories as manual semantic grouping' },
                { ref: 'Dasgupta et al. — HITgram, arXiv (2024)', note: 'Laplace smoothing & backoff — basis for sparse data warnings' },
                { ref: 'Filip Hvízdal — MarketingPPC.cz', note: 'CPA/ROAS decision thresholds, negative keyword methodology, dual-list approach' },
                { ref: 'Stefan Neefischer — Pemavor', note: 'Costly converter detection, restructure vs negate framework' },
              ].map((s, i) => (
                <div key={i} className="flex gap-2">
                  <span className="text-slate-600 shrink-0">•</span>
                  <span><span className="text-slate-400">{s.ref}</span> — {s.note}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">

        {/* UPLOAD ZONE */}
        {status === 'idle' || status === 'error' ? (
          <div className="space-y-4">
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
              className={`relative border-2 border-dashed rounded-2xl p-16 text-center cursor-pointer transition-all ${
                isDragging ? 'border-emerald-500 bg-emerald-950/20' : 'border-slate-700 hover:border-slate-500 bg-slate-900/50 hover:bg-slate-900'
              }`}
            >
              <input ref={fileRef} type="file" accept=".csv" onChange={onFileChange} className="hidden" />
              <div className="text-5xl mb-4">📂</div>
              <p className="text-lg font-semibold text-slate-200">Drop your Search Terms CSV here</p>
              <p className="text-sm text-slate-500 mt-2">or click to browse · Google Ads EN export · All data stays in your browser</p>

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
                  <input type="number" value={minClicks} onChange={e => setMinClicks(Number(e.target.value))}
                    className="w-16 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-white text-center text-sm" min={0} />
                </div>
                <div className="flex items-center gap-2 text-slate-400">
                  <span>Min cost:</span>
                  <input type="number" value={minCost} onChange={e => setMinCost(Number(e.target.value))}
                    className="w-20 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-white text-center text-sm" min={0} />
                </div>
              </div>
            </div>

            {status === 'error' && (
              <div className="p-4 bg-red-950/40 border border-red-900 rounded-xl text-red-400 text-sm">⚠️ {error}</div>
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
                { label: 'Total Clicks', value: fmt(summary.totalClicks, 'num'), sub: `${summary.totalClicks > 0 ? (summary.totalCost / summary.totalClicks).toFixed(2) : '—'} avg CPC` },
                { label: 'Conversions', value: summary.totalConversions.toFixed(1), sub: `${summary.totalClicks > 0 ? ((summary.totalConversions / summary.totalClicks) * 100).toFixed(2) : '0.00'}% conv rate` },
                { label: 'Conv. Value / ROAS', value: fmt(summary.totalConvValue, 'curr', currency), sub: `${summary.totalCost > 0 ? (summary.totalConvValue / summary.totalCost * 100).toFixed(0) : '0'}% ROAS` },
              ].map((card, i) => (
                <div key={i} className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                  <div className="text-xs text-slate-500 mb-1">{card.label}</div>
                  <div className="text-2xl font-bold text-white">{card.value}</div>
                  <div className="text-xs text-slate-500 mt-1">{card.sub}</div>
                </div>
              ))}
            </div>

            {/* DATE RANGE */}
            {dateRange && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-3 py-1 bg-slate-800 border border-slate-700 rounded-full text-xs text-slate-400">
                  📅 {dateRange}
                </span>
                {dateRange.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b.+\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i) === null && (
                  <span className="px-3 py-1 bg-amber-950/50 border border-amber-900/50 rounded-full text-xs text-amber-400">
                    ⚠️ Under 90 days — results may be statistically unreliable for low-volume n-grams
                  </span>
                )}
              </div>
            )}

            {/* CATEGORIES PANEL */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <button
                onClick={() => setShowCategories(v => !v)}
                className="w-full flex items-center justify-between px-5 py-3 hover:bg-slate-800/40 transition-colors"
              >
                <div className="flex items-center gap-2 text-sm font-medium text-slate-300">
                  <span>🏷️</span>
                  <span>Categories</span>
                  {activeCategories.length > 0 && (
                    <span className="text-xs text-slate-500">({activeCategories.length} active)</span>
                  )}
                </div>
                <span className="text-slate-600 text-xs">{showCategories ? '▲' : '▼'}</span>
              </button>

              {showCategories && (
                <div className="px-5 pb-5 border-t border-slate-800 space-y-3 pt-4">
                  <p className="text-xs text-slate-500">
                    Define your own categories and assign keywords. Tokens matching a category will be labelled in the table.
                    Keywords are matched as substrings — separate with commas.
                  </p>
                  {categories.map((cat, idx) => (
                    <div key={cat.id} className="flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${CATEGORY_COLORS[idx % CATEGORY_COLORS.length].bg} border ${CATEGORY_COLORS[idx % CATEGORY_COLORS.length].border}`}
                      />
                      <input
                        type="text"
                        placeholder="Category name..."
                        value={cat.name}
                        onChange={e => updateCategory(cat.id, 'name', e.target.value)}
                        className="w-36 px-2 py-1.5 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-600 focus:outline-none focus:border-slate-500"
                      />
                      <input
                        type="text"
                        placeholder="keywords, comma separated..."
                        value={cat.keywords.join(',')}
                        onChange={e => updateCategory(cat.id, 'keywords', e.target.value)}
                        className="flex-1 px-2 py-1.5 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-600 focus:outline-none focus:border-slate-500"
                      />
                      {categories.length > 1 && (
                        <button onClick={() => removeCategory(cat.id)} className="text-slate-600 hover:text-slate-400 text-xs px-1">✕</button>
                      )}
                    </div>
                  ))}
                  {categories.length < 5 && (
                    <button
                      onClick={addCategory}
                      className="text-xs text-slate-500 hover:text-slate-300 transition-colors mt-1"
                    >
                      + Add category
                    </button>
                  )}
                </div>
              )}
            </div>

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
                <input type="number" value={minClicks} onChange={e => setMinClicks(Number(e.target.value))}
                  className="w-16 px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white text-center text-sm focus:outline-none focus:border-slate-500" min={0} />
              </div>

              {/* Min cost */}
              <div className="flex items-center gap-2 text-sm text-slate-400">
                <span>Min cost:</span>
                <input type="number" value={minCost} onChange={e => setMinCost(Number(e.target.value))}
                  className="w-20 px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white text-center text-sm focus:outline-none focus:border-slate-500" min={0} />
              </div>

              {/* Target CPA */}
              <div className="flex items-center gap-2 text-sm text-slate-400">
                <span>Target CPA:</span>
                <input
                  type="number"
                  placeholder="—"
                  value={targetCpa}
                  onChange={e => setTargetCpa(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-20 px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white text-center text-sm focus:outline-none focus:border-amber-600"
                  min={0}
                />
              </div>

              {/* Target ROAS */}
              <div className="flex items-center gap-2 text-sm text-slate-400">
                <span>Target ROAS %:</span>
                <input
                  type="number"
                  placeholder="—"
                  value={targetRoas}
                  onChange={e => setTargetRoas(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-20 px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white text-center text-sm focus:outline-none focus:border-amber-600"
                  min={0}
                />
              </div>

              {/* View mode */}
              <div className="ml-auto flex rounded-lg overflow-hidden border border-slate-700">
                {([
                  { key: 'all', label: 'All' },
                  { key: 'wasted', label: `🔥 Wasted (${wastedCount})` },
                  { key: 'costly', label: `⚠️ Costly (${costlyCount})` },
                  { key: 'winners', label: `🏆 Winners (${winnersCount})` },
                ] as { key: ViewMode; label: string }[]).map(v => (
                  <button
                    key={v.key}
                    onClick={() => setViewMode(v.key)}
                    className={`px-3 py-2 text-xs font-medium transition-colors ${
                      viewMode === v.key ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'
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
                  const count = allArr.filter(ng => ng.type === tab.key).length
                  return (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={`relative px-5 py-3 text-sm font-medium border-b-2 transition-colors ${
                        activeTab === tab.key ? 'border-emerald-500 text-emerald-400' : 'border-transparent text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {tab.label}
                      <span className="ml-2 text-xs opacity-60">{count.toLocaleString()}</span>
                      {tab.key === 'trigram' && (
                        <span
                          className="ml-1 text-slate-600 cursor-help"
                          title="Trigrams have lower individual precision but high recall — rare but highly specific signals. Reliable only with 90+ days of data and termCount ≥ 2."
                        >ⓘ</span>
                      )}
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
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('coverage')}>
                        Coverage <SortIcon k="coverage" />
                      </th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('cost')}>
                        Cost <SortIcon k="cost" />
                      </th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('costPct')}>
                        % Spend <SortIcon k="costPct" />
                      </th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('clicks')}>
                        Clicks <SortIcon k="clicks" />
                      </th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('ctr')}>
                        CTR <SortIcon k="ctr" />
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
                      const label = getLabel(ng)
                      const isSparse = ng.termCount === 1
                      const catMatches = matchCategories(ng.token, activeCategories)
                      return (
                        <tr
                          key={`${ng.type}-${ng.token}`}
                          className={`transition-colors hover:bg-slate-800/30 ${
                            label === 'wasted' ? 'bg-red-950/10'
                            : label === 'costly' ? 'bg-amber-950/10'
                            : label === 'winner' ? 'bg-emerald-950/10'
                            : ''
                          }`}
                        >
                          <td className="p-3 text-slate-600 text-xs">{idx + 1}</td>
                          <td className="p-3">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-semibold text-slate-100">{ng.token}</span>
                              {label === 'wasted' && <span className="px-1.5 py-0.5 bg-red-500/20 text-red-400 rounded text-[10px] font-bold">WASTED</span>}
                              {label === 'winner' && <span className="px-1.5 py-0.5 bg-emerald-500/20 text-emerald-400 rounded text-[10px] font-bold">WINNER</span>}
                              {label === 'costly' && <span className="px-1.5 py-0.5 bg-amber-500/20 text-amber-400 rounded text-[10px] font-bold">COSTLY</span>}
                              {catMatches.map((cat, ci) => {
                                const colIdx = categories.findIndex(c => c.id === cat.id) % CATEGORY_COLORS.length
                                const col = CATEGORY_COLORS[colIdx]
                                return (
                                  <span key={cat.id} className={`px-1.5 py-0.5 ${col.bg} ${col.text} rounded text-[10px] font-medium border ${col.border}`}>
                                    {cat.name}
                                  </span>
                                )
                              })}
                            </div>
                          </td>
                          <td className="p-3 text-right text-slate-400">
                            <span className={isSparse ? 'text-amber-500' : ''} title={isSparse ? 'Single occurrence — statistically unreliable' : undefined}>
                              {ng.termCount}{isSparse ? ' ⚠' : ''}
                            </span>
                          </td>
                          <td className="p-3 text-right text-slate-500 text-xs">{ng.coverage.toFixed(2)}%</td>
                          <td className="p-3 text-right font-semibold text-white">{fmt(ng.cost, 'curr', currency)}</td>
                          <td className="p-3 text-right text-slate-400 text-xs">
                            <span className={ng.costPct >= 5 ? 'text-amber-400 font-semibold' : ''}>
                              {ng.costPct.toFixed(1)}%
                            </span>
                          </td>
                          <td className="p-3 text-right text-slate-300">{fmt(ng.clicks, 'num')}</td>
                          <td className="p-3 text-right text-slate-300">{fmt(ng.ctr, 'pct')}</td>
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
                  <div className="p-12 text-center text-slate-500 text-sm">No results match current filters</div>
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
