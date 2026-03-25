'use client'

import { useState, useEffect, useRef, useCallback } from 'react'

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────

interface DayRow {
  day: string
  date: Date
  clicks: number
  impressions: number
  cost: number
  conversions: number
  convValue: number
  // LY "Compare to" columns (may be null if not in export)
  lyClicks: number | null
  lyImp: number | null
  lyCost: number | null
  lyConv: number | null
  lyVal: number | null
}

interface ParseResult {
  rows: DayRow[]
  hasLY: boolean
  windowDays: number
  startDate: string
  endDate: string
}

interface WeatherDay {
  date: string
  tAvg: number | null
  precip: number
  pressureMean: number | null // hPa
}

interface ForecastDay {
  day: string      // TY forecast date (YYYY-MM-DD)
  lyDay: string    // corresponding LY date
  clicks: number
  impressions: number
  cost: number
  conversions: number
  convValue: number
  // LY baseline (from File 2)
  lyClicks: number
  lyImpressions: number
  lyCost: number
  lyConversions: number
  lyConvValue: number
  weatherFactor: number
  isEstimated: boolean  // true for days 15-30 (no real weather forecast)
  weatherDetail: { tDelta: number | null; pDelta: number; pressureDelta: number | null } | null
}

interface GeoLocation {
  lat: number
  lon: number
  name: string
}

interface WeatherInfo {
  geo: GeoLocation
  lyW: WeatherDay[]    // LY weather (File 2 period)
  fcW: WeatherDay[]    // Forecast weather (next 14 days)
  histW: WeatherDay[]  // Historical weather (File 1 / TY period)
}

interface YoYRatios {
  clicks: number
  impressions: number
  cost: number
  conversions: number
  convValue: number
}

interface AnalysisResult {
  yoy: YoYRatios
  raw: ForecastDay[]
  adj: ForecastDay[]
  wInfo: WeatherInfo | null
  hasYoY: boolean
  locName: string
  r1: DayRow[]         // File 1 rows (for historical chart)
  forecastWindow: number
  historyWindow: number
}

type MetricKey = 'clicks' | 'impressions' | 'cost' | 'conversions' | 'convValue'

interface MetricDef {
  key: MetricKey
  label: string
  color: string
  borderColor: string
  fmt: (v: number) => string
}

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────

const METRICS: MetricDef[] = [
  { key: 'clicks',       label: 'Clicks',       color: '#60A5FA', borderColor: '#3B82F6', fmt: v => Math.round(v).toLocaleString('en') },
  { key: 'impressions',  label: 'Impressions',  color: '#A78BFA', borderColor: '#8B5CF6', fmt: v => Math.round(v).toLocaleString('en') },
  { key: 'cost',         label: 'Cost',         color: '#FBBF24', borderColor: '#F59E0B', fmt: v => Math.round(v).toLocaleString('en') },
  { key: 'conversions',  label: 'Conversions',  color: '#34D399', borderColor: '#10B981', fmt: v => v.toFixed(1) },
  { key: 'convValue',    label: 'Conv. Value',  color: '#F472B6', borderColor: '#EC4899', fmt: v => Math.round(v).toLocaleString('en') },
]

const LY_KEY: Record<MetricKey, keyof ForecastDay> = {
  clicks: 'lyClicks',
  impressions: 'lyImpressions',
  cost: 'lyCost',
  conversions: 'lyConversions',
  convValue: 'lyConvValue',
}

// ─────────────────────────────────────────────────────────────────────────────
// CSV PARSER
// ─────────────────────────────────────────────────────────────────────────────

function csvLine(line: string): string[] {
  const cells: string[] = []
  let cur = '', quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i++ } else quoted = !quoted
    } else if (ch === ',' && !quoted) {
      cells.push(cur.trim()); cur = ''
    } else {
      cur += ch
    }
  }
  cells.push(cur.trim())
  return cells.map(x => x.replace(/^"|"$/g, '').trim())
}

function toN(v: unknown): number {
  if (v === null || v === undefined) return 0
  const sv = String(v).trim()
  if (!sv || sv === '--' || sv === '-' || sv === '+∞' || sv === '-∞' || sv === '∞') return 0
  const s = sv.replace(/[^\d.,-]/g, '')
  if (!s) return 0
  const li = s.lastIndexOf(','), ld = s.lastIndexOf('.')
  if (li > 0 && ld > 0) return li > ld ? parseFloat(s.replace(/\./g, '').replace(',', '.')) || 0 : parseFloat(s.replace(/,/g, '')) || 0
  if (li > 0 && ld < 0) { const after = s.slice(li + 1); return after.length === 3 ? parseFloat(s.replace(',', '')) || 0 : parseFloat(s.replace(',', '.')) || 0 }
  return parseFloat(s) || 0
}

function toDate(s: unknown): Date | null {
  if (!s) return null
  const sv = String(s).replace(/^"|"$/g, '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(sv)) return new Date(sv + 'T12:00:00')
  const d = new Date(sv)
  return isNaN(d.getTime()) ? null : d
}

function fd(d: Date): string { return d.toISOString().slice(0, 10) }

function addYear(ds: string): string {
  const d = new Date(ds + 'T12:00:00')
  d.setFullYear(d.getFullYear() + 1)
  return fd(d)
}

function parseGA(text: string): ParseResult {
  const clean = text.replace(/^\uFEFF/, '')
  const lines = clean.split(/\r?\n/)

  // Find header row: must contain 'day' or 'date' AND 'click'
  let hi = -1
  for (let i = 0; i < Math.min(lines.length, 20); i++) {
    const l = lines[i].toLowerCase()
    if ((l.includes('day') || l.includes('date')) && l.includes('click')) { hi = i; break }
  }
  if (hi < 0) throw new Error('Header row not found — export must include Day and Clicks columns.')

  const hds = csvLine(lines[hi]).map(h => h.toLowerCase().trim())

  // Find column index by keyword matching
  const ci = (must: string[], excl: string[] = []): number => {
    for (let i = 0; i < hds.length; i++) {
      const h = hds[i]
      if (must.every(p => h.includes(p)) && !excl.some(e => h.includes(e))) return i
    }
    return -1
  }

  const dayCol = ci(['day']) >= 0 ? ci(['day']) : ci(['date'])
  // TY columns
  const clCol  = ci(['clicks'],          ['compare', 'change', 'rate', 'through'])
  const imCol  = ci(['impr.'],           ['compare', 'change', 'share', 'top', 'abs']) >= 0
                 ? ci(['impr.'],         ['compare', 'change', 'share', 'top', 'abs'])
                 : ci(['impressions'],   ['compare', 'change', 'share', 'top'])
  const coCol  = ci(['cost'],            ['compare', 'change', 'conv', 'per', 'value', 'target'])
  const cvCol  = (() => {
    for (let i = 0; i < hds.length; i++) {
      const h = hds[i]
      if ((h === 'conv.' || h === 'conversions') && !h.includes('value') && !h.includes('rate') && !h.includes('cost')) return i
    }
    return ci(['conv.'], ['value', 'rate', 'cost', 'compare', 'change', 'per', 'click'])
  })()
  const valCol = ci(['conv. value'],     ['compare', 'change', 'cost per']) >= 0
                 ? ci(['conv. value'],   ['compare', 'change', 'cost per'])
                 : ci(['conversion value'], ['compare', 'change', 'cost per'])

  // LY "Compare to" columns
  const clpCol  = ci(['clicks',          'compare'])
  const impCol  = ci(['impr.',           'compare']) >= 0 ? ci(['impr.', 'compare']) : ci(['impressions', 'compare'])
  const copCol  = ci(['cost',            'compare'], ['conv', 'value'])
  const cvpCol  = ci(['conversions',     'compare'], ['value', 'rate']) >= 0
                  ? ci(['conversions',   'compare'], ['value', 'rate'])
                  : ci(['conv.',         'compare'], ['value', 'rate'])
  const valpCol = ci(['conv. value',     'compare']) >= 0
                  ? ci(['conv. value',   'compare'])
                  : ci(['conversion value', 'compare'])

  const hasLY = clpCol >= 0 || cvpCol >= 0

  const byDay: Record<string, DayRow> = {}

  for (let i = hi + 1; i < lines.length; i++) {
    const ln = lines[i].trim()
    if (!ln) continue
    const r = csvLine(ln)
    const f = (r[0] || '').toLowerCase()
    if (f.startsWith('total') || f.startsWith('report') || f.includes('google ads') || f.includes('\u00a9') || f === '') continue
    const ds = dayCol >= 0 ? r[dayCol] : r[0]
    const date = toDate(ds)
    if (!date) continue
    const dk = fd(date)

    const g = (c: number): number => (c >= 0 && r[c] !== undefined) ? toN(r[c]) : 0
    const gn = (c: number): number | null => {
      if (c < 0 || r[c] === undefined || r[c] === '' || r[c] === '+∞' || r[c] === '-∞') return null
      return toN(r[c])
    }

    if (!byDay[dk]) {
      byDay[dk] = { day: dk, date, clicks: 0, impressions: 0, cost: 0, conversions: 0, convValue: 0, lyClicks: null, lyImp: null, lyCost: null, lyConv: null, lyVal: null }
    }
    const row = byDay[dk]
    row.clicks      += g(clCol)
    row.impressions += g(imCol)
    row.cost        += g(coCol)
    row.conversions += g(cvCol)
    row.convValue   += g(valCol)

    if (hasLY) {
      const lc = gn(clpCol), li = gn(impCol), lco = gn(copCol), lcv = gn(cvpCol), lv = gn(valpCol)
      if (lc  !== null) row.lyClicks = (row.lyClicks ?? 0) + lc
      if (li  !== null) row.lyImp    = (row.lyImp    ?? 0) + li
      if (lco !== null) row.lyCost   = (row.lyCost   ?? 0) + lco
      if (lcv !== null) row.lyConv   = (row.lyConv   ?? 0) + lcv
      if (lv  !== null) row.lyVal    = (row.lyVal    ?? 0) + lv
    }
  }

  const rows = Object.values(byDay).sort((a, b) => a.date.getTime() - b.date.getTime())
  if (!rows.length) throw new Error('No daily rows found — export must include the Day dimension.')

  const windowDays = rows.length
  return {
    rows,
    hasLY,
    windowDays,
    startDate: rows[0].day,
    endDate: rows[rows.length - 1].day,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// WEATHER API
// ─────────────────────────────────────────────────────────────────────────────

async function geocode(loc: string): Promise<GeoLocation> {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(loc)}&count=1&language=en&format=json`)
  const d = await r.json()
  if (!d.results?.length) throw new Error(`City "${loc}" not found. Try the English name or a nearby larger city.`)
  return { lat: d.results[0].latitude, lon: d.results[0].longitude, name: d.results[0].name }
}

interface WeatherOpts {
  forecast?: boolean
  forecastDays?: number
  start?: string
  end?: string
}

async function fetchWeather(lat: number, lon: number, opts: WeatherOpts): Promise<WeatherDay[]> {
  const base = opts.forecast
    ? 'https://api.open-meteo.com/v1/forecast'
    : 'https://archive-api.open-meteo.com/v1/archive'

  // Fetch daily temp + precip, plus hourly pressure
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum',
    hourly: 'surface_pressure',
    timezone: 'auto',
    ...(opts.forecast
      ? { forecast_days: String(opts.forecastDays ?? 14) }
      : { start_date: opts.start!, end_date: opts.end! })
  })

  const r = await fetch(`${base}?${params}`)
  if (!r.ok) throw new Error(`Weather API error ${r.status}`)
  const d = await r.json()
  if (!d.daily?.time) throw new Error('Weather data unavailable for this location.')

  // Compute daily mean pressure from hourly data
  const pressureByDay: Record<string, number[]> = {}
  if (d.hourly?.time && d.hourly?.surface_pressure) {
    d.hourly.time.forEach((ts: string, i: number) => {
      const day = ts.slice(0, 10)
      if (!pressureByDay[day]) pressureByDay[day] = []
      if (d.hourly.surface_pressure[i] != null) pressureByDay[day].push(d.hourly.surface_pressure[i])
    })
  }

  return d.daily.time.map((date: string, i: number) => {
    const tMax = d.daily.temperature_2m_max[i]
    const tMin = d.daily.temperature_2m_min[i]
    const tAvg = (tMax != null && tMin != null) ? Math.round(((tMax + tMin) / 2) * 10) / 10 : null
    const pressArr = pressureByDay[date] ?? []
    const pressureMean = pressArr.length ? Math.round(pressArr.reduce((a, b) => a + b, 0) / pressArr.length) : null
    return {
      date,
      tAvg,
      precip: +(d.daily.precipitation_sum[i] ?? 0).toFixed(1),
      pressureMean,
    }
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// WEATHER FACTOR CALCULATION
// Weather Adjustment Formula:
//   factor = 1
//     − (precipDelta / 10) × 0.105   [precipitation, 70% weight, more rain vs LY = negative for outdoor/creative intent]
//     + (tempDelta   /  5) × 0.030   [temperature,   20% weight, warmer = slightly positive]
//     − (pressureDelta/10) × 0.015   [pressure,      10% weight, high pressure = people go out = less online]
//   clamped to [0.85, 1.15]
// ─────────────────────────────────────────────────────────────────────────────

function computeWeatherFactor(
  fc: WeatherDay,
  ly: WeatherDay
): { factor: number; tDelta: number | null; pDelta: number; pressureDelta: number | null } {
  const tDelta = (fc.tAvg != null && ly.tAvg != null) ? fc.tAvg - ly.tAvg : null
  const pDelta = Math.max(0, fc.precip - ly.precip)
  const pressureDelta = (fc.pressureMean != null && ly.pressureMean != null) ? fc.pressureMean - ly.pressureMean : null

  let factor = 1
  if (tDelta != null)       factor += (tDelta   /  5) * 0.030
  factor                          -= (pDelta    / 10) * 0.105
  if (pressureDelta != null) factor -= (pressureDelta / 10) * 0.015

  factor = Math.max(0.85, Math.min(1.15, +factor.toFixed(4)))
  return { factor, tDelta, pDelta, pressureDelta }
}

// ─────────────────────────────────────────────────────────────────────────────
// ANALYSIS ENGINE
// ─────────────────────────────────────────────────────────────────────────────

async function analyze(
  file1Text: string,
  file2Text: string,
  location: string,
  onStatus: (msg: string) => void
): Promise<AnalysisResult> {
  onStatus('Parsing CSV files…')
  const p1 = parseGA(file1Text)
  const p2 = parseGA(file2Text)
  const r1 = p1.rows
  const r2 = p2.rows

  const sum = (arr: DayRow[], k: keyof DayRow): number =>
    arr.reduce((s, r) => s + ((r[k] as number) || 0), 0)

  // Determine if File 1 has real LY data
  const hasYoY = p1.hasLY && r1.some(r => (r.lyClicks ?? 0) > 0 || (r.lyConv ?? 0) > 0)

  let yoy: YoYRatios
  if (hasYoY) {
    const safe = (t: number, l: number) => l > 0 ? t / l : 1
    yoy = {
      clicks:      safe(sum(r1, 'clicks'),      Math.max(sum(r1, 'lyClicks' as keyof DayRow) as number, 0.001)),
      impressions: safe(sum(r1, 'impressions'),  Math.max(sum(r1, 'lyImp'    as keyof DayRow) as number, 0.001)),
      cost:        safe(sum(r1, 'cost'),          Math.max(sum(r1, 'lyCost'   as keyof DayRow) as number, 0.001)),
      conversions: safe(sum(r1, 'conversions'),   Math.max(sum(r1, 'lyConv'   as keyof DayRow) as number, 0.001)),
      convValue:   safe(sum(r1, 'convValue'),     Math.max(sum(r1, 'lyVal'    as keyof DayRow) as number, 0.001)),
    }
  } else {
    // Fallback: File1 total ÷ File2 total as YoY proxy
    const safe = (t: number, l: number) => l > 0 ? t / l : 1
    yoy = {
      clicks:      safe(sum(r1, 'clicks'),      sum(r2, 'clicks')),
      impressions: safe(sum(r1, 'impressions'),  sum(r2, 'impressions')),
      cost:        safe(sum(r1, 'cost'),          sum(r2, 'cost')),
      conversions: safe(sum(r1, 'conversions'),   sum(r2, 'conversions')),
      convValue:   safe(sum(r1, 'convValue'),     sum(r2, 'convValue')),
    }
  }

  // Build raw forecast from File 2 × YoY
  const raw: ForecastDay[] = r2.map(r => ({
    day:          addYear(r.day),
    lyDay:        r.day,
    clicks:       r.clicks      * yoy.clicks,
    impressions:  r.impressions * yoy.impressions,
    cost:         r.cost        * yoy.cost,
    conversions:  r.conversions * yoy.conversions,
    convValue:    r.convValue   * yoy.convValue,
    lyClicks:     r.clicks,
    lyImpressions:r.impressions,
    lyCost:       r.cost,
    lyConversions:r.conversions,
    lyConvValue:  r.convValue,
    weatherFactor: 1,
    isEstimated: false,  // will set below
    weatherDetail: null,
  }))

  // Mark days 15–30 as estimated (no real weather available beyond 14 days)
  raw.forEach((row, i) => { row.isEstimated = i >= 14 })

  let adj: ForecastDay[] = raw.map(r => ({ ...r }))
  let wInfo: WeatherInfo | null = null

  if (location) {
    onStatus('Geocoding location…')
    const geo = await geocode(location)

    onStatus('Fetching forecast weather (Open-Meteo)…')
    const lyStart = r2[0]?.day
    const lyEnd   = r2[r2.length - 1]?.day
    const tyStart = r1[0]?.day
    const tyEnd   = r1[r1.length - 1]?.day

    onStatus('Fetching historical & archive weather…')
    const [lyW, fcW, histW] = await Promise.all([
      lyStart ? fetchWeather(geo.lat, geo.lon, { start: lyStart, end: lyEnd })  : Promise.resolve([]),
      fetchWeather(geo.lat, geo.lon, { forecast: true, forecastDays: 14 }),
      tyStart ? fetchWeather(geo.lat, geo.lon, { start: tyStart, end: tyEnd })  : Promise.resolve([]),
    ])

    wInfo = { geo, lyW, fcW, histW }

    const lyMap  = Object.fromEntries(lyW.map(d => [d.date, d]))
    const fcMap  = Object.fromEntries(fcW.map(d => [d.date, d]))

    adj = raw.map((r, i) => {
      if (i >= 14) {
        // Beyond 14 days: no weather data, keep raw YoY factor
        return { ...r, weatherFactor: 1, isEstimated: true, weatherDetail: null }
      }
      const fc  = fcMap[r.day]
      const ly2 = lyMap[r.lyDay]
      if (!fc || !ly2) return { ...r, weatherFactor: 1, weatherDetail: null }

      const { factor, tDelta, pDelta, pressureDelta } = computeWeatherFactor(fc, ly2)
      return {
        ...r,
        clicks:      r.clicks      * factor,
        cost:        r.cost        * factor,
        conversions: r.conversions * factor,
        convValue:   r.convValue   * factor,
        weatherFactor: factor,
        weatherDetail: { tDelta, pDelta, pressureDelta },
      }
    })
  }

  return {
    yoy,
    raw,
    adj,
    wInfo,
    hasYoY,
    locName: wInfo?.geo.name ?? location,
    r1,
    forecastWindow: r2.length,
    historyWindow: r1.length,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CHART.JS LOADER — CDN, no npm package required
// ─────────────────────────────────────────────────────────────────────────────

const CHARTJS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.js'
let _chartJsPromise: Promise<any> | null = null

function loadChartJs(): Promise<any> {
  if (typeof window === 'undefined') return Promise.resolve(null)
  if ((window as any).Chart) return Promise.resolve((window as any).Chart)
  if (_chartJsPromise) return _chartJsPromise
  _chartJsPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = CHARTJS_CDN
    script.onload = () => resolve((window as any).Chart)
    script.onerror = () => reject(new Error('Failed to load Chart.js from CDN'))
    document.head.appendChild(script)
  })
  return _chartJsPromise
}

// ─────────────────────────────────────────────────────────────────────────────
// CHART HOOK
// ─────────────────────────────────────────────────────────────────────────────

function useChart(_deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null)
  const chartRef = useRef<any>(null)

  const build = useCallback(async (buildFn: (Chart: any) => any) => {
    if (chartRef.current) { chartRef.current.destroy(); chartRef.current = null }
    if (!ref.current) return
    const Chart = await loadChartJs()
    if (!Chart) return
    chartRef.current = buildFn(Chart)
  }, [])

  useEffect(() => {
    return () => { if (chartRef.current) chartRef.current.destroy() }
  }, [])

  return { ref, build }
}

// ─────────────────────────────────────────────────────────────────────────────
// SHARED CHART OPTIONS
// ─────────────────────────────────────────────────────────────────────────────

const TOOLTIP_STYLE = {
  backgroundColor: '#0f172a',
  borderColor: '#1e293b',
  borderWidth: 1,
  titleColor: '#64748b',
  bodyColor: '#e2e8f0',
  padding: 10,
}

const GRID_COLOR   = '#0d1420'
const TICK_COLOR   = '#475569'
const TICK_FONT    = { size: 10 }

function xAxis(maxTicks = 12) {
  return { grid: { color: GRID_COLOR }, ticks: { color: TICK_COLOR, font: TICK_FONT, maxTicksLimit: maxTicks }, border: { display: false } }
}
function yAxis(right = false, callback?: (v: number) => string) {
  return {
    position: right ? 'right' : 'left',
    grid: right ? { display: false } : { color: GRID_COLOR },
    ticks: { color: TICK_COLOR, font: TICK_FONT, callback: callback ?? ((v: number) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v) },
    border: { display: false },
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CHILD COMPONENTS
// ─────────────────────────────────────────────────────────────────────────────

interface ForecastChartProps {
  result: AnalysisResult
  metric: MetricKey
}
function ForecastChart({ result, metric }: ForecastChartProps) {
  const { ref, build } = useChart([result, metric])
  const m = METRICS.find(x => x.key === metric)!
  const lyk = LY_KEY[metric]

  useEffect(() => {
    const { raw, adj, wInfo } = result
    const labels = raw.map(r => r.day.slice(5))

    // Split raw into real (0–13) and estimated (14–29) segments
    const realRaw     = raw.map((r, i) => i < 14 ? +(r[metric] as number).toFixed(1) : null)
    const estRaw      = raw.map((r, i) => i >= 13 ? +(r[metric] as number).toFixed(1) : null)  // overlap at day 14
    const lyBaseline  = raw.map(r => +((r[lyk] as number) ?? 0).toFixed(1))
    const realAdj     = wInfo ? adj.map((r, i) => i < 14 ? +(r[metric] as number).toFixed(1) : null) : []

    build((Chart: any) => new Chart(ref.current!.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'LY Baseline',       data: lyBaseline, borderColor: '#334155', borderWidth: 1.5, borderDash: [5, 4], pointRadius: 0, fill: false, tension: 0.2, spanGaps: true },
          { label: 'Raw Forecast',       data: realRaw,    borderColor: '#3B82F6', borderWidth: 2.5, pointRadius: 0, fill: false, tension: 0.2, spanGaps: false },
          { label: 'Estimated (no wx)',  data: estRaw,     borderColor: '#3B82F6', borderWidth: 1.5, borderDash: [4, 3], pointRadius: 0, fill: false, tension: 0.2, spanGaps: false },
          ...(wInfo ? [{ label: 'Weather Adj. (14d)', data: realAdj, borderColor: '#10B981', borderWidth: 2.5, pointRadius: 0, fill: false, tension: 0.2, spanGaps: false }] : []),
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: { ...TOOLTIP_STYLE, callbacks: { label: (c: any) => ` ${c.dataset.label}: ${m.fmt(c.raw)}` } },
        },
        scales: { x: xAxis(12), y: yAxis() },
      },
    }))
  }, [result, metric])

  return <canvas ref={ref} />
}

interface TempChartProps { result: AnalysisResult }
function TempChart({ result }: TempChartProps) {
  const { ref, build } = useChart([result])

  useEffect(() => {
    const { raw, wInfo } = result
    if (!wInfo) return
    const { lyW, fcW } = wInfo
    const lyMap = Object.fromEntries(lyW.map(d => [d.date, d]))
    const fcMap = Object.fromEntries(fcW.map(d => [d.date, d]))
    const labels = raw.map(r => r.day.slice(5))

    build((Chart: any) => new Chart(ref.current!.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Forecast', data: raw.map(r => fcMap[r.day]?.tAvg ?? null), borderColor: '#60A5FA', borderWidth: 2, pointRadius: 0, spanGaps: true, tension: 0.3 },
          { label: 'LY',       data: raw.map(r => lyMap[r.lyDay]?.tAvg ?? null), borderColor: '#334155', borderWidth: 1.5, borderDash: [5, 4], pointRadius: 0, spanGaps: true, tension: 0.3 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { ...TOOLTIP_STYLE, callbacks: { label: (c: any) => ` ${c.dataset.label}: ${c.raw != null ? c.raw + '°C' : '—'}` } },
        },
        scales: { x: xAxis(8), y: yAxis(false, (v: number) => v + '°') },
      },
    }))
  }, [result])

  return <canvas ref={ref} />
}

interface FactorChartProps { result: AnalysisResult }
function FactorChart({ result }: FactorChartProps) {
  const { ref, build } = useChart([result])

  useEffect(() => {
    const { raw, adj } = result
    const labels = raw.map(r => r.day.slice(5))

    build((Chart: any) => new Chart(ref.current!.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Factor',
          data: adj.map(r => +r.weatherFactor.toFixed(4)),
          borderColor: '#F59E0B', borderWidth: 2, pointRadius: 0, tension: 0.35,
          fill: { target: { value: 1 }, above: 'rgba(16,185,129,.08)', below: 'rgba(239,68,68,.08)' },
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { ...TOOLTIP_STYLE, callbacks: { label: (c: any) => ` Factor: ×${c.raw.toFixed(3)} (${c.raw >= 1 ? '+' : ''}${((c.raw - 1) * 100).toFixed(1)}%)` } },
        },
        scales: {
          x: xAxis(8),
          y: { min: 0.85, max: 1.15, ...yAxis(false, (v: number) => (v >= 1 ? '+' : '') + ((v - 1) * 100).toFixed(0) + '%') },
        },
      },
    }))
  }, [result])

  return <canvas ref={ref} />
}

interface PrecipChartProps { result: AnalysisResult }
function PrecipCorrChart({ result }: PrecipChartProps) {
  const { ref, build } = useChart([result])

  useEffect(() => {
    const { raw, adj, wInfo } = result
    if (!wInfo) return
    const { fcW } = wInfo
    const fcMap = Object.fromEntries(fcW.map(d => [d.date, d]))
    const labels = raw.map(r => r.day.slice(5))

    build((Chart: any) => new Chart(ref.current!.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { type: 'bar',  label: 'Precipitation (mm)', data: raw.map(r => +(fcMap[r.day]?.precip ?? 0).toFixed(1)), backgroundColor: 'rgba(96,165,250,.2)', borderColor: 'rgba(96,165,250,.45)', borderWidth: 1, yAxisID: 'yP', order: 3 },
          { type: 'line', label: 'Conversions',        data: adj.map(r => +r.conversions.toFixed(1)),   borderColor: '#34D399', borderWidth: 2.5, pointRadius: 0, tension: 0.25, yAxisID: 'yL', order: 1, fill: false },
          { type: 'line', label: 'Conv. Value',        data: adj.map(r => Math.round(r.convValue)),     borderColor: '#F472B6', borderWidth: 2.5, pointRadius: 0, tension: 0.25, yAxisID: 'yL', order: 2, fill: false },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: { ...TOOLTIP_STYLE, callbacks: {
            label: (c: any) => {
              if (c.dataset.label === 'Precipitation (mm)') return ` Rain: ${c.raw} mm`
              if (c.dataset.label === 'Conversions')        return ` Conversions: ${c.raw}`
              return ` Conv. Value: ${c.raw.toLocaleString('en')}`
            },
          }},
        },
        scales: {
          x: xAxis(12),
          yL: yAxis(),
          yP: yAxis(true, (v: number) => v + 'mm'),
        },
      },
    }))
  }, [result])

  return <canvas ref={ref} />
}

interface HistoricalChartProps { result: AnalysisResult }
function HistoricalConvChart({ result }: HistoricalChartProps) {
  const { ref, build } = useChart([result])

  useEffect(() => {
    const { r1, wInfo, hasYoY } = result
    if (!r1?.length) return
    const sorted = [...r1].sort((a, b) => a.date.getTime() - b.date.getTime())
    const labels  = sorted.map(r => r.day.slice(5))
    const tyData  = sorted.map(r => Math.round(r.convValue))
    // LY data from File 1 "Compare to" columns
    const lyData  = hasYoY ? sorted.map(r => Math.round(r.lyVal ?? 0)) : null

    const datasets: any[] = [
      { type: 'line', label: 'Conv. Value TY (actual)', data: tyData, borderColor: '#F472B6', borderWidth: 2.5, pointRadius: 0, tension: 0.25, yAxisID: 'yL', order: 1, fill: false },
    ]
    if (lyData) {
      datasets.push({ type: 'line', label: 'Conv. Value LY (from File 1)', data: lyData, borderColor: '#334155', borderWidth: 1.5, borderDash: [5, 4], pointRadius: 0, tension: 0.25, yAxisID: 'yL', order: 2, fill: false })
    }

    const hasHistW = (wInfo?.histW?.length ?? 0) > 0
    if (hasHistW) {
      const histMap = Object.fromEntries(wInfo!.histW.map(d => [d.date, d]))
      const precipHist = sorted.map(r => +(histMap[r.day]?.precip ?? 0).toFixed(1))
      datasets.push({ type: 'bar', label: 'Historical Rain (mm)', data: precipHist, backgroundColor: 'rgba(96,165,250,.18)', borderColor: 'rgba(96,165,250,.4)', borderWidth: 1, yAxisID: 'yP', order: 3 })
    }

    build((Chart: any) => new Chart(ref.current!.getContext('2d'), {
      type: 'bar',
      data: { labels, datasets },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: { ...TOOLTIP_STYLE, callbacks: {
            label: (c: any) => {
              if (c.dataset.label.includes('Rain')) return ` Rain: ${c.raw} mm`
              if (c.dataset.label.includes('LY'))   return ` LY Conv. Value: ${c.raw.toLocaleString('en')}`
              return ` TY Conv. Value: ${c.raw.toLocaleString('en')}`
            },
          }},
        },
        scales: {
          x: xAxis(12),
          yL: yAxis(),
          ...(hasHistW ? { yP: yAxis(true, (v: number) => v + 'mm') } : {}),
        },
      },
    }))
  }, [result])

  return <canvas ref={ref} />
}

// ─────────────────────────────────────────────────────────────────────────────
// SMALL UI HELPERS
// ─────────────────────────────────────────────────────────────────────────────

function Badge({ children, color }: { children: React.ReactNode; color: 'green' | 'red' | 'blue' | 'amber' | 'slate' }) {
  const map = {
    green: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    red:   'bg-red-500/10    text-red-400    border-red-500/20',
    blue:  'bg-blue-500/10   text-blue-400   border-blue-500/20',
    amber: 'bg-amber-500/10  text-amber-400  border-amber-500/20',
    slate: 'bg-slate-700/40  text-slate-400  border-slate-700',
  }
  return <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${map[color]}`}>{children}</span>
}

function LegendLine({ color, dashed }: { color: string; dashed?: boolean }) {
  return (
    <span className="inline-block w-5 h-0 border-t-2 align-middle mr-1" style={{ borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }} />
  )
}

function LegendBar({ color }: { color: string }) {
  return <span className="inline-block w-2.5 h-2.5 rounded-sm align-middle mr-1" style={{ background: color }} />
}

function InfoBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-blue-950/30 border border-blue-800/30 rounded-xl p-3 text-xs text-blue-300 leading-relaxed">
      {children}
    </div>
  )
}

function WarnBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-amber-950/30 border border-amber-700/30 rounded-xl p-3 text-xs text-amber-300 leading-relaxed">
      {children}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// SUMMARY CARDS
// ─────────────────────────────────────────────────────────────────────────────

function SummaryCards({ result, activeMetric, onSelect }: { result: AnalysisResult; activeMetric: MetricKey; onSelect: (k: MetricKey) => void }) {
  const { yoy, raw, adj, wInfo } = result

  return (
    <div className="grid grid-cols-5 gap-3 mb-5">
      {METRICS.map(m => {
        const ratio = yoy[m.key]
        const up    = ratio >= 1
        const rTotal = raw.reduce((s, r) => s + (r[m.key] as number), 0)
        const aTotal = wInfo ? adj.reduce((s, r) => s + (r[m.key] as number), 0) : null
        const active = activeMetric === m.key

        return (
          <button
            key={m.key}
            onClick={() => onSelect(m.key)}
            className={`text-left p-4 rounded-xl border transition-all ${active ? 'border-opacity-50 bg-opacity-5' : 'border-slate-800 bg-slate-900 hover:border-slate-700'}`}
            style={active ? { borderColor: m.borderColor + '60', backgroundColor: m.borderColor + '10' } : undefined}
          >
            <div className="text-slate-400 text-[10px] font-bold uppercase tracking-widest mb-2">{m.label}</div>
            <div className="font-mono text-xl font-semibold mb-1" style={{ color: m.color }}>
              {(ratio >= 1 ? '+' : '')}{((ratio - 1) * 100).toFixed(1)}%
            </div>
            <div className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full mb-3 ${up ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>
              {up ? '▲' : '▼'} YoY
            </div>
            <div className="border-t border-slate-800 pt-2">
              <div className="text-slate-500 text-[10px] mb-0.5">Forecast 30d (raw)</div>
              <div className="font-mono text-xs text-slate-400">{m.fmt(rTotal)}</div>
              {aTotal != null && (
                <>
                  <div className="text-slate-500 text-[10px] mt-1.5 mb-0.5">Forecast 30d (adj)</div>
                  <div className="font-mono text-xs text-amber-400">{m.fmt(aTotal)}</div>
                </>
              )}
            </div>
          </button>
        )
      })}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// WEEKLY TABLE
// ─────────────────────────────────────────────────────────────────────────────

function WeeklyTable({ result, activeMetric }: { result: AnalysisResult; activeMetric: MetricKey }) {
  const { raw, adj, wInfo } = result
  const arr = wInfo ? adj : raw
  const m   = METRICS.find(x => x.key === activeMetric)!

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-slate-800">
            <th className="pb-2 pr-4 text-slate-500 font-bold uppercase tracking-wider">Week</th>
            {METRICS.map(mx => (
              <th key={mx.key} className="pb-2 px-3 text-right font-bold uppercase tracking-wider" style={{ color: mx.key === activeMetric ? mx.color : undefined }}>
                {mx.label}
              </th>
            ))}
            {wInfo && <th className="pb-2 px-3 text-right text-slate-500 font-bold uppercase tracking-wider">Wx Adj</th>}
          </tr>
        </thead>
        <tbody>
          {[0, 1, 2, 3].map(w => {
            const wk = arr.slice(w * 7, (w + 1) * 7)
            if (!wk.length) return null
            const avgFactor = wk.reduce((s, r) => s + (r.weatherFactor || 1), 0) / wk.length
            const pp = (avgFactor - 1) * 100
            const allEstimated = wk.every(r => r.isEstimated)
            return (
              <tr key={w} className="border-b border-slate-800/50">
                <td className="py-2.5 pr-4">
                  <div className="font-semibold text-slate-400">
                    Week {w + 1}
                    {allEstimated && <span className="ml-1.5 text-[9px] text-slate-600 bg-slate-800 px-1.5 py-0.5 rounded">EST</span>}
                  </div>
                  <div className="text-slate-600 text-[10px]">{wk[0]?.day} – {wk[wk.length - 1]?.day}</div>
                </td>
                {METRICS.map(mx => (
                  <td key={mx.key} className="py-2.5 px-3 text-right font-mono" style={{ color: mx.key === activeMetric ? mx.color : '#94A3B8' }}>
                    {mx.fmt(wk.reduce((s, r) => s + (r[mx.key] as number), 0))}
                  </td>
                ))}
                {wInfo && (
                  <td className="py-2.5 px-3 text-right font-mono font-bold" style={{ color: Math.abs(pp) < 0.3 ? '#475569' : pp > 0 ? '#34D399' : '#F87171' }}>
                    {pp >= 0 ? '+' : ''}{pp.toFixed(1)}%
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// WEATHER FORMULA EXPLAINER
// ─────────────────────────────────────────────────────────────────────────────

function WeatherFormulaExplainer() {
  return (
    <div className="bg-slate-900/80 border border-slate-700/50 rounded-xl p-4 text-xs text-slate-400 leading-relaxed">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-base">⚡</span>
        <span className="text-slate-200 font-bold text-sm">What is Weather Adjustment?</span>
      </div>
      <p className="mb-2">
        Each forecast day gets a <span className="text-amber-400 font-semibold">factor</span> that adjusts the YoY-based prediction up or down based on how this year's weather differs from last year's same period.
      </p>
      <div className="font-mono bg-slate-950 rounded-lg p-3 my-3 text-slate-300">
        factor = 1<br />
        &nbsp;&nbsp;&minus; (rainΔ / 10) × <span className="text-blue-400">0.105</span> &nbsp;<span className="text-slate-500 font-sans">[precipitation, 70%]</span><br />
        &nbsp;&nbsp;+ (tempΔ / &nbsp;5) × <span className="text-orange-400">0.030</span> &nbsp;<span className="text-slate-500 font-sans">[temperature, 20%]</span><br />
        &nbsp;&nbsp;&minus; (pressΔ / 10) × <span className="text-purple-400">0.015</span> &nbsp;<span className="text-slate-500 font-sans">[pressure, 10%]</span><br />
        &nbsp;&nbsp;clamped to [0.85 … 1.15]
      </div>
      <div className="grid grid-cols-3 gap-3 text-center mt-2">
        <div className="bg-blue-950/30 rounded-lg p-2 border border-blue-900/30">
          <div className="text-blue-400 font-bold text-sm">70%</div>
          <div className="text-blue-300">🌧 Precipitation</div>
          <div className="text-slate-500 text-[10px] mt-0.5">More rain vs LY → lower intent (outdoor/creative context)</div>
        </div>
        <div className="bg-orange-950/30 rounded-lg p-2 border border-orange-900/30">
          <div className="text-orange-400 font-bold text-sm">20%</div>
          <div className="text-orange-300">🌡 Temperature</div>
          <div className="text-slate-500 text-[10px] mt-0.5">Warmer vs LY → slightly positive for online engagement</div>
        </div>
        <div className="bg-purple-950/30 rounded-lg p-2 border border-purple-900/30">
          <div className="text-purple-400 font-bold text-sm">10%</div>
          <div className="text-purple-300">🔵 Pressure</div>
          <div className="text-slate-500 text-[10px] mt-0.5">High pressure vs LY → people outside → less online time</div>
        </div>
      </div>
      <p className="mt-3 text-slate-500">
        <strong className="text-slate-400">Days 1–14:</strong> Real Open-Meteo forecast data · &nbsp;
        <strong className="text-slate-400">Days 15–30:</strong> YoY ratio only, no weather signal (labeled <span className="bg-slate-800 text-slate-500 px-1 rounded text-[10px]">EST</span>)
      </p>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// UPLOAD STEP
// ─────────────────────────────────────────────────────────────────────────────

interface UploadProps {
  onAnalyze: (f1: string, f2: string, loc: string) => void
  error: string
}

function UploadStep({ onAnalyze, error }: UploadProps) {
  const [f1, setF1] = useState<{ name: string; text: string } | null>(null)
  const [f2, setF2] = useState<{ name: string; text: string } | null>(null)
  const [loc, setLoc] = useState('')

  const readFile = (file: File, cb: (text: string) => void) => {
    const r = new FileReader()
    r.onload = e => cb(e.target?.result as string)
    r.readAsText(file, 'UTF-8')
  }

  const handleDrop = (e: React.DragEvent, which: 1 | 2) => {
    e.preventDefault()
    const file = e.dataTransfer.files[0]
    if (file?.name.endsWith('.csv')) readFile(file, text => which === 1 ? setF1({ name: file.name, text }) : setF2({ name: file.name, text }))
  }

  const DropZone = ({ which, state }: { which: 1 | 2; state: typeof f1 }) => (
    <div
      onDragOver={e => e.preventDefault()}
      onDrop={e => handleDrop(e, which)}
      className={`relative rounded-xl border-2 border-dashed p-6 text-center cursor-pointer transition-all ${state ? 'border-emerald-600 bg-emerald-950/20' : 'border-slate-700 hover:border-slate-500 hover:bg-slate-800/30'}`}
    >
      <input
        type="file" accept=".csv" className="absolute inset-0 opacity-0 cursor-pointer"
        onChange={e => { const f = e.target.files?.[0]; if (f) readFile(f, text => which === 1 ? setF1({ name: f.name, text }) : setF2({ name: f.name, text })) }}
      />
      <div className="text-2xl mb-2">{state ? '✅' : '📄'}</div>
      <div className={`font-semibold text-sm ${state ? 'text-emerald-400' : 'text-slate-400'}`}>
        {state ? (state.name.length > 30 ? state.name.slice(0, 27) + '…' : state.name) : 'Drop CSV here'}
      </div>
      {!state && <div className="text-xs text-slate-600 mt-1">{which === 1 ? 'Last 30d + YoY comparison enabled' : 'Next 30d window from last year'}</div>}
    </div>
  )

  return (
    <div className="max-w-2xl mx-auto py-12 px-4">
      <div className="text-center mb-10">
        <h1 className="text-4xl font-black tracking-tight bg-gradient-to-r from-blue-400 to-purple-400 bg-clip-text text-transparent mb-2">
          Performance Predictor
        </h1>
        <p className="text-slate-400 text-sm">Two Google Ads CSV exports → YoY ratio → 30-day forecast with weather adjustment</p>
      </div>

      <div className="mb-5">
        <label className="block text-slate-500 text-[10px] font-bold uppercase tracking-widest mb-2">
          📍 City for weather analysis <span className="text-slate-700 normal-case tracking-normal font-normal">(optional)</span>
        </label>
        <input
          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-slate-200 text-sm placeholder:text-slate-600 outline-none focus:border-blue-500 transition-colors"
          placeholder="Prague, Brno, Vienna, Warsaw…"
          value={loc}
          onChange={e => setLoc(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-2 gap-4 mb-4">
        <div>
          <label className="block text-slate-500 text-[10px] font-bold uppercase tracking-widest mb-2">File 1 — Last 30d (TY vs LY)</label>
          <DropZone which={1} state={f1} />
        </div>
        <div>
          <label className="block text-slate-500 text-[10px] font-bold uppercase tracking-widest mb-2">File 2 — Next 30d from last year</label>
          <DropZone which={2} state={f2} />
        </div>
      </div>

      <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 text-xs text-slate-500 leading-loose mb-4">
        <strong className="text-slate-400">How to export from Google Ads:</strong><br />
        <strong className="text-slate-300">File 1:</strong> Reports → Campaigns → Date: <code className="bg-slate-800 px-1 rounded text-slate-300">Last 30 days</code> → Enable comparison: <code className="bg-slate-800 px-1 rounded text-slate-300">Year over year</code> → Dimension: <code className="bg-slate-800 px-1 rounded text-slate-300">Day</code> → Download CSV<br />
        <strong className="text-slate-300">File 2:</strong> Reports → Campaigns → Date: manually set last year's equivalent of the next 30 days (e.g. <code className="bg-slate-800 px-1 rounded text-slate-300">Mar 25 – Apr 23, 2025</code>) → Dimension: <code className="bg-slate-800 px-1 rounded text-slate-300">Day</code> → Download CSV (no YoY needed)
      </div>

      {error && (
        <div className="bg-red-950/30 border border-red-800/40 rounded-xl p-3 text-red-300 text-xs mb-4">{error}</div>
      )}

      <button
        disabled={!f1 || !f2}
        onClick={() => f1 && f2 && onAnalyze(f1.text, f2.text, loc)}
        className="w-full py-4 rounded-xl font-bold text-sm transition-all disabled:bg-slate-800 disabled:text-slate-600 disabled:cursor-not-allowed bg-gradient-to-r from-blue-700 to-purple-700 text-white hover:opacity-90 active:scale-[.99]"
      >
        ⚡ Generate Forecast
      </button>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────────────────────

export default function PerformancePredictorPage() {
  const [step, setStep]       = useState<'upload' | 'analyzing' | 'results'>('upload')
  const [status, setStatus]   = useState('Loading…')
  const [result, setResult]   = useState<AnalysisResult | null>(null)
  const [error, setError]     = useState('')
  const [metric, setMetric]   = useState<MetricKey>('clicks')

  const handleAnalyze = async (f1: string, f2: string, loc: string) => {
    setError('')
    setStep('analyzing')
    try {
      const res = await analyze(f1, f2, loc, setStatus)
      setResult(res)
      setStep('results')
    } catch (err) {
      setError((err as Error).message)
      setStep('upload')
    }
  }

  if (step === 'upload') {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200">
        <UploadStep onAnalyze={handleAnalyze} error={error} />
      </div>
    )
  }

  if (step === 'analyzing') {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-slate-700 border-t-blue-500 rounded-full animate-spin mx-auto mb-4" />
          <div className="text-slate-200 font-semibold mb-1">Analyzing…</div>
          <div className="text-slate-500 text-sm">{status}</div>
        </div>
      </div>
    )
  }

  if (!result) return null

  const { wInfo, hasYoY, locName, historyWindow, forecastWindow } = result
  const avgFactor = result.adj.slice(0, 14).reduce((s, r) => s + r.weatherFactor, 0) / 14
  const avgPP     = (avgFactor - 1) * 100

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      {/* Header */}
      <div className="sticky top-0 z-50 bg-slate-950/95 backdrop-blur border-b border-slate-800 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-700 to-purple-700 flex items-center justify-center text-sm">📈</div>
          <div>
            <div className="font-bold text-sm tracking-tight">Performance Predictor</div>
            <div className="text-slate-500 text-[11px]">
              History: {historyWindow}d · Forecast: {forecastWindow}d (14d real wx + {forecastWindow - 14}d estimate)
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {wInfo && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400">📍 {locName}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${Math.abs(avgPP) < 0.3 ? 'bg-slate-800 text-slate-400 border-slate-700' : avgPP > 0 ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-red-500/10 text-red-400 border-red-500/20'}`}>
                {avgPP >= 0 ? '+' : ''}{avgPP.toFixed(1)}% wx adj (14d)
              </span>
            </div>
          )}
          <button onClick={() => setStep('upload')} className="text-xs text-slate-500 hover:text-slate-300 border border-slate-800 hover:border-slate-700 px-3 py-1.5 rounded-lg transition-all">
            ← New Analysis
          </button>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6 space-y-5">

        {/* Info / warning */}
        {!hasYoY && (
          <WarnBox>
            ℹ️ <strong>File 1 had no YoY comparison columns</strong> (no "Compare to" headers found) — YoY ratio was computed as File 1 total ÷ File 2 total (period proxy).
            For a more accurate forecast, re-export File 1 with <strong>Year over year</strong> comparison enabled in Google Ads.
          </WarnBox>
        )}

        {/* Metric tabs */}
        <div className="flex gap-2 flex-wrap">
          {METRICS.map(m => (
            <button
              key={m.key}
              onClick={() => setMetric(m.key)}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition-all ${metric === m.key ? '' : 'border-slate-800 text-slate-500 hover:text-slate-300'}`}
              style={metric === m.key ? { borderColor: m.borderColor + '60', background: m.borderColor + '18', color: m.color } : undefined}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Summary cards */}
        <SummaryCards result={result} activeMetric={metric} onSelect={setMetric} />

        {/* ── 30-Day Forecast Chart ── */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h2 className="font-bold text-base">30-Day Forecast — {METRICS.find(m => m.key === metric)?.label}</h2>
              <p className="text-slate-500 text-xs mt-0.5">Daily breakdown: LY baseline · Raw YoY forecast · Weather-adjusted (first 14d only)</p>
            </div>
            <div className="flex gap-4 text-[11px] text-slate-500 flex-wrap justify-end">
              <span><LegendLine color="#334155" dashed />LY Baseline</span>
              <span><LegendLine color="#3B82F6" />Raw Forecast</span>
              <span><LegendLine color="#3B82F6" dashed />Estimated (15–30d)</span>
              {wInfo && <span><LegendLine color="#10B981" />Weather Adj. (1–14d)</span>}
            </div>
          </div>
          <div className="relative h-72">
            <ForecastChart result={result} metric={metric} />
          </div>
        </div>

        {/* ── Weather Explainer ── */}
        {wInfo && <WeatherFormulaExplainer />}

        {/* ── Temperature + Factor ── */}
        {wInfo && (
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <div className="flex justify-between items-start mb-3">
                <div>
                  <h3 className="font-bold text-sm">🌡 Temperature — Forecast vs LY</h3>
                  <p className="text-slate-500 text-xs mt-0.5">°C · Open-Meteo</p>
                </div>
                <div className="flex gap-3 text-[11px] text-slate-500">
                  <span><LegendLine color="#60A5FA" />Forecast</span>
                  <span><LegendLine color="#334155" dashed />LY</span>
                </div>
              </div>
              <div className="relative h-48"><TempChart result={result} /></div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <div className="mb-3">
                <h3 className="font-bold text-sm">⚡ Daily Weather Adjustment Factor</h3>
                <p className="text-slate-500 text-xs mt-0.5">
                  Applied to days 1–14 only · formula: precip 70% + temp 20% + pressure 10%
                </p>
              </div>
              <div className="relative h-48"><FactorChart result={result} /></div>
              <div className="flex gap-3 text-[10px] text-slate-600 mt-2">
                <span className="text-emerald-600">▲ above 1.0 = forecast lifted vs raw</span>
                <span className="text-red-700">▼ below 1.0 = forecast lowered vs raw</span>
              </div>
            </div>
          </div>
        )}

        {/* ── Precipitation vs Conversions (Forecast) ── */}
        {wInfo && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h3 className="font-bold text-base">🌧 Precipitation vs. Conversions & Conv. Value (Forecast)</h3>
                <p className="text-slate-500 text-xs mt-0.5">
                  Rain bars = forecast precipitation (right axis) · Conversions &amp; Conv. Value = weather-adjusted forecast (left axis)
                </p>
              </div>
              <div className="flex gap-3 text-[11px] text-slate-500 flex-wrap">
                <span><LegendBar color="rgba(96,165,250,.45)" />Rain mm</span>
                <span><LegendLine color="#34D399" />Conversions</span>
                <span><LegendLine color="#F472B6" />Conv. Value</span>
              </div>
            </div>
            <div className="relative h-64"><PrecipCorrChart result={result} /></div>
            <InfoBox>
              Precipitation has a <strong>70% weight</strong> in the Weather Adjustment Factor. Where rain bars are tall, expect the green/pink lines to dip below what the raw YoY forecast would predict.
            </InfoBox>
          </div>
        )}

        {/* ── Historical Conv. Value ── */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h3 className="font-bold text-base">📊 Conv. Value — Last {historyWindow} Days (TY vs LY Actual)</h3>
              <p className="text-slate-500 text-xs mt-0.5">
                TY actual from File 1
                {hasYoY ? ' · LY from File 1 "Compare to" columns' : ' · LY not available (re-export File 1 with YoY comparison)'}
                {wInfo ? ` · Historical precipitation from Open-Meteo archive` : ''}
              </p>
            </div>
            <div className="flex gap-3 text-[11px] text-slate-500 flex-wrap">
              <span><LegendLine color="#F472B6" />TY actual</span>
              {hasYoY && <span><LegendLine color="#334155" dashed />LY (YoY)</span>}
              {wInfo && <span><LegendBar color="rgba(96,165,250,.45)" />Rain hist. mm</span>}
            </div>
          </div>
          <div className="relative h-64"><HistoricalConvChart result={result} /></div>
          {!hasYoY && (
            <WarnBox>
              LY Conv. Value line not shown — File 1 did not include "Compare to" columns.
              Re-export with <strong>Year over year</strong> comparison enabled to see the TY vs LY overlay.
            </WarnBox>
          )}
        </div>

        {/* ── Weekly Table ── */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <h3 className="font-bold text-base mb-4">📅 Weekly Forecast Breakdown (4 Weeks)</h3>
          <WeeklyTable result={result} activeMetric={metric} />
          {result.wInfo && (
            <p className="text-slate-600 text-xs mt-3">
              Weeks marked <span className="bg-slate-800 text-slate-500 px-1 rounded">EST</span> = days 15–30, no weather data, YoY ratio only.
            </p>
          )}
        </div>

      </div>
    </div>
  )
}
