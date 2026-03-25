'use client'

import { useState, useEffect, useRef, useMemo } from 'react'

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────

type MatchType = 'EXACT' | 'PHRASE' | 'BROAD' | 'UNKNOWN'

interface TermRow {
  term: string
  campaign: string
  adGroup: string
  matchType: MatchType
  clicks: number
  impressions: number
  cost: number
  conversions: number
  convValue: number
  source: 'search_terms' | 'keywords'
}

interface ConflictPair {
  id: string
  term: string          // canonical term / intent
  termVariants: string[]
  overlapType: 'exact' | 'intent' | 'match_type'
  rows: TermRow[]       // all rows involved
  // Winner = higher ROAS/CVR; Waster = lower performance but still spending
  winner: TermRow | null
  waster: TermRow | null
  totalImpressions: number
  totalCost: number
  wastedCost: number    // cost of waster rows
  severity: number      // 0–100
  recommendation: 'consolidate' | 'separate' | 'pause_waster' | 'review_match'
  recommendationDetail: string
}

interface OverlapCell {
  campA: string
  campB: string
  sharedTerms: number
  sharedImpressions: number
  sharedCost: number
}

interface ParsedData {
  rows: TermRow[]
  campaigns: string[]
  adGroups: string[]
  source: 'search_terms' | 'keywords'
}

// ─────────────────────────────────────────────────────────────────────────────
// CSV PARSER
// ─────────────────────────────────────────────────────────────────────────────

function csvLine(line: string): string[] {
  const c: string[] = []; let cur = '', q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') { if (q && line[i+1]==='"') { cur+='"'; i++ } else q=!q }
    else if (ch===',' && !q) { c.push(cur.trim()); cur='' }
    else cur+=ch
  }
  c.push(cur.trim())
  return c.map(x=>x.replace(/^"|"$/g,'').trim())
}

function toN(v: unknown): number {
  if (v==null) return 0
  const sv=String(v).trim()
  if (!sv||sv==='--'||sv==='-'||sv.includes('∞')) return 0
  const s=sv.replace(/[^\d.,-]/g,''); if (!s) return 0
  const li=s.lastIndexOf(','), ld=s.lastIndexOf('.')
  if (li>0&&ld>0) return li>ld ? parseFloat(s.replace(/\./g,'').replace(',','.'))||0 : parseFloat(s.replace(/,/g,''))||0
  if (li>0&&ld<0) { const a=s.slice(li+1); return a.length===3 ? parseFloat(s.replace(',',''))||0 : parseFloat(s.replace(',','.'))||0 }
  return parseFloat(s)||0
}

function parseMatchType(v: string): MatchType {
  const u=v.toUpperCase()
  if (u.includes('EXACT')) return 'EXACT'
  if (u.includes('PHRASE')) return 'PHRASE'
  if (u.includes('BROAD')) return 'BROAD'
  return 'UNKNOWN'
}

function parseReport(text: string, source: 'search_terms' | 'keywords'): ParsedData {
  const lines = text.replace(/^\uFEFF/,'').split(/\r?\n/)
  let hi = -1
  for (let i=0; i<Math.min(lines.length,20); i++) {
    const l=lines[i].toLowerCase()
    const hasTermCol = l.includes('search term') || l.includes('keyword')
    const hasCamp    = l.includes('campaign')
    if (hasTermCol && hasCamp) { hi=i; break }
    // fallback: just campaign + clicks
    if (hasCamp && l.includes('click')) { hi=i; break }
  }
  if (hi<0) throw new Error(`Header not found in ${source} report. Need Campaign + Search term/Keyword columns.`)

  const hds = csvLine(lines[hi]).map(h=>h.toLowerCase().trim())
  const ci=(must: string[], excl: string[]=[])=>{
    for (let i=0;i<hds.length;i++){
      const h=hds[i]
      if (must.every(p=>h.includes(p))&&!excl.some(e=>h.includes(e))) return i
    }
    return -1
  }

  // Term column — search terms vs keywords report
  const termCol = source==='search_terms'
    ? (ci(['search term'])>=0 ? ci(['search term']) : ci(['query']))
    : (ci(['keyword','text'])>=0 ? ci(['keyword','text']) : ci(['keyword'],['match','url','bid']))

  const campCol    = ci(['campaign'],    ['type','budget','status'])
  const agCol      = ci(['ad group'],    ['status'])
  const matchCol   = ci(['match type'])
  const clCol      = ci(['clicks'],      ['compare','change','rate','through'])
  const imCol      = ci(['impr.'],       ['compare','change','share','top','abs'])>=0
                     ? ci(['impr.'],     ['compare','change','share','top','abs'])
                     : ci(['impressions'],['compare','change'])
  const coCol      = ci(['cost'],        ['compare','change','conv','per','value','target'])
  const cvCol      = (()=>{ for(let i=0;i<hds.length;i++){const h=hds[i];if((h==='conv.'||h==='conversions')&&!h.includes('value')&&!h.includes('rate'))return i} return ci(['conv.'],['value','rate','cost','compare']) })()
  const valCol     = ci(['conv. value'], ['compare','change','cost per'])>=0
                     ? ci(['conv. value'],['compare','change','cost per'])
                     : ci(['conversion value'],['compare','change','cost per'])

  if (campCol<0) throw new Error('Campaign column not found.')

  const rows: TermRow[] = []
  const campaigns = new Set<string>()
  const adGroups  = new Set<string>()

  for (let i=hi+1; i<lines.length; i++) {
    const ln=lines[i].trim(); if (!ln) continue
    const r=csvLine(ln)
    const f=(r[0]||'').toLowerCase()
    if (f.startsWith('total')||f.startsWith('report')||f.includes('google ads')||f==='') continue

    const g=(c:number)=>(c>=0&&r[c]!==undefined)?toN(r[c]):0
    const camp = campCol>=0 ? r[campCol]||'' : ''
    const ag   = agCol>=0  ? r[agCol]||''   : ''
    const term = termCol>=0 ? r[termCol]||'' : (source==='keywords' ? r[0]||'' : '')
    if (!camp && !term) continue

    campaigns.add(camp)
    adGroups.add(ag)
    rows.push({
      term:        term.toLowerCase().trim(),
      campaign:    camp,
      adGroup:     ag,
      matchType:   matchCol>=0 ? parseMatchType(r[matchCol]) : 'UNKNOWN',
      clicks:      g(clCol),
      impressions: g(imCol),
      cost:        g(coCol),
      conversions: g(cvCol),
      convValue:   g(valCol),
      source,
    })
  }

  if (!rows.length) throw new Error(`No data rows found in ${source} report.`)
  return { rows, campaigns:[...campaigns].filter(Boolean), adGroups:[...adGroups].filter(Boolean), source }
}

// ─────────────────────────────────────────────────────────────────────────────
// CANNIBALISATION DETECTION ENGINE
// ─────────────────────────────────────────────────────────────────────────────

function normalize(term: string): string {
  return term.toLowerCase()
    .replace(/[+\[\]"]/g,'')    // remove match type modifiers
    .replace(/\s+/g,' ')
    .trim()
}

function tokenize(term: string): Set<string> {
  return new Set(normalize(term).split(/\s+/).filter(t=>t.length>1))
}

function tokenOverlap(a: string, b: string): number {
  const ta=tokenize(a), tb=tokenize(b)
  if (!ta.size||!tb.size) return 0
  let shared=0
  for (const t of ta) { if (tb.has(t)) shared++ }
  return shared / Math.max(ta.size, tb.size)
}

// Simple Czech/Polish/English stemmer — strip common suffixes
function stem(word: string): string {
  return word
    .replace(/(ovat|ovat|ování|ování|uje|ují|ujeme|uji)$/,'')
    .replace(/(ům|ách|ami|ovi|em|ou|ích|ové|ová|ové)$/,'')
    .replace(/(ing|tion|ness|ment|ings)$/,'')
    .replace(/(ów|ami|ach|iem|owi|ę|ą)$/,'')
    .slice(0, Math.max(4, word.length-2))
}

function intentKey(term: string): string {
  return normalize(term).split(/\s+/).map(stem).sort().join(' ')
}

const MATCH_RISK: Record<MatchType,number> = { BROAD:1.0, PHRASE:0.6, EXACT:0.3, UNKNOWN:0.5 }

function roas(r: TermRow): number { return r.cost>0 ? r.convValue/r.cost : 0 }
function cvr(r: TermRow):  number { return r.clicks>0 ? r.conversions/r.clicks : 0 }
function performanceScore(r: TermRow): number {
  return roas(r)*0.5 + cvr(r)*100*0.3 + (r.impressions>0 ? r.clicks/r.impressions*100 : 0)*0.2
}

function detectCannibals(rows: TermRow[]): { conflicts: ConflictPair[]; matrix: OverlapCell[] } {
  // Group by normalized term (exact overlap)
  const byTerm = new Map<string, TermRow[]>()
  for (const r of rows) {
    const key = normalize(r.term)
    if (!key) continue
    if (!byTerm.has(key)) byTerm.set(key,[])
    byTerm.get(key)!.push(r)
  }

  // Group by intent key (fuzzy overlap)
  const byIntent = new Map<string, TermRow[]>()
  for (const r of rows) {
    const key = intentKey(r.term)
    if (!key) continue
    if (!byIntent.has(key)) byIntent.set(key,[])
    byIntent.get(key)!.push(r)
  }

  const conflicts: ConflictPair[] = []
  const seen = new Set<string>()

  const addConflict = (
    termRows: TermRow[],
    overlapType: ConflictPair['overlapType'],
    canonicalTerm: string
  ) => {
    // Only conflict if in different campaigns OR different ad groups
    const uniqCamps = new Set(termRows.map(r=>r.campaign))
    const uniqAGs   = new Set(termRows.map(r=>`${r.campaign}||${r.adGroup}`))
    if (uniqAGs.size < 2) return  // same ad group — no cannibalisation

    const key = [...uniqAGs].sort().join('__')+'__'+canonicalTerm
    if (seen.has(key)) return
    seen.add(key)

    const sorted = [...termRows].sort((a,b)=>performanceScore(b)-performanceScore(a))
    const winner = sorted[0]
    const wasters = sorted.slice(1)
    const waster  = wasters[0] || null

    const totalImpr = termRows.reduce((s,r)=>s+r.impressions,0)
    const totalCost = termRows.reduce((s,r)=>s+r.cost,0)
    const wastedCost = wasters.reduce((s,r)=>s+r.cost,0)

    const maxMatchRisk = Math.max(...termRows.map(r=>MATCH_RISK[r.matchType]))
    const severity = Math.min(100, Math.round(
      (wastedCost / Math.max(totalCost,1)) * 40 +
      (totalImpr  / 1000) * 10 +
      maxMatchRisk * 30 +
      (uniqCamps.size > 1 ? 20 : 10)
    ))

    // Recommendation logic
    let recommendation: ConflictPair['recommendation']
    let recommendationDetail: string

    const roasDiff = winner&&waster ? Math.abs(roas(winner)-roas(waster)) : 0
    const hasClearWinner = roasDiff > 0.5 || (winner&&waster&&cvr(winner) > cvr(waster)*1.5)

    if (overlapType==='match_type') {
      recommendation = 'review_match'
      recommendationDetail = `Same keyword served from different match types across ad groups. Consider using negative keywords to prevent match type overlap, or consolidate into one ad group.`
    } else if (hasClearWinner && waster && waster.cost>0) {
      recommendation = 'pause_waster'
      recommendationDetail = `"${waster.campaign} / ${waster.adGroup}" is spending with lower ROAS (${roas(waster).toFixed(2)}x vs ${roas(winner!).toFixed(2)}x). Add negative keyword here and let "${winner!.campaign}" capture traffic.`
    } else if (uniqCamps.size===1) {
      recommendation = 'separate'
      recommendationDetail = `Same intent covered by multiple ad groups in "${winner!.campaign}". Consider merging into one ad group, or use SKAGs if intent truly differs.`
    } else {
      recommendation = 'consolidate'
      recommendationDetail = `Campaigns "${[...uniqCamps].join('" and "')}" are competing for the same query. Consolidate into one campaign or add cross-campaign negatives.`
    }

    conflicts.push({
      id: key,
      term: canonicalTerm,
      termVariants: [...new Set(termRows.map(r=>r.term))],
      overlapType,
      rows: termRows,
      winner: winner||null,
      waster,
      totalImpressions: totalImpr,
      totalCost,
      wastedCost,
      severity,
      recommendation,
      recommendationDetail,
    })
  }

  // Pass 1: exact term overlap
  for (const [term, rows] of byTerm) {
    if (rows.length<2) continue
    addConflict(rows, 'exact', term)
  }

  // Pass 2: intent overlap (skip if already caught in exact)
  for (const [, iRows] of byIntent) {
    if (iRows.length<2) continue
    // Check if intent groups multiple distinct terms
    const uniqTerms = new Set(iRows.map(r=>normalize(r.term)))
    if (uniqTerms.size<2) continue  // same exact term — already handled
    const canonical = [...uniqTerms].sort((a,b)=>
      iRows.filter(r=>normalize(r.term)===b).reduce((s,r)=>s+r.impressions,0) -
      iRows.filter(r=>normalize(r.term)===a).reduce((s,r)=>s+r.impressions,0)
    )[0]
    addConflict(iRows, 'intent', canonical)
  }

  // Pass 3: match type conflict — same normalized keyword, different match types, diff ad groups
  const byNormAndCamp = new Map<string, TermRow[]>()
  for (const r of rows) {
    const key = normalize(r.term)+'||'+r.campaign
    if (!byNormAndCamp.has(key)) byNormAndCamp.set(key,[])
    byNormAndCamp.get(key)!.push(r)
  }
  for (const [, mRows] of byNormAndCamp) {
    if (mRows.length<2) continue
    const uniqMatch = new Set(mRows.map(r=>r.matchType))
    if (uniqMatch.size<2) continue
    const uniqAGs = new Set(mRows.map(r=>r.adGroup))
    if (uniqAGs.size<2) continue
    addConflict(mRows, 'match_type', normalize(mRows[0].term))
  }

  // Sort by severity desc
  conflicts.sort((a,b)=>b.severity-a.severity)

  // Build overlap matrix (campaign × campaign)
  const campPairs = new Map<string, OverlapCell>()
  for (const c of conflicts) {
    const camps = [...new Set(c.rows.map(r=>r.campaign))]
    for (let i=0;i<camps.length;i++) {
      for (let j=i+1;j<camps.length;j++) {
        const [a,b] = [camps[i],camps[j]].sort()
        const key = `${a}|||${b}`
        if (!campPairs.has(key)) campPairs.set(key,{campA:a,campB:b,sharedTerms:0,sharedImpressions:0,sharedCost:0})
        const cell = campPairs.get(key)!
        cell.sharedTerms++
        cell.sharedImpressions += c.totalImpressions
        cell.sharedCost        += c.totalCost
      }
    }
  }

  return { conflicts, matrix:[...campPairs.values()].sort((a,b)=>b.sharedCost-a.sharedCost) }
}

// ─────────────────────────────────────────────────────────────────────────────
// CHART CDN LOADER
// ─────────────────────────────────────────────────────────────────────────────

let _cjsPromise: Promise<any>|null=null
function loadChartJs(): Promise<any> {
  if (typeof window==='undefined') return Promise.resolve(null)
  if ((window as any).Chart) return Promise.resolve((window as any).Chart)
  if (_cjsPromise) return _cjsPromise
  _cjsPromise=new Promise((res,rej)=>{
    const s=document.createElement('script')
    s.src='https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.js'
    s.onload=()=>res((window as any).Chart); s.onerror=rej
    document.head.appendChild(s)
  })
  return _cjsPromise
}

// ─────────────────────────────────────────────────────────────────────────────
// WINNER VS WASTER CHART
// ─────────────────────────────────────────────────────────────────────────────

function WinnerWasterChart({ conflicts }: { conflicts: ConflictPair[] }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const chartRef = useRef<any>(null)

  useEffect(()=>{
    const top = conflicts.slice(0,15)
    if (!top.length) return
    loadChartJs().then(Chart=>{
      if (!Chart||!ref.current) return
      if (chartRef.current) { chartRef.current.destroy(); chartRef.current=null }

      const labels  = top.map(c=>c.term.length>22?c.term.slice(0,20)+'…':c.term)
      const winData = top.map(c=>c.winner ? +(roas(c.winner).toFixed(2)) : 0)
      const wasData = top.map(c=>c.waster ? +(roas(c.waster).toFixed(2)) : 0)

      chartRef.current=new Chart(ref.current.getContext('2d'),{
        type:'bar',
        data:{labels,datasets:[
          {label:'Winner ROAS',  data:winData, backgroundColor:'rgba(52,211,153,.7)', borderColor:'#10B981', borderWidth:1},
          {label:'Waster ROAS',  data:wasData, backgroundColor:'rgba(248,113,113,.5)',borderColor:'#EF4444', borderWidth:1},
        ]},
        options:{
          responsive:true, maintainAspectRatio:false, indexAxis:'y' as const,
          interaction:{mode:'index' as const, intersect:false},
          plugins:{
            legend:{labels:{color:'#94A3B8',font:{size:11}}},
            tooltip:{backgroundColor:'#0f172a',borderColor:'#1e293b',borderWidth:1,titleColor:'#64748b',bodyColor:'#e2e8f0',padding:10,
              callbacks:{label:(c:any)=>` ${c.dataset.label}: ${c.raw}x ROAS`}},
          },
          scales:{
            x:{grid:{color:'#0d1420'},ticks:{color:'#475569',font:{size:10},callback:(v:number)=>v+'x'},border:{display:false}},
            y:{grid:{display:false},ticks:{color:'#94A3B8',font:{size:10}},border:{display:false}},
          }
        }
      })
    })
    return ()=>{ if(chartRef.current) chartRef.current.destroy() }
  },[conflicts])

  return <canvas ref={ref} />
}

// ─────────────────────────────────────────────────────────────────────────────
// UI HELPERS
// ─────────────────────────────────────────────────────────────────────────────

const SEVERITY_COLOR=(s:number)=>
  s>=75?'text-red-400 bg-red-950/40 border-red-800/40':
  s>=50?'text-orange-400 bg-orange-950/40 border-orange-800/40':
  s>=25?'text-amber-400 bg-amber-950/40 border-amber-800/40':
        'text-slate-400 bg-slate-800/40 border-slate-700/40'

const OVERLAP_BADGE=(t: ConflictPair['overlapType'])=>
  t==='exact'      ? 'bg-red-950/40 text-red-400 border-red-800/40' :
  t==='intent'     ? 'bg-orange-950/40 text-orange-400 border-orange-800/40' :
                     'bg-blue-950/40 text-blue-400 border-blue-800/40'

const OVERLAP_LABEL:Record<ConflictPair['overlapType'],string>={
  exact:'Exact overlap', intent:'Intent overlap', match_type:'Match type conflict'
}

const REC_STYLE:Record<ConflictPair['recommendation'],string>={
  consolidate:   'bg-purple-950/40 text-purple-300 border-purple-800/40',
  separate:      'bg-blue-950/40   text-blue-300   border-blue-800/40',
  pause_waster:  'bg-red-950/40    text-red-300    border-red-800/40',
  review_match:  'bg-amber-950/40  text-amber-300  border-amber-800/40',
}
const REC_LABEL:Record<ConflictPair['recommendation'],string>={
  consolidate:  '🔀 Consolidate',
  separate:     '↔ Separate',
  pause_waster: '⏸ Pause waster',
  review_match: '🔍 Review match',
}

function fmt(v:number,type:'num'|'curr'|'pct'|'roas'='num'):string{
  if (type==='roas') return v.toFixed(2)+'x'
  if (type==='pct')  return v.toFixed(1)+'%'
  if (type==='curr') return Math.round(v).toLocaleString('en')
  return Math.round(v).toLocaleString('en')
}

interface DropZoneProps { file:string; label:string; hint:string; onFile:(name:string,text:string)=>void; accent?:string }
function DropZone({file,label,hint,onFile,accent='border-slate-700'}:DropZoneProps){
  const read=(f:File)=>{const r=new FileReader();r.onload=e=>onFile(f.name,e.target?.result as string);r.readAsText(f,'UTF-8')}
  return(
    <div>
      <label className="block text-slate-500 text-[10px] font-bold uppercase tracking-widest mb-2">{label}</label>
      <div onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(f?.name.endsWith('.csv'))read(f)}}
        className={`relative rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-all ${file?'border-emerald-600 bg-emerald-950/20':`${accent} hover:border-slate-500`}`}>
        <input type="file" accept=".csv" className="absolute inset-0 opacity-0 cursor-pointer" onChange={e=>{const f=e.target.files?.[0];if(f)read(f)}}/>
        <div className="text-xl mb-1">{file?'✅':'📄'}</div>
        <div className={`text-xs font-semibold ${file?'text-emerald-400':'text-slate-500'}`}>{file?(file.length>30?file.slice(0,27)+'…':file):'Drop CSV here'}</div>
        {!file&&<div className="text-[10px] text-slate-600 mt-1">{hint}</div>}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// OVERLAP MATRIX COMPONENT
// ─────────────────────────────────────────────────────────────────────────────

function OverlapMatrix({matrix,campaigns}:{matrix:OverlapCell[];campaigns:string[]}){
  if (!matrix.length||campaigns.length<2) return(
    <div className="text-center text-slate-600 py-8 text-sm">Not enough campaigns for matrix view</div>
  )
  const camps=campaigns.slice(0,10) // max 10 for readability
  const maxCost=Math.max(...matrix.map(c=>c.sharedCost),1)

  const getCell=(a:string,b:string)=>{
    if (a===b) return null
    const [sa,sb]=[a,b].sort()
    return matrix.find(c=>c.campA===sa&&c.campB===sb)||null
  }

  const shortName=(n:string)=>n.length>18?n.slice(0,16)+'…':n

  return(
    <div className="overflow-x-auto">
      <table className="text-[10px] border-collapse">
        <thead>
          <tr>
            <th className="p-1.5 text-slate-600 text-right min-w-[120px]"></th>
            {camps.map(c=>(
              <th key={c} className="p-1.5 text-slate-500 font-medium text-center" style={{minWidth:80}}>
                <div style={{writingMode:'vertical-rl',transform:'rotate(180deg)',height:90,display:'flex',alignItems:'center'}}>
                  {shortName(c)}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {camps.map(rowC=>(
            <tr key={rowC}>
              <td className="p-1.5 text-slate-400 font-medium text-right pr-3 max-w-[140px] truncate">{shortName(rowC)}</td>
              {camps.map(colC=>{
                if (rowC===colC) return(
                  <td key={colC} className="p-0.5">
                    <div className="w-16 h-8 rounded bg-slate-800/60 flex items-center justify-center">
                      <div className="w-4 h-0.5 bg-slate-700 rounded"/>
                    </div>
                  </td>
                )
                const cell=getCell(rowC,colC)
                if (!cell) return(
                  <td key={colC} className="p-0.5">
                    <div className="w-16 h-8 rounded bg-slate-900/40"/>
                  </td>
                )
                const intensity=cell.sharedCost/maxCost
                return(
                  <td key={colC} className="p-0.5">
                    <div className="relative w-16 h-8 rounded group cursor-default flex flex-col items-center justify-center"
                      style={{backgroundColor:`rgba(239,68,68,${0.1+intensity*0.6})`}}>
                      <div className="font-bold font-mono" style={{color:`rgb(${248},${Math.round(113+intensity*30)},113)`,fontSize:9}}>
                        {cell.sharedTerms}t
                      </div>
                      {/* Tooltip */}
                      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:flex z-20 flex-col bg-slate-900 border border-slate-700 rounded-lg p-2 text-[10px] whitespace-nowrap shadow-xl">
                        <div className="text-slate-400 mb-1">{rowC.slice(0,30)}</div>
                        <div className="text-slate-400 mb-1">↔ {colC.slice(0,30)}</div>
                        <div className="text-red-400 font-bold">{cell.sharedTerms} shared terms</div>
                        <div className="text-slate-500">Cost overlap: {fmt(cell.sharedCost,'curr')}</div>
                      </div>
                    </div>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {campaigns.length>10&&<p className="text-slate-600 text-[10px] mt-2">Showing top 10 campaigns. {campaigns.length-10} more not displayed.</p>}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// CONFLICT CARD
// ─────────────────────────────────────────────────────────────────────────────

function ConflictCard({c,idx}:{c:ConflictPair;idx:number}){
  const [open,setOpen]=useState(idx<3)
  return(
    <div className={`rounded-xl border overflow-hidden transition-all ${c.severity>=75?'border-red-900/50':c.severity>=50?'border-orange-900/50':'border-slate-800'}`}>
      <button onClick={()=>setOpen(o=>!o)} className="w-full text-left p-4 flex items-start gap-3 hover:bg-slate-800/30 transition-colors">
        {/* Severity badge */}
        <div className={`flex-shrink-0 w-10 h-10 rounded-lg flex flex-col items-center justify-center border text-xs font-bold ${SEVERITY_COLOR(c.severity)}`}>
          <span className="text-[10px] font-normal leading-none mb-0.5">SEV</span>
          {c.severity}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="font-mono text-sm font-bold text-slate-200 truncate max-w-xs">{c.term}</span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${OVERLAP_BADGE(c.overlapType)}`}>{OVERLAP_LABEL[c.overlapType]}</span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${REC_STYLE[c.recommendation]}`}>{REC_LABEL[c.recommendation]}</span>
          </div>
          <div className="flex gap-4 text-[11px] text-slate-500 flex-wrap">
            <span>{c.rows.length} entries · {[...new Set(c.rows.map(r=>r.campaign))].length} campaigns</span>
            <span>Total impr: <span className="text-slate-400">{fmt(c.totalImpressions)}</span></span>
            <span>Total cost: <span className="text-slate-400">{fmt(c.totalCost,'curr')}</span></span>
            {c.wastedCost>0&&<span>Wasted: <span className="text-red-400 font-semibold">{fmt(c.wastedCost,'curr')}</span></span>}
          </div>
        </div>
        <span className="text-slate-600 text-sm mt-1">{open?'▲':'▼'}</span>
      </button>

      {open&&(
        <div className="border-t border-slate-800 p-4 space-y-4">
          {/* Term variants */}
          {c.termVariants.length>1&&(
            <div>
              <div className="text-[10px] text-slate-600 uppercase tracking-wider mb-1.5">Term variants in this conflict</div>
              <div className="flex flex-wrap gap-1.5">
                {c.termVariants.map(v=>(
                  <span key={v} className="font-mono text-[11px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded">{v}</span>
                ))}
              </div>
            </div>
          )}

          {/* Winner vs Waster */}
          {c.winner&&c.waster&&(
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-emerald-950/30 border border-emerald-900/40 rounded-xl p-3">
                <div className="text-[10px] font-bold text-emerald-500 uppercase tracking-wider mb-2">🏆 Winner</div>
                <div className="text-xs font-semibold text-slate-200 mb-1 truncate">{c.winner.campaign}</div>
                <div className="text-[10px] text-slate-500 mb-2 truncate">{c.winner.adGroup}</div>
                <div className="grid grid-cols-3 gap-2 text-[10px]">
                  <div><div className="text-slate-600">ROAS</div><div className="font-mono font-bold text-emerald-400">{fmt(roas(c.winner),'roas')}</div></div>
                  <div><div className="text-slate-600">CVR</div><div className="font-mono text-slate-300">{fmt(cvr(c.winner)*100,'pct')}</div></div>
                  <div><div className="text-slate-600">Cost</div><div className="font-mono text-slate-300">{fmt(c.winner.cost,'curr')}</div></div>
                </div>
                <div className="mt-1.5 text-[10px] text-slate-600">Match: {c.winner.matchType}</div>
              </div>
              <div className="bg-red-950/20 border border-red-900/30 rounded-xl p-3">
                <div className="text-[10px] font-bold text-red-500 uppercase tracking-wider mb-2">🗑 Waster</div>
                <div className="text-xs font-semibold text-slate-200 mb-1 truncate">{c.waster.campaign}</div>
                <div className="text-[10px] text-slate-500 mb-2 truncate">{c.waster.adGroup}</div>
                <div className="grid grid-cols-3 gap-2 text-[10px]">
                  <div><div className="text-slate-600">ROAS</div><div className="font-mono font-bold text-red-400">{fmt(roas(c.waster),'roas')}</div></div>
                  <div><div className="text-slate-600">CVR</div><div className="font-mono text-slate-300">{fmt(cvr(c.waster)*100,'pct')}</div></div>
                  <div><div className="text-slate-600">Cost</div><div className="font-mono text-slate-300">{fmt(c.waster.cost,'curr')}</div></div>
                </div>
                <div className="mt-1.5 text-[10px] text-slate-600">Match: {c.waster.matchType}</div>
              </div>
            </div>
          )}

          {/* All rows table */}
          <div>
            <div className="text-[10px] text-slate-600 uppercase tracking-wider mb-2">All competing entries</div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="border-b border-slate-800">
                    {['Campaign','Ad Group','Term','Match','Impr','Clicks','Cost','CVR','ROAS'].map(h=>(
                      <th key={h} className="pb-1.5 px-2 text-right first:text-left text-slate-600 font-bold uppercase text-[9px] tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {c.rows.map((r,i)=>(
                    <tr key={i} className="border-b border-slate-800/40">
                      <td className="py-1.5 px-2 text-slate-300 font-medium max-w-[140px] truncate">{r.campaign}</td>
                      <td className="py-1.5 px-2 text-slate-500 max-w-[120px] truncate">{r.adGroup}</td>
                      <td className="py-1.5 px-2 font-mono text-slate-400 max-w-[140px] truncate">{r.term}</td>
                      <td className="py-1.5 px-2 text-center">
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${r.matchType==='EXACT'?'bg-green-950/50 text-green-400':r.matchType==='PHRASE'?'bg-blue-950/50 text-blue-400':'bg-orange-950/50 text-orange-400'}`}>
                          {r.matchType.slice(0,1)}
                        </span>
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono text-slate-400">{fmt(r.impressions)}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-slate-400">{fmt(r.clicks)}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-slate-400">{fmt(r.cost,'curr')}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-slate-300">{fmt(cvr(r)*100,'pct')}</td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold" style={{color:roas(r)>1?'#34D399':roas(r)>0.5?'#FBBF24':'#F87171'}}>
                        {fmt(roas(r),'roas')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recommendation */}
          <div className={`rounded-xl p-3 border text-xs leading-relaxed ${REC_STYLE[c.recommendation]}`}>
            <span className="font-bold">{REC_LABEL[c.recommendation]}: </span>{c.recommendationDetail}
          </div>
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────────────────────

type FilterRec = 'all'|ConflictPair['recommendation']
type FilterType = 'all'|ConflictPair['overlapType']
type ActiveTab = 'conflicts'|'matrix'|'chart'

export default function KWCannibalPage() {
  const [stFile, setStFile]   = useState('')
  const [kwFile, setKwFile]   = useState('')
  const [stData, setStData]   = useState<ParsedData|null>(null)
  const [kwData, setKwData]   = useState<ParsedData|null>(null)
  const [stErr,  setStErr]    = useState('')
  const [kwErr,  setKwErr]    = useState('')
  const [analyzed, setAnalyzed] = useState(false)
  const [filterRec,  setFilterRec]  = useState<FilterRec>('all')
  const [filterType, setFilterType] = useState<FilterType>('all')
  const [filterSev,  setFilterSev]  = useState<number>(0)
  const [search,     setSearch]     = useState('')
  const [tab, setTab] = useState<ActiveTab>('conflicts')

  const handleFile=(which: 'st'|'kw')=>(name:string,text:string)=>{
    const setter = which==='st' ? setStData : setKwData
    const errSetter = which==='st' ? setStErr : setKwErr
    const source: 'search_terms'|'keywords' = which==='st' ? 'search_terms' : 'keywords'
    if (which==='st') setStFile(name); else setKwFile(name)
    errSetter('')
    try { setter(parseReport(text, source)) }
    catch(e) { errSetter((e as Error).message); setter(null) }
    setAnalyzed(false)
  }

  // Merge both datasets
  const allRows = useMemo(()=>{
    const rows: TermRow[]=[]
    if (stData) rows.push(...stData.rows)
    if (kwData) rows.push(...kwData.rows)
    return rows
  },[stData,kwData])

  const { conflicts, matrix } = useMemo(()=>{
    if (!allRows.length) return { conflicts:[], matrix:[] }
    return detectCannibals(allRows)
  },[allRows])

  const allCampaigns = useMemo(()=>[...new Set(allRows.map(r=>r.campaign))].filter(Boolean),[allRows])

  const filtered = useMemo(()=>conflicts
    .filter(c=>filterRec==='all'||c.recommendation===filterRec)
    .filter(c=>filterType==='all'||c.overlapType===filterType)
    .filter(c=>c.severity>=filterSev)
    .filter(c=>!search||c.term.includes(search.toLowerCase())||c.termVariants.some(v=>v.includes(search.toLowerCase())))
  ,[conflicts,filterRec,filterType,filterSev,search])

  const totalWasted = useMemo(()=>conflicts.reduce((s,c)=>s+c.wastedCost,0),[conflicts])
  const highCount   = conflicts.filter(c=>c.severity>=75).length
  const medCount    = conflicts.filter(c=>c.severity>=50&&c.severity<75).length

  const canAnalyze  = stData||kwData

  return(
    <div className="min-h-screen bg-slate-950 text-slate-200">
      {/* Header */}
      <div className="sticky top-0 z-50 bg-slate-950/95 backdrop-blur border-b border-slate-800 px-6 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-red-700 to-orange-600 flex items-center justify-center text-sm">⚔️</div>
            <div>
              <div className="font-bold text-sm tracking-tight">Keyword Cannibalisation Detector</div>
              <div className="text-slate-500 text-[11px]">Search Terms + Keywords · Overlap detection · Campaign winner/waster analysis</div>
            </div>
          </div>
          {analyzed&&(
            <div className="flex items-center gap-3 text-xs flex-wrap">
              {highCount>0&&<span className="px-2 py-1 rounded-lg bg-red-950/40 border border-red-800/40 text-red-400 font-bold">{highCount} critical</span>}
              {medCount>0&&<span className="px-2 py-1 rounded-lg bg-orange-950/40 border border-orange-800/40 text-orange-400 font-bold">{medCount} medium</span>}
              {totalWasted>0&&<span className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-400">~{fmt(totalWasted,'curr')} wasted cost</span>}
              <span className="text-slate-600">{conflicts.length} conflicts · {allCampaigns.length} campaigns</span>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">

        {/* Upload */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <DropZone file={stFile} label="Search Terms Report (recommended)" hint="Reports → Search Terms → Download CSV · Campaign + Ad Group + Search term required" onFile={handleFile('st')} accent="border-blue-900/50"/>
            {stErr&&<div className="mt-2 text-red-400 text-xs bg-red-950/30 border border-red-800/30 rounded-lg p-2">{stErr}</div>}
            {stData&&<div className="mt-1 text-emerald-500 text-[11px]">✓ {stData.rows.length.toLocaleString()} terms · {stData.campaigns.length} campaigns</div>}
          </div>
          <div>
            <DropZone file={kwFile} label="Keywords Report (optional, adds match type data)" hint="Reports → Keywords → Download CSV · Campaign + Ad Group + Keyword required" onFile={handleFile('kw')} accent="border-purple-900/50"/>
            {kwErr&&<div className="mt-2 text-red-400 text-xs bg-red-950/30 border border-red-800/30 rounded-lg p-2">{kwErr}</div>}
            {kwData&&<div className="mt-1 text-emerald-500 text-[11px]">✓ {kwData.rows.length.toLocaleString()} keywords · {kwData.campaigns.length} campaigns</div>}
          </div>
        </div>

        {/* How to export */}
        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 text-xs text-slate-500 leading-loose">
          <strong className="text-slate-400">How to export from Google Ads:</strong><br/>
          <strong className="text-slate-300">Search Terms:</strong> Reports → Pre-defined → Search terms · Add columns: Campaign, Ad group, Search term, Match type, Clicks, Impr., Cost, Conversions, Conv. value → Date range: last 30–90d → Download CSV<br/>
          <strong className="text-slate-300">Keywords:</strong> Same flow via Reports → Keywords → add same columns
        </div>

        {canAnalyze&&!analyzed&&(
          <button onClick={()=>setAnalyzed(true)}
            className="w-full py-4 rounded-xl font-bold text-sm bg-gradient-to-r from-red-700 to-orange-700 text-white hover:opacity-90 active:scale-[.99] transition-all">
            ⚔️ Detect Cannibalisation ({allRows.length.toLocaleString()} rows)
          </button>
        )}

        {analyzed&&conflicts.length===0&&(
          <div className="bg-emerald-950/30 border border-emerald-800/30 rounded-xl p-6 text-center">
            <div className="text-3xl mb-2">✅</div>
            <div className="text-emerald-400 font-bold">No cannibalisation detected</div>
            <div className="text-slate-500 text-sm mt-1">All keywords appear to be properly segmented across campaigns and ad groups.</div>
          </div>
        )}

        {analyzed&&conflicts.length>0&&(
          <>
            {/* Tabs */}
            <div className="flex gap-2 border-b border-slate-800 pb-0">
              {([['conflicts','⚔️ Conflicts','conflicts'],['matrix','🔲 Overlap Matrix','matrix'],['chart','📊 Winner vs Waster','chart']] as const).map(([t,label])=>(
                <button key={t} onClick={()=>setTab(t)}
                  className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-all -mb-px ${tab===t?'border-red-500 text-red-400':'border-transparent text-slate-500 hover:text-slate-300'}`}>
                  {label}
                </button>
              ))}
            </div>

            {/* CONFLICTS TAB */}
            {tab==='conflicts'&&(
              <>
                {/* Filters */}
                <div className="flex gap-3 flex-wrap items-center">
                  <input
                    className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 outline-none focus:border-slate-500 w-48"
                    placeholder="Search term…"
                    value={search} onChange={e=>setSearch(e.target.value)}/>
                  <div className="flex rounded-lg border border-slate-800 overflow-hidden text-xs">
                    {(['all','exact','intent','match_type'] as const).map(t=>(
                      <button key={t} onClick={()=>setFilterType(t)}
                        className={`px-3 py-1.5 font-semibold transition-all ${filterType===t?'bg-slate-700 text-white':'text-slate-500 hover:text-slate-300'}`}>
                        {t==='all'?'All types':OVERLAP_LABEL[t as ConflictPair['overlapType']]}
                      </button>
                    ))}
                  </div>
                  <div className="flex rounded-lg border border-slate-800 overflow-hidden text-xs">
                    {(['all','consolidate','pause_waster','review_match','separate'] as const).map(r=>(
                      <button key={r} onClick={()=>setFilterRec(r)}
                        className={`px-3 py-1.5 font-semibold transition-all ${filterRec===r?'bg-slate-700 text-white':'text-slate-500 hover:text-slate-300'}`}>
                        {r==='all'?'All actions':REC_LABEL[r as ConflictPair['recommendation']]}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>Min severity</span>
                    <input type="range" min={0} max={75} step={25} value={filterSev} onChange={e=>setFilterSev(+e.target.value)} className="w-24"/>
                    <span className="font-mono text-slate-400">{filterSev}+</span>
                  </div>
                  <span className="text-slate-600 text-xs ml-auto">{filtered.length} of {conflicts.length}</span>
                </div>

                <div className="space-y-3">
                  {filtered.map((c,i)=><ConflictCard key={c.id} c={c} idx={i}/>)}
                  {filtered.length===0&&<div className="text-center text-slate-600 py-8 text-sm">No conflicts match current filters</div>}
                </div>
              </>
            )}

            {/* MATRIX TAB */}
            {tab==='matrix'&&(
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                <div className="mb-4">
                  <h2 className="font-bold text-base">Campaign × Campaign Overlap Matrix</h2>
                  <p className="text-slate-500 text-xs mt-0.5">Cell color intensity = shared cost · Number = shared terms · Hover for details</p>
                </div>
                <OverlapMatrix matrix={matrix} campaigns={allCampaigns}/>
                {matrix.length>0&&(
                  <div className="mt-5 overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-800">
                          {['Campaign A','Campaign B','Shared Terms','Shared Impr.','Shared Cost'].map(h=>(
                            <th key={h} className="pb-2 px-3 text-right first:text-left text-slate-500 font-bold uppercase tracking-wider text-[10px]">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {matrix.slice(0,20).map((cell,i)=>(
                          <tr key={i} className="border-b border-slate-800/50">
                            <td className="py-2 px-3 text-slate-300 font-medium max-w-[180px] truncate">{cell.campA}</td>
                            <td className="py-2 px-3 text-slate-300 font-medium max-w-[180px] truncate">{cell.campB}</td>
                            <td className="py-2 px-3 text-right font-mono text-red-400 font-bold">{cell.sharedTerms}</td>
                            <td className="py-2 px-3 text-right font-mono text-slate-400">{fmt(cell.sharedImpressions)}</td>
                            <td className="py-2 px-3 text-right font-mono text-slate-400">{fmt(cell.sharedCost,'curr')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* CHART TAB */}
            {tab==='chart'&&(
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                <div className="mb-4">
                  <h2 className="font-bold text-base">Winner vs. Waster — ROAS per Conflict (Top 15)</h2>
                  <p className="text-slate-500 text-xs mt-0.5">Green = best performing entry · Red = underperforming entry competing for same query</p>
                </div>
                <div className="relative" style={{height: Math.min(conflicts.length,15)*44+60}}>
                  <WinnerWasterChart conflicts={conflicts}/>
                </div>
              </div>
            )}
          </>
        )}

      </div>
    </div>
  )
}
