'use client'

import { ChangeEvent, Dispatch, SetStateAction, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import JSZip from 'jszip'

type Lang = 'cz' | 'en'
type FileKind = 'gads' | 'meta' | 'ga4' | 'landing' | 'gscQueries' | 'gscPages' | 'socialSrc' | 'heureka'
type Status = 'ACTIVE' | 'PAUSED' | 'REMOVED' | 'COMPLETED' | string
type Mismatch = 'no-tracking' | 'no-spend' | null
interface CsvRow { [key: string]: string }
interface Campaign {
  source: string; name: string; type: string; status: Status | null
  cost: number; clicks: number; impressions: number; ga4Sessions: number; ga4Orders: number; ga4Revenue: number
  mismatch?: Mismatch
}
interface Breakdown { type: string; cost: number; clicks: number; sessions: number; orders: number; revenue: number; cr: number; pno: number | null; roas: number | null; aov: number | null }
interface LandingPage { page: string; sessions: number; revenue: number; events: number; eventRate: number }
interface GscRow { label: string; clicks: number; impressions: number; ctr: number; position: number }
interface SocialRow { label: string; sessions: number; revenue: number; events: number }
interface FileState { rows: CsvRow[]; name: string }
interface SortState<T extends string> { key: T | null; dir: 'asc' | 'desc' }
type BreakdownKey = Extract<keyof Breakdown, string>
type CampaignKey = Extract<keyof Campaign, string>
type LandingKey = Extract<keyof LandingPage, string>
type GscKey = Extract<keyof GscRow, string>
type SocialKey = Extract<keyof SocialRow, string>

const aliases: Record<string, string[]> = {
  campaign: ['kampaň relace','session campaign','kampaň','campaign','campaign name','název kampaně','kampaň prvního uživatele','first user campaign'],
  sessions: ['návštěvy','relace','sessions','aktivní uživatelé','active users'],
  // POZOR: "Počet událostí" / "Event count" sem NEPATŘÍ — v GA4 to je souhrn VŠECH
  // eventů (pageview, scroll, klik...), ne objednávky/klíčové události. V exportech,
  // kde oba sloupce existují vedle sebe (Traffic acquisition), by to převálcovalo
  // skutečné nákupy. Landing pages export má vlastní alias (landingEvents níže).
  events: ['klíčové události','key events','transakce','transactions','conversions','konverze','nákupy elektronického obchodu'],
  revenue: ['celkové tržby','total revenue','celkové příjmy','příjmy','revenue','conversion value','hodnota konverzí'],
  cost: ['cena','cost','utracená částka (czk)','utracená částka','vydaná částka (czk)','vydaná částka','amount spent (czk)','amount spent (usd)','amount spent','spend'],
  clicks: ['kliknutí','clicks','link clicks','kliknutí na odkaz','kliknutí na odkazy','prokliky'],
  impressions: ['zobrazení','impressions','impr.'],
  status: ['campaign status','doručování kampaně','delivery','stav kampaně'],
  page: ['vstupní stránka + řetězec dotazu','vstupní stránka','landing page + query string','landing page','page path + query string','page path'],
  eventRate: ['míra klíčových událostí relace','key event rate','session key event rate','míra interakce relace'],
  landingEvents: ['počet událostí','event count','klíčové události','key events','nákupy elektronického obchodu'],
  ctr: ['ctr','click-through rate','míra prokliku'],
  position: ['pozice','position','avg. position','average position','průměrná pozice'],
  gscDimension: ['nejčastější dotazy','nejvýznamnější stránky','query','queries','top queries','page','pages','top pages'],
  sourceMedium: ['relace – zdroj/médium','relace - zdroj/médium','session source/medium','source/medium','zdroj/médium'],
}
const copy = {
  cz: { subtitle:'Automatizovaný přehled: Google Ads, Meta Ads & Google Analytics 4', upload:'Import CSV / XLSX Souborů', uploadSub:'Funguje i při nahrání jednoho souboru (podpora CZ & EN exportů, CSV i XLSX).', generate:'Vygenerovat Report', cost:'Celkové Náklady', revenue:'Tržby (GA4)', orders:'Klíčové události / Transakce', traffic:'Návštěvy / Kliknutí', all:'Celkový CR (All Traffic)', paid:'CPC Kanály Celkem (Paid CR)', gads:'Google Ads CR', meta:'Meta Ads CR', organic:'Organické a Ostatní CR', sources:'Srovnání Nákladů a Tržeb dle Zdrojů', types:'Rozložení Tržeb dle Typu Kampaně', breakdown:'Výkon dle Typu Kampaně', campaigns:'Detailní Výpis Kampaní', filter:'Zobrazit jen aktivní kampaně nebo kampaně s útratou v období (Google Ads & Meta)', helpToggle:'Co a jak přesně importovat?', helpGadsDesc:'Export z Google Ads: přehled kampaní. Nutné sloupce (CZ i EN):', helpMetaDesc:'Export z Ads Manageru (Kampaně → sloupce → Přizpůsobit). Podporuje CSV i XLSX. Nutné sloupce:', helpMetaWarn:'Pozor: po přejmenování kampaně v Ads Manageru zkontrolujte UTM tag v URL reklamy — jinak se útrata a GA4 data rozejdou podle jména (dashboard na to upozorní ⚠).', helpGa4Desc:'Explore s dimenzí „Kampaň relace" (lze i s „Relace – zdroj/médium" navíc). Nutné sloupce:', helpHeurekaDesc:'Export z Heureka.cz (Statistiky → Report, CSV za zvolené období). Sloupce jsou fixní, žádné CZ/EN rozdíly nehrozí:', helpHeurekaNote:'Pozor: objednávky a tržby jsou vlastní atribuce Heureka.cz (ne GA4) — proto se k nim GA4 export nepřipojuje, čísla se mohou od GA4 mírně lišit.', costLabel:'Náklady', revLabel:'Tržby', paidKpiTitle:'Efektivita placených kanálů (Google Ads, Meta & Heureka.cz)', pnoPaid:'PNO / COS (Placené)', roasPaid:'ROAS (Placené)', cpaPaid:'CPA (Placené)', excludeLocal:'Vyloučit lokální kampaně (Local Visits) z Hero cards metrik', tabPaid:'Placená reklama', tabOrganic:'Organický provoz', organicUpload:'Import GA4 Landing Pages + Search Console', organicUploadSub:'GA4 Explore (Vstupní stránka + řetězec dotazu / Návštěvy / Celkové tržby / Počet událostí / Míra klíčových událostí relace) a/nebo Search Console Performance export — přetáhněte rovnou .zip z tlačítka Export, nebo Dotazy.csv/Stránky.csv zvlášť.', organicGenerate:'Zobrazit Organic Traffic', organicSessions:'Návštěvy (Organic)', organicRevenue:'Tržby (Organic)', organicEvents:'Klíčové události (Organic)', organicRate:'Míra klíčových událostí', organicRps:'Tržby / Návštěvu', organicTableTitle:'Výkon Landing Pages (Organic Search)', organicSearchPlaceholder:'Hledat stránku…', gscUploadHint:'Přetáhněte ZIP export / CSV', gscClicks:'Prokliky (GSC)', gscImpressions:'Zobrazení (GSC)', gscCtr:'Průměrné CTR', gscPosition:'Průměrná pozice', gscQueriesTitle:'Dotazy (Search Console)', gscPagesTitle:'Stránky ve vyhledávání (Search Console)', socialTitle:'Social Media Traffic (GA4 zdroj/médium)', socialHint:'Řádky GA4 exportu „Zdroj/médium" klasifikované jako sociální sítě (Facebook, Instagram, Meta, Threads, Pinterest…) — typicky provoz bez UTM campaign tagu, který se jinak v kampaních výše neobjeví. Diagnostický pohled, NENÍ součástí Hero cards / KPI výše (aby nedošlo k dvojímu započtení).', socialSessions:'Návštěvy (Social)', socialRevenue:'Tržby (Social)', socialEvents:'Klíčové události (Social)', socialCr:'CR (Social)' },
  en: { subtitle:'Automated Overview: Google Ads, Meta Ads & Google Analytics 4', upload:'Import CSV / XLSX Files', uploadSub:'Works even with a single file upload (Supports EN & CZ exports, CSV and XLSX).', generate:'Generate Report', cost:'Total Cost', revenue:'Revenue (GA4)', orders:'Key Events / Transactions', traffic:'Sessions / Clicks', all:'Total CR (All Traffic)', paid:'Paid Channels Total (Paid CR)', gads:'Google Ads CR', meta:'Meta Ads CR', organic:'Organic & Other CR', sources:'Cost & Revenue Comparison by Source', types:'Revenue Share by Campaign Type', breakdown:'Performance by Campaign Type', campaigns:'Detailed Campaign Breakdown', filter:'Show only active campaigns or campaigns with spend in period (Google Ads & Meta)', helpToggle:'What exactly should I import?', helpGadsDesc:'Google Ads export: campaign overview. Required columns (CZ or EN):', helpMetaDesc:'Ads Manager export (Campaigns → Columns → Customize). Supports CSV and XLSX. Required columns:', helpMetaWarn:"Heads up: after renaming a campaign in Ads Manager, check the ad's URL UTM tag — otherwise spend and GA4 data will drift apart by name (the dashboard flags this with ⚠).", helpGa4Desc:'Explore report with the "Session campaign" dimension (optionally plus "Session source/medium"). Required columns:', helpHeurekaDesc:'Export from Heureka.cz (Statistics → Report, CSV for the chosen period). Columns are fixed, no CZ/EN naming risk:', helpHeurekaNote:"Heads up: orders and revenue are Heureka.cz's own attribution (not GA4) — that's why no GA4 export joins to it; numbers may differ slightly from GA4.", costLabel:'Cost', revLabel:'Revenue', paidKpiTitle:'Paid Channel Efficiency (Google Ads, Meta & Heureka.cz)', pnoPaid:'PNO / COS (Paid)', roasPaid:'ROAS (Paid)', cpaPaid:'CPA (Paid)', excludeLocal:'Exclude local campaigns (Local Visits) from Hero cards metrics', tabPaid:'Paid Ads', tabOrganic:'Organic Traffic', organicUpload:'Import GA4 Landing Pages + Search Console', organicUploadSub:'GA4 Explore (Landing page + query string / Sessions / Total revenue / Event count / Session key event rate) and/or Search Console Performance export — drop the .zip from the Export button directly, or Queries.csv/Pages.csv separately.', organicGenerate:'Show Organic Traffic', organicSessions:'Sessions (Organic)', organicRevenue:'Revenue (Organic)', organicEvents:'Key Events (Organic)', organicRate:'Key Event Rate', organicRps:'Revenue / Session', organicTableTitle:'Landing Page Performance (Organic Search)', organicSearchPlaceholder:'Search page…', gscUploadHint:'Drag & drop ZIP export / CSV', gscClicks:'Clicks (GSC)', gscImpressions:'Impressions (GSC)', gscCtr:'Avg. CTR', gscPosition:'Avg. Position', gscQueriesTitle:'Queries (Search Console)', gscPagesTitle:'Pages in Search (Search Console)', socialTitle:'Social Media Traffic (GA4 source/medium)', socialHint:'GA4 "Source/medium" export rows classified as social platforms (Facebook, Instagram, Meta, Threads, Pinterest…) — typically traffic with no UTM campaign tag, so it never shows up in the campaigns above. Diagnostic view only, NOT included in the Hero cards / KPIs above (to avoid double-counting).', socialSessions:'Sessions (Social)', socialRevenue:'Revenue (Social)', socialEvents:'Key Events (Social)', socialCr:'CR (Social)' },
}

// Robustní parsování čísel napříč formáty exportů. Google Ads CSV používá čárku
// jako oddělovač TISÍCŮ u celočíselných metrik (např. "2,777" kliknutí = 2777,
// zatímco Cost zůstává "19411.83" s tečkou) — naivní "čárka vždy = desetinná
// tečka" to dřív dělilo ~1000x.
function parseNum(value: string | undefined): number {
  if (!value) return 0
  let str = value.toString().trim().replace(/\s| /g, '').replace(/[^0-9.,-]/g, '')
  if (!str) return 0
  const hasComma = str.includes(','), hasDot = str.includes('.')
  if (hasComma && hasDot) {
    const lastComma = str.lastIndexOf(','), lastDot = str.lastIndexOf('.')
    str = lastComma > lastDot ? str.replace(/\./g, '').replace(',', '.') : str.replace(/,/g, '')
  } else if (hasComma) {
    str = /^-?\d{1,3}(,\d{3})+$/.test(str) ? str.replace(/,/g, '') : str.replace(',', '.')
  }
  const n = Number.parseFloat(str)
  return Number.isNaN(n) ? 0 : n
}

// Diakritice-tolerantní normalizace názvu sloupce, ať se nerozsype na "Kampaň" vs
// "Kampane" vs mezery navíc.
function normalizeHeader(str: string): string {
  return str.toString().trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ')
}
const ALL_ALIASES_NORMALIZED = new Set(Object.values(aliases).flat().map(normalizeHeader))

function getValue(row: CsvRow, key: string): string {
  const wanted = (aliases[key] ?? []).map(normalizeHeader)
  const found = Object.keys(row).find(col => wanted.includes(normalizeHeader(col)))
  if (found) return row[found] ?? ''
  // Poslední záchrana jen pro název kampaně — bez něj nejde řádek vůbec spárovat.
  if (key === 'campaign') {
    const fallback = Object.keys(row).find(col => { const n = normalizeHeader(col); return n.includes('kampan') || n.includes('campaign') })
    if (fallback) return row[fallback] ?? ''
  }
  return ''
}

function splitCsvLineLoose(line: string, delimiter: string): string[] {
  const out: string[] = []; let cell = ''; let quote = false
  for (const char of line) {
    if (char === '"') quote = !quote
    else if (char === delimiter && !quote) { out.push(cell); cell = '' }
    else cell += char
  }
  out.push(cell)
  return out
}

function scoreHeaderLine(line: string, delimiter: string): number {
  return splitCsvLineLoose(line, delimiter).reduce((score, cell) => score + (ALL_ALIASES_NORMALIZED.has(normalizeHeader(cell)) ? 1 : 0), 0)
}

// Skóruje kandidátní řádky podle počtu buněk odpovídajících známému aliasu
// sloupce — robustnější než hledání prvního výskytu klíčového slova, které
// selže, pokud se stejné slovo náhodou objeví v datovém řádku (např. "Kampaň"
// v názvu testovací kampaně).
function detectHeaderIndex(lines: string[], delimiter: string): number {
  const limit = Math.min(lines.length, 20)
  let bestIdx = 0, bestScore = -1
  for (let i = 0; i < limit; i++) { const sc = scoreHeaderLine(lines[i], delimiter); if (sc > bestScore) { bestScore = sc; bestIdx = i } }
  if (bestScore > 0) return bestIdx
  const fallback = lines.slice(0, limit).findIndex(line => /kampaň|kampaně|campaign|channel|zdroj/i.test(line) && /[,;\t]/.test(line))
  return fallback >= 0 ? fallback : 0
}

function parseCsv(text: string): CsvRow[] {
  const lines = text.split(/\r?\n/).filter(line => line.trim() && !line.trim().startsWith('#'))
  if (!lines.length) return []
  const delimiter = ([',', ';', '\t'] as string[]).sort((a, b) => (lines[0].split(b).length - lines[0].split(a).length))[0]
  const headerIndex = detectHeaderIndex(lines, delimiter)
  const valid = lines.slice(headerIndex).filter(line => !/^(total|celkem|součet):/i.test(line.trim()))
  if (!valid.length) return []
  const trim = (cells: string[]) => cells.map(c => c.trim().replace(/^"|"$/g, ''))
  const headers = trim(splitCsvLineLoose(valid[0], delimiter))
  return valid.slice(1).map(line => { const cells = trim(splitCsvLineLoose(line, delimiter)); return headers.reduce<CsvRow>((row, header, index) => { row[header] = cells[index] ?? ''; return row }, {}) })
}

// Převod XLSX listu na CSV text přes SheetJS — zachová jednotnou pipeline
// (detekce hlavičky, aliasy) pro CSV i XLSX bez duplikace logiky.
function parseXlsx(data: ArrayBuffer): CsvRow[] {
  const wb = XLSX.read(data, { type: 'array' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const csvText = XLSX.utils.sheet_to_csv(sheet, { blankrows: false })
  return parseCsv(csvText)
}

// GA4 export "Landing pages" pro záložku Organic Traffic — řádek = jedna vstupní
// stránka (+ query string u placeholderů typu ?v=..., ?ved=... z Google vyhledávání).
// Míru klíčových událostí bereme přednostně přímo z exportu; když sloupec chybí,
// dopočítáme ji z events/sessions.
function parseLandingPages(rows: CsvRow[]): LandingPage[] {
  return rows.map(row => {
    const page = getValue(row, 'page')
    const sessions = parseNum(getValue(row, 'sessions'))
    const revenue = parseNum(getValue(row, 'revenue'))
    const events = parseNum(getValue(row, 'landingEvents'))
    const rawRate = getValue(row, 'eventRate')
    const eventRate = rawRate !== '' ? parseNum(rawRate) : (sessions ? events / sessions : 0)
    return { page, sessions, revenue, events, eventRate }
  }).filter(r => r.page !== '')
}

// Search Console export (Dotazy.csv / Stránky.csv) — oba soubory mají stejný tvar
// (dimenze, Prokliky, Zobrazení, CTR, Pozice), liší se jen názvem první dimenze.
function parseGscRows(rows: CsvRow[]): GscRow[] {
  return rows.map(row => ({
    label: getValue(row, 'gscDimension'),
    clicks: parseNum(getValue(row, 'clicks')),
    impressions: parseNum(getValue(row, 'impressions')),
    ctr: parseNum(getValue(row, 'ctr')),
    position: parseNum(getValue(row, 'position')),
  })).filter(r => r.label !== '')
}

// Zkrátí absolutní URL ze Search Console (https://www.cartoon-shop.cz/carhartt-wip/)
// na path, ať se to v budoucnu dá spárovat s GA4 landing pages (ty mají jen path).
function toPath(url: string): string {
  try { const u = new URL(url); return (u.pathname + u.search) || '/' } catch { return url }
}

// Rozpozná řádky GA4 exportu "Relace – zdroj/médium" patřící k sociálním sítím
// (fb, ig, meta, threads, pinterest, linktr.ee...) — typicky provoz z placené i
// organické sociální aktivity, který v campaign-level GA4 exportu nemá žádné
// jméno kampaně (chybí UTM campaign tag), takže se jinak v reportu ztrácí.
const SOCIAL_PATTERN = /\b(fb|facebook|ig|instagram|meta|threads|tiktok|pinterest|linkedin|snapchat|twitter|linktr\.ee)\b/i
function isSocialSourceMedium(label: string): boolean {
  return SOCIAL_PATTERN.test(normalizeHeader(label))
}

// GA4 export "Relace – zdroj/médium" (bez dimenze kampaně) — používá se jen pro
// vytažení řádků klasifikovaných jako sociální provoz (viz isSocialSourceMedium).
// Záměrně se NEsčítá do hlavních Paid Ads KPI/kampaní (ty mají GA4 data napárovaná
// přes jméno kampaně) — jinak by došlo k dvojímu započtení stejných sessions.
function parseSourceMedium(rows: CsvRow[]): SocialRow[] {
  return rows.map(row => ({
    label: getValue(row, 'sourceMedium'),
    sessions: parseNum(getValue(row, 'sessions')),
    revenue: parseNum(getValue(row, 'revenue')),
    events: parseNum(getValue(row, 'events')),
  })).filter(r => r.label !== '')
}

// Heureka.cz "Report" export (Statistiky → CSV) — pevné anglické schéma (date,
// product_card_id, costs_without_vat_total, orders_total, revenue_total, ...),
// řádek = 1 produkt / 1 den. Na rozdíl od Google Ads/Meta jsou objednávky i tržby
// vlastní atribuce Heureka už přímo v souboru — nepotřebují/nespojují se s žádným
// GA4 exportem. Agregujeme na jeden kanál (ne po jednotlivých SKU, aby tabulka
// kampaní nezahltily stovky produktových řádků). Cena bez DPH, ať je to srovnatelné
// se započtením Google/Meta útraty (ta se taky účtuje bez DPH, reverse charge).
function heurekaTotals(rows: CsvRow[]): { visits: number; cost: number; orders: number; revenue: number } {
  return rows.reduce((acc, row) => {
    acc.visits += parseNum(row['visits_total'])
    acc.cost += parseNum(row['costs_without_vat_total'])
    acc.orders += parseNum(row['orders_total'])
    acc.revenue += parseNum(row['revenue_total'])
    return acc
  }, { visits: 0, cost: 0, orders: 0, revenue: 0 })
}

// GSC "Export" tlačítko stahuje ZIP se 7 CSV (Dotazy/Stránky/Graf/Zařízení/Země/
// Vzhled ve vyhledávání/Filtry, nebo anglicky Queries/Pages/...). Zajímají nás jen
// Dotazy a Stránky — najdeme je podle (diakritice-necitlivého) názvu souboru uvnitř.
async function extractGscZip(file: File): Promise<{ queries: CsvRow[]; pages: CsvRow[] }> {
  const buffer = await file.arrayBuffer()
  const zip = await JSZip.loadAsync(buffer)
  let queriesText = '', pagesText = ''
  for (const [name, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue
    const n = normalizeHeader(name)
    if (!queriesText && (n.includes('dotazy') || n.includes('quer'))) queriesText = await entry.async('string')
    else if (!pagesText && (n.includes('stranky') || n.includes('page'))) pagesText = await entry.async('string')
  }
  return { queries: queriesText ? parseCsv(queriesText) : [], pages: pagesText ? parseCsv(pagesText) : [] }
}

function status(raw: string): Status | null { const s = raw.trim().toLowerCase(); if (!s) return null; if (['enabled','active','aktivní','aktivni'].includes(s)) return 'ACTIVE'; if (['paused','inactive','pozastaveno','pozastavená','neaktivní'].includes(s)) return 'PAUSED'; if (['removed','odstraněno','odstraněná','smazáno'].includes(s)) return 'REMOVED'; if (['completed','dokončeno','dokončená','ukončeno'].includes(s)) return 'COMPLETED'; return s.toUpperCase() }

// Lokální ("Local Visits" apod.) kampaně mají úplně jinou logiku konverzí (návštěva
// prodejny, ne e-commerce nákup) — volitelně je lze z Hero cards KPI vyřadit, ať
// nezkreslují PNO/ROAS/CR počítané pro čistě e-commerce kampaně.
function isLocalCampaign(name: string): boolean {
  const n = normalizeHeader(name)
  return n.includes('loc') || n.includes('lokalit')
}
function categorize(source: string, name: string): { source: string; type: string } { const lower = name.trim().toLowerCase(); if (!lower) return { source:'Ostatní', type:'GA4 - Ostatní kampaně' }; if (lower === '(organic)' || lower.includes('organic')) return { source:'Organika', type:'GA4 - Organic Search' }; if (lower === '(direct)' || lower.includes('direct')) return { source:'Přímé', type:'GA4 - Direct Traffic' }; if (lower === '(referral)' || lower.includes('referral')) return { source:'Referral', type:'GA4 - Referral' }; if (lower === '(not set)' || lower === '(none)' || lower === 'not set') return { source:'Ostatní', type:'GA4 - Not set' }; if (source === 'Google Ads' || /d-sea|d-sho|pmax|gads|google/.test(lower)) { if (/d-sea|sea|search|vyhled/.test(lower)) return { source:'Google Ads', type:'Google - Search' }; if (/pmax|performance max|d-sho|sho|shopping|pla/.test(lower)) return { source:'Google Ads', type:'Google - PMax & Shopping' }; if (/display|obsah/.test(lower)) return { source:'Google Ads', type:'Google - Display' }; return { source:'Google Ads', type:'Google - Search' } } if (source === 'Meta' || /rmk|akv|meta|fb|ig/.test(lower)) { if (/rmk|retargeting|remarketing|hot/.test(lower)) return { source:'Meta', type:'Meta - Remarketing (RMK)' }; if (/akv|prospecting|cold|akvizice/.test(lower)) return { source:'Meta', type:'Meta - Acquisition (AKV)' }; return { source:'Meta', type:'Meta - Sales / General' } } return { source:'Ostatní', type:'GA4 - Other Campaigns' } }
function money(value: number, lang: Lang): string { return new Intl.NumberFormat(lang === 'cz' ? 'cs-CZ' : 'en-US', { style:'currency', currency:'CZK', maximumFractionDigits:0 }).format(value) }
function number(value: number, lang: Lang): string { return new Intl.NumberFormat(lang === 'cz' ? 'cs-CZ' : 'en-US', { maximumFractionDigits:0 }).format(value) }
function sumSource(source: string, key: 'cost', rows: Campaign[]): number { return rows.filter(c=>c.source===source).reduce((n,c)=>n+c[key],0) }

// Útrata bez tracking dat nemusí být jen "0 session" — reálně se projevuje i
// jako prakticky nulová konverze kliknutí na sessions (např. 6 606 kliknutí →
// 1 session). Práh 5 % session/click poměru + minimální objem kliknutí (aby se
// nechytaly malé kampaně s přirozeně šumivým poměrem).
function hasTrackingGap(c: Campaign): boolean {
  if (c.cost <= 0) return false
  if (c.clicks >= 20) return c.ga4Sessions / c.clicks < 0.05
  return c.ga4Sessions === 0
}
function mismatchNoTrackingText(lang: Lang, n: number, amount: string): string {
  return lang === 'cz'
    ? `${n} kampaní utratilo celkem ${amount}, ale GA4 u nich eviduje ~0 návštěv — pravděpodobně chybí/je rozbitý tracking (UTM, consent mode, přesměrování).`
    : `${n} campaign(s) spent a total of ${amount} but show ~0 GA4 sessions — likely missing/broken tracking (UTM, consent mode, redirect).`
}
function mismatchNoSpendText(lang: Lang, n: number, amount: string): string {
  return lang === 'cz'
    ? `${n} kampaní má v GA4 návštěvy nebo tržby (${amount}), ale v aktuálním cost exportu neexistují — nejčastěji po přejmenování kampaně, kdy se UTM tag v reklamě neaktualizoval.`
    : `${n} campaign(s) have GA4 sessions or revenue (${amount}) but don't exist in the current cost export — usually after a campaign rename where the ad's UTM tag wasn't updated.`
}

const donutColors = ['#2563eb','#38bdf8','#059669','#10b981','#f59e0b','#8b5cf6','#ec4899','#64748b','#f43f5e','#14b8a6']

function SortButton({ label, active, dir, onClick }: { label: string; active: boolean; dir: 'asc'|'desc'; onClick: () => void }) { return <button className="sort" onClick={onClick}>{label}{active ? ` ${dir === 'desc' ? '▼' : '▲'}` : ''}</button> }

// Výběr počtu řádků + navigace stránkami pro velké tabulky (landing pages, GSC
// dotazy/stránky umí mít stovky až 1000 řádků). Stránka se vždy ořízne na platný
// rozsah podle aktuálního total/pageSize, takže není třeba žádný reset efekt.
function Pager({ page, pageSize, total, onPage, onPageSize, lang }: { page: number; pageSize: number; total: number; onPage: (p: number) => void; onPageSize: (s: number) => void; lang: Lang }) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)
  return <div className="pager">
    <div className="pager-size"><label>{lang==='cz' ? 'Řádků na stránku:' : 'Rows per page:'}</label><select value={pageSize} onChange={e => onPageSize(Number(e.target.value))}>{[10,25,50,100].map(n => <option key={n} value={n}>{n}</option>)}</select></div>
    <div className="pager-info">{total === 0 ? (lang==='cz'?'0 řádků':'0 rows') : `${from}–${to} ${lang==='cz'?'z':'of'} ${total}`}</div>
    <div className="pager-nav">
      <button type="button" disabled={page<=1} onClick={()=>onPage(1)}>«</button>
      <button type="button" disabled={page<=1} onClick={()=>onPage(page-1)}>‹</button>
      <span>{page} / {pageCount}</span>
      <button type="button" disabled={page>=pageCount} onClick={()=>onPage(page+1)}>›</button>
      <button type="button" disabled={page>=pageCount} onClick={()=>onPage(pageCount)}>»</button>
    </div>
  </div>
}

function Donut({ labels, values }: { labels: string[]; values: number[] }) {
  const total = values.reduce((a,b) => a+b, 0); let cursor = 0
  return <svg viewBox="0 0 100 100" className="donut" role="img" aria-label="Revenue by campaign type">{values.map((value, i) => { const pct = total ? value / total : 0; const start = cursor; cursor += pct; const large = pct > .5 ? 1 : 0; const a = 2 * Math.PI * start - Math.PI / 2; const b = 2 * Math.PI * cursor - Math.PI / 2; const x1 = 50 + 38 * Math.cos(a); const y1 = 50 + 38 * Math.sin(a); const x2 = 50 + 38 * Math.cos(b); const y2 = 50 + 38 * Math.sin(b); return <path key={labels[i]} d={`M 50 50 L ${x1} ${y1} A 38 38 0 ${large} 1 ${x2} ${y2} Z`} fill={donutColors[i % donutColors.length]}><title>{`${labels[i]}: ${(pct*100).toFixed(1)}%`}</title></path> })}<circle cx="50" cy="50" r="23" fill="#fff" /></svg>
}

// Dvě protilehlé mini-lišty (Náklady / Tržby) na zdroj — původní verze míchala
// `ga4Revenue || c.cost` do jednoho čísla, takže Google Ads/Meta ukazovaly
// tržby, ne útratu.
function Bars({ labels, costs, revenues, lang }: { labels: string[]; costs: number[]; revenues: number[]; lang: Lang }) {
  const max = Math.max(...costs, ...revenues, 1)
  return <div className="bars">{labels.map((label, i) => <div className="bar-group" key={label}>
    <span title={label}>{label}</span>
    <div className="bar-pair">
      <div className="bar-line"><i className="cost" style={{ width:`${Math.max(2, costs[i] / max * 100)}%` }} /><b>{money(costs[i], lang)}</b></div>
      <div className="bar-line"><i className="revenue" style={{ width:`${Math.max(2, revenues[i] / max * 100)}%` }} /><b>{money(revenues[i], lang)}</b></div>
    </div>
  </div>)}</div>
}

export default function PerformanceDashboard() {
  const [lang, setLang] = useState<Lang>('cz'); const t = copy[lang]
  const [files, setFiles] = useState<Record<FileKind, FileState>>({ gads:{rows:[],name:''}, meta:{rows:[],name:''}, ga4:{rows:[],name:''}, landing:{rows:[],name:''}, gscQueries:{rows:[],name:''}, gscPages:{rows:[],name:''}, socialSrc:{rows:[],name:''}, heureka:{rows:[],name:''} }); const [showReport, setShowReport] = useState(false); const [activeOnly, setActiveOnly] = useState(true); const [showHelp, setShowHelp] = useState(false); const [excludeLocal, setExcludeLocal] = useState(false)
  const [breakdownSort, setBreakdownSort] = useState<SortState<BreakdownKey>>({ key:null, dir:'desc' }); const [campaignSort, setCampaignSort] = useState<SortState<CampaignKey>>({ key:null, dir:'desc' })
  const [activeTab, setActiveTab] = useState<'paid'|'organic'>('paid'); const [showOrganicReport, setShowOrganicReport] = useState(false)
  const [landingSort, setLandingSort] = useState<SortState<LandingKey>>({ key:'revenue', dir:'desc' }); const [landingSearch, setLandingSearch] = useState('')
  const [gscQuerySort, setGscQuerySort] = useState<SortState<GscKey>>({ key:'clicks', dir:'desc' }); const [gscPageSort, setGscPageSort] = useState<SortState<GscKey>>({ key:'clicks', dir:'desc' })
  const [gscQuerySearch, setGscQuerySearch] = useState(''); const [gscPageSearch, setGscPageSearch] = useState('')
  const [landingPage, setLandingPage] = useState(1); const [landingPageSize, setLandingPageSize] = useState(25)
  const [gscQueryPage, setGscQueryPage] = useState(1); const [gscQueryPageSize, setGscQueryPageSize] = useState(25)
  const [gscPagePage, setGscPagePage] = useState(1); const [gscPagePageSize, setGscPagePageSize] = useState(25)
  const [socialSort, setSocialSort] = useState<SortState<SocialKey>>({ key:'sessions', dir:'desc' }); const [socialSearch, setSocialSearch] = useState('')
  const [socialPage, setSocialPage] = useState(1); const [socialPageSize, setSocialPageSize] = useState(25)

  const onFile = (kind: FileKind) => (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; if (!file) return
    const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
    const reader = new FileReader()
    if (ext === 'xlsx' || ext === 'xls') {
      reader.onload = () => {
        try {
          const rows = parseXlsx(reader.result as ArrayBuffer)
          setFiles(prev => ({ ...prev, [kind]: { rows, name: file.name } }))
        } catch (err) {
          window.alert((lang === 'cz' ? 'Chyba při čtení XLSX souboru: ' : 'Error reading XLSX file: ') + (err instanceof Error ? err.message : String(err)))
        }
      }
      reader.readAsArrayBuffer(file)
    } else {
      reader.onload = () => { const text = typeof reader.result === 'string' ? reader.result : ''; setFiles(prev => ({ ...prev, [kind]: { rows:parseCsv(text), name:file.name } })) }
      reader.readAsText(file, 'UTF-8')
    }
  }

  // Jeden upload box pro Search Console — přijme buď rovnou .zip z GSC "Export"
  // tlačítka (rozbalí Dotazy.csv i Stránky.csv najednou), nebo jeden CSV/XLSX
  // soubor zvlášť (podle hlaviček pozná, jestli je to export dotazů, nebo stránek).
  const onGscFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; if (!file) return
    const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
    const assign = (queries: CsvRow[], pages: CsvRow[], label: string) => {
      setFiles(prev => ({
        ...prev,
        ...(queries.length ? { gscQueries: { rows: queries, name: `${label} (Dotazy)` } } : {}),
        ...(pages.length ? { gscPages: { rows: pages, name: `${label} (Stránky)` } } : {}),
      }))
    }
    const errMsg = (err: unknown) => (lang === 'cz' ? 'Chyba při čtení souboru: ' : 'Error reading file: ') + (err instanceof Error ? err.message : String(err))
    if (ext === 'zip') {
      extractGscZip(file).then(({ queries, pages }) => {
        if (!queries.length && !pages.length) { window.alert(lang==='cz' ? 'V ZIPu se nepodařilo najít Dotazy.csv ani Stránky.csv.' : 'Could not find Queries.csv or Pages.csv inside the ZIP.'); return }
        assign(queries, pages, file.name)
      }).catch(err => window.alert(errMsg(err)))
      return
    }
    const sniffAndAssign = (rows: CsvRow[]) => {
      const headerKeys = rows[0] ? Object.keys(rows[0]).map(normalizeHeader) : []
      const looksLikePages = headerKeys.some(h => h.includes('stranky') || h.includes('page') || h.includes('url'))
      if (looksLikePages) assign([], rows, file.name); else assign(rows, [], file.name)
    }
    const reader = new FileReader()
    if (ext === 'xlsx' || ext === 'xls') {
      reader.onload = () => { try { sniffAndAssign(parseXlsx(reader.result as ArrayBuffer)) } catch (err) { window.alert(errMsg(err)) } }
      reader.readAsArrayBuffer(file)
    } else {
      reader.onload = () => { sniffAndAssign(parseCsv(typeof reader.result === 'string' ? reader.result : '')) }
      reader.readAsText(file, 'UTF-8')
    }
  }

  const campaigns = useMemo<Campaign[]>(() => { const out: Campaign[] = []; (['gads','meta'] as const).forEach(kind => files[kind].rows.forEach(row => { const name = getValue(row,'campaign'); if (!name || name.startsWith('Total:')) return; const source = kind === 'gads' ? 'Google Ads' : 'Meta'; const cat = categorize(source,name); out.push({ source:cat.source,name:name.trim(),type:cat.type,status:status(getValue(row,'status')),cost:parseNum(getValue(row,'cost')),clicks:parseNum(getValue(row,'clicks')),impressions:parseNum(getValue(row,'impressions')),ga4Sessions:0,ga4Orders:0,ga4Revenue:0 }) })); files.ga4.rows.forEach(row => { const name = getValue(row,'campaign'); if (!name) return; const match = out.find(c => c.name.toLowerCase() === name.trim().toLowerCase()); if (match) { match.ga4Sessions += parseNum(getValue(row,'sessions')); match.ga4Orders += parseNum(getValue(row,'events')); match.ga4Revenue += parseNum(getValue(row,'revenue')) } else { const cat = categorize('',name); out.push({ source:cat.source,name:name.trim(),type:cat.type,status:null,cost:0,clicks:0,impressions:0,ga4Sessions:parseNum(getValue(row,'sessions')),ga4Orders:parseNum(getValue(row,'events')),ga4Revenue:parseNum(getValue(row,'revenue')) }) } }); if (files.heureka.rows.length) { const h = heurekaTotals(files.heureka.rows); out.push({ source:'Heureka.cz', name:'Heureka.cz', type:'Heureka.cz - Marketplace', status:null, cost:h.cost, clicks:h.visits, impressions:0, ga4Sessions:h.visits, ga4Orders:h.orders, ga4Revenue:h.revenue }) }; return out }, [files])

  // Skrýt jen opravdu prázdné řádky (žádná útrata ani GA4 aktivita) — kampaň
  // s GA4 tržbami/sessions zůstává viditelná i bez útraty, protože to může být
  // reálný signál nesouladu (přejmenování, špatný tracking), ne jen pauznutá
  // kampaň bez dat.
  const filtered = useMemo(() => {
    if (!activeOnly) return campaigns
    return campaigns.filter(c => {
      const isPaid = c.source === 'Google Ads' || c.source === 'Meta'
      if (!isPaid) return true
      const hasActivity = c.cost > 0 || c.ga4Sessions > 0 || c.ga4Revenue > 0
      return c.status === 'ACTIVE' || hasActivity
    })
  }, [campaigns, activeOnly])

  // Označí kampaně, kde útrata a GA4 data neodpovídají stejnému jménu —
  // nejčastější příčiny: chybějící/rozbitý tracking (útrata bez GA4 dat), nebo
  // přejmenování kampaně v ads systému bez aktualizace UTM tagu v URL reklamy.
  const withMismatch = useMemo<Campaign[]>(() => filtered.map(c => {
    const isPaid = c.source === 'Google Ads' || c.source === 'Meta'
    if (!isPaid) return c
    if (hasTrackingGap(c)) return { ...c, mismatch: 'no-tracking' }
    if (c.status === null && (c.ga4Sessions > 0 || c.ga4Revenue > 0)) return { ...c, mismatch: 'no-spend' }
    return c
  }), [filtered])

  const mismatchSummary = useMemo(() => ({
    noTracking: withMismatch.filter(c => c.mismatch === 'no-tracking'),
    noSpend: withMismatch.filter(c => c.mismatch === 'no-spend'),
  }), [withMismatch])

  // Vstup jen pro Hero cards / CR karty — tabulky (breakdown, detailní výpis kampaní)
  // zůstávají beze změny a zobrazují lokální kampaně vždy.
  const heroCampaigns = useMemo(() => excludeLocal ? withMismatch.filter(c => !isLocalCampaign(c.name)) : withMismatch, [withMismatch, excludeLocal])

  const kpi = useMemo(() => {
    const sum = (key: keyof Campaign) => heroCampaigns.reduce((n,c) => n + (typeof c[key] === 'number' ? c[key] as number : 0),0)
    const cost=sum('cost'), revenue=sum('ga4Revenue'), orders=sum('ga4Orders'), sessions=sum('ga4Sessions'), clicks=sum('clicks')
    const by = (pred: (c: Campaign) => boolean) => ({
      orders: heroCampaigns.filter(pred).reduce((n,c) => n+c.ga4Orders, 0),
      sessions: heroCampaigns.filter(pred).reduce((n,c) => n+c.ga4Sessions, 0),
    })
    const cr = (o:number,s:number) => s ? o/s*100 : 0
    const all = { orders, sessions }
    const paid = by(c => c.source === 'Google Ads' || c.source === 'Meta' || c.source === 'Heureka.cz')
    const gads = by(c => c.source === 'Google Ads')
    const meta = by(c => c.source === 'Meta')
    const organic = by(c => c.source !== 'Google Ads' && c.source !== 'Meta' && c.source !== 'Heureka.cz')
    // PNO/ROAS/CPA musí počítat jen s náklady a tržbami placených kanálů (Google Ads +
    // Meta + Heureka.cz — vlastní CPC marketplace, taky reálná útrata) — míchat do
    // jmenovatele organickou/přímou GA4 revenue by efektivitu placené reklamy uměle
    // nafouklo (reálný PNO by vycházel výrazně nižší, než jaký je ve skutečnosti).
    const isPaid = (c: Campaign) => c.source === 'Google Ads' || c.source === 'Meta' || c.source === 'Heureka.cz'
    const paidCost = heroCampaigns.filter(isPaid).reduce((n,c) => n+c.cost, 0)
    const paidRevenue = heroCampaigns.filter(isPaid).reduce((n,c) => n+c.ga4Revenue, 0)
    const paidOrders = paid.orders
    return {
      cost, revenue, orders, sessions, clicks,
      gadsCost: sumSource('Google Ads','cost',heroCampaigns), metaCost: sumSource('Meta','cost',heroCampaigns), heurekaCost: sumSource('Heureka.cz','cost',heroCampaigns),
      paidCost, paidRevenue, paidOrders,
      pnoPaid: paidRevenue&&paidCost ? paidCost/paidRevenue*100 : null, roasPaid: paidCost ? paidRevenue/paidCost : null,
      cpaPaid: paidOrders ? paidCost/paidOrders : null,
      aov: orders ? revenue/orders : 0, cpc: clicks ? cost/clicks : 0,
      crAll: cr(all.orders, all.sessions), all,
      crPaid: cr(paid.orders, paid.sessions), paid,
      crGads: cr(gads.orders, gads.sessions), gads,
      crMeta: cr(meta.orders, meta.sessions), meta,
      crOrganic: cr(organic.orders, organic.sessions), organic,
    }
  }, [heroCampaigns])

  const breakdown = useMemo<Breakdown[]>(() => { const map = new Map<string, Breakdown>(); withMismatch.forEach(c => { const row = map.get(c.type) ?? { type:c.type,cost:0,clicks:0,sessions:0,orders:0,revenue:0,cr:0,pno:null,roas:null,aov:null }; row.cost+=c.cost; row.clicks+=c.clicks; row.sessions+=c.ga4Sessions; row.orders+=c.ga4Orders; row.revenue+=c.ga4Revenue; map.set(c.type,row) }); return [...map.values()].map(row => ({...row, cr:row.sessions?row.orders/row.sessions*100:0,pno:row.revenue&&row.cost?row.cost/row.revenue*100:null,roas:row.cost?row.revenue/row.cost:null,aov:row.orders?row.revenue/row.orders:null})) }, [withMismatch])

  const landingPages = useMemo<LandingPage[]>(() => parseLandingPages(files.landing.rows), [files.landing.rows])
  const landingKpi = useMemo(() => {
    const sessions = landingPages.reduce((n,r) => n+r.sessions, 0)
    const revenue = landingPages.reduce((n,r) => n+r.revenue, 0)
    const events = landingPages.reduce((n,r) => n+r.events, 0)
    return { sessions, revenue, events, rate: sessions ? events/sessions*100 : 0, rps: sessions ? revenue/sessions : 0 }
  }, [landingPages])
  const filteredLanding = useMemo(() => {
    const q = landingSearch.trim().toLowerCase()
    return q ? landingPages.filter(r => r.page.toLowerCase().includes(q)) : landingPages
  }, [landingPages, landingSearch])

  const gscQueries = useMemo<GscRow[]>(() => parseGscRows(files.gscQueries.rows), [files.gscQueries.rows])
  const gscPages = useMemo<GscRow[]>(() => parseGscRows(files.gscPages.rows), [files.gscPages.rows])
  // Dotazy a Stránky jsou dvě agregace stejných dat (součty by si měly odpovídat) —
  // pro Hero cards bereme přednostně Dotazy, s fallbackem na Stránky, pokud chybí.
  const gscKpi = useMemo(() => {
    const source = gscQueries.length ? gscQueries : gscPages
    const clicks = source.reduce((n,r) => n+r.clicks, 0)
    const impressions = source.reduce((n,r) => n+r.impressions, 0)
    const posWeighted = source.reduce((n,r) => n+r.position*r.impressions, 0)
    return { clicks, impressions, ctr: impressions ? clicks/impressions*100 : 0, position: impressions ? posWeighted/impressions : 0 }
  }, [gscQueries, gscPages])
  const filteredGscQueries = useMemo(() => { const q = gscQuerySearch.trim().toLowerCase(); return q ? gscQueries.filter(r => r.label.toLowerCase().includes(q)) : gscQueries }, [gscQueries, gscQuerySearch])
  const filteredGscPages = useMemo(() => { const q = gscPageSearch.trim().toLowerCase(); return q ? gscPages.filter(r => r.label.toLowerCase().includes(q)) : gscPages }, [gscPages, gscPageSearch])

  // Diagnostický výpis sociálního provozu z GA4 "zdroj/médium" — NEsčítá se do
  // withMismatch/kpi (viz poznámka u parseSourceMedium), proto je samostatné memo.
  const socialRows = useMemo<SocialRow[]>(() => parseSourceMedium(files.socialSrc.rows).filter(r => isSocialSourceMedium(r.label)), [files.socialSrc.rows])
  const socialKpi = useMemo(() => {
    const sessions = socialRows.reduce((n,r) => n+r.sessions, 0)
    const revenue = socialRows.reduce((n,r) => n+r.revenue, 0)
    const events = socialRows.reduce((n,r) => n+r.events, 0)
    return { sessions, revenue, events, cr: sessions ? events/sessions*100 : 0 }
  }, [socialRows])
  const filteredSocial = useMemo(() => { const q = socialSearch.trim().toLowerCase(); return q ? socialRows.filter(r => r.label.toLowerCase().includes(q)) : socialRows }, [socialRows, socialSearch])

  const sorted = <T extends object, K extends Extract<keyof T, string>>(rows: T[], state: SortState<K>): T[] => state.key ? [...rows].sort((a,b) => { const av=a[state.key as K], bv=b[state.key as K]; if (av === bv) return 0; if (av == null) return 1; if (bv == null) return -1; const result = typeof av === 'string' ? av.localeCompare(String(bv),'cs') : Number(av)-Number(bv); return state.dir === 'asc' ? result : -result }) : rows
  const displayBreakdown = sorted(breakdown, breakdownSort); const displayCampaigns = sorted(withMismatch, campaignSort); const displayLanding = sorted(filteredLanding, landingSort)
  const displayGscQueries = sorted(filteredGscQueries, gscQuerySort); const displayGscPages = sorted(filteredGscPages, gscPageSort)
  const displaySocial = sorted(filteredSocial, socialSort)
  const landingPageCount = Math.max(1, Math.ceil(displayLanding.length / landingPageSize)); const landingPageClamped = Math.min(landingPage, landingPageCount)
  const pagedLanding = displayLanding.slice((landingPageClamped-1)*landingPageSize, landingPageClamped*landingPageSize)
  const gscQueryPageCount = Math.max(1, Math.ceil(displayGscQueries.length / gscQueryPageSize)); const gscQueryPageClamped = Math.min(gscQueryPage, gscQueryPageCount)
  const pagedGscQueries = displayGscQueries.slice((gscQueryPageClamped-1)*gscQueryPageSize, gscQueryPageClamped*gscQueryPageSize)
  const gscPagePageCount = Math.max(1, Math.ceil(displayGscPages.length / gscPagePageSize)); const gscPagePageClamped = Math.min(gscPagePage, gscPagePageCount)
  const pagedGscPages = displayGscPages.slice((gscPagePageClamped-1)*gscPagePageSize, gscPagePageClamped*gscPagePageSize)
  const socialPageCount = Math.max(1, Math.ceil(displaySocial.length / socialPageSize)); const socialPageClamped = Math.min(socialPage, socialPageCount)
  const pagedSocial = displaySocial.slice((socialPageClamped-1)*socialPageSize, socialPageClamped*socialPageSize)
  const sortBy = <T extends string>(set: Dispatch<SetStateAction<SortState<T>>>, key: T) => set(prev => ({ key, dir:prev.key===key && prev.dir==='desc' ? 'asc' : 'desc' }))
  const uploadKinds: Array<[FileKind,string,string]> = [['gads','Google Ads','📊'],['meta','Meta Ads','📣'],['ga4','Google Analytics 4','📈'],['socialSrc','GA4 Zdroj/Médium','📱'],['heureka','Heureka.cz','🛒']]
  const sourceLabels = useMemo(() => [...new Set(withMismatch.map(c=>c.source))], [withMismatch])
  const totalBreakdownRevenue = breakdown.reduce((s,r)=>s+r.revenue,0)

  return <main className="pd-shell"><div className="pd-container"><header className="pd-header"><div><h1>PPC &amp; GA4 Performance Dashboard</h1><p>{t.subtitle}</p></div><div className="lang"><button className={lang==='cz'?'active':''} onClick={() => setLang('cz')}>CZ</button><button className={lang==='en'?'active':''} onClick={() => setLang('en')}>EN</button></div></header><div className="tabs"><button type="button" className={activeTab==='paid'?'tab-btn active':'tab-btn'} onClick={()=>setActiveTab('paid')}>{t.tabPaid}</button><button type="button" className={activeTab==='organic'?'tab-btn active':'tab-btn'} onClick={()=>setActiveTab('organic')}>{t.tabOrganic}</button></div>{activeTab === 'paid' && <><section className="upload card"><h2>{t.upload}</h2><p>{t.uploadSub}</p><div className="upload-grid">{uploadKinds.map(([kind,label,icon]) => <label className={`drop ${files[kind].name?'loaded':''}`} key={kind}><span className="icon">{icon}</span><strong>{label}</strong><small>{files[kind].name || 'Přetáhněte soubor / Drag & drop file'}</small><input type="file" accept=".csv,.xlsx,.xls,text/csv" onChange={onFile(kind)} /></label>)}</div><button className="primary" onClick={() => { if (!campaigns.length) { window.alert(lang==='cz'?'Nahrajte prosím alespoň jeden CSV soubor.':'Please upload at least one CSV file.'); return } setShowReport(true) }}>{t.generate}</button><button type="button" className="help-toggle" onClick={() => setShowHelp(v => !v)}>ℹ️ {t.helpToggle}</button>{showHelp && <div className="help-panel"><div><h4>🔍 Google Ads</h4><p>{t.helpGadsDesc}</p><ul><li><code>Campaign</code> / <code>Kampaň</code></li><li><code>Cost</code> / <code>Cena</code></li><li><code>Clicks</code> / <code>Kliknutí</code></li><li><code>Campaign status</code> / <code>Stav kampaně</code></li></ul></div><div><h4>📣 Meta Ads</h4><p>{t.helpMetaDesc}</p><ul><li><code>Název kampaně</code> / <code>Campaign name</code></li><li><code>Vydaná částka (CZK)</code> / <code>Amount spent</code></li><li><code>Kliknutí na odkazy</code> / <code>Link clicks</code></li><li><code>Doručování kampaně</code> / <code>Delivery</code></li></ul><p><strong>{t.helpMetaWarn}</strong></p></div><div><h4>📈 GA4</h4><p>{t.helpGa4Desc}</p><ul><li><code>Kampaň relace</code> / <code>Session campaign</code></li><li><code>Návštěvy</code> / <code>Sessions</code></li><li><code>Celkové tržby</code> / <code>Total revenue</code></li><li><code>Nákupy elektronického obchodu</code> / <code>Key events</code></li></ul></div><div><h4>🛒 Heureka.cz</h4><p>{t.helpHeurekaDesc}</p><ul><li><code>costs_without_vat_total</code></li><li><code>visits_total</code></li><li><code>orders_total</code></li><li><code>revenue_total</code></li></ul><p><strong>{t.helpHeurekaNote}</strong></p></div></div>}</section>{showReport && <><section className="metric-grid">{[[t.cost,money(kpi.cost,lang),`Google: ${money(kpi.gadsCost,lang)} | Meta: ${money(kpi.metaCost,lang)}${kpi.heurekaCost ? ' | Heureka: '+money(kpi.heurekaCost,lang) : ''}`],[t.revenue,money(kpi.revenue,lang),`PNO (placené) / COS: ${kpi.pnoPaid==null?'-':kpi.pnoPaid.toFixed(2)+'%'} | ROAS: ${kpi.roasPaid==null?'-':kpi.roasPaid.toFixed(2)+'x'}`],[t.orders,number(kpi.orders,lang),`AOV: ${money(kpi.aov,lang)}`],[t.traffic,number(kpi.sessions||kpi.clicks,lang),`Avg CPC: ${kpi.cpc?money(kpi.cpc,lang):'-'} | CR: ${kpi.sessions?((kpi.orders/kpi.sessions)*100).toFixed(2):'0'}%`]].map(([title,value,sub]) => <article className="metric card" key={title}><span>{title}</span><strong>{value}</strong><small>{sub}</small></article>)}</section><section className="metric-grid paid-kpi-grid"><h3 className="group-title">{t.paidKpiTitle}</h3><div className="group-cards">{[[t.pnoPaid,kpi.pnoPaid==null?'–':`${kpi.pnoPaid.toFixed(2)} %`,money(kpi.paidCost,lang)+' / '+money(kpi.paidRevenue,lang)],[t.roasPaid,kpi.roasPaid==null?'–':`${kpi.roasPaid.toFixed(2)}x`,money(kpi.paidRevenue,lang)+' / '+money(kpi.paidCost,lang)],[t.cpaPaid,kpi.cpaPaid==null?'–':money(kpi.cpaPaid,lang),`${number(kpi.paidOrders,lang)} ${lang==='cz'?'událostí':'events'}`]].map(([title,value,sub]) => <article className="metric card accent" key={title}><span>{title}</span><strong>{value}</strong><small>{sub}</small></article>)}</div></section><div className="filters"><label className="filter"><input type="checkbox" checked={activeOnly} onChange={e=>setActiveOnly(e.target.checked)} />{t.filter}</label><label className="filter"><input type="checkbox" checked={excludeLocal} onChange={e=>setExcludeLocal(e.target.checked)} />{t.excludeLocal}</label></div><section className="metric-grid cr-grid">{[{title:t.all,pct:kpi.crAll,color:'#2563eb',o:kpi.all.orders,s:kpi.all.sessions},{title:t.paid,pct:kpi.crPaid,color:'#10b981',o:kpi.paid.orders,s:kpi.paid.sessions},{title:t.gads,pct:kpi.crGads,color:'#4285f4',o:kpi.gads.orders,s:kpi.gads.sessions},{title:t.meta,pct:kpi.crMeta,color:'#0666fe',o:kpi.meta.orders,s:kpi.meta.sessions},{title:t.organic,pct:kpi.crOrganic,color:'#e37400',o:kpi.organic.orders,s:kpi.organic.sessions}].map(row => <article className="metric card" key={row.title}><span>{row.title}</span><strong style={{color:row.color}}>{row.pct.toFixed(2)} %</strong><small>{number(row.o,lang)} / {number(row.s,lang)}</small></article>)}</section><section className="dashboard-grid"><article className="card chart-card"><h2>{t.sources}</h2><div className="bars-legend"><span><i className="cost" />{t.costLabel}</span><span><i className="revenue" />{t.revLabel}</span></div><Bars labels={sourceLabels} costs={sourceLabels.map(s=>withMismatch.filter(c=>c.source===s).reduce((n,c)=>n+c.cost,0))} revenues={sourceLabels.map(s=>withMismatch.filter(c=>c.source===s).reduce((n,c)=>n+c.ga4Revenue,0))} lang={lang} /></article><article className="card chart-card"><h2>{t.types}</h2><div className="donut-wrap"><Donut labels={breakdown.map(r=>r.type)} values={breakdown.map(r=>r.revenue)} /><div>{breakdown.map((r,i)=><p key={r.type}><i style={{background:donutColors[i % donutColors.length]}} />{r.type} ({(totalBreakdownRevenue ? r.revenue/totalBreakdownRevenue*100 : 0).toFixed(1)}%)</p>)}</div></div></article></section><section className="card table-card"><h2>{t.breakdown}</h2><div className="table-scroll"><table><thead><tr>{([['type','Typ kampaně'],['cost','Náklady'],['clicks','Kliknutí'],['sessions','Návštěvy (GA4)'],['cr','CR (%)'],['orders','Klíčové události'],['revenue','Tržby (GA4)'],['roas','PNO / ROAS'],['aov','AOV']] as const).map(([key,label])=><th key={key}><SortButton label={label} active={breakdownSort.key===key} dir={breakdownSort.dir} onClick={()=>sortBy<BreakdownKey>(setBreakdownSort,key)} /></th>)}</tr></thead><tbody>{displayBreakdown.map(r=><tr key={r.type}><td><b>{r.type}</b></td><td>{money(r.cost,lang)}</td><td>{number(r.clicks,lang)}</td><td>{number(r.sessions,lang)}</td><td><b>{r.cr.toFixed(2)}%</b></td><td>{number(r.orders,lang)}</td><td>{money(r.revenue,lang)}</td><td>{r.pno==null?'-':`${r.pno.toFixed(1)}% / ${r.roas?.toFixed(2)}x`}</td><td>{r.aov==null?'-':money(r.aov,lang)}</td></tr>)}</tbody></table></div></section><section className="card table-card">{(mismatchSummary.noTracking.length > 0 || mismatchSummary.noSpend.length > 0) && <div className="mismatch-banner">{mismatchSummary.noTracking.length > 0 && <div>⚠️ {mismatchNoTrackingText(lang, mismatchSummary.noTracking.length, money(mismatchSummary.noTracking.reduce((s,c)=>s+c.cost,0),lang))}</div>}{mismatchSummary.noSpend.length > 0 && <div style={mismatchSummary.noTracking.length>0?{marginTop:8}:undefined}>⚠️ {mismatchNoSpendText(lang, mismatchSummary.noSpend.length, money(mismatchSummary.noSpend.reduce((s,c)=>s+c.ga4Revenue,0),lang))}</div>}</div>}<h2>{t.campaigns}</h2><div className="table-scroll"><table><thead><tr>{([['source','Zdroj'],['name','Kampaň'],['type','Typ'],['status','Status'],['cost','Utraceno'],['clicks','Kliknutí / Zobrazení'],['ga4Sessions','GA4 Návštěvy'],['ga4Orders','GA4 Události'],['ga4Revenue','GA4 Tržby']] as const).map(([key,label])=><th key={key}><SortButton label={label} active={campaignSort.key===key} dir={campaignSort.dir} onClick={()=>sortBy<CampaignKey>(setCampaignSort,key)} /></th>)}</tr></thead><tbody>{displayCampaigns.map((c,i)=><tr key={`${c.name}-${i}`} className={c.mismatch ? 'mismatch-row' : undefined}><td><span className={`badge ${c.source.split(' ').join('-').toLowerCase()}`}>{c.source}</span></td><td>{c.name}{c.mismatch && <span className="mismatch-icon" title={c.mismatch==='no-tracking' ? (lang==='cz'?'Útrata bez GA4 trackingu — zkontrolujte UTM/landing page':'Spend with no GA4 tracking — check UTM/landing page') : (lang==='cz'?'GA4 data bez odpovídající útraty — pravděpodobně staré jméno po přejmenování kampaně':'GA4 data with no matching spend — likely an old name from a campaign rename')}>⚠️</span>}</td><td><small>{c.type}</small></td><td>{c.status ? <span className={`status ${c.status.toLowerCase()}`}>{c.status}</span> : '–'}</td><td>{money(c.cost,lang)}</td><td>{number(c.clicks,lang)} / {number(c.impressions,lang)}</td><td>{number(c.ga4Sessions,lang)}</td><td>{number(c.ga4Orders,lang)}</td><td>{money(c.ga4Revenue,lang)}</td></tr>)}</tbody></table></div></section>{socialRows.length > 0 && <><section className="metric-grid social-kpi-grid"><h3 className="group-title">{t.socialTitle}</h3><p className="social-hint">{t.socialHint}</p><div className="group-cards">{[[t.socialSessions,number(socialKpi.sessions,lang)],[t.socialRevenue,money(socialKpi.revenue,lang)],[t.socialEvents,number(socialKpi.events,lang)],[t.socialCr,`${socialKpi.cr.toFixed(2)} %`]].map(([title,value]) => <article className="metric card" key={title}><span>{title}</span><strong>{value}</strong></article>)}</div></section><section className="card table-card"><div className="table-head-row"><h2>{t.socialTitle}</h2><input type="text" className="search-input" placeholder={t.organicSearchPlaceholder} value={socialSearch} onChange={e=>setSocialSearch(e.target.value)} /></div><div className="table-scroll"><table><thead><tr>{([['label','Zdroj / médium'],['sessions','Návštěvy'],['revenue','Tržby'],['events','Klíčové události']] as const).map(([key,label]) => <th key={key}><SortButton label={label} active={socialSort.key===key} dir={socialSort.dir} onClick={()=>sortBy<SocialKey>(setSocialSort,key)} /></th>)}</tr></thead><tbody>{pagedSocial.map((r,i) => <tr key={`${r.label}-${i}`}><td>{r.label}</td><td>{number(r.sessions,lang)}</td><td>{money(r.revenue,lang)}</td><td>{number(r.events,lang)}</td></tr>)}</tbody></table></div><Pager page={socialPageClamped} pageSize={socialPageSize} total={displaySocial.length} onPage={setSocialPage} onPageSize={s=>{setSocialPageSize(s);setSocialPage(1)}} lang={lang} /></section></>}</>}</>}{activeTab === 'organic' && <><section className="upload card"><h2>{t.organicUpload}</h2><p>{t.organicUploadSub}</p><div className="upload-grid"><label className={`drop ${files.landing.name?'loaded':''}`}><span className="icon">🌱</span><strong>GA4 Landing Pages</strong><small>{files.landing.name || 'Přetáhněte soubor / Drag & drop file'}</small><input type="file" accept=".csv,.xlsx,.xls,text/csv" onChange={onFile('landing')} /></label><label className={`drop ${(files.gscQueries.name || files.gscPages.name) ? 'loaded' : ''}`}><span className="icon">🔍</span><strong>Search Console</strong><small>{files.gscQueries.name || files.gscPages.name || t.gscUploadHint}</small><input type="file" accept=".zip,.csv,.xlsx,.xls" onChange={onGscFile} /></label></div><button className="primary" onClick={() => { if (!landingPages.length && !gscQueries.length && !gscPages.length) { window.alert(lang==='cz'?'Nahrajte prosím alespoň jeden export (GA4 Landing pages nebo Search Console).':'Please upload at least one export (GA4 Landing pages or Search Console).'); return } setShowOrganicReport(true) }}>{t.organicGenerate}</button></section>{showOrganicReport && <>{landingPages.length > 0 && <><section className="metric-grid"><article className="metric card"><span>{t.organicSessions}</span><strong>{number(landingKpi.sessions,lang)}</strong></article><article className="metric card"><span>{t.organicRevenue}</span><strong>{money(landingKpi.revenue,lang)}</strong></article><article className="metric card"><span>{t.organicEvents}</span><strong>{number(landingKpi.events,lang)}</strong></article><article className="metric card"><span>{t.organicRate}</span><strong>{landingKpi.rate.toFixed(2)} %</strong></article><article className="metric card"><span>{t.organicRps}</span><strong>{money(landingKpi.rps,lang)}</strong></article></section><section className="card table-card"><div className="table-head-row"><h2>{t.organicTableTitle}</h2><input type="text" className="search-input" placeholder={t.organicSearchPlaceholder} value={landingSearch} onChange={e=>setLandingSearch(e.target.value)} /></div><div className="table-scroll"><table><thead><tr>{([['page','Vstupní stránka'],['sessions','Návštěvy'],['revenue','Tržby'],['events','Klíčové události'],['eventRate','Míra KU (%)']] as const).map(([key,label]) => <th key={key}><SortButton label={label} active={landingSort.key===key} dir={landingSort.dir} onClick={()=>sortBy<LandingKey>(setLandingSort,key)} /></th>)}</tr></thead><tbody>{pagedLanding.map((r,i) => <tr key={`${r.page}-${i}`}><td className="page-cell" title={r.page}>{r.page}</td><td>{number(r.sessions,lang)}</td><td>{money(r.revenue,lang)}</td><td>{number(r.events,lang)}</td><td>{(r.eventRate*100).toFixed(2)}%</td></tr>)}</tbody></table></div><Pager page={landingPageClamped} pageSize={landingPageSize} total={displayLanding.length} onPage={setLandingPage} onPageSize={s=>{setLandingPageSize(s);setLandingPage(1)}} lang={lang} /></section></>}{(gscQueries.length > 0 || gscPages.length > 0) && <><section className="metric-grid"><article className="metric card"><span>{t.gscClicks}</span><strong>{number(gscKpi.clicks,lang)}</strong></article><article className="metric card"><span>{t.gscImpressions}</span><strong>{number(gscKpi.impressions,lang)}</strong></article><article className="metric card"><span>{t.gscCtr}</span><strong>{gscKpi.ctr.toFixed(2)} %</strong></article><article className="metric card"><span>{t.gscPosition}</span><strong>{gscKpi.position.toFixed(2)}</strong></article></section>{gscQueries.length > 0 && <section className="card table-card"><div className="table-head-row"><h2>{t.gscQueriesTitle}</h2><input type="text" className="search-input" placeholder={t.organicSearchPlaceholder} value={gscQuerySearch} onChange={e=>setGscQuerySearch(e.target.value)} /></div><div className="table-scroll"><table><thead><tr>{([['label','Dotaz'],['clicks','Prokliky'],['impressions','Zobrazení'],['ctr','CTR (%)'],['position','Pozice']] as const).map(([key,label]) => <th key={key}><SortButton label={label} active={gscQuerySort.key===key} dir={gscQuerySort.dir} onClick={()=>sortBy<GscKey>(setGscQuerySort,key)} /></th>)}</tr></thead><tbody>{pagedGscQueries.map((r,i) => <tr key={`${r.label}-${i}`}><td className="page-cell" title={r.label}>{r.label}</td><td>{number(r.clicks,lang)}</td><td>{number(r.impressions,lang)}</td><td>{r.ctr.toFixed(2)}%</td><td>{r.position.toFixed(2)}</td></tr>)}</tbody></table></div><Pager page={gscQueryPageClamped} pageSize={gscQueryPageSize} total={displayGscQueries.length} onPage={setGscQueryPage} onPageSize={s=>{setGscQueryPageSize(s);setGscQueryPage(1)}} lang={lang} /></section>}{gscPages.length > 0 && <section className="card table-card"><div className="table-head-row"><h2>{t.gscPagesTitle}</h2><input type="text" className="search-input" placeholder={t.organicSearchPlaceholder} value={gscPageSearch} onChange={e=>setGscPageSearch(e.target.value)} /></div><div className="table-scroll"><table><thead><tr>{([['label','Stránka'],['clicks','Prokliky'],['impressions','Zobrazení'],['ctr','CTR (%)'],['position','Pozice']] as const).map(([key,label]) => <th key={key}><SortButton label={label} active={gscPageSort.key===key} dir={gscPageSort.dir} onClick={()=>sortBy<GscKey>(setGscPageSort,key)} /></th>)}</tr></thead><tbody>{pagedGscPages.map((r,i) => <tr key={`${r.label}-${i}`}><td className="page-cell" title={r.label}>{toPath(r.label)}</td><td>{number(r.clicks,lang)}</td><td>{number(r.impressions,lang)}</td><td>{r.ctr.toFixed(2)}%</td><td>{r.position.toFixed(2)}</td></tr>)}</tbody></table></div><Pager page={gscPagePageClamped} pageSize={gscPagePageSize} total={displayGscPages.length} onPage={setGscPagePage} onPageSize={s=>{setGscPagePageSize(s);setGscPagePage(1)}} lang={lang} /></section>}</>}</>}</>}</div><style jsx global>{`*{box-sizing:border-box}.pd-shell{min-height:100vh;background:#f8fafc;color:#0f172a;padding:28px 20px;font-family:ui-sans-serif,system-ui,sans-serif}.pd-container{max-width:1400px;margin:auto}.pd-header{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:24px}.pd-header h1{font-size:clamp(1.4rem,3vw,1.9rem);margin:0 0 5px}.pd-header p,.upload p{margin:0;color:#64748b;font-size:.9rem}.lang{display:flex;gap:4px;padding:4px;background:#e2e8f0;border-radius:9px}.lang button{border:0;border-radius:6px;padding:7px 13px;color:#64748b;background:transparent;font-weight:700;cursor:pointer}.lang button.active{color:#2563eb;background:#fff;box-shadow:0 1px 2px #0002}.card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;box-shadow:0 1px 3px #0000000d}.card h2{font-size:1.08rem;margin:0 0 15px}.upload{margin-bottom:24px}.upload-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin-top:17px}.drop{position:relative;min-height:145px;border:2px dashed #e2e8f0;border-radius:9px;padding:19px;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;background:#fafafa;cursor:pointer;transition:.2s}.drop:hover{border-color:#2563eb;background:#eff6ff}.drop.loaded{border-color:#10b981;background:#ecfdf5}.drop .icon{font-size:24px}.drop small{color:#64748b;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.drop input{position:absolute;inset:0;opacity:0;cursor:pointer}.primary{width:100%;margin-top:16px;padding:12px 22px;border:0;border-radius:8px;background:#2563eb;color:#fff;font-weight:700;cursor:pointer}.primary:hover{background:#1d4ed8}.help-toggle{margin-top:10px;width:100%;padding:8px 14px;border:1px solid #e2e8f0;border-radius:8px;background:none;color:#2563eb;font-weight:600;font-size:.85rem;cursor:pointer}.help-toggle:hover{background:#eff6ff}.help-panel{margin-top:16px;padding-top:16px;border-top:1px solid #e2e8f0;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:20px}.help-panel h4{font-size:.95rem;margin:0 0 8px}.help-panel p{font-size:.82rem;color:#64748b;margin:0 0 8px;line-height:1.5}.help-panel ul{margin:0 0 8px 18px;font-size:.82rem}.help-panel li{margin-bottom:4px}.help-panel code{background:#f1f5f9;padding:1px 5px;border-radius:4px;font-size:.8em}.metric-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:16px;margin-bottom:20px}.metric{padding:16px}.metric span{display:block;color:#64748b;text-transform:uppercase;letter-spacing:.06em;font-size:.75rem;font-weight:700}.metric strong{display:block;font-size:1.5rem;margin:6px 0}.metric small{color:#64748b;font-size:.75rem}.cr-grid{grid-template-columns:repeat(auto-fit,minmax(180px,1fr))}.paid-kpi-grid{display:block;background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:16px 18px}.paid-kpi-grid .group-title{margin:0 0 12px;font-size:.8rem;font-weight:700;color:#1e40af;text-transform:uppercase;letter-spacing:.04em}.paid-kpi-grid .group-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:16px}.social-kpi-grid{display:block;background:#faf5ff;border:1px solid #e9d5ff;border-radius:12px;padding:16px 18px}.social-kpi-grid .group-title{margin:0 0 6px;font-size:.8rem;font-weight:700;color:#7e22ce;text-transform:uppercase;letter-spacing:.04em}.social-kpi-grid .group-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:16px}.social-hint{margin:0 0 14px;font-size:.78rem;color:#64748b;line-height:1.5;max-width:720px}.metric.accent{background:#fff;border-color:#bfdbfe}.metric.accent strong{color:#1d4ed8}.filters{display:flex;flex-direction:column;gap:6px;margin:4px 0 22px}.filter{display:flex;gap:9px;align-items:center;font-size:.86rem;color:#475569;margin:0}.dashboard-grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-bottom:24px}.chart-card{min-height:330px}.bars-legend{display:flex;gap:16px;font-size:.78rem;color:#64748b;margin-bottom:10px}.bars-legend span{display:flex;align-items:center;gap:6px}.bars-legend i{width:9px;height:9px;border-radius:2px;display:inline-block}.bars-legend i.cost{background:#ef4444}.bars-legend i.revenue{background:#2563eb}.bars{display:flex;flex-direction:column;gap:14px;margin-top:10px}.bar-group span{display:block;font-size:.8rem;font-weight:600;margin-bottom:4px}.bar-pair{display:flex;flex-direction:column;gap:4px}.bar-line{display:grid;grid-template-columns:1fr auto;align-items:center;gap:8px}.bar-line>div{display:none}.bar-line{position:relative;height:16px;background:#e2e8f0;border-radius:99px;overflow:visible}.bar-line i{position:absolute;left:0;top:0;height:100%;border-radius:99px;display:block}.bar-line i.cost{background:#ef4444}.bar-line i.revenue{background:#2563eb}.bar-line b{position:relative;margin-left:auto;padding-left:8px;font-size:.72rem;font-weight:600;background:#f8fafc}.donut-wrap{display:flex;align-items:center;justify-content:center;gap:30px;min-height:245px}.donut{width:230px;height:230px}.donut-wrap p{font-size:.75rem;max-width:200px;margin:9px 0}.donut-wrap i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px}.table-card{margin-bottom:24px;overflow:hidden}.mismatch-banner{background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:14px 16px;margin-bottom:16px;font-size:.85rem;color:#92400e}.mismatch-icon{display:inline-block;margin-left:6px;cursor:help;font-size:.9em}.mismatch-row td:first-child{border-left:3px solid #f59e0b}.table-scroll{overflow:auto}table{width:100%;border-collapse:collapse;font-size:.82rem;white-space:nowrap}th,td{padding:11px 10px;border-bottom:1px solid #e2e8f0;text-align:left}th{background:#f8fafc;color:#475569;font-size:.72rem;text-transform:uppercase}tbody tr:hover{background:#f8fafc}.sort{border:0;background:none;color:inherit;font:inherit;font-weight:700;cursor:pointer;padding:0}.badge,.status{display:inline-block;border-radius:999px;padding:3px 8px;font-size:.7rem;font-weight:700}.google-ads{background:#e8f0fe;color:#2563eb}.meta{background:#e0f2fe;color:#0666fe}.organika{background:#dcfce7;color:#059669}.přímé{background:#ede9fe;color:#7c3aed}.status-active{background:#dcfce7;color:#059669}.status-paused{background:#fef3c7;color:#b45309}.status-removed{background:#fee2e2;color:#dc2626}.status-completed{background:#e0e7ff;color:#4338ca}.tabs{display:flex;gap:4px;padding:4px;background:#e2e8f0;border-radius:10px;width:fit-content;margin-bottom:20px}.tab-btn{border:0;background:transparent;padding:9px 18px;border-radius:7px;font-weight:700;font-size:.88rem;color:#64748b;cursor:pointer}.tab-btn.active{background:#fff;color:#2563eb;box-shadow:0 1px 2px #0002}.upload-grid.single{grid-template-columns:1fr;max-width:340px}.table-head-row{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:15px;flex-wrap:wrap}.table-head-row h2{margin:0}.search-input{padding:8px 12px;border:1px solid #e2e8f0;border-radius:8px;font-size:.82rem;min-width:220px;color:inherit;background:#fff}.page-cell{max-width:380px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pager{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;padding:14px 2px 2px;font-size:.8rem;color:#64748b}.pager-size{display:flex;align-items:center;gap:6px}.pager-size select{padding:5px 8px;border:1px solid #e2e8f0;border-radius:6px;font-size:.8rem;background:#fff;color:inherit}.pager-nav{display:flex;align-items:center;gap:6px}.pager-nav button{border:1px solid #e2e8f0;background:#fff;border-radius:6px;padding:4px 9px;cursor:pointer;font-size:.8rem;color:#334155;line-height:1}.pager-nav button:disabled{opacity:.4;cursor:default}.pager-nav span{min-width:52px;text-align:center}@media(max-width:900px){.dashboard-grid{grid-template-columns:1fr}}@media(max-width:620px){.pd-shell{padding:18px 12px}.pd-header{align-items:flex-start;flex-direction:column}.donut-wrap{flex-direction:column;gap:8px}}`}</style></main>
}
