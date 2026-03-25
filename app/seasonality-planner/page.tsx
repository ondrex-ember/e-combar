'use client'

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────

interface DayRow {
  day: string
  clicks: number
  impressions: number
  cost: number
  conversions: number
  convValue: number
}

type EventType = 'holiday' | 'school' | 'ecommerce' | 'custom'

interface CZEvent {
  id: string
  name: string
  type: EventType
  startDate: string
  endDate: string
  color: string
  bgColor: string
  description: string
}

interface DayData {
  day: string
  clicks: number
  impressions: number
  cost: number
  conversions: number
  convValue: number
  roas: number
  events: CZEvent[]
  deviation: number | null  // % vs baseline, null = no data
}

type MetricKey = 'convValue' | 'roas' | 'conversions' | 'clicks'

interface EventLift {
  event: CZEvent
  avgValue: number
  baseline: number
  lift: number   // %
  days: number
  hasData: boolean
}

// ─────────────────────────────────────────────────────────────────────────────
// DATE UTILS + EASTER ALGORITHM
// ─────────────────────────────────────────────────────────────────────────────

function easterSunday(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month - 1, day)
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d); r.setDate(r.getDate() + n); return r
}

function fd(d: Date): string { return d.toISOString().slice(0, 10) }

function nthWeekday(year: number, month: number, wd: number, n: number): Date {
  const d = new Date(year, month - 1, 1); let count = 0
  while (count < n) { if (d.getDay() === wd) count++; if (count < n) d.setDate(d.getDate() + 1) }
  return d
}

function datesInRange(start: string, end: string): string[] {
  const dates: string[] = []
  const s = new Date(start + 'T12:00:00'), e = new Date(end + 'T12:00:00')
  for (const d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) dates.push(fd(d))
  return dates
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

// ─────────────────────────────────────────────────────────────────────────────
// CZ HOLIDAYS ENGINE
// ─────────────────────────────────────────────────────────────────────────────

// MŠMT spring holiday dates per region group
const SPRING_HOLIDAYS: Record<number, Record<string, [string, string]>> = {
  2024: { 'Praha': ['2024-02-19','2024-02-25'], 'Střední Čechy': ['2024-02-19','2024-02-25'], 'Ostatní': ['2024-03-04','2024-03-10'] },
  2025: { 'Praha': ['2025-03-03','2025-03-09'], 'Střední Čechy': ['2025-03-03','2025-03-09'], 'Ostatní': ['2025-02-17','2025-02-23'] },
  2026: { 'Praha': ['2026-02-16','2026-02-22'], 'Střední Čechy': ['2026-02-16','2026-02-22'], 'Ostatní': ['2026-03-02','2026-03-08'] },
  2027: { 'Praha': ['2027-02-22','2027-02-28'], 'Střední Čechy': ['2027-02-22','2027-02-28'], 'Ostatní': ['2027-03-08','2027-03-14'] },
}

const SEMESTER_HOLIDAYS: Record<number, string> = {
  2024: '2024-02-02', 2025: '2025-01-31', 2026: '2026-01-30', 2027: '2027-01-29',
}

function mkEvent(id: string, name: string, type: EventType, start: string, end: string, color: string, bgColor: string, desc: string): CZEvent {
  return { id, name, type, startDate: start, endDate: end, color, bgColor, description: desc }
}

function getCZEvents(year: number, region: string): CZEvent[] {
  const easter = easterSunday(year)
  const Y = String(year)
  const events: CZEvent[] = []

  const H = (id: string, name: string, date: string) =>
    mkEvent(id, name, 'holiday', date, date, '#EF4444', 'rgba(239,68,68,.15)', 'Státní svátek — bank holiday')
  const S = (id: string, name: string, s: string, e: string) =>
    mkEvent(id, name, 'school', s, e, '#60A5FA', 'rgba(96,165,250,.12)', 'Školní prázdniny')
  const E = (id: string, name: string, s: string, e: string, desc: string) =>
    mkEvent(id, name, 'ecommerce', s, e, '#F59E0B', 'rgba(245,158,11,.15)', desc)

  // ── Public holidays ──
  events.push(H('ny',    'Nový rok',                    `${Y}-01-01`))
  events.push(H('gf',    'Velký pátek',                  fd(addDays(easter, -2))))
  events.push(H('em',    'Velikonoční pondělí',           fd(addDays(easter, 1))))
  events.push(H('l1',    'Svátek práce',                 `${Y}-05-01`))
  events.push(H('ve',    'Den vítězství',                `${Y}-05-08`))
  events.push(H('cy',    'Den Cyrila a Metoděje',        `${Y}-07-05`))
  events.push(H('jh',    'Den upálení Jana Husa',        `${Y}-07-06`))
  events.push(H('sc',    'Den české státnosti',          `${Y}-09-28`))
  events.push(H('ind',   'Vznik Československa',         `${Y}-10-28`))
  events.push(H('ber',   'Den boje za svobodu',          `${Y}-11-17`))
  events.push(H('xd',    'Štědrý den',                   `${Y}-12-24`))
  events.push(H('x1',    '1. svátek vánoční',            `${Y}-12-25`))
  events.push(H('x2',    '2. svátek vánoční',            `${Y}-12-26`))

  // ── School holidays ──
  events.push(S('nyjr',  'Vánoční prázdniny (jan)',      `${Y}-01-01`, `${Y}-01-03`))
  if (SEMESTER_HOLIDAYS[year]) events.push(S('sem', 'Pololetní prázdniny', SEMESTER_HOLIDAYS[year], SEMESTER_HOLIDAYS[year]))
  const springRegions = region === '__ALL__'
    ? Object.keys(SPRING_HOLIDAYS[year] ?? {})
    : [(SPRING_HOLIDAYS[year] && region in SPRING_HOLIDAYS[year]) ? region : 'Praha']
  springRegions.forEach((sr, i) => {
    if (SPRING_HOLIDAYS[year]?.[sr]) {
      const [ss, se] = SPRING_HOLIDAYS[year][sr]
      events.push(S(`spring-${i}`, `Jarní prázdniny (${sr})`, ss, se))
    }
  })
  events.push(S('eastervac', 'Velikonoční prázdniny',    fd(addDays(easter, -3)), fd(addDays(easter, 1))))
  events.push(S('summer', 'Letní prázdniny',             `${Y}-07-01`, `${Y}-08-31`))
  events.push(S('xmasvac','Vánoční prázdniny',           `${Y}-12-23`, `${Y}-12-31`))

  // ── E-commerce events ──
  const motherDay   = nthWeekday(year, 5, 0, 2)
  const fatherDay   = nthWeekday(year, 6, 0, 3)
  const blackFriday = nthWeekday(year, 11, 5, 4)
  const cyberMon    = addDays(blackFriday, 3)
  let advent = new Date(year, 11, 3)
  while (advent.getDay() !== 0) advent.setDate(advent.getDate() - 1)

  events.push(E('val',  'Valentýn',      `${Y}-02-13`, `${Y}-02-14`,  'Romantické dárky · Peak 13–14. 2.'))
  events.push(E('mom',  'Den matek',     fd(addDays(motherDay,-3)), fd(motherDay), 'Dárky pro maminky'))
  events.push(E('dad',  'Den otců',      fd(addDays(fatherDay,-3)), fd(fatherDay), 'Dárky pro tatínky'))
  events.push(E('bts',  'Back to School',`${Y}-08-20`, `${Y}-09-10`,  'Školní potřeby · Začátek sezóny'))
  events.push(E('mik',  'Mikuláš',       `${Y}-12-03`, `${Y}-12-06`,  'Malé dárky · Začátek vánoční sezóny'))
  events.push(E('bf',   'Black Friday',  fd(addDays(blackFriday,-1)), fd(addDays(blackFriday,1)), 'Největší slevová akce roku'))
  events.push(E('cm',   'Cyber Monday',  fd(cyberMon), fd(cyberMon), 'Online výprodej po Black Friday'))
  events.push(E('adv',  'Advent',        fd(advent),  `${Y}-12-22`,   'Předvánoční sezóna · Vrchol e-commerce'))
  events.push(E('jan',  'Leden výprodej',`${Y}-01-02`,`${Y}-01-15`,   'Post-vánoční výprodeje'))

  return events.filter(ev => ev.startDate.slice(0,4) === Y || ev.endDate.slice(0,4) === Y)
}


// ─────────────────────────────────────────────────────────────────────────────
// SK HOLIDAYS ENGINE
// ─────────────────────────────────────────────────────────────────────────────

// SK school holidays — Ministerstvo školstva SR (no regional splits)
const SK_AUTUMN_BREAK: Record<number, [string,string]> = {
  2024: ['2024-10-28','2024-11-01'],
  2025: ['2025-10-27','2025-10-31'],
  2026: ['2026-10-26','2026-10-30'],
  2027: ['2027-10-25','2027-10-29'],
}
const SK_WINTER_BREAK: Record<number, [string,string]> = {
  2024: ['2024-12-23','2025-01-07'],
  2025: ['2025-12-22','2026-01-07'],
  2026: ['2026-12-21','2027-01-08'],
  2027: ['2027-12-20','2028-01-05'],
}
const SK_SPRING_BREAK: Record<number, [string,string]> = {
  2024: ['2024-02-12','2024-02-16'],
  2025: ['2025-03-03','2025-03-07'],
  2026: ['2026-02-09','2026-02-13'],
  2027: ['2027-03-01','2027-03-05'],
}
const SK_EASTER_BREAK_EXTRA_DAYS = 4 // Štedrý deň equivalent — Great Thursday to Easter Monday

function getSKEvents(year: number, _region: string): CZEvent[] {
  const easter = easterSunday(year)
  const Y = String(year)
  const events: CZEvent[] = []

  const H = (id: string, name: string, date: string) =>
    mkEvent(id, name, 'holiday', date, date, '#EF4444', 'rgba(239,68,68,.15)', 'Štátny sviatok SR')
  const S = (id: string, name: string, s: string, e: string) =>
    mkEvent(id, name, 'school', s, e, '#60A5FA', 'rgba(96,165,250,.12)', 'Školské prázdniny')
  const E = (id: string, name: string, s: string, e: string, desc: string) =>
    mkEvent(id, name, 'ecommerce', s, e, '#F59E0B', 'rgba(245,158,11,.15)', desc)

  // ── Štátne sviatky SR (15 days) ──
  events.push(H('sk-ny',   'Nový rok / Deň vzniku SR',         `${Y}-01-01`))
  events.push(H('sk-ep',   'Traja králi',                       `${Y}-01-06`))
  events.push(H('sk-gf',   'Veľký piatok',                      fd(addDays(easter, -2))))
  events.push(H('sk-em',   'Veľkonočný pondelok',               fd(addDays(easter, 1))))
  events.push(H('sk-l1',   'Sviatok práce',                     `${Y}-05-01`))
  events.push(H('sk-ve',   'Deň víťazstva',                     `${Y}-05-08`))
  events.push(H('sk-cy',   'Sviatok Cyrila a Metoda',           `${Y}-07-05`))
  events.push(H('sk-sn',   'Výročie SNP',                       `${Y}-08-29`))
  events.push(H('sk-cs',   'Deň Ústavy SR',                     `${Y}-09-01`))
  events.push(H('sk-7s',   'Sedembolestná Panna Mária',         `${Y}-09-15`))
  events.push(H('sk-dn',   'Deň všetkých svätých',              `${Y}-11-01`))
  events.push(H('sk-nf',   'Deň boja za slobodu a demokraciu',  `${Y}-11-17`))
  events.push(H('sk-xd',   'Štedrý deň',                        `${Y}-12-24`))
  events.push(H('sk-x1',   '1. sviatok vianočný',               `${Y}-12-25`))
  events.push(H('sk-x2',   '2. sviatok vianočný',               `${Y}-12-26`))

  // ── Školské prázdniny ──
  events.push(S('sk-jan',   'Polročné prázdniny', `${Y}-01-31`, `${Y}-01-31`))
  if (SK_SPRING_BREAK[year]) {
    const [ss,se]=SK_SPRING_BREAK[year]
    events.push(S('sk-spring','Jarné prázdniny', ss, se))
  }
  events.push(S('sk-easter','Veľkonočné prázdniny', fd(addDays(easter,-3)), fd(addDays(easter,1))))
  events.push(S('sk-summer','Letné prázdniny', `${Y}-07-01`, `${Y}-08-31`))
  if (SK_AUTUMN_BREAK[year]) {
    const [as,ae]=SK_AUTUMN_BREAK[year]
    events.push(S('sk-autumn','Jesenné prázdniny', as, ae))
  }
  if (SK_WINTER_BREAK[year]) {
    const [ws,we]=SK_WINTER_BREAK[year]
    events.push(S('sk-winter','Vianočné prázdniny', ws, we))
  }

  // ── E-commerce eventy ──
  const motherDay   = nthWeekday(year, 5, 0, 2)
  const fatherDay   = nthWeekday(year, 6, 0, 3)
  const blackFriday = nthWeekday(year, 11, 5, 4)
  const cyberMon    = addDays(blackFriday, 3)
  let advent = new Date(year, 11, 3)
  while (advent.getDay() !== 0) advent.setDate(advent.getDate() - 1)

  events.push(E('sk-val',  'Valentín',        `${Y}-02-13`, `${Y}-02-14`,  'Romantické darčeky · Peak 13–14. 2.'))
  events.push(E('sk-mom',  'Deň matiek',      fd(addDays(motherDay,-3)), fd(motherDay), 'Darčeky pre mamičky'))
  events.push(E('sk-dad',  'Deň otcov',       fd(addDays(fatherDay,-3)), fd(fatherDay), 'Darčeky pre otcov'))
  events.push(E('sk-bts',  'Back to School',  `${Y}-08-20`, `${Y}-09-10`,  'Školské potreby · Začiatok sezóny'))
  events.push(E('sk-mik',  'Mikuláš',         `${Y}-12-04`, `${Y}-12-06`,  'Malé darčeky · Začiatok vianočnej sezóny'))
  events.push(E('sk-bf',   'Black Friday',    fd(addDays(blackFriday,-1)), fd(addDays(blackFriday,1)), 'Najväčšia zľavová akcia roka'))
  events.push(E('sk-cm',   'Cyber Monday',    fd(cyberMon), fd(cyberMon), 'Online výpredaj po Black Friday'))
  events.push(E('sk-adv',  'Advent',          fd(advent),  `${Y}-12-22`,   'Predvianočná sezóna · Vrchol e-commerce'))
  events.push(E('sk-jan',  'Januárový výpredaj', `${Y}-01-02`, `${Y}-01-15`, 'Post-vianočné výpredaje'))

  return events.filter(ev => ev.startDate.slice(0,4) === Y || ev.endDate.slice(0,4) === Y)
}

// ─────────────────────────────────────────────────────────────────────────────
// UNIFIED EVENT DISPATCHER
// ─────────────────────────────────────────────────────────────────────────────


// ─────────────────────────────────────────────────────────────────────────────
// PL HOLIDAYS ENGINE
// Source: MEN (Ministerstwo Edukacji Narodowej) + gov.pl
// ─────────────────────────────────────────────────────────────────────────────

// Ferie zimowe — 3 regional groups, 2-week windows, rotate each year
// Grupa A: Dolnośląskie, Kujawsko-Pomorskie, Lubuskie, Wielkopolskie, Zachodniopomorskie
// Grupa B: Małopolskie, Mazowieckie, Podlaskie, Warmińsko-Mazurskie
// Grupa C: Lubelskie, Łódźkie, Podkarpackie, Pomorskie, Śląskie, Opolskie, Świętokrzyskie
const PL_WINTER: Record<number, Record<string,[string,string]>> = {
  2024: {
    'Mazowieckie / Podlaskie':     ['2024-01-15','2024-01-28'],
    'Małopolskie / Śląskie':       ['2024-02-12','2024-02-25'],
    'Pozostałe województwa':       ['2024-02-19','2024-03-03'],
  },
  2025: {
    'Mazowieckie / Podlaskie':     ['2025-02-03','2025-02-16'],
    'Małopolskie / Śląskie':       ['2025-01-20','2025-02-02'],
    'Pozostałe województwa':       ['2025-02-17','2025-03-02'],
  },
  2026: {
    'Mazowieckie / Podlaskie':     ['2026-02-02','2026-02-15'],
    'Małopolskie / Śląskie':       ['2026-02-16','2026-03-01'],
    'Pozostałe województwa':       ['2026-01-19','2026-02-01'],
  },
  2027: {
    'Mazowieckie / Podlaskie':     ['2027-01-18','2027-01-31'],
    'Małopolskie / Śląskie':       ['2027-02-01','2027-02-14'],
    'Pozostałe województwa':       ['2027-02-15','2027-02-28'],
  },
}

function getPLEvents(year: number, region: string): CZEvent[] {
  const easter = easterSunday(year)
  const Y = String(year)
  const events: CZEvent[] = []

  const H = (id: string, name: string, date: string) =>
    mkEvent(id, name, 'holiday', date, date, '#EF4444', 'rgba(239,68,68,.15)', 'Święto państwowe')
  const S = (id: string, name: string, s: string, e: string) =>
    mkEvent(id, name, 'school', s, e, '#60A5FA', 'rgba(96,165,250,.12)', 'Ferie szkolne')
  const E = (id: string, name: string, s: string, e: string, desc: string) =>
    mkEvent(id, name, 'ecommerce', s, e, '#F59E0B', 'rgba(245,158,11,.15)', desc)

  // ── Święta państwowe (13) ──
  events.push(H('pl-ny',   'Nowy Rok',                        `${Y}-01-01`))
  events.push(H('pl-3k',   'Trzech Króli',                    `${Y}-01-06`))
  events.push(H('pl-es',   'Wielkanoc',                       fd(easter)))
  events.push(H('pl-em',   'Poniedziałek Wielkanocny',        fd(addDays(easter, 1))))
  events.push(H('pl-l1',   'Święto Pracy',                    `${Y}-05-01`))
  events.push(H('pl-k3',   'Święto Konstytucji 3 Maja',       `${Y}-05-03`))
  events.push(H('pl-ws',   'Zielone Świątki',                 fd(addDays(easter, 49))))
  events.push(H('pl-bc',   'Boże Ciało',                      fd(addDays(easter, 60))))
  events.push(H('pl-wn',   'Wniebowzięcie NMP',               `${Y}-08-15`))
  events.push(H('pl-ws2',  'Wszystkich Świętych',             `${Y}-11-01`))
  events.push(H('pl-ni',   'Święto Niepodległości',           `${Y}-11-11`))
  events.push(H('pl-x1',   'Boże Narodzenie',                 `${Y}-12-25`))
  events.push(H('pl-x2',   'Drugi dzień Bożego Narodzenia',   `${Y}-12-26`))

  // ── Ferie szkolne ──
  // Ferie zimowe — regional
  const winterRegions = region === '__ALL__'
    ? Object.keys(PL_WINTER[year] ?? {})
    : [(PL_WINTER[year] && region in PL_WINTER[year]) ? region : 'Pozostałe województwa']
  winterRegions.forEach((wr, i) => {
    if (PL_WINTER[year]?.[wr]) {
      const [ws, we] = PL_WINTER[year][wr]
      events.push(S(`pl-winter-${i}`, `Ferie zimowe (${wr})`, ws, we))
    }
  })
  // Ferie wiosenne (spring break around Easter) — Wielki Czwartek to Easter Monday
  events.push(S('pl-spring', 'Ferie wiosenne / Wielkanoc', fd(addDays(easter, -3)), fd(addDays(easter, 1))))
  // Wakacje letnie
  events.push(S('pl-summer', 'Wakacje letnie', `${Y}-06-27`, `${Y}-08-31`))
  // Ferie jesienne (autumn half-term — 2 weeks, dates vary; using typical window)
  events.push(S('pl-autumn', 'Ferie jesienne', `${Y}-10-27`, `${Y}-11-09`))
  // Ferie świąteczne (Christmas)
  events.push(S('pl-xmas',   'Ferie świąteczne', `${Y}-12-23`, `${Y}-12-31`))
  events.push(S('pl-xjan',   'Ferie świąteczne (styczeń)', `${Y}-01-01`, `${Y}-01-02`))

  // ── E-commerce eventy ──
  const blackFriday = nthWeekday(year, 11, 5, 4)
  const cyberMon    = addDays(blackFriday, 3)
  let advent = new Date(year, 11, 3)
  while (advent.getDay() !== 0) advent.setDate(advent.getDate() - 1)

  // PL: fixed dates (not floating Sundays like CZ/SK)
  events.push(E('pl-val',  'Walentynki',          `${Y}-02-13`, `${Y}-02-14`,  'Romantyczne prezenty · Peak 13–14.02'))
  events.push(E('pl-mom',  'Dzień Matki',          `${Y}-05-24`, `${Y}-05-26`,  'Dzień Matki 26.5 — największy dzień prezentów w PL'))
  events.push(E('pl-dad',  'Dzień Ojca',           `${Y}-06-21`, `${Y}-06-23`,  'Dzień Ojca 23.6 — prezenty dla tatusiów'))
  events.push(E('pl-bts',  'Back to School',       `${Y}-08-15`, `${Y}-09-05`,  'Wyprawka szkolna · sezon szkolny'))
  events.push(E('pl-nik',  'Mikołajki',            `${Y}-12-04`, `${Y}-12-06`,  'Małe prezenty · Mikołajki 6.12'))
  events.push(E('pl-bf',   'Black Friday',         fd(addDays(blackFriday,-1)), fd(addDays(blackFriday,1)), 'Największa akcja rabatowa roku'))
  events.push(E('pl-cm',   'Cyber Monday',         fd(cyberMon), fd(cyberMon), 'Online wyprzedaż po Black Friday'))
  events.push(E('pl-adv',  'Adwent / Boże Narodzenie', fd(advent), `${Y}-12-22`, 'Przedświąteczny sezon · Szczyt e-commerce'))
  events.push(E('pl-jan',  'Wyprzedaże styczniowe', `${Y}-01-02`, `${Y}-01-15`, 'Post-świąteczne wyprzedaże'))
  // PL-specific big days
  events.push(E('pl-wdn',  'Wigilia (Christmas Eve)', `${Y}-12-24`, `${Y}-12-24`, 'Ostatnie zakupy · silný online traffic ráno'))
  events.push(E('pl-wsz',  'Wszystkich Świętych (prep)', `${Y}-10-27`, `${Y}-11-01`, 'Kwiaty, znicze · sezon nekropolii — offline peak'))

  return events.filter(ev => ev.startDate.slice(0,4) === Y || ev.endDate.slice(0,4) === Y)
}


// ─────────────────────────────────────────────────────────────────────────────
// ENGLAND HOLIDAYS ENGINE
// Scope: England only (excludes Scotland, Wales, N.Ireland — different calendars)
// Source: gov.uk bank holidays + DfE school term dates
// ─────────────────────────────────────────────────────────────────────────────

// England school half-terms and holidays — DfE typical dates
// Note: exact dates vary by Local Authority; these are the majority/typical windows
const EN_HALF_TERMS: Record<number, {
  autumnHalf: [string,string]
  xmas:       [string,string]
  springHalf: [string,string]  // February half-term
  easter:     null              // computed dynamically from Easter
  mayHalf:    [string,string]
  summer:     [string,string]
}> = {
  2024: {
    autumnHalf: ['2024-10-28','2024-11-01'],
    xmas:       ['2024-12-23','2025-01-03'],
    springHalf: ['2024-02-12','2024-02-16'],
    easter:     null,
    mayHalf:    ['2024-05-27','2024-05-31'],
    summer:     ['2024-07-23','2024-09-02'],
  },
  2025: {
    autumnHalf: ['2025-10-27','2025-10-31'],
    xmas:       ['2025-12-22','2026-01-02'],
    springHalf: ['2025-02-17','2025-02-21'],
    easter:     null,
    mayHalf:    ['2025-05-26','2025-05-30'],
    summer:     ['2025-07-22','2025-09-01'],
  },
  2026: {
    autumnHalf: ['2026-10-26','2026-10-30'],
    xmas:       ['2026-12-21','2027-01-04'],
    springHalf: ['2026-02-16','2026-02-20'],
    easter:     null,
    mayHalf:    ['2026-05-25','2026-05-29'],
    summer:     ['2026-07-24','2026-09-07'],
  },
  2027: {
    autumnHalf: ['2027-10-25','2027-10-29'],
    xmas:       ['2027-12-20','2028-01-04'],
    springHalf: ['2027-02-15','2027-02-19'],
    easter:     null,
    mayHalf:    ['2027-05-31','2027-06-04'],
    summer:     ['2027-07-22','2027-09-06'],
  },
}

// England Bank Holidays — fixed + computed
// May Day (Early May BH): first Monday in May
// Spring BH: last Monday in May (except when moved e.g. Jubilee — using standard)
// Summer BH: last Monday in August
function getENBankHolidays(year: number): Array<{id:string; name:string; date:string}> {
  const easter = easterSunday(year)
  const Y = String(year)

  // First Monday in May
  const mayDay = (() => { const d=new Date(year,4,1); while(d.getDay()!==1) d.setDate(d.getDate()+1); return fd(d) })()
  // Last Monday in May
  const springBH = (() => { const d=new Date(year,4,31); while(d.getDay()!==1) d.setDate(d.getDate()-1); return fd(d) })()
  // Last Monday in August
  const summerBH = (() => { const d=new Date(year,7,31); while(d.getDay()!==1) d.setDate(d.getDate()-1); return fd(d) })()

  return [
    { id:'en-ny',  name:"New Year's Day",          date:`${Y}-01-01` },
    { id:'en-gf',  name:'Good Friday',              date:fd(addDays(easter,-2)) },
    { id:'en-em',  name:'Easter Monday',            date:fd(addDays(easter,1)) },
    { id:'en-md',  name:'Early May Bank Holiday',   date:mayDay },
    { id:'en-sp',  name:'Spring Bank Holiday',      date:springBH },
    { id:'en-sb',  name:'Summer Bank Holiday',      date:summerBH },
    { id:'en-x1',  name:'Christmas Day',            date:`${Y}-12-25` },
    { id:'en-x2',  name:'Boxing Day',               date:`${Y}-12-26` },
  ]
}

function getENEvents(year: number, _region: string): CZEvent[] {
  const easter = easterSunday(year)
  const Y = String(year)
  const events: CZEvent[] = []

  const H = (id: string, name: string, date: string) =>
    mkEvent(id, name, 'holiday', date, date, '#EF4444', 'rgba(239,68,68,.15)', 'England Bank Holiday')
  const S = (id: string, name: string, s: string, e: string) =>
    mkEvent(id, name, 'school', s, e, '#60A5FA', 'rgba(96,165,250,.12)', 'School holiday (England typical)')
  const E = (id: string, name: string, s: string, e: string, desc: string) =>
    mkEvent(id, name, 'ecommerce', s, e, '#F59E0B', 'rgba(245,158,11,.15)', desc)

  // ── Bank Holidays ──
  for (const bh of getENBankHolidays(year)) {
    events.push(H(bh.id, bh.name, bh.date))
  }

  // ── School Holidays ──
  const ht = EN_HALF_TERMS[year]
  if (ht) {
    events.push(S('en-spring-half', 'February Half-Term',  ht.springHalf[0], ht.springHalf[1]))
    // Easter school holiday: 2 weeks around Easter (Good Friday -7 to Easter Monday +6 typical)
    events.push(S('en-easter',      'Easter Holidays',     fd(addDays(easter,-10)), fd(addDays(easter,5))))
    events.push(S('en-may-half',    'May Half-Term',       ht.mayHalf[0],    ht.mayHalf[1]))
    events.push(S('en-summer',      'Summer Holidays',     ht.summer[0],     ht.summer[1]))
    events.push(S('en-autumn-half', 'Autumn Half-Term',    ht.autumnHalf[0], ht.autumnHalf[1]))
    events.push(S('en-xmas',        'Christmas Holidays',  ht.xmas[0],       ht.xmas[1]))
  }

  // ── E-commerce events ──
  // EN: Mother's Day = 4th Sunday in Lent = 3 weeks before Easter (Mothering Sunday)
  const motheringSunday = fd(addDays(easter, -21))
  // EN: Father's Day = 3rd Sunday in June (same as CZ/SK)
  const fatherDay = nthWeekday(year, 6, 0, 3)
  const blackFriday = nthWeekday(year, 11, 5, 4)
  const cyberMon    = addDays(blackFriday, 3)

  events.push(E('en-val',    "Valentine's Day",      `${Y}-02-13`, `${Y}-02-14`,  'Romantic gifts · Peak 13–14 Feb'))
  events.push(E('en-mot',    "Mother's Day (UK)",    fd(addDays(new Date(motheringSunday+'T12:00:00'),-3)), motheringSunday, "Mothering Sunday — 3 weeks before Easter. Biggest gifting day in UK spring"))
  events.push(E('en-dad',    "Father's Day",         fd(addDays(fatherDay,-3)), fd(fatherDay), "3rd Sunday in June"))
  events.push(E('en-bts',    'Back to School',       `${Y}-08-20`, `${Y}-09-10`,  'School supplies · September intake'))
  events.push(E('en-hw',     'Halloween',            `${Y}-10-27`, `${Y}-10-31`,  'Costumes, decorations · Growing UK event'))
  events.push(E('en-bf',     'Black Friday',         fd(addDays(blackFriday,-1)), fd(addDays(blackFriday,1)), 'Biggest sales event of the year'))
  events.push(E('en-cm',     'Cyber Monday',         fd(cyberMon), fd(cyberMon), 'Online deals post-Black Friday'))
  events.push(E('en-xmas',   'Christmas & Advent',   `${Y}-12-01`, `${Y}-12-22`,  'Peak gifting season · Advent'))
  events.push(E('en-boxing',  'Boxing Day Sales',    `${Y}-12-26`, `${Y}-12-29`,  'Major UK sales tradition — strong online'))
  events.push(E('en-jan',    'January Sales',        `${Y}-01-01`, `${Y}-01-15`,  'Post-Christmas clearance sales'))
  // EN-specific
  events.push(E('en-gf-shop', 'Good Friday Shopping',fd(addDays(easter,-2)), fd(addDays(easter,-2)), 'Bank Holiday — high online intent, stores closed'))
  events.push(E('en-paj',    'Payday (end of month)','', '',                    ''))  // placeholder — skip empty dates

  return events.filter(ev => ev.startDate && ev.endDate && (ev.startDate.slice(0,4) === Y || ev.endDate.slice(0,4) === Y))
}


// ─────────────────────────────────────────────────────────────────────────────
// GERMANY HOLIDAYS ENGINE — Top 7 Bundesländer
// NRW · Bayern · Baden-Württemberg · Berlin · Hamburg · Hessen · Sachsen
// Source: Kultusministerkonferenz (KMK) + respective Kultusministerien
// ─────────────────────────────────────────────────────────────────────────────

// Extra Bundesland-specific holidays beyond the 9 national ones
const DE_EXTRA_HOLIDAYS: Record<string, Array<{id:string; name:string; month:number; day:number; easterOffset?:number}>> = {
  'Bayern': [
    { id:'de-hdk', name:'Heilige Drei Könige', month:1,  day:6 },
    { id:'de-fc',  name:'Fronleichnam',        month:0,  day:0, easterOffset:60 },
    { id:'de-mh',  name:'Mariä Himmelfahrt',   month:8,  day:15 },
    { id:'de-ah',  name:'Allerheiligen',       month:11, day:1 },
  ],
  'Baden-Württemberg': [
    { id:'de-hdk', name:'Heilige Drei Könige', month:1,  day:6 },
    { id:'de-fc',  name:'Fronleichnam',        month:0,  day:0, easterOffset:60 },
    { id:'de-ah',  name:'Allerheiligen',       month:11, day:1 },
  ],
  'NRW': [
    { id:'de-fc',  name:'Fronleichnam',        month:0,  day:0, easterOffset:60 },
    { id:'de-ah',  name:'Allerheiligen',       month:11, day:1 },
  ],
  'Hessen': [
    { id:'de-fc',  name:'Fronleichnam',        month:0,  day:0, easterOffset:60 },
  ],
  'Berlin':  [],
  'Hamburg': [
    { id:'de-ref', name:'Reformationstag',     month:11, day:31 },
  ],
  'Sachsen': [
    { id:'de-ref', name:'Reformationstag',     month:11, day:31 },
    { id:'de-bub', name:'Buß- und Bettag',     month:0,  day:0, easterOffset:-11 }, // Wed before Nov 23
  ],
}

// School holidays per Bundesland 2024–2027
// Format: [start, end] strings
const DE_SCHOOL: Record<string, Record<number, {
  winter:    [string,string]
  easter:    [string,string]
  pentecost: [string,string] | null  // Pfingstferien
  summer:    [string,string]
  autumn:    [string,string]
  xmas:      [string,string]
}>> = {
  'Bayern': {
    2024: { winter:['2024-02-12','2024-02-23'], easter:['2024-03-25','2024-04-06'], pentecost:['2024-05-21','2024-06-01'], summer:['2024-07-29','2024-09-09'], autumn:['2024-10-28','2024-11-01'], xmas:['2024-12-23','2025-01-04'] },
    2025: { winter:['2025-03-03','2025-03-14'], easter:['2025-04-14','2025-04-25'], pentecost:['2025-06-10','2025-06-20'], summer:['2025-07-30','2025-09-10'], autumn:['2025-10-27','2025-10-31'], xmas:['2025-12-22','2026-01-05'] },
    2026: { winter:['2026-02-16','2026-02-27'], easter:['2026-03-30','2026-04-11'], pentecost:['2026-05-26','2026-06-05'], summer:['2026-07-30','2026-09-14'], autumn:['2026-10-26','2026-10-30'], xmas:['2026-12-23','2027-01-05'] },
    2027: { winter:['2027-03-01','2027-03-12'], easter:['2027-03-29','2027-04-10'], pentecost:['2027-05-25','2027-06-04'], summer:['2027-07-29','2027-09-13'], autumn:['2027-10-25','2027-10-29'], xmas:['2027-12-22','2028-01-05'] },
  },
  'Baden-Württemberg': {
    2024: { winter:['2024-02-12','2024-02-23'], easter:['2024-03-22','2024-04-05'], pentecost:['2024-05-21','2024-05-31'], summer:['2024-07-25','2024-09-07'], autumn:['2024-10-28','2024-11-01'], xmas:['2024-12-23','2025-01-04'] },
    2025: { winter:['2025-02-10','2025-02-21'], easter:['2025-04-11','2025-04-25'], pentecost:['2025-06-10','2025-06-20'], summer:['2025-07-31','2025-09-13'], autumn:['2025-10-27','2025-10-31'], xmas:['2025-12-22','2026-01-05'] },
    2026: { winter:['2026-02-09','2026-02-20'], easter:['2026-03-27','2026-04-10'], pentecost:null,                        summer:['2026-07-30','2026-09-12'], autumn:['2026-10-26','2026-10-30'], xmas:['2026-12-22','2027-01-07'] },
    2027: { winter:['2027-02-15','2027-02-26'], easter:['2027-03-26','2027-04-09'], pentecost:null,                        summer:['2027-07-29','2027-09-11'], autumn:['2027-10-25','2027-10-29'], xmas:['2027-12-22','2028-01-08'] },
  },
  'NRW': {
    2024: { winter:['2024-02-05','2024-02-16'], easter:['2024-03-25','2024-04-06'], pentecost:['2024-05-21','2024-05-31'], summer:['2024-07-08','2024-08-20'], autumn:['2024-10-14','2024-10-25'], xmas:['2024-12-23','2025-01-06'] },
    2025: { winter:['2025-02-24','2025-03-07'], easter:['2025-04-14','2025-04-26'], pentecost:['2025-06-10','2025-06-20'], summer:['2025-07-07','2025-08-19'], autumn:['2025-10-13','2025-10-24'], xmas:['2025-12-22','2026-01-06'] },
    2026: { winter:['2026-02-16','2026-02-27'], easter:['2026-03-27','2026-04-09'], pentecost:['2026-05-26','2026-06-05'], summer:['2026-06-29','2026-08-11'], autumn:['2026-10-12','2026-10-23'], xmas:['2026-12-23','2027-01-05'] },
    2027: { winter:['2027-03-01','2027-03-12'], easter:['2027-03-26','2027-04-08'], pentecost:['2027-05-25','2027-06-04'], summer:['2027-07-05','2027-08-17'], autumn:['2027-10-11','2027-10-22'], xmas:['2027-12-22','2028-01-05'] },
  },
  'Berlin': {
    2024: { winter:['2024-02-05','2024-02-09'], easter:['2024-03-25','2024-04-05'], pentecost:['2024-05-21','2024-06-01'], summer:['2024-07-18','2024-08-30'], autumn:['2024-10-04','2024-10-18'], xmas:['2024-12-23','2025-01-02'] },
    2025: { winter:['2025-01-27','2025-01-31'], easter:['2025-04-14','2025-04-25'], pentecost:['2025-06-10','2025-06-21'], summer:['2025-07-24','2025-09-06'], autumn:['2025-10-20','2025-11-01'], xmas:['2025-12-22','2026-01-02'] },
    2026: { winter:['2026-02-02','2026-02-06'], easter:['2026-03-30','2026-04-10'], pentecost:['2026-05-26','2026-06-06'], summer:['2026-07-16','2026-08-28'], autumn:['2026-10-19','2026-10-30'], xmas:['2026-12-21','2027-01-04'] },
    2027: { winter:['2027-02-01','2027-02-05'], easter:['2027-03-29','2027-04-09'], pentecost:['2027-05-25','2027-06-05'], summer:['2027-07-22','2027-09-03'], autumn:['2027-10-04','2027-10-15'], xmas:['2027-12-22','2028-01-02'] },
  },
  'Hamburg': {
    2024: { winter:['2024-01-26','2024-02-02'], easter:['2024-03-22','2024-04-05'], pentecost:['2024-05-17','2024-05-31'], summer:['2024-07-18','2024-08-28'], autumn:['2024-10-04','2024-10-18'], xmas:['2024-12-19','2025-01-03'] },
    2025: { winter:['2025-01-31','2025-02-07'], easter:['2025-04-04','2025-04-18'], pentecost:['2025-06-06','2025-06-20'], summer:['2025-07-24','2025-09-03'], autumn:['2025-10-03','2025-10-17'], xmas:['2025-12-19','2026-01-02'] },
    2026: { winter:['2026-01-30','2026-02-06'], easter:['2026-03-20','2026-04-02'], pentecost:['2026-05-15','2026-05-29'], summer:['2026-07-16','2026-08-26'], autumn:['2026-10-02','2026-10-16'], xmas:['2026-12-18','2027-01-04'] },
    2027: { winter:['2027-01-29','2027-02-05'], easter:['2027-03-19','2027-04-01'], pentecost:['2027-05-21','2027-06-04'], summer:['2027-07-22','2027-09-01'], autumn:['2027-10-04','2027-10-15'], xmas:['2027-12-17','2028-01-03'] },
  },
  'Hessen': {
    2024: { winter:['2024-02-05','2024-02-09'], easter:['2024-03-25','2024-04-13'], pentecost:['2024-05-21','2024-05-31'], summer:['2024-07-08','2024-08-16'], autumn:['2024-10-14','2024-10-25'], xmas:['2024-12-23','2025-01-11'] },
    2025: { winter:['2025-02-17','2025-02-21'], easter:['2025-04-14','2025-04-26'], pentecost:['2025-06-10','2025-06-21'], summer:['2025-07-07','2025-08-15'], autumn:['2025-10-13','2025-10-24'], xmas:['2025-12-22','2026-01-10'] },
    2026: { winter:['2026-02-16','2026-02-20'], easter:['2026-03-27','2026-04-11'], pentecost:['2026-05-26','2026-06-06'], summer:['2026-07-06','2026-08-14'], autumn:['2026-10-12','2026-10-23'], xmas:['2026-12-21','2027-01-09'] },
    2027: { winter:['2027-02-15','2027-02-19'], easter:['2027-03-26','2027-04-10'], pentecost:['2027-05-25','2027-06-05'], summer:['2027-07-05','2027-08-13'], autumn:['2027-10-11','2027-10-22'], xmas:['2027-12-20','2028-01-07'] },
  },
  'Sachsen': {
    2024: { winter:['2024-02-12','2024-02-23'], easter:['2024-03-28','2024-04-12'], pentecost:['2024-05-18','2024-05-31'], summer:['2024-07-22','2024-08-30'], autumn:['2024-10-07','2024-10-19'], xmas:['2024-12-21','2025-01-03'] },
    2025: { winter:['2025-02-17','2025-03-01'], easter:['2025-04-18','2025-04-25'], pentecost:['2025-06-09','2025-06-20'], summer:['2025-07-21','2025-08-29'], autumn:['2025-10-06','2025-10-17'], xmas:['2025-12-22','2026-01-02'] },
    2026: { winter:['2026-02-16','2026-02-28'], easter:['2026-04-03','2026-04-11'], pentecost:['2026-05-26','2026-06-05'], summer:['2026-07-27','2026-09-04'], autumn:['2026-10-05','2026-10-16'], xmas:['2026-12-21','2027-01-02'] },
    2027: { winter:['2027-02-15','2027-02-27'], easter:['2027-03-26','2027-04-09'], pentecost:['2027-05-24','2027-06-04'], summer:['2027-07-26','2027-09-03'], autumn:['2027-10-04','2027-10-15'], xmas:['2027-12-20','2028-01-03'] },
  },
}

function getDEEvents(year: number, region: string): CZEvent[] {
  const easter = easterSunday(year)
  const Y = String(year)
  const events: CZEvent[] = []
  // Use first region as fallback for __ALL__ (school holidays merged below)
  const activeRegion = region === '__ALL__' ? 'NRW' : region

  const H = (id: string, name: string, date: string) =>
    mkEvent(id, name, 'holiday', date, date, '#EF4444', 'rgba(239,68,68,.15)', `Feiertag · ${activeRegion}`)
  const S = (id: string, name: string, s: string, e: string, reg?: string) =>
    mkEvent(id, name, 'school', s, e, '#60A5FA', 'rgba(96,165,250,.12)', `Schulferien · ${reg ?? activeRegion}`)
  const E = (id: string, name: string, s: string, e: string, desc: string) =>
    mkEvent(id, name, 'ecommerce', s, e, '#F59E0B', 'rgba(245,158,11,.15)', desc)

  // ── 9 National Feiertage ──
  events.push(H('de-ny',  'Neujahr',                     `${Y}-01-01`))
  events.push(H('de-gf',  'Karfreitag',                  fd(addDays(easter, -2))))
  events.push(H('de-em',  'Ostermontag',                 fd(addDays(easter, 1))))
  events.push(H('de-l1',  'Tag der Arbeit',              `${Y}-05-01`))
  events.push(H('de-ah',  'Christi Himmelfahrt',         fd(addDays(easter, 39))))
  events.push(H('de-pm',  'Pfingstmontag',               fd(addDays(easter, 50))))
  events.push(H('de-te',  'Tag der Deutschen Einheit',   `${Y}-10-03`))
  events.push(H('de-x1',  '1. Weihnachtstag',            `${Y}-12-25`))
  events.push(H('de-x2',  '2. Weihnachtstag',            `${Y}-12-26`))

  // ── Bundesland-specific extra holidays ──
  const regionsForHolidays = region === '__ALL__'
    ? Object.keys(DE_EXTRA_HOLIDAYS)
    : [activeRegion]

  const seenHolidays = new Set<string>()
  for (const reg of regionsForHolidays) {
    for (const h of (DE_EXTRA_HOLIDAYS[reg] ?? [])) {
      let date: string
      if (h.easterOffset !== undefined) {
        // Special: Buß- und Bettag = Wed before Nov 23
        if (h.id === 'de-bub') {
          const nov23 = new Date(year, 10, 23)
          while (nov23.getDay() !== 3) nov23.setDate(nov23.getDate() - 1)
          date = fd(nov23)
        } else {
          date = fd(addDays(easter, h.easterOffset))
        }
      } else {
        date = `${Y}-${String(h.month).padStart(2,'0')}-${String(h.day).padStart(2,'0')}`
      }
      const key = `${h.id}-${date}`
      if (!seenHolidays.has(key)) {
        seenHolidays.add(key)
        events.push(mkEvent(
          region === '__ALL__' ? `${h.id}-${reg}` : h.id,
          region === '__ALL__' ? `${h.name} (${reg})` : h.name,
          'holiday', date, date, '#EF4444', 'rgba(239,68,68,.15)',
          `Feiertag · ${reg}`
        ))
      }
    }
  }

  // ── Schulferien ──
  const regionsForSchool = region === '__ALL__'
    ? Object.keys(DE_SCHOOL)
    : [activeRegion]

  for (const reg of regionsForSchool) {
    const ht = DE_SCHOOL[reg]?.[year]
    if (!ht) continue
    const suffix = region === '__ALL__' ? ` (${reg})` : ''
    events.push(S(`de-win-${reg}`,  `Winterferien${suffix}`,   ht.winter[0],    ht.winter[1],    reg))
    events.push(S(`de-eas-${reg}`,  `Osterferien${suffix}`,    ht.easter[0],    ht.easter[1],    reg))
    if (ht.pentecost) events.push(S(`de-pfi-${reg}`, `Pfingstferien${suffix}`, ht.pentecost[0], ht.pentecost[1], reg))
    events.push(S(`de-sum-${reg}`,  `Sommerferien${suffix}`,   ht.summer[0],    ht.summer[1],    reg))
    events.push(S(`de-aut-${reg}`,  `Herbstferien${suffix}`,   ht.autumn[0],    ht.autumn[1],    reg))
    events.push(S(`de-xma-${reg}`,  `Weihnachtsferien${suffix}`,ht.xmas[0],    ht.xmas[1],      reg))
  }

  // ── E-commerce events ──
  const blackFriday = nthWeekday(year, 11, 5, 4)
  const cyberMon    = addDays(blackFriday, 3)
  // DE Mother's Day = 2nd Sunday in May (same algorithm as CZ)
  const motherDay   = nthWeekday(year, 5, 0, 2)
  const fatherDay   = addDays(easterSunday(year), 39) // Christi Himmelfahrt = Vatertag in DE
  let advent = new Date(year, 11, 3)
  while (advent.getDay() !== 0) advent.setDate(advent.getDate() - 1)

  events.push(E('de-val',  'Valentinstag',            `${Y}-02-13`, `${Y}-02-14`,  'Romantische Geschenke · Peak 13–14.02'))
  events.push(E('de-mom',  'Muttertag',               fd(addDays(motherDay,-3)), fd(motherDay), '2. Sonntag im Mai · Wichtiger Schenkttag'))
  events.push(E('de-vat',  'Vatertag / Himmelfahrt',  fd(fatherDay), fd(fatherDay), 'Christi Himmelfahrt = Vatertag · Männerausflüge, Geschenke'))
  events.push(E('de-bts',  'Back to School',          `${Y}-08-15`, `${Y}-09-15`,  'Schulanfang je Bundesland verschieden'))
  events.push(E('de-hw',   'Halloween',               `${Y}-10-27`, `${Y}-10-31`,  'Wächst in DE · Kostüme, Deko'))
  events.push(E('de-bf',   'Black Friday',            fd(addDays(blackFriday,-1)), fd(addDays(blackFriday,1)), 'Größtes Rabattereignis des Jahres'))
  events.push(E('de-cm',   'Cyber Monday',            fd(cyberMon), fd(cyberMon), 'Online-Deals nach Black Friday'))
  events.push(E('de-adv',  'Advent & Weihnachtsmarkt', fd(advent), `${Y}-12-22`,  'Weihnachtsmarkt-Saison · E-commerce Peak'))
  events.push(E('de-xve',  'Heiligabend',             `${Y}-12-24`, `${Y}-12-24`,  'Letzter Einkaufstag · starker Online-Traffic vormittags'))
  events.push(E('de-jan',  'Winterschlussverkauf',    `${Y}-01-02`, `${Y}-01-15`,  'Post-Weihnachts-Ausverkauf'))
  events.push(E('de-nik',  'Nikolaus',                `${Y}-12-04`, `${Y}-12-06`,  'Kleine Geschenke · Beginn der Weihnachtssaison'))

  return events.filter(ev => ev.startDate && ev.endDate && (ev.startDate.slice(0,4) === Y || ev.endDate.slice(0,4) === Y))
}

function getEvents(year: number, country: string, region: string): CZEvent[] {
  if (country === 'SK') return getSKEvents(year, region)
  if (country === 'PL') return getPLEvents(year, region)
  if (country === 'EN') return getENEvents(year, region)
  if (country === 'DE') return getDEEvents(year, region)
  return getCZEvents(year, region)
}

// ─────────────────────────────────────────────────────────────────────────────
// CSV PARSER (same logic as performance-predictor)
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
  if (li>0&&ld>0) return li>ld ? parseFloat(s.replace(/\./g,'').replace(',','.')) || 0 : parseFloat(s.replace(/,/g,'')) || 0
  if (li>0&&ld<0) { const a=s.slice(li+1); return a.length===3 ? parseFloat(s.replace(',','')) || 0 : parseFloat(s.replace(',','.')) || 0 }
  return parseFloat(s) || 0
}

function parseGAds(text: string): DayRow[] {
  const lines = text.replace(/^\uFEFF/,'').split(/\r?\n/)
  let hi = -1
  for (let i=0; i<Math.min(lines.length,20); i++) {
    const l=lines[i].toLowerCase()
    if ((l.includes('day')||l.includes('date'))&&l.includes('click')) { hi=i; break }
  }
  if (hi<0) throw new Error('Header not found — CSV must contain Day and Clicks columns.')
  const hds=csvLine(lines[hi]).map(h=>h.toLowerCase().trim())
  const ci=(must: string[], excl: string[]=[])=>{
    for (let i=0;i<hds.length;i++) { const h=hds[i]; if (must.every(p=>h.includes(p))&&!excl.some(e=>h.includes(e))) return i }
    return -1
  }
  const dayCol = ci(['day'])>=0 ? ci(['day']) : ci(['date'])
  const clCol  = ci(['clicks'],['compare','change','rate','through'])
  const imCol  = ci(['impr.'],['compare','change','share','top','abs'])>=0 ? ci(['impr.'],['compare','change','share','top','abs']) : ci(['impressions'],['compare','change','share','top'])
  const coCol  = ci(['cost'],['compare','change','conv','per','value','target'])
  const cvCol  = (()=>{ for(let i=0;i<hds.length;i++){const h=hds[i];if((h==='conv.'||h==='conversions')&&!h.includes('value')&&!h.includes('rate'))return i} return ci(['conv.'],['value','rate','cost','compare']) })()
  const valCol = ci(['conv. value'],['compare','change','cost per'])>=0 ? ci(['conv. value'],['compare','change','cost per']) : ci(['conversion value'],['compare','change','cost per'])

  const byDay: Record<string,DayRow> = {}
  for (let i=hi+1;i<lines.length;i++) {
    const ln=lines[i].trim(); if (!ln) continue
    const r=csvLine(ln)
    const f=(r[0]||'').toLowerCase()
    if (f.startsWith('total')||f.startsWith('report')||f.includes('google ads')||f==='') continue
    const ds=dayCol>=0?r[dayCol]:r[0]
    const sv=String(ds).replace(/^"|"$/g,'').trim()
    let dk=sv
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sv)) { const d=new Date(sv); if (isNaN(d.getTime())) continue; dk=d.toISOString().slice(0,10) }
    const g=(c:number)=>(c>=0&&r[c]!==undefined)?toN(r[c]):0
    if (!byDay[dk]) byDay[dk]={day:dk,clicks:0,impressions:0,cost:0,conversions:0,convValue:0}
    const row=byDay[dk]
    row.clicks+=g(clCol); row.impressions+=g(imCol); row.cost+=g(coCol); row.conversions+=g(cvCol); row.convValue+=g(valCol)
  }
  return Object.values(byDay).sort((a,b)=>a.day.localeCompare(b.day))
}

// ─────────────────────────────────────────────────────────────────────────────
// DAY DATA BUILDER
// ─────────────────────────────────────────────────────────────────────────────

function buildDayMap(year: number, csvData: DayRow[]|null, events: CZEvent[]): Record<string,DayData> {
  const map: Record<string,DayData> = {}

  // Init all days of year
  for (let m=1;m<=12;m++) {
    const dim=daysInMonth(year,m)
    for (let d=1;d<=dim;d++) {
      const day=`${year}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`
      map[day]={day,clicks:0,impressions:0,cost:0,conversions:0,convValue:0,roas:0,events:[],deviation:null}
    }
  }

  // Fill CSV data
  if (csvData) {
    for (const row of csvData) {
      if (!map[row.day]) continue
      map[row.day].clicks=row.clicks; map[row.day].impressions=row.impressions
      map[row.day].cost=row.cost; map[row.day].conversions=row.conversions
      map[row.day].convValue=row.convValue
      map[row.day].roas=row.cost>0?row.convValue/row.cost:0
    }
    // Compute baseline + deviations
    const vals=Object.values(map).filter(d=>d.cost>0).map(d=>d.roas)
    if (vals.length>0) {
      const sorted=[...vals].sort((a,b)=>a-b)
      const median=sorted[Math.floor(sorted.length/2)]
      for (const day of Object.values(map)) {
        if (day.cost>0) day.deviation=median>0?((day.roas-median)/median)*100:0
      }
    }
  }

  // Attach events
  for (const ev of events) {
    const days=datesInRange(ev.startDate, ev.endDate)
    for (const day of days) {
      if (map[day]) map[day].events.push(ev)
    }
  }

  return map
}

// ─────────────────────────────────────────────────────────────────────────────
// LIFT/DROP ANALYSIS
// ─────────────────────────────────────────────────────────────────────────────

function computeEventLifts(events: CZEvent[], dayMap: Record<string,DayData>, metric: MetricKey): EventLift[] {
  const allDays=Object.values(dayMap).filter(d=>d.cost>0||d.convValue>0)
  if (allDays.length===0) return events.map(ev=>({event:ev,avgValue:0,baseline:0,lift:0,days:0,hasData:false}))

  const getVal=(d:DayData)=> metric==='roas'?d.roas : metric==='convValue'?d.convValue : metric==='conversions'?d.conversions : d.clicks

  // Baseline = median of days not within any event window
  const eventDaySet=new Set<string>()
  for (const ev of events) { datesInRange(ev.startDate,ev.endDate).forEach(d=>eventDaySet.add(d)) }
  const baseDays=allDays.filter(d=>!eventDaySet.has(d.day)&&getVal(d)>0)
  const baseline=baseDays.length>0 ? baseDays.reduce((s,d)=>s+getVal(d),0)/baseDays.length : 0

  return events.map(ev=>{
    const evDays=datesInRange(ev.startDate,ev.endDate).map(d=>dayMap[d]).filter(d=>d&&getVal(d)>0)
    const hasData=evDays.length>0
    const avgValue=hasData ? evDays.reduce((s,d)=>s+getVal(d),0)/evDays.length : 0
    const lift=baseline>0&&hasData ? ((avgValue-baseline)/baseline)*100 : 0
    return {event:ev,avgValue,baseline,lift,days:evDays.length,hasData}
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// CHART.JS CDN LOADER
// ─────────────────────────────────────────────────────────────────────────────

const CHARTJS_CDN='https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.js'
let _cjsPromise: Promise<any>|null=null
function loadChartJs(): Promise<any> {
  if (typeof window==='undefined') return Promise.resolve(null)
  if ((window as any).Chart) return Promise.resolve((window as any).Chart)
  if (_cjsPromise) return _cjsPromise
  _cjsPromise=new Promise((resolve,reject)=>{
    const s=document.createElement('script'); s.src=CHARTJS_CDN
    s.onload=()=>resolve((window as any).Chart); s.onerror=()=>reject(new Error('Chart.js CDN load failed'))
    document.head.appendChild(s)
  })
  return _cjsPromise
}

// ─────────────────────────────────────────────────────────────────────────────
// HEATMAP CALENDAR COMPONENT
// ─────────────────────────────────────────────────────────────────────────────

const MONTH_NAMES=['Leden','Únor','Březen','Duben','Květen','Červen','Červenec','Srpen','Září','Říjen','Listopad','Prosinec']

function deviationColor(dev: number|null): string {
  if (dev===null) return '#1e293b'  // no data
  if (dev>50)  return '#059669'
  if (dev>20)  return '#10b981'
  if (dev>8)   return '#34d399'
  if (dev>2)   return '#6ee7b7'
  if (dev>-2)  return '#475569'
  if (dev>-8)  return '#f87171'
  if (dev>-20) return '#ef4444'
  if (dev>-50) return '#dc2626'
  return '#991b1b'
}

function eventTypeDot(type: EventType): string {
  if (type==='holiday')   return 'bg-red-500'
  if (type==='school')    return 'bg-blue-400'
  if (type==='ecommerce') return 'bg-amber-400'
  return 'bg-purple-400'
}

interface HeatmapProps { year: number; dayMap: Record<string,DayData>; metric: MetricKey; onDayHover: (day:DayData|null)=>void }

function HeatmapCalendar({ year, dayMap, metric, onDayHover }: HeatmapProps) {
  return (
    <div className="grid grid-cols-3 gap-4 xl:grid-cols-4">
      {Array.from({length:12},(_,mi)=>{
        const m=mi+1
        const dim=daysInMonth(year,m)
        const firstDay=new Date(year,mi,1).getDay()  // 0=Sun
        const offset=(firstDay+6)%7  // Mon=0
        const cells=[]
        for (let i=0;i<offset;i++) cells.push(null)
        for (let d=1;d<=dim;d++) cells.push(d)
        return (
          <div key={m} className="bg-slate-900 border border-slate-800 rounded-xl p-3">
            <div className="text-xs font-bold text-slate-400 mb-2">{MONTH_NAMES[mi]}</div>
            <div className="grid grid-cols-7 gap-px mb-1">
              {['Po','Út','St','Čt','Pá','So','Ne'].map(d=>(
                <div key={d} className="text-center text-[9px] text-slate-600 font-medium">{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-px">
              {cells.map((d,i)=>{
                if (!d) return <div key={`e${i}`} />
                const dk=`${year}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`
                const dd=dayMap[dk]
                const dev=dd?.deviation??null
                const hasEvents=dd?.events&&dd.events.length>0
                const bgColor=deviationColor(dev)
                return (
                  <div key={dk}
                    onMouseEnter={()=>onDayHover(dd??null)}
                    onMouseLeave={()=>onDayHover(null)}
                    className="relative aspect-square rounded-sm cursor-default flex items-center justify-center"
                    style={{backgroundColor:bgColor}}
                  >
                    <span className="text-[8px] font-medium" style={{color:dev!==null?'rgba(255,255,255,0.7)':'#475569'}}>{d}</span>
                    {hasEvents && (
                      <div className="absolute bottom-0 right-0 w-1 h-1 rounded-full" style={{backgroundColor:dd.events[0].color}} />
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// TIMELINE CHART
// ─────────────────────────────────────────────────────────────────────────────

interface TimelineProps { dayMap: Record<string,DayData>; events: CZEvent[]; metric: MetricKey; year: number }

function TimelineChart({ dayMap, events, metric, year }: TimelineProps) {
  const canvasRef=useRef<HTMLCanvasElement>(null)
  const chartRef=useRef<any>(null)

  useEffect(()=>{
    const allDays=Object.values(dayMap).filter(d=>d.day.startsWith(String(year))).sort((a,b)=>a.day.localeCompare(b.day))
    const daysWithData=allDays.filter(d=>d.cost>0||d.convValue>0)
    if (!daysWithData.length) return

    const getVal=(d:DayData)=>metric==='roas'?d.roas:metric==='convValue'?d.convValue:metric==='conversions'?d.conversions:d.clicks
    const METRIC_LABELS:Record<MetricKey,string>={convValue:'Conv. Value',roas:'ROAS',conversions:'Conversions',clicks:'Clicks'}
    const METRIC_COLORS:Record<MetricKey,string>={convValue:'#F472B6',roas:'#34D399',conversions:'#A78BFA',clicks:'#60A5FA'}

    loadChartJs().then(Chart=>{
      if (!Chart||!canvasRef.current) return
      if (chartRef.current) { chartRef.current.destroy(); chartRef.current=null }

      const labels=daysWithData.map(d=>d.day.slice(5))
      const data=daysWithData.map(d=>getVal(d))

      // Event band datasets (thin bars on secondary y-axis for each event type)
      const eventDatasets: any[]=[]
      const eventDaySet: Record<string,CZEvent>={}
      for (const ev of events) {
        for (const day of datesInRange(ev.startDate,ev.endDate)) eventDaySet[day]=ev
      }
      const eventData=daysWithData.map(d=>{ const ev=eventDaySet[d.day]; return ev?1:0 })
      const eventColors=daysWithData.map(d=>{ const ev=eventDaySet[d.day]; return ev?ev.bgColor:'transparent' })

      eventDatasets.push({
        type:'bar' as const,label:'Events',data:eventData,
        backgroundColor:eventColors,borderColor:'transparent',borderWidth:0,
        yAxisID:'yE',order:3,barPercentage:1,categoryPercentage:1,
      })

      chartRef.current=new Chart(canvasRef.current.getContext('2d'),{
        type:'line' as const,
        data:{labels,datasets:[
          ...eventDatasets,
          {type:'line' as const,label:METRIC_LABELS[metric],data,borderColor:METRIC_COLORS[metric],
           borderWidth:2,pointRadius:0,fill:false,tension:0.3,yAxisID:'yL',order:1},
        ]},
        options:{
          responsive:true,maintainAspectRatio:false,
          interaction:{mode:'index' as const,intersect:false},
          plugins:{
            legend:{display:false},
            tooltip:{
              backgroundColor:'#0f172a',borderColor:'#1e293b',borderWidth:1,
              titleColor:'#64748b',bodyColor:'#e2e8f0',padding:10,
              filter:(item:any)=>item.datasetIndex!==0,
              callbacks:{
                title:(items:any[])=>{
                  const day=daysWithData[items[0]?.dataIndex]
                  const ev=eventDaySet[day?.day]
                  return [day?.day,ev?`📅 ${ev.name}`:''].filter(Boolean)
                },
                label:(c:any)=>{
                  const v=c.raw
                  if (metric==='roas') return ` ROAS: ${v.toFixed(2)}x`
                  if (metric==='convValue'||metric==='clicks') return ` ${METRIC_LABELS[metric]}: ${Math.round(v).toLocaleString('en')}`
                  return ` ${METRIC_LABELS[metric]}: ${v.toFixed(1)}`
                },
              }
            }
          },
          scales:{
            x:{grid:{color:'#0d1420'},ticks:{color:'#475569',font:{size:9},maxTicksLimit:16},border:{display:false}},
            yL:{position:'left' as const,grid:{color:'#0d1420'},ticks:{color:'#475569',font:{size:10},callback:(v:number)=>v>=1000?`${(v/1000).toFixed(1)}k`:v},border:{display:false}},
            yE:{position:'right' as const,min:0,max:3,display:false},
          }
        }
      })
    })

    return ()=>{ if (chartRef.current) { chartRef.current.destroy(); chartRef.current=null } }
  },[dayMap,events,metric,year])

  return <canvas ref={canvasRef} />
}

// ─────────────────────────────────────────────────────────────────────────────
// EVENT LIFT TABLE
// ─────────────────────────────────────────────────────────────────────────────

interface LiftTableProps { lifts: EventLift[]; metric: MetricKey }

function EventLiftTable({ lifts, metric }: LiftTableProps) {
  const sorted=[...lifts].filter(l=>l.hasData).sort((a,b)=>Math.abs(b.lift)-Math.abs(a.lift))
  const noData=lifts.filter(l=>!l.hasData)

  const METRIC_LABELS:Record<MetricKey,string>={convValue:'Conv. Value',roas:'ROAS',conversions:'Conversions',clicks:'Clicks'}
  const fmtVal=(v:number)=>metric==='roas'?`${v.toFixed(2)}x`:metric==='convValue'||metric==='clicks'?Math.round(v).toLocaleString('en'):v.toFixed(1)

  const TYPE_LABELS:Record<EventType,string>={holiday:'Státní svátek',school:'Prázdniny',ecommerce:'E-commerce',custom:'Vlastní'}

  return (
    <div>
      {sorted.length===0 ? (
        <div className="text-center text-slate-500 py-8 text-sm">Upload Google Ads CSV to see event lift/drop analysis</div>
      ) : (
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-800">
              <th className="pb-2 text-left text-slate-500 font-bold uppercase tracking-wider">Event</th>
              <th className="pb-2 text-left text-slate-500 font-bold uppercase tracking-wider">Type</th>
              <th className="pb-2 text-right text-slate-500 font-bold uppercase tracking-wider">Days w/ data</th>
              <th className="pb-2 text-right text-slate-500 font-bold uppercase tracking-wider">Avg {METRIC_LABELS[metric]}</th>
              <th className="pb-2 text-right text-slate-500 font-bold uppercase tracking-wider">Baseline</th>
              <th className="pb-2 text-right text-slate-500 font-bold uppercase tracking-wider">Lift / Drop</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((l,i)=>{
              const up=l.lift>=0
              return (
                <tr key={l.event.id} className="border-b border-slate-800/50">
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full flex-shrink-0" style={{backgroundColor:l.event.color}} />
                      <span className="text-slate-200 font-medium">{l.event.name}</span>
                    </div>
                    <div className="text-slate-600 text-[10px] ml-4">{l.event.startDate} – {l.event.endDate}</div>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                      l.event.type==='holiday'   ? 'bg-red-950/40 text-red-400 border-red-900/40' :
                      l.event.type==='school'    ? 'bg-blue-950/40 text-blue-400 border-blue-900/40' :
                      l.event.type==='ecommerce' ? 'bg-amber-950/40 text-amber-400 border-amber-900/40' :
                                                   'bg-purple-950/40 text-purple-400 border-purple-900/40'
                    }`}>{TYPE_LABELS[l.event.type]}</span>
                  </td>
                  <td className="py-2.5 text-right font-mono text-slate-400">{l.days}d</td>
                  <td className="py-2.5 text-right font-mono text-slate-300">{fmtVal(l.avgValue)}</td>
                  <td className="py-2.5 text-right font-mono text-slate-500">{fmtVal(l.baseline)}</td>
                  <td className="py-2.5 text-right">
                    <span className={`font-mono font-bold text-sm ${up?'text-emerald-400':'text-red-400'}`}>
                      {up?'+':''}{l.lift.toFixed(1)}%
                    </span>
                    <div className="mt-0.5 h-1 rounded-full overflow-hidden bg-slate-800">
                      <div className={`h-full rounded-full ${up?'bg-emerald-500':'bg-red-500'}`}
                        style={{width:`${Math.min(Math.abs(l.lift),100)}%`,marginLeft:up?'50%':'calc(50% - '+Math.min(Math.abs(l.lift),100)/2+'%)',}} />
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {noData.length>0&&sorted.length>0&&(
        <p className="text-slate-600 text-[10px] mt-3">+ {noData.length} events outside uploaded data window</p>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// DROPZONE
// ─────────────────────────────────────────────────────────────────────────────

interface DropZoneProps { file: string; onFile:(name:string,text:string)=>void; label:string; hint:string }

function DropZone({ file, onFile, label, hint }: DropZoneProps) {
  const read=(f:File)=>{ const r=new FileReader(); r.onload=e=>onFile(f.name,e.target?.result as string); r.readAsText(f,'UTF-8') }
  return (
    <div>
      <label className="block text-slate-500 text-[10px] font-bold uppercase tracking-widest mb-2">{label}</label>
      <div
        onDragOver={e=>e.preventDefault()}
        onDrop={e=>{ e.preventDefault(); const f=e.dataTransfer.files[0]; if(f?.name.endsWith('.csv')) read(f) }}
        className={`relative rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-all ${file?'border-emerald-600 bg-emerald-950/20':'border-slate-700 hover:border-slate-500'}`}
      >
        <input type="file" accept=".csv" className="absolute inset-0 opacity-0 cursor-pointer"
          onChange={e=>{ const f=e.target.files?.[0]; if(f) read(f) }} />
        <div className="text-xl mb-1">{file?'✅':'📄'}</div>
        <div className={`text-xs font-semibold ${file?'text-emerald-400':'text-slate-500'}`}>
          {file ? (file.length>32?file.slice(0,29)+'…':file) : 'Drop CSV here'}
        </div>
        {!file&&<div className="text-[10px] text-slate-600 mt-1">{hint}</div>}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────────────────────

const YEARS=[2024,2025,2026,2027]

type CountryCode = 'CZ' | 'SK' | 'PL' | 'EN' | 'DE'

interface CountryConfig {
  code: CountryCode
  flag: string
  label: string
  regions: string[]
  accentColor: string
}

const COUNTRIES: CountryConfig[] = [
  { code:'CZ', flag:'🇨🇿', label:'Česko',    regions:['Praha','Střední Čechy','Ostatní'], accentColor:'#3B82F6' },
  { code:'SK', flag:'🇸🇰', label:'Slovensko', regions:['Celé Slovensko'],                  accentColor:'#10B981' },
  { code:'PL', flag:'🇵🇱', label:'Polska',    regions:['Mazowieckie / Podlaskie','Małopolskie / Śląskie','Pozostałe województwa'], accentColor:'#EF4444' },
  { code:'EN', flag:'🏴󠁧󠁢󠁥󠁮󠁧󠁿', label:'England',   regions:['England'],                                                         accentColor:'#8B5CF6' },
  { code:'DE', flag:'🇩🇪', label:'Deutschland', regions:['NRW','Bayern','Baden-Württemberg','Berlin','Hamburg','Hessen','Sachsen'], accentColor:'#F59E0B' },
]

const METRICS_LIST: {key:MetricKey;label:string;color:string}[]=[
  {key:'convValue',label:'Conv. Value',color:'#F472B6'},
  {key:'roas',     label:'ROAS',       color:'#34D399'},
  {key:'conversions',label:'Conversions',color:'#A78BFA'},
  {key:'clicks',   label:'Clicks',     color:'#60A5FA'},
]

export default function SeasonalityPlannerPage() {
  const [year,    setYear]    = useState(new Date().getFullYear() <= 2027 ? new Date().getFullYear() : 2026)
  const [country, setCountry] = useState<CountryCode>('CZ')
  const [region,  setRegion]  = useState('Praha')
  const [metric,  setMetric]  = useState<MetricKey>('convValue')
  const [csvRows, setCsvRows] = useState<DayRow[]|null>(null)
  const [csvFile, setCsvFile] = useState('')
  const [csvErr,  setCsvErr]  = useState('')
  const [hoverDay,setHoverDay]= useState<DayData|null>(null)

  const currentCountry = COUNTRIES.find(c=>c.code===country) ?? COUNTRIES[0]

  const handleCountry = (code: CountryCode) => {
    setCountry(code)
    const cfg = COUNTRIES.find(c=>c.code===code)
    if (cfg) setRegion(cfg.regions[0])  // reset to first specific region on country switch
  }

  const toggleAllRegions = () => {
    setRegion(prev => prev === '__ALL__' ? currentCountry.regions[0] : '__ALL__')
  }

  const events  = useMemo(()=>getEvents(year,country,region),[year,country,region])
  const dayMap  = useMemo(()=>buildDayMap(year,csvRows,events),[year,csvRows,events])
  const lifts   = useMemo(()=>computeEventLifts(events,dayMap,metric),[events,dayMap,metric])

  const csvCoverage = useMemo(()=>{
    if (!csvRows||!csvRows.length) return null
    const yearRows=csvRows.filter(r=>r.day.startsWith(String(year)))
    return { total: csvRows.length, inYear: yearRows.length, start: csvRows[0].day, end: csvRows[csvRows.length-1].day }
  },[csvRows,year])

  const handleCsv=(name:string,text:string)=>{
    setCsvErr('')
    try { const rows=parseGAds(text); setCsvRows(rows); setCsvFile(name) }
    catch(e) { setCsvErr((e as Error).message); setCsvRows(null) }
  }

  const METRIC_LABELS:Record<MetricKey,string>={convValue:'Conv. Value',roas:'ROAS',conversions:'Conversions',clicks:'Clicks'}
  const hasData=csvCoverage&&csvCoverage.inYear>0

  // Event type legend counts
  const evCount=(type:EventType)=>events.filter(e=>e.type===type).length

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      {/* Header */}
      <div className="sticky top-0 z-50 bg-slate-950/95 backdrop-blur border-b border-slate-800 px-6 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-600 to-orange-600 flex items-center justify-center text-sm">📅</div>
            <div>
              <div className="font-bold text-sm tracking-tight">Seasonality Planner</div>
              <div className="text-slate-500 text-[11px]">{currentCountry.flag} {currentCountry.label} · Holidays + school breaks + e-commerce · Google Ads overlay</div>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Country picker */}
            <div className="flex rounded-lg border border-slate-800 overflow-hidden">
              {COUNTRIES.map(c=>(
                <button key={c.code} onClick={()=>handleCountry(c.code)}
                  className={`px-3 py-1.5 text-xs font-bold transition-all flex items-center gap-1.5 ${country===c.code?'text-white':'text-slate-500 hover:text-slate-300'}`}
                  style={country===c.code?{backgroundColor:c.accentColor+'30',color:c.accentColor}:undefined}>
                  <span>{c.flag}</span>{c.label}
                </button>
              ))}
            </div>
            {/* Year picker */}
            <div className="flex rounded-lg border border-slate-800 overflow-hidden">
              {YEARS.map(y=>(
                <button key={y} onClick={()=>setYear(y)}
                  className={`px-3 py-1.5 text-xs font-bold transition-all ${year===y?'bg-amber-600 text-white':'text-slate-500 hover:text-slate-300'}`}>
                  {y}
                </button>
              ))}
            </div>
            {/* Region picker — only show if country has multiple regions */}
            {currentCountry.regions.length > 1 && (
            <div className="flex rounded-lg border border-slate-800 overflow-hidden">
              {/* All toggle */}
              <button onClick={toggleAllRegions}
                className={`px-3 py-1.5 text-xs font-bold transition-all border-r border-slate-800 ${region==='__ALL__'?'text-white bg-slate-700':'text-slate-600 hover:text-slate-400'}`}>
                All
              </button>
              {currentCountry.regions.map(r=>(
                <button key={r} onClick={()=>setRegion(r)}
                  className={`px-3 py-1.5 text-xs font-bold transition-all ${region===r?'text-white':'text-slate-500 hover:text-slate-300'}`}
                  style={region===r?{backgroundColor:currentCountry.accentColor+'30',color:currentCountry.accentColor}:undefined}>
                  {r}
                </button>
              ))}
            </div>
            )}
            {/* Metric picker */}
            <div className="flex rounded-lg border border-slate-800 overflow-hidden">
              {METRICS_LIST.map(m=>(
                <button key={m.key} onClick={()=>setMetric(m.key)}
                  className={`px-3 py-1.5 text-xs font-bold transition-all ${metric===m.key?'text-white':' text-slate-500 hover:text-slate-300'}`}
                  style={metric===m.key?{backgroundColor:m.color+'30',color:m.color}:undefined}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">

        {/* Upload + status row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div>
            <DropZone file={csvFile} onFile={handleCsv}
              label="Google Ads CSV (optional)"
              hint="Any date range · Day dimension required" />
            {csvErr&&<div className="mt-2 text-red-400 text-xs bg-red-950/30 border border-red-800/30 rounded-lg p-2">{csvErr}</div>}
          </div>
          <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Data Status</div>
            {csvCoverage ? (
              <div className="space-y-1 text-xs">
                <div className="flex justify-between"><span className="text-slate-500">CSV range</span><span className="font-mono text-slate-300">{csvCoverage.start} – {csvCoverage.end}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Total days in CSV</span><span className="font-mono text-slate-300">{csvCoverage.total}</span></div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Days matching {year}</span>
                  <span className={`font-mono font-bold ${csvCoverage.inYear>0?'text-emerald-400':'text-red-400'}`}>{csvCoverage.inYear}</span>
                </div>
                {csvCoverage.inYear===0&&<div className="mt-2 text-amber-400 bg-amber-950/30 border border-amber-800/30 rounded p-2">CSV data doesn't overlap with {year}. Heatmap will show events only.</div>}
              </div>
            ) : (
              <div className="text-slate-600 text-xs">No CSV uploaded — calendar shows CZ events only.<br />Upload to see performance heat overlay + lift/drop analysis.</div>
            )}
            <div className="mt-3 pt-3 border-t border-slate-800 grid grid-cols-4 gap-2">
              {([['holiday','Státní svátky','#EF4444'],['school','Prázdniny','#60A5FA'],['ecommerce','E-commerce','#F59E0B'],['custom','Vlastní','#A78BFA']] as const).map(([type,label,color])=>(
                <div key={type} className="flex items-center gap-1.5 text-[10px] text-slate-500">
                  <div className="w-2 h-2 rounded-full" style={{backgroundColor:color}} />
                  {label} ({evCount(type as EventType)})
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Hover day tooltip */}
        {hoverDay&&(
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-3 text-xs flex gap-6 flex-wrap">
            <div><span className="text-slate-500">Date </span><span className="font-mono text-slate-200">{hoverDay.day}</span></div>
            {hoverDay.cost>0&&<>
              <div><span className="text-slate-500">Conv. Value </span><span className="font-mono text-pink-400">{Math.round(hoverDay.convValue).toLocaleString('en')}</span></div>
              <div><span className="text-slate-500">ROAS </span><span className="font-mono text-emerald-400">{hoverDay.roas.toFixed(2)}x</span></div>
              <div><span className="text-slate-500">Conversions </span><span className="font-mono text-purple-400">{hoverDay.conversions.toFixed(1)}</span></div>
              <div><span className="text-slate-500">Cost </span><span className="font-mono text-amber-400">{Math.round(hoverDay.cost).toLocaleString('en')}</span></div>
              {hoverDay.deviation!==null&&<div><span className="text-slate-500">vs median </span><span className={`font-mono font-bold ${hoverDay.deviation>=0?'text-emerald-400':'text-red-400'}`}>{hoverDay.deviation>=0?'+':''}{hoverDay.deviation.toFixed(1)}%</span></div>}
            </>}
            {hoverDay.events.length>0&&(
              <div className="flex gap-2">{hoverDay.events.map(ev=>(
                <span key={ev.id} className="px-2 py-0.5 rounded text-[10px] font-bold border" style={{color:ev.color,borderColor:ev.color+'40',backgroundColor:ev.bgColor}}>
                  {ev.name}
                </span>
              ))}</div>
            )}
          </div>
        )}

        {/* Heatmap legend */}
        {hasData&&(
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] text-slate-600">ROAS vs median:</span>
            {[['#991b1b','< −50%'],['#ef4444','−20%'],['#f87171','−8%'],['#475569','neutral'],['#6ee7b7','+8%'],['#34d399','+20%'],['#059669','> +50%']].map(([c,l])=>(
              <div key={l} className="flex items-center gap-1 text-[10px] text-slate-500">
                <div className="w-3 h-3 rounded-sm" style={{backgroundColor:c}} />{l}
              </div>
            ))}
            <div className="flex items-center gap-1 text-[10px] text-slate-500 ml-2">
              <div className="w-3 h-3 rounded-sm bg-slate-800 border border-slate-700" />no data
            </div>
          </div>
        )}

        {/* Heatmap */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <div className="flex justify-between items-center mb-4">
            <div>
              <h2 className="font-bold text-base">{year} Calendar — CZ Events {hasData?`+ ${METRIC_LABELS[metric]} Heatmap`:''}</h2>
              <p className="text-slate-500 text-xs mt-0.5">
                Hover over day for details · Spring holidays: {region} · Dot = event overlay
              </p>
            </div>
          </div>
          <HeatmapCalendar year={year} dayMap={dayMap} metric={metric} onDayHover={setHoverDay} />
        </div>

        {/* Timeline chart */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h2 className="font-bold text-base">Timeline — {METRIC_LABELS[metric]} per Day + Event Overlays</h2>
              <p className="text-slate-500 text-xs mt-0.5">
                {hasData ? 'Colored bands = event windows · Hover for event details' : 'Upload CSV to see performance data · Event legend only'}
              </p>
            </div>
            <div className="flex gap-3 text-[10px] text-slate-600 flex-wrap">
              <span><span className="inline-block w-3 h-2 rounded-sm mr-1" style={{backgroundColor:'rgba(239,68,68,.15)'}} />Svátky</span>
              <span><span className="inline-block w-3 h-2 rounded-sm mr-1" style={{backgroundColor:'rgba(96,165,250,.12)'}} />Prázdniny</span>
              <span><span className="inline-block w-3 h-2 rounded-sm mr-1" style={{backgroundColor:'rgba(245,158,11,.15)'}} />E-commerce</span>
            </div>
          </div>
          {hasData ? (
            <div className="relative h-64"><TimelineChart dayMap={dayMap} events={events} metric={metric} year={year} /></div>
          ) : (
            <div className="h-32 flex items-center justify-center text-slate-600 text-sm border border-dashed border-slate-800 rounded-xl">
              Upload Google Ads CSV to see performance timeline
            </div>
          )}
        </div>

        {/* Event lift/drop table */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <div className="mb-4">
            <h2 className="font-bold text-base">📊 Event Lift / Drop Analysis — {METRIC_LABELS[metric]}</h2>
            <p className="text-slate-500 text-xs mt-0.5">
              Average {METRIC_LABELS[metric]} during each event vs. baseline (median of non-event days)
            </p>
          </div>
          <EventLiftTable lifts={lifts} metric={metric} />
        </div>

        {/* Event list */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <h2 className="font-bold text-base mb-4">📋 All Events — {year} · {region}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
            {events.sort((a,b)=>a.startDate.localeCompare(b.startDate)).map(ev=>(
              <div key={ev.id} className="flex items-start gap-2 p-2.5 rounded-lg" style={{backgroundColor:ev.bgColor}}>
                <div className="w-2 h-2 rounded-full mt-0.5 flex-shrink-0" style={{backgroundColor:ev.color}} />
                <div>
                  <div className="text-xs font-semibold text-slate-200">{ev.name}</div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    {ev.startDate===ev.endDate ? ev.startDate : `${ev.startDate} – ${ev.endDate}`}
                  </div>
                  <div className="text-[10px] text-slate-600 mt-0.5">{ev.description}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  )
}
