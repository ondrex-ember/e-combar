'use client'
import { useState, useCallback, useRef } from 'react'

// ─── TYPES ────────────────────────────────────────────────────────────────────

type DataSource = 'ads' | 'gsc'

interface AdsRow {
  term: string
  matchType: string
  addedExcluded: string
  clicks: number
  impr: number
  cost: number
  convValue: number
  conversions: number
  currency: string
}

interface GSCRow {
  term: string
  clicks: number
  impr: number
  ctr: number
  position: number
}

interface NGram {
  token: string
  type: 'unigram' | 'bigram' | 'trigram'
  clicks: number
  impr: number
  termCount: number
  ctr: number
  coverage: number
  // Ads-only
  cost: number
  conversions: number
  convValue: number
  cpc: number
  cpa: number
  roas: number
  convRate: number
  costPct: number
  // GSC-only
  avgPosition: number
  impressionPct: number
}

interface UserCategory {
  id: string
  name: string
  keywords: string[]
}

type SortKey = 'cost' | 'clicks' | 'impr' | 'conversions' | 'roas' | 'cpa' | 'ctr' |
  'convRate' | 'termCount' | 'costPct' | 'coverage' | 'avgPosition' | 'impressionPct'
type SortDir = 'asc' | 'desc'
type TabKey = 'unigram' | 'bigram' | 'trigram'
type AdsViewMode = 'all' | 'wasted' | 'winners' | 'costly'
type GSCViewMode = 'all' | 'highpotential' | 'lowposition'

// ─── STOP WORDS ───────────────────────────────────────────────────────────────

const STOP_WORDS = new Set([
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
  'aj','bo','bol','bola','boli','da','ich','im','ju','kto','lebo','len','mo',
  'nie','nim','sa','sme','so','som','ste','su','vam','vas','vase','vo',
  'czy','dla','go','ja','jego','jej','jest','jeszcze','juz','ku','lecz','mnie',
  'przed','przy','sie','wiec','wszystko','zo',
  'an','and','are','as','at','be','been','by','for','from','had','has',
  'have','he','her','him','his','how','if','in','is','it','its','me',
  'my','of','on','or','our','out','she','so','than','that','the','their',
  'them','then','there','they','this','to','up','us','was','we','were',
  'what','when','which','who','will','with','you','your',
])

// ─── SOURCE DETECTION ─────────────────────────────────────────────────────────

function detectSource(text: string): DataSource {
  const firstLines = text.split('\n').slice(0, 5).join('\n').toLowerCase()
  if (firstLines.includes('top queries') || (firstLines.includes('position') && !firstLines.includes('match type'))) return 'gsc'
  return 'ads'
}

// ─── CSV PARSER ───────────────────────────────────────────────────────────────

function parseCSVLine(line: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') { inQuotes = !inQuotes }
    else if (ch === ',' && !inQuotes) { result.push(current.trim()); current = '' }
    else { current += ch }
  }
  result.push(current.trim())
  return result
}

function parseNum(s: string): number {
  if (!s) return 0
  const n = parseFloat(s.replace(/,/g, '').replace(/%/g, '').trim())
  return isNaN(n) ? 0 : n
}

function parseAdsCSV(text: string): { rows: AdsRow[]; dateRange: string; currency: string } {
  const lines = text.split('\n').map(l => l.replace(/\r$/, ''))
  let dateRange = ''
  let headerIdx = -1

  for (let i = 0; i < Math.min(10, lines.length); i++) {
    const lower = lines[i].toLowerCase()
    if (lower.includes('search term') && lower.includes('clicks') && lower.includes('match type')) {
      headerIdx = i; break
    }
    if (lines[i].match(/^\d+ \w+ \d{4}/)) dateRange = lines[i].trim()
  }

  if (headerIdx === -1) throw new Error('Could not find header row. Make sure this is a Google Ads Search Terms report.')

  const headers = parseCSVLine(lines[headerIdx]).map(h => h.toLowerCase().trim())
  const col = (name: string) => headers.findIndex(h => h.includes(name))

  const idxTerm = col('search term')
  const idxMatch = col('match type')
  const idxAddedEx = col('added/excluded')
  const idxClicks = col('clicks')
  const idxImpr = col('impr')
  const idxCost = col('cost')
  const idxConvValue = col('conv. value')
  const idxConversions = col('conversions')
  const idxCurrency = col('currency')

  if (idxTerm === -1) throw new Error('Search term column not found.')

  const rows: AdsRow[] = []
  let currency = 'CZK'

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    const cells = parseCSVLine(line)
    if (cells.length < 3) continue
    const term = cells[idxTerm] || ''
    if (!term) continue
    if (term.toLowerCase().startsWith('total:') || term.toLowerCase() === 'total') continue
    const cur = idxCurrency >= 0 ? cells[idxCurrency] : 'CZK'
    if (cur) currency = cur
    rows.push({
      term: term.toLowerCase(),
      matchType: idxMatch >= 0 ? cells[idxMatch] : '',
      addedExcluded: idxAddedEx >= 0 ? cells[idxAddedEx] : 'None',
      clicks: idxClicks >= 0 ? parseNum(cells[idxClicks]) : 0,
      impr: idxImpr >= 0 ? parseNum(cells[idxImpr]) : 0,
      cost: idxCost >= 0 ? parseNum(cells[idxCost]) : 0,
      convValue: idxConvValue >= 0 ? parseNum(cells[idxConvValue]) : 0,
      conversions: idxConversions >= 0 ? parseNum(cells[idxConversions]) : 0,
      currency: cur || 'CZK',
    })
  }

  return { rows, dateRange, currency }
}

function parseGSCCSV(text: string): { rows: GSCRow[] } {
  const lines = text.split('\n').map(l => l.replace(/\r$/, ''))
  let headerIdx = -1

  for (let i = 0; i < Math.min(5, lines.length); i++) {
    const lower = lines[i].toLowerCase()
    if (lower.includes('quer') || lower.includes('click')) { headerIdx = i; break }
  }

  if (headerIdx === -1) throw new Error('Could not find header row in GSC export.')

  const headers = parseCSVLine(lines[headerIdx]).map(h => h.toLowerCase().trim())
  const col = (name: string) => headers.findIndex(h => h.includes(name))

  const idxQuery = col('quer')
  const idxClicks = col('click')
  const idxImpr = col('impr')
  const idxCtr = col('ctr')
  const idxPosition = col('position')

  if (idxQuery === -1) throw new Error('Query column not found in GSC export.')

  const rows: GSCRow[] = []
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    const cells = parseCSVLine(line)
    if (cells.length < 2) continue
    const term = cells[idxQuery] || ''
    if (!term) continue
    rows.push({
      term: term.toLowerCase(),
      clicks: idxClicks >= 0 ? parseNum(cells[idxClicks]) : 0,
      impr: idxImpr >= 0 ? parseNum(cells[idxImpr]) : 0,
      ctr: idxCtr >= 0 ? parseNum(cells[idxCtr]) : 0,
      position: idxPosition >= 0 ? parseNum(cells[idxPosition]) : 0,
    })
  }

  return { rows }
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

function makeEmptyNGram(token: string, type: NGram['type'], row: { clicks: number; impr: number; cost?: number; conversions?: number; convValue?: number }): NGram {
  return {
    token, type,
    clicks: row.clicks, impr: row.impr,
    cost: row.cost ?? 0, conversions: row.conversions ?? 0, convValue: row.convValue ?? 0,
    termCount: 1,
    ctr: 0, cpc: 0, cpa: 0, roas: 0, convRate: 0, costPct: 0, coverage: 0,
    avgPosition: 0, impressionPct: 0,
  }
}

function aggregateFromAds(rows: AdsRow[], includeExcluded: boolean): Map<string, NGram> {
  const map = new Map<string, NGram>()

  for (const row of rows) {
    if (!includeExcluded && row.addedExcluded === 'Excluded') continue
    const tokens = tokenize(row.term)
    const { unigrams, bigrams, trigrams } = buildNGrams(tokens)

    const add = (token: string, type: NGram['type']) => {
      const key = `${type}::${token}`
      const ex = map.get(key)
      if (ex) {
        ex.clicks += row.clicks; ex.impr += row.impr
        ex.cost += row.cost; ex.conversions += row.conversions
        ex.convValue += row.convValue; ex.termCount++
      } else {
        map.set(key, makeEmptyNGram(token, type, row))
      }
    }

    unigrams.forEach(t => add(t, 'unigram'))
    bigrams.forEach(t => add(t, 'bigram'))
    trigrams.forEach(t => add(t, 'trigram'))
  }

  const rawTotalCost = rows.reduce((s, r) => s + r.cost, 0)

  for (const ng of map.values()) {
    ng.ctr = ng.impr > 0 ? (ng.clicks / ng.impr) * 100 : 0
    ng.cpc = ng.clicks > 0 ? ng.cost / ng.clicks : 0
    ng.cpa = ng.conversions > 0 ? ng.cost / ng.conversions : 0
    ng.roas = ng.cost > 0 ? (ng.convValue / ng.cost) * 100 : 0
    ng.convRate = ng.clicks > 0 ? (ng.conversions / ng.clicks) * 100 : 0
    ng.costPct = rawTotalCost > 0 ? (ng.cost / rawTotalCost) * 100 : 0
    ng.coverage = rows.length > 0 ? (ng.termCount / rows.length) * 100 : 0
  }

  return map
}

function aggregateFromGSC(rows: GSCRow[]): Map<string, NGram> {
  const map = new Map<string, NGram>()
  const posWeightSum = new Map<string, number>()

  for (const row of rows) {
    const tokens = tokenize(row.term)
    const { unigrams, bigrams, trigrams } = buildNGrams(tokens)

    const add = (token: string, type: NGram['type']) => {
      const key = `${type}::${token}`
      const ex = map.get(key)
      if (ex) {
        ex.clicks += row.clicks; ex.impr += row.impr; ex.termCount++
        posWeightSum.set(key, (posWeightSum.get(key) || 0) + row.position * row.impr)
      } else {
        map.set(key, makeEmptyNGram(token, type, { clicks: row.clicks, impr: row.impr }))
        posWeightSum.set(key, row.position * row.impr)
      }
    }

    unigrams.forEach(t => add(t, 'unigram'))
    bigrams.forEach(t => add(t, 'bigram'))
    trigrams.forEach(t => add(t, 'trigram'))
  }

  const totalImpr = rows.reduce((s, r) => s + r.impr, 0)

  for (const [key, ng] of map.entries()) {
    ng.ctr = ng.impr > 0 ? (ng.clicks / ng.impr) * 100 : 0
    ng.avgPosition = ng.impr > 0 ? (posWeightSum.get(key) || 0) / ng.impr : 0
    ng.impressionPct = totalImpr > 0 ? (ng.impr / totalImpr) * 100 : 0
    ng.coverage = rows.length > 0 ? (ng.termCount / rows.length) * 100 : 0
  }

  return map
}

// ─── CATEGORY MATCHING ───────────────────────────────────────────────────────

function matchCategories(token: string, categories: UserCategory[]): UserCategory[] {
  return categories.filter(cat =>
    cat.name.trim() !== '' &&
    cat.keywords.some(kw => { const k = kw.trim().toLowerCase(); return k !== '' && token.includes(k) })
  )
}

// ─── FORMATTING ──────────────────────────────────────────────────────────────

function fmt(n: number, type: 'num' | 'curr' | 'pct' | 'x' | 'pos', currency = 'CZK'): string {
  if (type === 'num') return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : n.toFixed(0)
  if (type === 'curr') return `${currency} ${n >= 1000 ? (n / 1000).toFixed(1) + 'k' : n.toFixed(0)}`
  if (type === 'pct') return `${n.toFixed(2)}%`
  if (type === 'x') return `${(n / 100).toFixed(2)}x`
  if (type === 'pos') return n.toFixed(1)
  return n.toFixed(2)
}

// ─── EXPORT ───────────────────────────────────────────────────────────────────

function triggerDownload(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

function exportAdsCSV(ngrams: NGram[], currency: string) {
  const header = 'Token,Type,Term Count,Coverage %,Cost,% Spend,Clicks,Impressions,CTR,CPC,Conversions,Conv Rate,CPA,ROAS,Conv Value'
  const rows = ngrams.map(ng => [
    `"${ng.token}"`, ng.type, ng.termCount, ng.coverage.toFixed(2) + '%',
    ng.cost.toFixed(2), ng.costPct.toFixed(2) + '%', ng.clicks, ng.impr,
    ng.ctr.toFixed(2) + '%', ng.cpc.toFixed(2), ng.conversions.toFixed(2),
    ng.convRate.toFixed(2) + '%', ng.cpa > 0 ? ng.cpa.toFixed(2) : '',
    ng.roas.toFixed(0) + '%', ng.convValue.toFixed(2),
  ].join(','))
  triggerDownload([header, ...rows].join('\n'), `singapore_sling_ads_${Date.now()}.csv`)
}

function exportGSCCSV(ngrams: NGram[]) {
  const header = 'Token,Type,Term Count,Coverage %,Impressions,% Impressions,Clicks,CTR,Avg Position'
  const rows = ngrams.map(ng => [
    `"${ng.token}"`, ng.type, ng.termCount, ng.coverage.toFixed(2) + '%',
    ng.impr, ng.impressionPct.toFixed(2) + '%', ng.clicks,
    ng.ctr.toFixed(2) + '%', ng.avgPosition.toFixed(1),
  ].join(','))
  triggerDownload([header, ...rows].join('\n'), `singapore_sling_gsc_${Date.now()}.csv`)
}

function exportNegatives(ngrams: NGram[]) {
  const header = 'Keyword,Match Type,Campaign,Ad Group'
  const rows = ngrams.map(ng => `"${ng.token}",Broad Match,,`)
  triggerDownload([header, ...rows].join('\n'), `negative_keywords_${Date.now()}.csv`)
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
  const [source, setSource] = useState<DataSource>('ads')
  const [dateRange, setDateRange] = useState('')
  const [currency, setCurrency] = useState('CZK')
  const [totalRows, setTotalRows] = useState(0)
  const [includeExcluded, setIncludeExcluded] = useState(false)
  const [minClicks, setMinClicks] = useState(0)
  const [minCost, setMinCost] = useState(0)
  const [targetCpa, setTargetCpa] = useState<number | ''>('')
  const [targetRoas, setTargetRoas] = useState<number | ''>('')
  const [activeTab, setActiveTab] = useState<TabKey>('unigram')
  const [adsViewMode, setAdsViewMode] = useState<AdsViewMode>('all')
  const [gscViewMode, setGscViewMode] = useState<GSCViewMode>('all')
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
  const [summary, setSummary] = useState({
    totalCost: 0, totalClicks: 0, totalConversions: 0, totalConvValue: 0,
    totalImpr: 0, avgCtr: 0, avgPosition: 0,
  })
  const fileRef = useRef<HTMLInputElement>(null)

  // ─── Label logic ───────────────────────────────────────────────────────────

  const getAdsLabel = useCallback((ng: NGram): 'wasted' | 'winner' | 'costly' | null => {
    const cpaTarget = typeof targetCpa === 'number' && targetCpa > 0 ? targetCpa : null
    const roasTarget = typeof targetRoas === 'number' && targetRoas > 0 ? targetRoas : null
    const wastedThreshold = cpaTarget ? cpaTarget * 1.5 : 50
    if (ng.conversions === 0 && ng.cost >= wastedThreshold) return 'wasted'
    if (ng.conversions > 0) {
      if (cpaTarget && ng.cpa > cpaTarget * 3) return 'costly'
      if (roasTarget && ng.roas < roasTarget * 0.3) return 'costly'
    }
    if (ng.convRate >= 2 && ng.conversions > 0) {
      if (cpaTarget && ng.cpa > cpaTarget) return null
      if (roasTarget && ng.roas < roasTarget * 0.5) return null
      return 'winner'
    }
    return null
  }, [targetCpa, targetRoas])

  const getGSCLabel = useCallback((ng: NGram, avgCtr: number): 'highpotential' | 'lowposition' | null => {
    if (ng.avgPosition > 10 && ng.clicks > 0) return 'lowposition'
    if (ng.impr > 10 && ng.ctr < avgCtr * 0.5) return 'highpotential'
    return null
  }, [])

  // ─── File processing ───────────────────────────────────────────────────────

  const processFile = useCallback((file: File) => {
    if (!file.name.endsWith('.csv')) { setError('Please upload a .csv file'); setStatus('error'); return }
    setStatus('parsing'); setError('')

    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string
        const detectedSource = detectSource(text)
        setSource(detectedSource)

        if (detectedSource === 'gsc') {
          const { rows } = parseGSCCSV(text)
          setTotalRows(rows.length)
          const totalClicks = rows.reduce((s, r) => s + r.clicks, 0)
          const totalImpr = rows.reduce((s, r) => s + r.impr, 0)
          const avgCtr = totalImpr > 0 ? (totalClicks / totalImpr) * 100 : 0
          const avgPosition = totalImpr > 0 ? rows.reduce((s, r) => s + r.position * r.impr, 0) / totalImpr : 0
          setSummary({ totalCost: 0, totalClicks, totalConversions: 0, totalConvValue: 0, totalImpr, avgCtr, avgPosition })
          setAllNGrams(aggregateFromGSC(rows))
          setSortKey('impr')
        } else {
          const { rows, dateRange: dr, currency: cur } = parseAdsCSV(text)
          setDateRange(dr); setCurrency(cur); setTotalRows(rows.length)
          setSummary({
            totalCost: rows.reduce((s, r) => s + r.cost, 0),
            totalClicks: rows.reduce((s, r) => s + r.clicks, 0),
            totalConversions: rows.reduce((s, r) => s + r.conversions, 0),
            totalConvValue: rows.reduce((s, r) => s + r.convValue, 0),
            totalImpr: 0, avgCtr: 0, avgPosition: 0,
          })
          setAllNGrams(aggregateFromAds(rows, includeExcluded))
          setSortKey('cost')
        }

        setStatus('done')
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Parsing failed')
        setStatus('error')
      }
    }
    reader.readAsText(file, 'UTF-8')
  }, [includeExcluded])

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setIsDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) processFile(file)
  }, [processFile])

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) processFile(file)
  }

  // ─── Filtering & sorting ───────────────────────────────────────────────────

  const getFiltered = useCallback((tab: TabKey): NGram[] => {
    const result: NGram[] = []
    for (const ng of allNGrams.values()) {
      if (ng.type !== tab) continue
      if (ng.clicks < minClicks) continue
      if (source === 'ads' && ng.cost < minCost) continue
      if (search && !ng.token.includes(search.toLowerCase())) continue
      if (source === 'ads') {
        const label = getAdsLabel(ng)
        if (adsViewMode === 'wasted' && label !== 'wasted') continue
        if (adsViewMode === 'winners' && label !== 'winner') continue
        if (adsViewMode === 'costly' && label !== 'costly') continue
      } else {
        const label = getGSCLabel(ng, summary.avgCtr)
        if (gscViewMode === 'highpotential' && label !== 'highpotential') continue
        if (gscViewMode === 'lowposition' && label !== 'lowposition') continue
      }
      result.push(ng)
    }
    result.sort((a, b) => {
      const av = a[sortKey] as number
      const bv = b[sortKey] as number
      return sortDir === 'desc' ? bv - av : av - bv
    })
    return result
  }, [allNGrams, minClicks, minCost, search, source, adsViewMode, gscViewMode, sortKey, sortDir, getAdsLabel, getGSCLabel, summary.avgCtr])

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(d => d === 'desc' ? 'asc' : 'desc')
    else { setSortKey(key); setSortDir('desc') }
  }

  const allArr = status === 'done' ? [...allNGrams.values()] : []
  const filtered = status === 'done' ? getFiltered(activeTab) : []

  const wastedCount = allArr.filter(ng => getAdsLabel(ng) === 'wasted').length
  const winnersCount = allArr.filter(ng => getAdsLabel(ng) === 'winner').length
  const costlyCount = allArr.filter(ng => getAdsLabel(ng) === 'costly').length
  const highPotentialCount = allArr.filter(ng => getGSCLabel(ng, summary.avgCtr) === 'highpotential').length
  const lowPositionCount = allArr.filter(ng => getGSCLabel(ng, summary.avgCtr) === 'lowposition').length

  // ─── Categories ────────────────────────────────────────────────────────────

  const updateCategory = (id: string, field: 'name' | 'keywords', value: string) => {
    setCategories(prev => prev.map(cat =>
      cat.id === id ? { ...cat, [field]: field === 'keywords' ? value.split(',') : value } : cat
    ))
  }
  const addCategory = () => { if (categories.length < 5) setCategories(prev => [...prev, { id: Date.now().toString(), name: '', keywords: [] }]) }
  const removeCategory = (id: string) => setCategories(prev => prev.filter(c => c.id !== id))
  const activeCategories = categories.filter(c => c.name.trim() !== '' && c.keywords.some(k => k.trim() !== ''))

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

  const sourceBadge = source === 'gsc'
    ? { text: 'Google Search Console', color: 'text-blue-400', bg: 'bg-blue-950/50 border-blue-900/50' }
    : { text: 'Google Ads', color: 'text-emerald-400', bg: 'bg-emerald-950/50 border-emerald-900/50' }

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
            {status === 'done' && (
              <span className={`px-2 py-0.5 rounded-full text-xs border ${sourceBadge.bg} ${sourceBadge.color}`}>
                {sourceBadge.text}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {status === 'done' && (
              <>
                <button
                  onClick={() => source === 'gsc' ? exportGSCCSV(filtered) : exportAdsCSV(filtered, currency)}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors border border-slate-700"
                >
                  ↓ Export CSV
                </button>
                {source === 'ads' && (
                  <button
                    onClick={() => exportNegatives(getFiltered(activeTab).filter(ng => getAdsLabel(ng) === 'wasted'))}
                    className="px-3 py-1.5 text-xs font-medium bg-red-950 hover:bg-red-900 text-red-300 rounded-lg transition-colors border border-red-900"
                  >
                    🚫 Export Negatives
                  </button>
                )}
              </>
            )}
            <button
              onClick={() => setShowMethodology(v => !v)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-400 rounded-lg transition-colors border border-slate-700"
            >
              ℹ️ Sources
            </button>
          </div>
        </div>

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

        {status === 'idle' || status === 'error' ? (
          <div className="space-y-4">
            <div className="p-4 bg-blue-950/40 border border-blue-900/50 rounded-xl text-sm text-blue-300 flex gap-3">
              <span className="text-lg shrink-0">💡</span>
              <div>
                <strong className="text-blue-200">Accepts Google Ads & Google Search Console exports.</strong>
                {' '}Source is detected automatically from the file headers.
                For Google Ads: 90+ days recommended. For GSC: Performance → Queries → Export CSV.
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
              <p className="text-lg font-semibold text-slate-200">Drop your CSV here</p>
              <p className="text-sm text-slate-500 mt-2">Google Ads Search Terms · Google Search Console Queries · All data stays in your browser</p>

              <div className="mt-8 flex items-center justify-center gap-6 text-sm" onClick={e => e.stopPropagation()}>
                <label className="flex items-center gap-2 text-slate-400 cursor-pointer hover:text-slate-200 transition-colors">
                  <input type="checkbox" checked={includeExcluded} onChange={e => setIncludeExcluded(e.target.checked)}
                    className="w-4 h-4 rounded accent-emerald-500" />
                  Include Excluded terms (Ads only)
                </label>
                <div className="flex items-center gap-2 text-slate-400">
                  <span>Min clicks:</span>
                  <input type="number" value={minClicks} onChange={e => setMinClicks(Number(e.target.value))}
                    className="w-16 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-white text-center text-sm" min={0} />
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
              {source === 'ads' ? (
                <>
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
                </>
              ) : (
                <>
                  {[
                    { label: 'Total Clicks', value: fmt(summary.totalClicks, 'num'), sub: `${totalRows.toLocaleString()} queries` },
                    { label: 'Total Impressions', value: fmt(summary.totalImpr, 'num'), sub: `${summary.avgCtr.toFixed(2)}% avg CTR` },
                    { label: 'Avg. Position', value: summary.avgPosition.toFixed(1), sub: summary.avgPosition <= 10 ? 'Page 1 avg.' : 'Beyond page 1' },
                    { label: 'Overall CTR', value: summary.totalImpr > 0 ? `${((summary.totalClicks / summary.totalImpr) * 100).toFixed(2)}%` : '—', sub: 'Clicks / Impressions' },
                  ].map((card, i) => (
                    <div key={i} className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                      <div className="text-xs text-slate-500 mb-1">{card.label}</div>
                      <div className="text-2xl font-bold text-white">{card.value}</div>
                      <div className="text-xs text-slate-500 mt-1">{card.sub}</div>
                    </div>
                  ))}
                </>
              )}
            </div>

            {source === 'ads' && dateRange && (
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 bg-slate-800 border border-slate-700 rounded-full text-xs text-slate-400">📅 {dateRange}</span>
              </div>
            )}

            {/* CATEGORIES */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <button onClick={() => setShowCategories(v => !v)}
                className="w-full flex items-center justify-between px-5 py-3 hover:bg-slate-800/40 transition-colors">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-300">
                  <span>🏷️</span><span>Categories</span>
                  {activeCategories.length > 0 && <span className="text-xs text-slate-500">({activeCategories.length} active)</span>}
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
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${CATEGORY_COLORS[idx % CATEGORY_COLORS.length].bg} border ${CATEGORY_COLORS[idx % CATEGORY_COLORS.length].border}`} />
                      <input type="text" placeholder="Category name..." value={cat.name}
                        onChange={e => updateCategory(cat.id, 'name', e.target.value)}
                        className="w-36 px-2 py-1.5 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-600 focus:outline-none focus:border-slate-500" />
                      <input type="text" placeholder="keywords, comma separated..." value={cat.keywords.join(',')}
                        onChange={e => updateCategory(cat.id, 'keywords', e.target.value)}
                        className="flex-1 px-2 py-1.5 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-600 focus:outline-none focus:border-slate-500" />
                      {categories.length > 1 && (
                        <button onClick={() => removeCategory(cat.id)} className="text-slate-600 hover:text-slate-400 text-xs px-1">✕</button>
                      )}
                    </div>
                  ))}
                  {categories.length < 5 && (
                    <button onClick={addCategory} className="text-xs text-slate-500 hover:text-slate-300 transition-colors">+ Add category</button>
                  )}
                </div>
              )}
            </div>

            {/* FILTERS */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm">🔍</span>
                <input type="text" placeholder="Filter tokens..." value={search} onChange={e => setSearch(e.target.value)}
                  className="pl-8 pr-4 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-slate-500" />
              </div>

              <div className="flex items-center gap-2 text-sm text-slate-400">
                <span>Min clicks:</span>
                <input type="number" value={minClicks} onChange={e => setMinClicks(Number(e.target.value))}
                  className="w-16 px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white text-center text-sm focus:outline-none focus:border-slate-500" min={0} />
              </div>

              {source === 'ads' && (
                <>
                  <div className="flex items-center gap-2 text-sm text-slate-400">
                    <span>Min cost:</span>
                    <input type="number" value={minCost} onChange={e => setMinCost(Number(e.target.value))}
                      className="w-20 px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white text-center text-sm focus:outline-none focus:border-slate-500" min={0} />
                  </div>
                  <div className="flex items-center gap-2 text-sm text-slate-400">
                    <span>Target CPA:</span>
                    <input type="number" placeholder="—" value={targetCpa}
                      onChange={e => setTargetCpa(e.target.value === '' ? '' : Number(e.target.value))}
                      className="w-20 px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white text-center text-sm focus:outline-none focus:border-amber-600" min={0} />
                  </div>
                  <div className="flex items-center gap-2 text-sm text-slate-400">
                    <span>Target ROAS %:</span>
                    <input type="number" placeholder="—" value={targetRoas}
                      onChange={e => setTargetRoas(e.target.value === '' ? '' : Number(e.target.value))}
                      className="w-20 px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white text-center text-sm focus:outline-none focus:border-amber-600" min={0} />
                  </div>
                </>
              )}

              <div className="ml-auto flex rounded-lg overflow-hidden border border-slate-700">
                {source === 'ads' ? (
                  ([
                    { key: 'all', label: 'All' },
                    { key: 'wasted', label: `🔥 Wasted (${wastedCount})` },
                    { key: 'costly', label: `⚠️ Costly (${costlyCount})` },
                    { key: 'winners', label: `🏆 Winners (${winnersCount})` },
                  ] as { key: AdsViewMode; label: string }[]).map(v => (
                    <button key={v.key} onClick={() => setAdsViewMode(v.key)}
                      className={`px-3 py-2 text-xs font-medium transition-colors ${adsViewMode === v.key ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}>
                      {v.label}
                    </button>
                  ))
                ) : (
                  ([
                    { key: 'all', label: 'All' },
                    { key: 'highpotential', label: `✨ High Potential (${highPotentialCount})` },
                    { key: 'lowposition', label: `📉 Low Position (${lowPositionCount})` },
                  ] as { key: GSCViewMode; label: string }[]).map(v => (
                    <button key={v.key} onClick={() => setGscViewMode(v.key)}
                      className={`px-3 py-2 text-xs font-medium transition-colors ${gscViewMode === v.key ? 'bg-blue-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}>
                      {v.label}
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* TABS */}
            <div className="border-b border-slate-800">
              <div className="flex gap-1">
                {tabs.map(tab => {
                  const count = allArr.filter(ng => ng.type === tab.key).length
                  return (
                    <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                      className={`relative px-5 py-3 text-sm font-medium border-b-2 transition-colors ${
                        activeTab === tab.key ? 'border-emerald-500 text-emerald-400' : 'border-transparent text-slate-500 hover:text-slate-300'
                      }`}>
                      {tab.label}
                      <span className="ml-2 text-xs opacity-60">{count.toLocaleString()}</span>
                      {tab.key === 'trigram' && (
                        <span className="ml-1 text-slate-600 cursor-help"
                          title="Trigrams have lower individual precision but high recall — rare but highly specific signals. Reliable only with 90+ days of data and termCount ≥ 2.">ⓘ</span>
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
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('termCount')}>Terms <SortIcon k="termCount" /></th>
                      <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('coverage')}>Coverage <SortIcon k="coverage" /></th>
                      {source === 'ads' ? (
                        <>
                          <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('cost')}>Cost <SortIcon k="cost" /></th>
                          <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('costPct')}>% Spend <SortIcon k="costPct" /></th>
                          <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('clicks')}>Clicks <SortIcon k="clicks" /></th>
                          <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('ctr')}>CTR <SortIcon k="ctr" /></th>
                          <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('conversions')}>Conv. <SortIcon k="conversions" /></th>
                          <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('convRate')}>Conv. Rate <SortIcon k="convRate" /></th>
                          <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('cpa')}>CPA <SortIcon k="cpa" /></th>
                          <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('roas')}>ROAS <SortIcon k="roas" /></th>
                        </>
                      ) : (
                        <>
                          <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('impr')}>Impressions <SortIcon k="impr" /></th>
                          <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('impressionPct')}>% Impr. <SortIcon k="impressionPct" /></th>
                          <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('clicks')}>Clicks <SortIcon k="clicks" /></th>
                          <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('ctr')}>CTR <SortIcon k="ctr" /></th>
                          <th className="p-3 text-right font-semibold cursor-pointer group hover:text-slate-300" onClick={() => handleSort('avgPosition')}>Avg. Position <SortIcon k="avgPosition" /></th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {filtered.slice(0, 500).map((ng, idx) => {
                      const adsLabel = source === 'ads' ? getAdsLabel(ng) : null
                      const gscLabel = source === 'gsc' ? getGSCLabel(ng, summary.avgCtr) : null
                      const isSparse = ng.termCount === 1
                      const catMatches = matchCategories(ng.token, activeCategories)
                      const rowBg = source === 'ads'
                        ? adsLabel === 'wasted' ? 'bg-red-950/10' : adsLabel === 'costly' ? 'bg-amber-950/10' : adsLabel === 'winner' ? 'bg-emerald-950/10' : ''
                        : gscLabel === 'highpotential' ? 'bg-blue-950/10' : gscLabel === 'lowposition' ? 'bg-purple-950/10' : ''

                      return (
                        <tr key={`${ng.type}-${ng.token}`} className={`transition-colors hover:bg-slate-800/30 ${rowBg}`}>
                          <td className="p-3 text-slate-600 text-xs">{idx + 1}</td>
                          <td className="p-3">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-semibold text-slate-100">{ng.token}</span>
                              {adsLabel === 'wasted' && <span className="px-1.5 py-0.5 bg-red-500/20 text-red-400 rounded text-[10px] font-bold">WASTED</span>}
                              {adsLabel === 'winner' && <span className="px-1.5 py-0.5 bg-emerald-500/20 text-emerald-400 rounded text-[10px] font-bold">WINNER</span>}
                              {adsLabel === 'costly' && <span className="px-1.5 py-0.5 bg-amber-500/20 text-amber-400 rounded text-[10px] font-bold">COSTLY</span>}
                              {gscLabel === 'highpotential' && <span className="px-1.5 py-0.5 bg-blue-500/20 text-blue-400 rounded text-[10px] font-bold">HIGH POTENTIAL</span>}
                              {gscLabel === 'lowposition' && <span className="px-1.5 py-0.5 bg-purple-500/20 text-purple-400 rounded text-[10px] font-bold">LOW POSITION</span>}
                              {catMatches.map((cat) => {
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

                          {source === 'ads' ? (
                            <>
                              <td className="p-3 text-right font-semibold text-white">{fmt(ng.cost, 'curr', currency)}</td>
                              <td className="p-3 text-right text-xs">
                                <span className={ng.costPct >= 5 ? 'text-amber-400 font-semibold' : 'text-slate-400'}>{ng.costPct.toFixed(1)}%</span>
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
                            </>
                          ) : (
                            <>
                              <td className="p-3 text-right text-slate-300">{fmt(ng.impr, 'num')}</td>
                              <td className="p-3 text-right text-xs">
                                <span className={ng.impressionPct >= 5 ? 'text-blue-400 font-semibold' : 'text-slate-400'}>{ng.impressionPct.toFixed(1)}%</span>
                              </td>
                              <td className="p-3 text-right text-slate-300">{fmt(ng.clicks, 'num')}</td>
                              <td className={`p-3 text-right font-semibold ${ng.ctr >= summary.avgCtr * 1.5 ? 'text-emerald-400' : ng.ctr < summary.avgCtr * 0.5 ? 'text-red-400' : 'text-slate-300'}`}>
                                {fmt(ng.ctr, 'pct')}
                              </td>
                              <td className={`p-3 text-right font-bold ${ng.avgPosition === 0 ? 'text-slate-600' : ng.avgPosition <= 3 ? 'text-emerald-400' : ng.avgPosition <= 10 ? 'text-slate-300' : 'text-red-400'}`}>
                                {ng.avgPosition > 0 ? fmt(ng.avgPosition, 'pos') : '—'}
                              </td>
                            </>
                          )}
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

            <div className="flex justify-center pt-2">
              <button
                onClick={() => { setStatus('idle'); setAllNGrams(new Map()); setSearch(''); setDateRange('') }}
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
