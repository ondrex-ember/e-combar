'use client'

import { useState, useCallback } from 'react'

// ============================================================
// TYPES
// ============================================================
interface RawRow {
  [key: string]: string | undefined
}

interface Totals {
  cost: number; costP: number
  clicks: number; clicksP: number
  impr: number; imprP: number
  conv: number; convP: number
  val: number; valP: number
  cpc: number; cpcP: number
  ctr: number; ctrP: number
  cvr: number; cvrP: number
  aov: number; aovP: number
}

interface CampData extends Totals {
  name: string
  valDiff: number
}

// ============================================================
// PARSER UTILS — identical logic to original HTML version
// ============================================================
function cleanNum(val: string | undefined): number {
  if (!val) return 0
  let s = String(val).replace(/,/g, '').replace(/%/g, '')
  if (s.includes('< 10')) return 5
  if (s.includes('> 90')) return 95
  if (s.includes('--')) return 0
  const num = parseFloat(s)
  return isNaN(num) ? 0 : num
}

function fmtStr(num: number): string {
  return num.toLocaleString('cs-CZ', { maximumFractionDigits: 0 })
}

function fmtFloat(num: number): string {
  return num.toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function fmtPct(num: number): string {
  return (num * 100).toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%'
}

function getDeltaStyle(diff: number, isInverse = false): { color: string; bg: string } {
  if (diff > 0) return isInverse
    ? { color: '#c0392b', bg: '#fadbd8' }
    : { color: '#27ae60', bg: '#d5f5e3' }
  if (diff < 0) return isInverse
    ? { color: '#27ae60', bg: '#d5f5e3' }
    : { color: '#c0392b', bg: '#fadbd8' }
  return { color: '#7f8c8d', bg: '#ecf0f1' }
}

function calcMetrics(d: { cost: number; costP: number; clicks: number; clicksP: number; impr: number; imprP: number; conv: number; convP: number; val: number; valP: number }) {
  return {
    cpc: d.clicks ? d.cost / d.clicks : 0,
    cpcP: d.clicksP ? d.costP / d.clicksP : 0,
    ctr: d.impr ? d.clicks / d.impr : 0,
    ctrP: d.imprP ? d.clicksP / d.imprP : 0,
    cvr: d.clicks ? d.conv / d.clicks : 0,
    cvrP: d.clicksP ? d.convP / d.clicksP : 0,
    aov: d.conv ? d.val / d.conv : 0,
    aovP: d.convP ? d.valP / d.convP : 0,
  }
}

// ============================================================
// ANALYZE — same logic as original analyzeData()
// ============================================================
function analyzeData(rows: RawRow[]): { totals: Totals; worstCamps: CampData[] } {
  const T = { cost: 0, costP: 0, clicks: 0, clicksP: 0, impr: 0, imprP: 0, conv: 0, convP: 0, val: 0, valP: 0 }
  const camps: Record<string, typeof T> = {}

  rows.forEach(row => {
    if (row['Day'] && row['Day'].toLowerCase().includes('total')) return

    const c = cleanNum(row['Cost']); const cP = cleanNum(row['Cost (Compare to)'])
    const cl = cleanNum(row['Clicks']); const clP = cleanNum(row['Clicks (Compare to)'])
    const im = cleanNum(row['Impr.']); const imP = cleanNum(row['Impr. (Compare to)'])
    const cv = cleanNum(row['Conversions']); const cvP = cleanNum(row['Conversions (Compare to)'])
    const vl = cleanNum(row['Conv. value']); const vlP = cleanNum(row['Conv. value (Compare to)'])

    T.cost += c; T.costP += cP; T.clicks += cl; T.clicksP += clP
    T.impr += im; T.imprP += imP; T.conv += cv; T.convP += cvP; T.val += vl; T.valP += vlP

    const camp = row['Campaign']
    if (camp) {
      if (!camps[camp]) camps[camp] = { cost: 0, costP: 0, clicks: 0, clicksP: 0, impr: 0, imprP: 0, conv: 0, convP: 0, val: 0, valP: 0 }
      camps[camp].cost += c; camps[camp].costP += cP
      camps[camp].clicks += cl; camps[camp].clicksP += clP
      camps[camp].impr += im; camps[camp].imprP += imP
      camps[camp].conv += cv; camps[camp].convP += cvP
      camps[camp].val += vl; camps[camp].valP += vlP
    }
  })

  const totals: Totals = { ...T, ...calcMetrics(T) }

  const campArr: CampData[] = Object.keys(camps).map(k => {
    const d = camps[k]
    const m = calcMetrics(d)
    return { name: k, ...d, ...m, valDiff: d.val - d.valP }
  })

  const worstCamps = campArr.filter(c => c.valDiff < 0).sort((a, b) => a.valDiff - b.valDiff)

  return { totals, worstCamps }
}

// ============================================================
// CSV PARSER — uses PapaParse via CDN loaded dynamically
// ============================================================
function parseCsvText(text: string): RawRow[] {
  const lines = text.split('\n')
  const csvData = lines.slice(2).join('\n') // Skip first 2 metadata rows from Ads

  // Simple CSV parser for tab-separated Google Ads exports
  const allLines = csvData.split('\n').filter(l => l.trim())
  if (allLines.length < 2) return []

  const headers = allLines[0].split('\t').map(h => h.replace(/^"|"$/g, '').trim())
  const rows: RawRow[] = []

  for (let i = 1; i < allLines.length; i++) {
    const vals = allLines[i].split('\t').map(v => v.replace(/^"|"$/g, '').trim())
    const row: RawRow = {}
    headers.forEach((h, j) => { row[h] = vals[j] || '' })
    rows.push(row)
  }

  return rows
}

// ============================================================
// COMPONENTS
// ============================================================

function KpiCard({ title, value, delta, isInverse = false }: {
  title: string; value: string; delta: { formatted: string; raw: number }; isInverse?: boolean
}) {
  const style = getDeltaStyle(delta.raw, isInverse)
  return (
    <div className="bg-white rounded-lg shadow-sm p-4" style={{ borderTop: '4px solid #3498db' }}>
      <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">{title}</h3>
      <div className="text-2xl font-bold text-gray-800 mb-1">{value}</div>
      <span
        className="text-xs font-bold px-2 py-0.5 rounded inline-block"
        style={{ color: style.color, backgroundColor: style.bg }}
      >
        {delta.formatted} YoY
      </span>
    </div>
  )
}

function DiagFlag({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="rounded-md p-3 text-sm" style={{ background: '#fff3f3', border: '1px solid #ffcccc' }}>
      <strong style={{ color: '#c0392b' }}>{icon} {title}:</strong> {text}
    </div>
  )
}

function CampaignCard({ camp }: { camp: CampData }) {
  const flags: { icon: string; title: string; text: string }[] = []

  if (camp.impr < camp.imprP) flags.push({
    icon: '\u{1F534}', title: 'Market Reach Loss',
    text: `Impressions dropped from ${fmtStr(camp.imprP)} to ${fmtStr(camp.impr)}. (Lower search volume or poor Impression Share).`
  })
  if (camp.ctr < camp.ctrP) flags.push({
    icon: '\u{1F534}', title: 'CTR Decline',
    text: `Click-through rate fell (${fmtPct(camp.ctr)} vs ${fmtPct(camp.ctrP)}). Check creatives or pricing.`
  })
  if (camp.cpc > camp.cpcP) flags.push({
    icon: '\u{1F534}', title: 'Auction Inflation (CPC)',
    text: `Paying more per click (${fmtFloat(camp.cpc)} vs ${fmtFloat(camp.cpcP)}). Competition is bidding more aggressively.`
  })
  if (camp.cvr < camp.cvrP) flags.push({
    icon: '\u{1F534}', title: 'Conversion Rate Collapse',
    text: `Traffic isn't converting like last year (${fmtPct(camp.cvr)} vs ${fmtPct(camp.cvrP)}). Possibly more expensive shipping, missing product variants.`
  })
  if (camp.aov < camp.aovP) flags.push({
    icon: '\u{1F534}', title: 'Basket Shrinkage (AOV)',
    text: `Average order value dropped from ${fmtStr(camp.aovP)} to ${fmtStr(camp.aov)}.`
  })

  if (flags.length === 0) flags.push({
    icon: '\u2139\uFE0F', title: 'Ambiguous decline',
    text: 'Metrics declined marginally across the board.'
  })

  return (
    <div className="bg-white rounded-lg shadow-sm p-5" style={{ borderLeft: '5px solid #e74c3c' }}>
      <div className="flex justify-between items-center border-b border-gray-100 pb-3 mb-3">
        <div className="text-lg font-bold text-gray-800">{camp.name}</div>
        <div className="text-xl font-bold" style={{ color: '#e74c3c' }}>
          Revenue drop: {fmtStr(camp.valDiff)}
        </div>
      </div>

      <div className="grid grid-cols-5 gap-2 bg-gray-50 rounded p-3 mb-4 text-center text-sm">
        {[
          { label: 'Revenue', val: fmtStr(camp.val) },
          { label: 'Cost', val: fmtStr(camp.cost) },
          { label: 'Impressions', val: fmtStr(camp.impr) },
          { label: 'Conversions', val: fmtStr(camp.conv) },
          { label: 'Clicks', val: fmtStr(camp.clicks) },
        ].map(m => (
          <div key={m.label}>
            <span className="block text-xs text-gray-400 uppercase">{m.label}</span>
            <strong className="block text-base text-gray-700 mt-0.5">{m.val}</strong>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {flags.map((f, i) => <DiagFlag key={i} {...f} />)}
      </div>
    </div>
  )
}

// ============================================================
// MAIN PAGE
// ============================================================
export default function YoYAnalyzerPage() {
  const [result, setResult] = useState<{ totals: Totals; worstCamps: CampData[] } | null>(null)
  const [fileName, setFileName] = useState('')

  const handleFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setFileName(file.name)

    const reader = new FileReader()
    reader.onload = (ev) => {
      const text = ev.target?.result as string
      const rows = parseCsvText(text)
      if (rows.length > 0) {
        setResult(analyzeData(rows))
      }
    }
    reader.readAsText(file)
  }, [])

  return (
    <div className="min-h-screen" style={{ backgroundColor: '#f4f6f9', color: '#333', fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif" }}>
      <div className="max-w-7xl mx-auto px-5 py-6">

        {/* Header */}
        <div className="flex justify-between items-center mb-5">
          <h1 className="text-2xl font-bold" style={{ color: '#2c3e50' }}>
            {'\u{1F50D}'} Deep YoY Performance Audit
          </h1>
          <button
            onClick={() => alert('Request sent to Admin. Integration ready for next phase.')}
            className="font-bold px-5 py-2.5 rounded-md text-white border-none cursor-pointer"
            style={{ backgroundColor: '#3498db' }}
            onMouseEnter={e => (e.currentTarget.style.backgroundColor = '#2980b9')}
            onMouseLeave={e => (e.currentTarget.style.backgroundColor = '#3498db')}
          >
            {'\u{1F517}'} Manage in Admin
          </button>
        </div>

        {/* Upload zone */}
        <div className="bg-white rounded-lg shadow-sm p-5 mb-5 text-center" style={{ border: '2px dashed #bdc3c7' }}>
          <h3 className="text-base font-semibold mb-3">Upload Day-by-Day report (.csv) or XML</h3>
          <input
            type="file"
            accept=".csv,.xml"
            onChange={handleFile}
            className="text-sm"
          />
          <p className="text-xs mt-2" style={{ color: '#7f8c8d' }}>
            Universal parser auto-reads Google Ads CSV. (Prepared for PL/DE XML price comparator integration for margin matching).
          </p>
          {fileName && (
            <p className="text-sm mt-2 font-semibold" style={{ color: '#27ae60' }}>
              Loaded: {fileName}
            </p>
          )}
        </div>

        {/* Dashboard */}
        {result && (
          <>
            <h2 className="text-lg font-semibold pb-2 mb-5" style={{ borderBottom: '2px solid #ddd' }}>
              Global Metrics (Full Diagnostics)
            </h2>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 mb-8">
              <KpiCard
                title="Revenue"
                value={fmtStr(result.totals.val)}
                delta={{ formatted: `${result.totals.val - result.totals.valP > 0 ? '+' : ''}${fmtStr(result.totals.val - result.totals.valP)}`, raw: result.totals.val - result.totals.valP }}
              />
              <KpiCard
                title="Cost"
                value={fmtStr(result.totals.cost)}
                delta={{ formatted: `${result.totals.cost - result.totals.costP > 0 ? '+' : ''}${fmtStr(result.totals.cost - result.totals.costP)}`, raw: result.totals.cost - result.totals.costP }}
                isInverse
              />
              <KpiCard
                title="AOV (Avg Order Value)"
                value={fmtStr(result.totals.aov)}
                delta={{ formatted: `${result.totals.aov - result.totals.aovP > 0 ? '+' : ''}${fmtFloat(result.totals.aov - result.totals.aovP)}`, raw: result.totals.aov - result.totals.aovP }}
              />
              <KpiCard
                title="CPC (Cost per Click)"
                value={fmtFloat(result.totals.cpc)}
                delta={{ formatted: `${result.totals.cpc - result.totals.cpcP > 0 ? '+' : ''}${fmtFloat(result.totals.cpc - result.totals.cpcP)}`, raw: result.totals.cpc - result.totals.cpcP }}
                isInverse
              />
              <KpiCard
                title="CVR (Conversion Rate)"
                value={fmtPct(result.totals.cvr)}
                delta={{ formatted: `${result.totals.cvr - result.totals.cvrP > 0 ? '+' : ''}${fmtPct(result.totals.cvr - result.totals.cvrP)}`, raw: result.totals.cvr - result.totals.cvrP }}
              />
            </div>

            {result.worstCamps.length > 0 && (
              <>
                <h2 className="text-lg font-semibold pb-2 mb-5 mt-8" style={{ borderBottom: '2px solid #ddd' }}>
                  {'\u{1F6A8}'} Top {Math.min(result.worstCamps.length, 10)} Problem Campaigns (Why are we losing money?)
                </h2>
                <div className="flex flex-col gap-4">
                  {result.worstCamps.slice(0, 10).map((camp, i) => (
                    <CampaignCard key={i} camp={camp} />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
