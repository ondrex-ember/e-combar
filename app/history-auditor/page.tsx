'use client';

/**
 * History Auditor — E-comBar
 * ----------------------------------------------------------------------------
 * Client-side analysis of Google Ads change history + daily performance.
 * No API calls, no server round-trip — everything is parsed and computed in the
 * browser from the uploaded files.
 *
 * INPUT FILES (auto-detected by header signature; drop all together):
 *   1. Change history (REQUIRED)       Date & time, User, Campaign, Ad group, Changes
 *   2. Campaign x Day performance (REQ) Campaign, Campaign state, Campaign type, Day,
 *                                       Conversions, Conv. value, Clicks, Impr., Cost,
 *                                       Search lost IS (rank), Search lost IS (budget),
 *                                       Search impr. share   (no filters, no Budget column)
 *   3. Campaigns table (REQUIRED)      Campaign, Campaign status, Budget, Bid strategy type,
 *                                       Target ROAS, Campaign type
 *   4. Conversion action x Day x Campaign (REQUIRED FOR DRIVERS)
 *                                       Campaign, Conversion action, Day, Conversions, Conv. value
 *
 * METHOD
 *   - Material changes per campaign are merged into clusters (gap <= 1 day).
 *   - Stable periods ("regimes") between clusters are measured on mature days only
 *     (change days and the newest N days are excluded), with day-bootstrap intervals.
 *   - Each cluster is judged by marginal ROAS (extra value / extra cost) versus the
 *     break-even 1 / target PNO, with confidence caps for short periods.
 *   - Findings are tiered: roll back / pause (now), scale (this week), hands off until
 *     a date (with stop-loss), reuse what worked, don't repeat, notes.
 *   - Drivers tab: PNO = CPC / (CVR x AOV); value = eligible impressions x IS x CTR x CVR x AOV,
 *     split with log-mean weights (accounting, not causality).
 *   - Patterns tab: binary-segmentation scan for shifts in clicks / click price / sales (per campaign and
 *     for the account total), each joined to the change history and to a control group; detectors for
 *     zero-sales runs, spend spikes and weekday rhythm; regime-based response curves (elasticity).
 *   - Segment mode (optional): campaigns are assigned to ST / GN / CW by name rules + campaign
 *     type; each segment has its own KPI (GN PNO/ROAS, CW PNO/ROAS/CPA + guardrails, ST impression
 *     share with a PNO guardrail). Setup is kept in localStorage and can be exported as JSON.
 *   - Journal & follow-up: a plan can be saved to a per-client journal (browser storage + downloadable JSON,
 *     nothing leaves the browser). The next export is compared with the latest older plan: was each item
 *     executed (change history), what did it do, what did waiting cost, what is new / carried over / revised;
 *     lessons (reuse / don't repeat) outlive the 90-day export window.
 *   - Target: PNO <= 30 % (ROAS >= 3.33, target ROAS 333 %) by default; PNO and ROAS
 *     are always shown together.
 * ----------------------------------------------------------------------------
 */

import { useMemo, useRef, useState, useCallback, useEffect, type CSSProperties, type ReactNode } from 'react';

// ============================================================================
// ENGINE · PART A — generic helpers, file decoding, CSV/TSV parsing, sniffing
// ============================================================================

const DEFAULT_TARGET_PNO = 0.3; // PNO (cost / conv. value) ≤ 30 %  ⇔  ROAS ≥ 3.33
const DEFAULT_LAG_DAYS = 3; // last N days are "immature" (conversion lag, IS reporting lag)
const DEFAULT_WINDOW_DAYS = 28;
const BOOT_N = 1500;
const P_ACT = 0.005; // a roll-back / stop-loss needs the latest period to be this unusual versus the campaign's own history
const MIN_EXPECTED_ORDERS = 6; // below this many orders-at-target a PNO read is noise-dominated

// ---------- small numeric helpers -------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function percentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return NaN;
  const idx = (p / 100) * (sortedAsc.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo];
  const f = idx - lo;
  const a = sortedAsc[lo];
  const b = sortedAsc[hi];
  if (!Number.isFinite(a) || !Number.isFinite(b)) return f < 0.5 ? a : b;
  return a + (b - a) * f;
}

function sumOf(a: number[]): number {
  let s = 0;
  for (const v of a) s += v;
  return s;
}

function avgOf(a: number[]): number | null {
  return a.length ? sumOf(a) / a.length : null;
}

// ---------- ISO day helpers (UTC, string based) --------------------------------

function dayToMs(day: string): number {
  return Date.parse(day + 'T00:00:00Z');
}
function addDays(day: string, n: number): string {
  return new Date(dayToMs(day) + n * 86400000).toISOString().slice(0, 10);
}
function daysBetween(a: string, b: string): number {
  return Math.round((dayToMs(b) - dayToMs(a)) / 86400000);
}
function pad2(n: number): string {
  return n < 10 ? '0' + n : String(n);
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
};

/** Day cell → YYYY-MM-DD. Accepts ISO, "Oct 15, 2026", "15. 10. 2026". */
function parseDay(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  let m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(s);
  if (m) {
    const mo = MONTHS[m[1].slice(0, 3).toLowerCase()];
    if (mo) return `${m[3]}-${pad2(mo)}-${pad2(parseInt(m[2], 10))}`;
  }
  m = /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/.exec(s);
  if (m) return `${m[3]}-${pad2(parseInt(m[2], 10))}-${pad2(parseInt(m[1], 10))}`;
  return null;
}

// ---------- number parsing (EN + CZ/SK/PL, currency glued to the number) -------

/** "2,814.67" · "1 234,56" · "CZK 660.00" · "6.66%" (→0.0666) · "> 90%" (→0.9) · " --" (→null) */
function parseNum(raw: string | undefined | null): number | null {
  if (raw === undefined || raw === null) return null;
  let s = raw.trim();
  if (s === '' || s === '--' || s === '-' || s === 'N/A') return null;
  const isPercent = s.includes('%');
  s = s.replace(/%/g, '').trim();
  s = s.replace(/^[<>]=?\s*/, '');
  const negative = s.startsWith('-');
  if (negative) s = s.slice(1).trim();
  s = s.replace(/^[^\d\s.,]+\s?/u, '').replace(/\s?[^\d\s.,]+$/u, '').trim();
  s = s.replace(/[\s ]/g, '');
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasComma) {
    if (/,\d{1,2}$/.test(s)) s = s.replace(',', '.');
    else s = s.replace(/,/g, '');
  }
  const n = parseFloat(s);
  if (Number.isNaN(n)) return null;
  const signed = negative ? -n : n;
  return isPercent ? signed / 100 : signed;
}

// ---------- file decoding -------------------------------------------------------

/** Google Ads exports come as UTF-8 CSV or UTF-16LE TSV ("Excel .csv"). */
function decodeBuffer(buf: ArrayBuffer): string {
  const u8 = new Uint8Array(buf);
  if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8.subarray(2));
  if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8.subarray(2));
  if (u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) return new TextDecoder('utf-8').decode(u8.subarray(3));
  const n = Math.min(u8.length, 400);
  let zeros = 0;
  for (let i = 1; i < n; i += 2) if (u8[i] === 0) zeros++;
  if (n > 20 && zeros > (n / 2) * 0.6) return new TextDecoder('utf-16le').decode(u8);
  return new TextDecoder('utf-8').decode(u8);
}

// ---------- delimited text parser (quotes, embedded newlines) ---------------------

function parseDelimited(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQ = false;
      } else cur += c;
    } else if (c === '"' && cur === '') {
      inQ = true;
    } else if (c === delim) {
      row.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur);
      cur = '';
      rows.push(row);
      row = [];
    } else cur += c;
  }
  if (cur !== '' || row.length > 0) {
    row.push(cur);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// ---------- header synonyms (EN + CZ, exact match after normalisation) -------------

type ColKey =
  | 'campaign' | 'state' | 'type' | 'day' | 'conv' | 'value' | 'clicks' | 'impr' | 'cost'
  | 'lostRank' | 'lostBudget' | 'searchIS' | 'convAction' | 'budget' | 'bidType' | 'troas'
  | 'dt' | 'user' | 'adGroup' | 'changes';

const SYN: Record<ColKey, string[]> = {
  campaign: ['campaign', 'kampaň', 'kampan'],
  state: ['campaign state', 'campaign status', 'stav kampaně', 'stav kampane', 'status'],
  type: ['campaign type', 'typ kampaně', 'typ kampane'],
  day: ['day', 'date', 'den', 'datum'],
  conv: ['conversions', 'konverze'],
  value: ['conv. value', 'conversion value', 'hodnota konv.', 'hodnota konverzí', 'hodnota konverzi'],
  clicks: ['clicks', 'kliknutí', 'kliknuti'],
  impr: ['impr.', 'impressions', 'zobr.', 'zobrazení', 'zobrazeni'],
  cost: ['cost', 'náklady', 'naklady', 'cena'],
  lostRank: ['search lost is (rank)', 'search lost impr. share (rank)', 'ztr. podíl zobr. ve vyhl. (pořadí)', 'ztracený podíl zobrazení ve vyhledávání (pořadí)'],
  lostBudget: ['search lost is (budget)', 'search lost impr. share (budget)', 'ztr. podíl zobr. ve vyhl. (rozpočet)', 'ztracený podíl zobrazení ve vyhledávání (rozpočet)'],
  searchIS: ['search impr. share', 'search impression share', 'podíl zobr. ve vyhledávání', 'podíl zobr. ve vyhl.'],
  convAction: ['conversion action', 'konverzní akce', 'konverzni akce'],
  budget: ['budget', 'rozpočet', 'rozpocet'],
  bidType: ['bid strategy type', 'typ nabídkové strategie', 'typ strategie nabídek'],
  troas: ['target roas', 'cílové roas', 'cílová návratnost výdajů na reklamu (roas)'],
  dt: ['date & time', 'datum a čas'],
  user: ['user', 'uživatel'],
  adGroup: ['ad group', 'reklamní skupina'],
  changes: ['changes', 'změny']
};

function normHeader(h: string): string {
  return h.replace(/\s+/g, ' ').trim().toLowerCase();
}

function buildColIndex(headers: string[]): Partial<Record<ColKey, number>> {
  const hs = headers.map(normHeader);
  const out: Partial<Record<ColKey, number>> = {};
  (Object.keys(SYN) as ColKey[]).forEach((k) => {
    for (const syn of SYN[k]) {
      const i = hs.indexOf(syn);
      if (i !== -1) {
        out[k] = i;
        break;
      }
    }
  });
  return out;
}

type FileKind = 'ledger' | 'perf' | 'convAction' | 'campaigns';

interface SniffedTable {
  kind: FileKind;
  headers: string[];
  rows: string[][]; // data rows (below header)
  col: Partial<Record<ColKey, number>>;
}

/** Tries the usual delimiters and the first 12 lines for a header row; classifies the file. */
function sniffTable(text: string): SniffedTable | null {
  for (const delim of [',', '\t', ';']) {
    const all = parseDelimited(text, delim);
    for (let i = 0; i < Math.min(all.length, 12); i++) {
      const col = buildColIndex(all[i]);
      let kind: FileKind | null = null;
      if (col.dt !== undefined && col.changes !== undefined) kind = 'ledger';
      else if (col.campaign !== undefined && col.day !== undefined && col.convAction !== undefined) kind = 'convAction';
      else if (col.campaign !== undefined && col.day !== undefined && col.cost !== undefined) kind = 'perf';
      else if (col.campaign !== undefined && col.budget !== undefined && col.day === undefined) kind = 'campaigns';
      if (kind) return { kind, headers: all[i], rows: all.slice(i + 1), col };
    }
  }
  return null;
}

// ============================================================================
// DOMAIN TYPES
// ============================================================================

interface PerfRow {
  campaign: string;
  state: string | null;
  type: string | null;
  date: string;
  conv: number;
  value: number;
  clicks: number;
  impr: number;
  cost: number;
  lostRank: number | null;
  lostBudget: number | null;
  searchIS: number | null;
}

interface ConvActionRow {
  campaign: string;
  date: string;
  action: string;
  conv: number;
  value: number;
  isPurchase: boolean;
}

interface CampaignInfo {
  campaign: string;
  state: string | null;
  type: string | null;
  budget: number | null;
  bidType: string | null;
  troas: number | null; // fraction (3.05 = 305 %)
}

interface LedgerEntry {
  ts: number;
  day: string;
  user: string;
  campaign: string;
  adGroup: string;
  text: string;
}

interface ParseNote {
  level: 'error' | 'warn' | 'info';
  message: string;
}

interface Parsed<T> {
  rows: T[];
  notes: ParseNote[];
  skipped: number;
  minDay: string | null;
  maxDay: string | null;
}

const PURCHASE_RE = /purchase|nákup|nakup|transaction|transakce|order|objedn/i;

function isTotalRow(cells: string[]): boolean {
  const first = (cells[0] ?? '').trim();
  return /^total\b|^celkem\b/i.test(first);
}

function cell(cells: string[], idx: number | undefined): string {
  return idx === undefined ? '' : (cells[idx] ?? '');
}

function parsePerf(t: SniffedTable): Parsed<PerfRow> {
  const notes: ParseNote[] = [];
  const c = t.col;
  const optional: [ColKey, string][] = [
    ['conv', 'Conversions'], ['value', 'Conv. value'], ['clicks', 'Clicks'], ['impr', 'Impr.'],
    ['lostRank', 'Search lost IS (rank)'], ['lostBudget', 'Search lost IS (budget)'], ['searchIS', 'Search impr. share']
  ];
  optional.forEach(([k, label]) => {
    if (c[k] === undefined) notes.push({ level: k === 'conv' || k === 'value' ? 'error' : 'warn', message: `Column missing: ${label}` });
  });
  const map = new Map<string, PerfRow & { _impr: number; _n: number }>();
  let skipped = 0;
  let minDay: string | null = null;
  let maxDay: string | null = null;
  for (const r of t.rows) {
    if (isTotalRow(r)) continue;
    const campaign = cell(r, c.campaign).trim();
    const date = parseDay(cell(r, c.day));
    const cost = parseNum(cell(r, c.cost));
    if (!campaign || !date || cost === null) {
      skipped++;
      continue;
    }
    const row = {
      campaign,
      state: c.state !== undefined ? cell(r, c.state).trim() || null : null,
      type: c.type !== undefined ? cell(r, c.type).trim() || null : null,
      date,
      conv: parseNum(cell(r, c.conv)) ?? 0,
      value: parseNum(cell(r, c.value)) ?? 0,
      clicks: parseNum(cell(r, c.clicks)) ?? 0,
      impr: parseNum(cell(r, c.impr)) ?? 0,
      cost,
      lostRank: c.lostRank !== undefined ? parseNum(cell(r, c.lostRank)) : null,
      lostBudget: c.lostBudget !== undefined ? parseNum(cell(r, c.lostBudget)) : null,
      searchIS: c.searchIS !== undefined ? parseNum(cell(r, c.searchIS)) : null
    };
    const key = campaign + '|' + date;
    const ex = map.get(key);
    if (!ex) map.set(key, { ...row, _impr: row.impr, _n: 1 });
    else {
      ex.conv += row.conv; ex.value += row.value; ex.clicks += row.clicks; ex.cost += row.cost;
      const w = ex._impr + row.impr;
      const mix = (a: number | null, b: number | null): number | null =>
        a === null ? b : b === null ? a : w > 0 ? (a * ex._impr + b * row.impr) / w : (a + b) / 2;
      ex.lostRank = mix(ex.lostRank, row.lostRank);
      ex.lostBudget = mix(ex.lostBudget, row.lostBudget);
      ex.searchIS = mix(ex.searchIS, row.searchIS);
      ex.impr += row.impr; ex._impr = w; ex._n++;
    }
    if (!minDay || date < minDay) minDay = date;
    if (!maxDay || date > maxDay) maxDay = date;
  }
  const rows: PerfRow[] = Array.from(map.values()).map(({ _impr, _n, ...rest }) => rest);
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.campaign < b.campaign ? -1 : 1));
  return { rows, notes, skipped, minDay, maxDay };
}

function parseConvActions(t: SniffedTable): Parsed<ConvActionRow> {
  const c = t.col;
  const notes: ParseNote[] = [];
  if (c.conv === undefined) notes.push({ level: 'error', message: 'Column missing: Conversions' });
  const rows: ConvActionRow[] = [];
  let skipped = 0;
  let minDay: string | null = null;
  let maxDay: string | null = null;
  for (const r of t.rows) {
    if (isTotalRow(r)) continue;
    const campaign = cell(r, c.campaign).trim();
    const date = parseDay(cell(r, c.day));
    const action = cell(r, c.convAction).trim();
    if (!campaign || !date || !action) {
      skipped++;
      continue;
    }
    rows.push({
      campaign, date, action,
      conv: parseNum(cell(r, c.conv)) ?? 0,
      value: parseNum(cell(r, c.value)) ?? 0,
      isPurchase: PURCHASE_RE.test(action)
    });
    if (!minDay || date < minDay) minDay = date;
    if (!maxDay || date > maxDay) maxDay = date;
  }
  return { rows, notes, skipped, minDay, maxDay };
}

function parseCampaigns(t: SniffedTable): Parsed<CampaignInfo> {
  const c = t.col;
  const notes: ParseNote[] = [];
  if (c.bidType === undefined) notes.push({ level: 'info', message: 'Optional column not found: Bid strategy type' });
  if (c.troas === undefined) notes.push({ level: 'info', message: 'Optional column not found: Target ROAS' });
  const map = new Map<string, CampaignInfo>();
  let skipped = 0;
  for (const r of t.rows) {
    if (isTotalRow(r)) continue;
    const campaign = cell(r, c.campaign).trim();
    if (!campaign) {
      skipped++;
      continue;
    }
    map.set(campaign, {
      campaign,
      state: c.state !== undefined ? cell(r, c.state).trim() || null : null,
      type: c.type !== undefined ? cell(r, c.type).trim() || null : null,
      budget: parseNum(cell(r, c.budget)),
      bidType: c.bidType !== undefined ? cell(r, c.bidType).trim() || null : null,
      troas: c.troas !== undefined ? parseNum(cell(r, c.troas)) : null
    });
  }
  return { rows: Array.from(map.values()), notes, skipped, minDay: null, maxDay: null };
}

/** "Oct 15, 2026, 8:35:39 PM" · "2026-10-15 20:35:39" · "15. 10. 2026 20:35:39" */
function parseLedgerTs(raw: string): { ts: number; day: string } | null {
  const s = raw.trim();
  let y = 0, mo = 0, d = 0, h = 0, mi = 0, se = 0;
  let m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i.exec(s);
  if (m) {
    mo = MONTHS[m[1].slice(0, 3).toLowerCase()] ?? 0;
    d = parseInt(m[2], 10); y = parseInt(m[3], 10); h = parseInt(m[4], 10); mi = parseInt(m[5], 10); se = m[6] ? parseInt(m[6], 10) : 0;
    const ap = m[7]?.toUpperCase();
    if (ap === 'PM' && h < 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
  } else if ((m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s))) {
    y = +m[1]; mo = +m[2]; d = +m[3]; h = +m[4]; mi = +m[5]; se = m[6] ? +m[6] : 0;
  } else if ((m = /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s))) {
    d = +m[1]; mo = +m[2]; y = +m[3]; h = +m[4]; mi = +m[5]; se = m[6] ? +m[6] : 0;
  } else return null;
  if (!mo) return null;
  return { ts: Date.UTC(y, mo - 1, d, h, mi, se), day: `${y}-${pad2(mo)}-${pad2(d)}` };
}

function parseLedger(t: SniffedTable): Parsed<LedgerEntry> {
  const c = t.col;
  const notes: ParseNote[] = [];
  const rows: LedgerEntry[] = [];
  let skipped = 0;
  let minDay: string | null = null;
  let maxDay: string | null = null;
  for (const r of t.rows) {
    if (isTotalRow(r)) continue;
    const ts = parseLedgerTs(cell(r, c.dt));
    const text = cell(r, c.changes);
    if (!ts || !text.trim()) {
      skipped++;
      continue;
    }
    rows.push({
      ts: ts.ts, day: ts.day,
      user: cell(r, c.user).trim(),
      campaign: cell(r, c.campaign).trim(),
      adGroup: cell(r, c.adGroup).trim(),
      text
    });
    if (!minDay || ts.day < minDay) minDay = ts.day;
    if (!maxDay || ts.day > maxDay) maxDay = ts.day;
  }
  rows.sort((a, b) => a.ts - b.ts);
  const textual = rows.filter((r) => /changed|created|added|removed|enabled|paused|turned/i.test(r.text)).length;
  if (rows.length > 0 && textual / rows.length < 0.5) {
    notes.push({ level: 'warn', message: 'Change texts do not look English — switch the Google Ads interface language to English and re-export the Change history (the parser reads English wording).' });
  }
  return { rows, notes, skipped, minDay, maxDay };
}
// ============================================================================
// ENGINE · PART B — change-history ledger: events, day-level changes, clusters
// ============================================================================

type EventKind =
  | 'budget' | 'troas' | 'bidstrat' | 'aimax' | 'kwbulk' | 'kwbid' | 'negatives'
  | 'adgroupTroas' | 'assets' | 'status' | 'goals' | 'geo';
type LeverKind = 'budget' | 'troas' | 'bidstrat' | 'aimax';
type LeverVal = number | string | boolean | null;

interface LedgerEvent {
  ts: number;
  day: string;
  campaign: string;
  kind: EventKind;
  from: LeverVal;
  to: LeverVal;
  count: number;
  action: string;
  user: string;
}

function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

function fmtRoasPct(v: LeverVal): string {
  return typeof v === 'number' ? Math.round(v * 100) + '%' : 'none';
}

/** Renames in the ledger ("Campaign name changed from A to B") → map old name → current name. */
function buildAliasMap(entries: LedgerEntry[], known: Set<string>): Map<string, string> {
  const alias = new Map<string, string>();
  for (const e of entries) {
    const re = /Campaign name changed from "([^"]*)" to "([^"]*)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(e.text))) {
      if (!known.has(m[1])) alias.set(m[1], m[2]);
    }
  }
  return alias;
}

function resolveName(name: string, alias: Map<string, string>): string {
  let cur = name;
  for (let i = 0; i < 10; i++) {
    const nx = alias.get(cur);
    if (!nx || nx === cur) break;
    cur = nx;
  }
  return cur;
}

function toNum(s: string): number | null {
  return parseNum(s);
}

/** One ledger row → atomic events (one per recognised line). */
function extractEvents(entries: LedgerEntry[], known: Set<string>): LedgerEvent[] {
  const alias = buildAliasMap(entries, known);
  const out: LedgerEvent[] = [];
  for (const e of entries) {
    const baseCamp = e.campaign ? resolveName(e.campaign, alias) : '';
    const rawLines = e.text.split('\n');
    const push = (campaign: string, kind: EventKind, from: LeverVal, to: LeverVal, count = 1, action = '') => {
      if (!campaign) return;
      out.push({ ts: e.ts, day: e.day, campaign, kind, from, to, count, action, user: e.user });
    };
    // Google Ads writes a header line ("Campaign changed", "7 ad group target ROAS updated") followed by
    // indented detail lines. The header tells us whether a detail applies to the campaign or to a sub-entity.
    let header = '';
    for (const raw of rawLines) {
      const L = raw.trim();
      if (!L) continue;
      if (!/^\s/.test(raw)) header = L;
      const campLevel = !e.adGroup && !/ad group|asset|responsive search ad|keyword/i.test(header);
      const campStatusHeader = /^\d*\s*campaigns?\b/i.test(header) || /^campaign changed$/i.test(header);
      let m: RegExpExecArray | null;
      // ---- budget (campaign name may only appear as a prefix of the line) ----
      if ((m = /^(.*?)budget amount changed from\s+[^\d\s]*\s*([\d.,]+)\s+to\s+[^\d\s]*\s*([\d.,]+)/i.exec(L))) {
        let camp = baseCamp;
        if (!camp) {
          const prefix = resolveName(m[1].replace(/:\s*$/, '').trim(), alias);
          if (known.has(prefix)) camp = prefix;
        }
        push(camp, 'budget', toNum(m[2]), toNum(m[3]));
      } else if (campLevel && (m = /target roas changed from\s*([\d.,]+)\s*%\s*to\s*([\d.,]+)\s*%/i.exec(L))) {
        push(baseCamp, 'troas', toNum(m[1] + '%'), toNum(m[2] + '%'));
      } else if (campLevel && (m = /target roas is\s*([\d.,]+)\s*%/i.exec(L))) {
        push(baseCamp, 'troas', null, toNum(m[1] + '%'));
      } else if (campLevel && (m = /target roas was\s*([\d.,]+)\s*%/i.exec(L))) {
        push(baseCamp, 'troas', toNum(m[1] + '%'), null);
      } else if ((m = /bid strategy type changed from\s*"([^"]*)"\s*to\s*"([^"]*)"/i.exec(L))) {
        push(baseCamp, 'bidstrat', m[1], m[2]);
      } else if ((m = /AI Max (?:changed from turned (on|off) to turned (on|off)|is turned (on|off))/i.exec(L))) {
        const to = (m[2] ?? m[3]).toLowerCase() === 'on';
        const from = m[1] ? m[1].toLowerCase() === 'on' : null;
        push(baseCamp, 'aimax', from, to);
      } else if ((m = /^(\d[\d,]*)\s+ad group target roas\s+(updated|increased|decreased)/i.exec(L))) {
        push(baseCamp, 'adgroupTroas', null, null, parseInt(m[1].replace(/,/g, ''), 10), m[2].toLowerCase());
      } else if ((m = /^(\d[\d,]*)\s+(?:(?:exact|phrase|broad)\s+match\s+)?keywords?\s+max cpc\s+(increased|decreased)/i.exec(L))) {
        push(baseCamp, 'kwbid', null, null, parseInt(m[1].replace(/,/g, ''), 10), m[2].toLowerCase());
      } else if ((m = /^(\d[\d,]*)\s+ad group max cpc\s+(increased|decreased)/i.exec(L))) {
        push(baseCamp, 'kwbid', null, null, parseInt(m[1].replace(/,/g, ''), 10), m[2].toLowerCase());
      } else if ((m = /^(\d[\d,]*)\s+negative\s+(?:(?:exact|phrase|broad)\s+match\s+)?keywords?\s+(added|removed)/i.exec(L))) {
        push(baseCamp, 'negatives', null, null, parseInt(m[1].replace(/,/g, ''), 10), m[2].toLowerCase());
      } else if (/negative keyword list\s+"[^"]*"\s+applied/i.test(L)) {
        push(baseCamp, 'negatives', null, null, 500, 'list applied');
      } else if ((m = /^(\d[\d,]*)\s+(?:(?:exact|phrase|broad)\s+match\s+)?keywords?\s+(enabled|added|removed|paused)\b/i.exec(L))) {
        push(baseCamp, 'kwbulk', null, null, parseInt(m[1].replace(/,/g, ''), 10), m[2].toLowerCase());
      } else if ((m = /^(\d[\d,]*)\s+assets?\s+in asset group\s+"[^"]*"\s+created/i.exec(L))) {
        push(baseCamp, 'assets', null, null, parseInt(m[1].replace(/,/g, ''), 10), 'created');
      } else if (campStatusHeader && !e.adGroup && (m = /^Status changed from\s+(enabled|paused|active)\s+to\s+(enabled|paused|active)\s*$/i.exec(L))) {
        const norm = (s: string) => (s.toLowerCase() === 'paused' ? 'paused' : 'enabled');
        push(baseCamp, 'status', norm(m[1]), norm(m[2]));
      } else if (/standard goals changed|conversion goals? (changed|added|removed)/i.test(L)) {
        push(baseCamp, 'goals', null, null, 1, 'goals');
      } else if (/(proximity|location) targets? (added|removed|changed)/i.test(L)) {
        push(baseCamp, 'geo', null, null, 1, 'geo');
      }
    }
  }
  return out;
}

// ---------- day-level changes ---------------------------------------------------

interface LeverChange {
  from: LeverVal;
  to: LeverVal;
}

interface DayChange {
  campaign: string;
  day: string;
  minor: string[]; // changes below the materiality threshold (shown for context only)
  summaries: string[];
  kinds: EventKind[];
  levers: Partial<Record<LeverKind, LeverChange>>;
  material: boolean;
  users: string[];
  flaps: { kind: LeverKind; path: LeverVal[] }[];
}

function sameLever(a: LeverVal, b: LeverVal): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9 || Math.abs(a / (b || 1) - 1) < 0.0001;
  return a === b;
}

/** Aggregate events per campaign+day+kind, decide materiality, build plain-language summaries. */
function buildDayChanges(events: LedgerEvent[]): DayChange[] {
  const groups = new Map<string, LedgerEvent[]>();
  for (const ev of events) {
    const key = ev.campaign + '||' + ev.day;
    const arr = groups.get(key);
    if (arr) arr.push(ev);
    else groups.set(key, [ev]);
  }
  const out: DayChange[] = [];
  groups.forEach((evs, key) => {
    const [campaign, day] = key.split('||');
    evs.sort((a, b) => a.ts - b.ts);
    const byKind = new Map<EventKind, LedgerEvent[]>();
    for (const ev of evs) {
      const a = byKind.get(ev.kind);
      if (a) a.push(ev);
      else byKind.set(ev.kind, [ev]);
    }
    const dc: DayChange = { campaign, day, minor: [], summaries: [], kinds: [], levers: {}, material: false, users: Array.from(new Set(evs.map((e) => e.user))), flaps: [] };
    const mark = (kind: EventKind, summary: string) => {
      dc.material = true;
      dc.kinds.push(kind);
      dc.summaries.push(summary);
    };
    byKind.forEach((list, kind) => {
      const first = list[0];
      const last = list[list.length - 1];
      const total = sumOf(list.map((x) => x.count));
      switch (kind) {
        case 'budget': {
          const from = first.from as number | null;
          const to = last.to as number | null;
          if (list.length >= 3) dc.flaps.push({ kind: 'budget', path: [first.from, ...list.map((x) => x.to)] });
          if (from !== null && to !== null && from > 0 && Math.abs(to / from - 1) >= 0.15) {
            dc.levers.budget = { from, to };
            mark('budget', `Budget ${fmtInt(from)} → ${fmtInt(to)}${list.length >= 3 ? ` (changed ${list.length}× that day)` : ''}`);
          }
          break;
        }
        case 'troas': {
          if (list.length >= 3) dc.flaps.push({ kind: 'troas', path: [first.from, ...list.map((x) => x.to)] });
          if (!sameLever(first.from, last.to)) {
            dc.levers.troas = { from: first.from, to: last.to };
            mark('troas', `Target ROAS ${fmtRoasPct(first.from)} → ${last.to === null ? 'removed' : fmtRoasPct(last.to)}`);
          }
          break;
        }
        case 'bidstrat':
          if (first.from !== last.to) {
            dc.levers.bidstrat = { from: first.from, to: last.to };
            mark('bidstrat', `Bidding: ${first.from} → ${last.to}`);
          }
          break;
        case 'aimax':
          if (first.from !== last.to) {
            dc.levers.aimax = { from: first.from, to: last.to };
            mark('aimax', `AI Max turned ${last.to ? 'ON' : 'OFF'}`);
          }
          break;
        case 'kwbulk':
          if (total >= 100) mark('kwbulk', `${fmtInt(total)} keywords ${first.action} in bulk`);
          else dc.minor.push(`${fmtInt(total)} keywords ${first.action}`);
          break;
        case 'kwbid':
          if (total >= 10) mark('kwbid', `${fmtInt(total)} keyword/ad-group bids ${first.action}`);
          else dc.minor.push(`${fmtInt(total)} keyword/ad-group bids ${first.action}`);
          break;
        case 'negatives':
          if (list.some((x) => x.action === 'list applied')) mark('negatives', 'Negative keyword list applied');
          else if (total >= 50) mark('negatives', `${fmtInt(total)} negative keywords ${first.action}`);
          else dc.minor.push(`${fmtInt(total)} negative keywords ${first.action}`);
          break;
        case 'adgroupTroas':
          if (total >= 3) mark('adgroupTroas', `Ad-group target ROAS changed (${fmtInt(total)} ad groups)`);
          else dc.minor.push(`Ad-group target ROAS changed (${fmtInt(total)})`);
          break;
        case 'assets': {
          const mx = Math.max(...list.map((x) => x.count));
          if (mx >= 10) mark('assets', `${fmtInt(mx)} new assets in asset group`);
          else dc.minor.push(`${fmtInt(mx)} new assets`);
          break;
        }
        case 'status':
          mark('status', `Campaign ${last.to === 'paused' ? 'PAUSED' : 'ENABLED'}`);
          break;
        case 'goals':
          mark('goals', 'Conversion goals changed');
          break;
        case 'geo':
          mark('geo', 'Location targeting changed');
          break;
      }
    });
    if (dc.material || dc.flaps.length || dc.minor.length) out.push(dc);
  });
  out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.campaign < b.campaign ? -1 : 1));
  return out;
}

// ---------- clusters (consecutive/adjacent material days, per campaign) -------------

interface Cluster {
  campaign: string;
  start: string;
  end: string;
  changes: string[];
  levers: Partial<Record<LeverKind, LeverChange>>;
  kinds: EventKind[];
  users: string[];
}

function buildClusters(dayChanges: DayChange[]): Map<string, Cluster[]> {
  const byCamp = new Map<string, DayChange[]>();
  for (const d of dayChanges) {
    if (!d.material) continue;
    const a = byCamp.get(d.campaign);
    if (a) a.push(d);
    else byCamp.set(d.campaign, [d]);
  }
  const out = new Map<string, Cluster[]>();
  byCamp.forEach((list, campaign) => {
    list.sort((a, b) => (a.day < b.day ? -1 : 1));
    const clusters: Cluster[] = [];
    let cur: Cluster | null = null;
    for (const d of list) {
      if (cur && daysBetween(cur.end, d.day) <= 1) {
        cur.end = d.day;
      } else {
        cur = { campaign, start: d.day, end: d.day, changes: [], levers: {}, kinds: [], users: [] };
        clusters.push(cur);
      }
      d.summaries.forEach((s) => {
        if (!cur!.changes.includes(s)) cur!.changes.push(s);
      });
      d.kinds.forEach((k) => {
        if (!cur!.kinds.includes(k)) cur!.kinds.push(k);
      });
      d.users.forEach((u) => {
        if (!cur!.users.includes(u)) cur!.users.push(u);
      });
      (Object.keys(d.levers) as LeverKind[]).forEach((lk) => {
        const lc = d.levers[lk]!;
        const ex = cur!.levers[lk];
        cur!.levers[lk] = ex ? { from: ex.from, to: lc.to } : { from: lc.from, to: lc.to };
      });
    }
    out.set(campaign, clusters);
  });
  return out;
}

// ---------- budget series --------------------------------------------------------

function budgetEvents(events: LedgerEvent[], campaign: string): LedgerEvent[] {
  return events.filter((e) => e.campaign === campaign && e.kind === 'budget' && typeof e.from === 'number' && typeof e.to === 'number').sort((a, b) => a.ts - b.ts);
}

/** Budget in force on `day` (a change takes effect on the following day). */
function budgetOnDay(evs: LedgerEvent[], day: string, fallback: number | null): number | null {
  if (evs.length === 0) return fallback;
  let v = evs[0].from as number;
  for (const e of evs) if (e.day < day) v = e.to as number;
  return v;
}

/** Current state of a lever after the last ledger event (undefined = never touched). */
function lastLeverTo(events: LedgerEvent[], campaign: string, kind: LeverKind): LeverVal | undefined {
  let res: LeverVal | undefined = undefined;
  for (const e of events) if (e.campaign === campaign && e.kind === kind) res = e.to;
  return res;
}
// ============================================================================
// ENGINE · PART C — daily series, statistics, regimes, transitions
// ============================================================================

type Confidence = 'high' | 'medium' | 'low';

interface DayAgg {
  date: string;
  cost: number;
  value: number;
  conv: number;
  clicks: number;
  impr: number;
  purch: number | null; // purchase conversions (needs the conversion-action file)
  lostRank: number | null;
  lostBudget: number | null;
  searchIS: number | null;
  budget: number | null;
}

interface Stats {
  n: number;
  cost: number;
  value: number;
  conv: number;
  clicks: number;
  impr: number;
  purch: number | null;
  cpd: number; // cost per day
  vpd: number; // value per day
  convPd: number;
  pno: number; // cost / value (Infinity if no value)
  roas: number | null;
  cpc: number | null;
  vpc: number | null;
  costPerConv: number | null;
  pnoLo: number | null;
  pnoHi: number | null;
  lostRank: number | null;
  lostBudget: number | null;
  searchIS: number | null;
  budget: number | null;
  util: number | null; // cost / (budget × days)
  topDayShare: number | null; // biggest single day's share of value (lumpiness)
}

/** Orders that this much spend would be expected to bring at exactly the target PNO (cost ÷ (target × AOV)). */
function expectedOrders(cost: number, aov: number | null, t: number): number | null {
  return aov !== null && aov > 0 && t > 0 ? cost / (t * aov) : null;
}
function lacksEvidence(cost: number, aov: number | null, t: number): boolean {
  const e = expectedOrders(cost, aov, t);
  return e !== null && e < MIN_EXPECTED_ORDERS;
}

/**
 * One-sided permutation test: is the latest period's excess spend per day (cost − target × value) higher than
 * the campaign's own history by more than chance? Compared with the pooled history (not the best stretch) to avoid the
 * winner's curse, and the threshold P_ACT is deliberately strict because many campaigns × windows are scanned.
 */
function permP(history: DayAgg[], recent: DayAgg[], t: number, rng: () => number, N = 3000): number | null {
  if (history.length < 7 || recent.length < 4) return null;
  const all = history.concat(recent).map((d) => d.cost - t * d.value);
  const nR = recent.length;
  const nH = history.length;
  let sR = 0;
  for (let i = nH; i < all.length; i++) sR += all[i];
  let sAll = 0;
  for (const x of all) sAll += x;
  const obs = sR / nR - (sAll - sR) / nH;
  if (obs <= 0) return 1;
  const buf = all.slice();
  let ge = 0;
  for (let it = 0; it < N; it++) {
    let s = 0;
    for (let j = 0; j < nR; j++) {
      const k = j + Math.floor(rng() * (buf.length - j));
      const tmp = buf[j];
      buf[j] = buf[k];
      buf[k] = tmp;
      s += buf[j];
    }
    if (s / nR - (sAll - s) / nH >= obs) ge++;
  }
  return (ge + 1) / (N + 1);
}
function fmtChance(p: number | null): string {
  if (p === null) return 'n/a';
  if (p < 0.001) return 'less than 1 in 1,000';
  return 'about 1 in ' + Math.max(2, Math.round(1 / p));
}

function bootPno(days: DayAgg[], rng: () => number): [number, number] | null {
  const n = days.length;
  if (n < 4) return null;
  const c = days.map((d) => d.cost);
  const v = days.map((d) => d.value);
  const res: number[] = [];
  for (let b = 0; b < BOOT_N; b++) {
    let sc = 0;
    let sv = 0;
    for (let i = 0; i < n; i++) {
      const j = Math.floor(rng() * n);
      sc += c[j];
      sv += v[j];
    }
    res.push(sv > 0 ? sc / sv : Infinity);
  }
  res.sort((a, b) => a - b);
  return [percentile(res, 2.5), percentile(res, 97.5)];
}

function bootMroas(a: DayAgg[], b: DayAgg[], rng: () => number): [number, number] | null {
  if (a.length < 4 || b.length < 4) return null;
  const ac = a.map((d) => d.cost), av = a.map((d) => d.value);
  const bc = b.map((d) => d.cost), bv = b.map((d) => d.value);
  const res: number[] = [];
  for (let k = 0; k < BOOT_N; k++) {
    let sac = 0, sav = 0, sbc = 0, sbv = 0;
    for (let i = 0; i < a.length; i++) {
      const j = Math.floor(rng() * a.length);
      sac += ac[j]; sav += av[j];
    }
    for (let i = 0; i < b.length; i++) {
      const j = Math.floor(rng() * b.length);
      sbc += bc[j]; sbv += bv[j];
    }
    const dc = sbc / b.length - sac / a.length;
    const dv = sbv / b.length - sav / a.length;
    if (Math.abs(dc) > 1) res.push(dv / dc);
  }
  if (res.length < BOOT_N * 0.5) return null;
  res.sort((x, y) => x - y);
  return [percentile(res, 2.5), percentile(res, 97.5)];
}

function computeStats(days: DayAgg[], rng: () => number, withCi = true): Stats {
  const n = days.length;
  const cost = sumOf(days.map((d) => d.cost));
  const value = sumOf(days.map((d) => d.value));
  const conv = sumOf(days.map((d) => d.conv));
  const clicks = sumOf(days.map((d) => d.clicks));
  const impr = sumOf(days.map((d) => d.impr));
  const purchKnown = days.length > 0 && days.every((d) => d.purch !== null);
  const purch = purchKnown ? sumOf(days.map((d) => d.purch as number)) : null;
  const nz = (x: number | null): number[] => (x === null ? [] : [x]);
  const lr = days.flatMap((d) => nz(d.lostRank));
  const lb = days.flatMap((d) => nz(d.lostBudget));
  const si = days.flatMap((d) => nz(d.searchIS));
  const bd = days.flatMap((d) => nz(d.budget));
  const budget = avgOf(bd);
  const budgetSum = bd.length === n ? sumOf(bd) : null;
  const maxDayVal = days.reduce((m, d) => Math.max(m, d.value), 0);
  let pnoLo: number | null = null;
  let pnoHi: number | null = null;
  if (withCi) {
    const ci = bootPno(days, rng);
    if (ci) [pnoLo, pnoHi] = ci;
  }
  return {
    n, cost, value, conv, clicks, impr, purch,
    cpd: n ? cost / n : 0,
    vpd: n ? value / n : 0,
    convPd: n ? conv / n : 0,
    pno: value > 0 ? cost / value : cost > 0 ? Infinity : NaN,
    roas: cost > 0 ? value / cost : null,
    cpc: clicks > 0 ? cost / clicks : null,
    vpc: clicks > 0 ? value / clicks : null,
    costPerConv: conv > 0 ? cost / conv : null,
    pnoLo, pnoHi,
    lostRank: avgOf(lr), lostBudget: avgOf(lb), searchIS: avgOf(si),
    budget,
    util: budgetSum && budgetSum > 0 ? cost / budgetSum : null,
    topDayShare: value > 0 ? maxDayVal / value : null
  };
}

// ============================================================================
// Daily series per campaign
// ============================================================================

function buildDailyByCampaign(
  perf: PerfRow[],
  actions: ConvActionRow[] | null,
  events: LedgerEvent[],
  info: Map<string, CampaignInfo>
): Map<string, DayAgg[]> {
  const purch = new Map<string, number>();
  if (actions) {
    for (const a of actions) {
      if (!a.isPurchase) continue;
      const k = a.campaign + '|' + a.date;
      purch.set(k, (purch.get(k) ?? 0) + a.conv);
    }
  }
  const out = new Map<string, DayAgg[]>();
  const budgetEvs = new Map<string, LedgerEvent[]>();
  for (const r of perf) {
    let arr = out.get(r.campaign);
    if (!arr) {
      arr = [];
      out.set(r.campaign, arr);
      budgetEvs.set(r.campaign, budgetEvents(events, r.campaign));
    }
    arr.push({
      date: r.date, cost: r.cost, value: r.value, conv: r.conv, clicks: r.clicks, impr: r.impr,
      purch: actions ? purch.get(r.campaign + '|' + r.date) ?? 0 : null,
      lostRank: r.lostRank, lostBudget: r.lostBudget, searchIS: r.searchIS,
      budget: budgetOnDay(budgetEvs.get(r.campaign)!, r.date, info.get(r.campaign)?.budget ?? null)
    });
  }
  out.forEach((arr) => arr.sort((a, b) => (a.date < b.date ? -1 : 1)));
  return out;
}

// ============================================================================
// Regimes (stable periods between material change clusters)
// ============================================================================

interface Regime {
  id: string;
  campaign: string;
  index: number;
  clusterIdx: number; // index of the cluster that started this regime (-1 = baseline)
  start: string;
  end: string;
  label: string;
  changes: string[];
  minor: string[];
  daysAll: DayAgg[]; // incl. immature tail
  days: DayAgg[]; // mature days only (used for statistics)
  stats: Stats;
  evaluable: boolean; // ≥ 4 mature days
  tooShort: boolean; // < 3 mature days
  immature: boolean; // regime reaches into the lag window
  levers: Record<LeverKind, LeverVal | undefined>;
}

function leverAt(events: LedgerEvent[], campaign: string, kind: LeverKind, day: string): LeverVal | undefined {
  let firstFrom: LeverVal | undefined = undefined;
  let cur: LeverVal | undefined = undefined;
  let seen = false;
  for (const e of events) {
    if (e.campaign !== campaign || e.kind !== kind) continue;
    if (!seen) {
      firstFrom = e.from;
      seen = true;
    }
    if (e.day < day) cur = e.to;
  }
  if (!seen) return undefined;
  return cur !== undefined ? cur : firstFrom;
}

function buildRegimes(
  campaign: string,
  daily: DayAgg[],
  clusters: Cluster[],
  minorChanges: DayChange[],
  events: LedgerEvent[],
  matureEnd: string,
  seed: number
): Regime[] {
  if (daily.length === 0) return [];
  const firstDay = daily[0].date;
  const lastDay = daily[daily.length - 1].date;
  const segs: { start: string; end: string; clusterIdx: number }[] = [];
  let cursor = firstDay;
  let prevIdx = -1;
  clusters.forEach((c, i) => {
    if (c.start > firstDay) {
      const e = addDays(c.start, -1);
      if (cursor <= e) segs.push({ start: cursor, end: e, clusterIdx: prevIdx });
    }
    cursor = addDays(c.end, 1) > cursor ? addDays(c.end, 1) : cursor;
    prevIdx = i;
  });
  if (cursor <= lastDay) segs.push({ start: cursor, end: lastDay, clusterIdx: prevIdx });

  const rng = mulberry32(seed);
  const out: Regime[] = [];
  for (const s of segs) {
    const daysAll = daily.filter((d) => d.date >= s.start && d.date <= s.end);
    if (daysAll.length === 0) continue;
    const days = daysAll.filter((d) => d.date <= matureEnd);
    const cl = s.clusterIdx >= 0 ? clusters[s.clusterIdx] : null;
    const stats = computeStats(days, rng);
    const minor: string[] = [];
    minorChanges.forEach((m) => {
      if (m.campaign === campaign && m.day >= s.start && m.day <= s.end) m.minor.forEach((x) => minor.push(`${m.day.slice(5)}: ${x}`));
    });
    const startDay = daysAll[0].date;
    out.push({
      id: `${campaign}#${out.length}`,
      campaign,
      index: out.length,
      clusterIdx: s.clusterIdx,
      start: startDay,
      end: daysAll[daysAll.length - 1].date,
      label: cl ? cl.changes.join(' · ') : 'Baseline (before the first logged change)',
      changes: cl ? cl.changes : [],
      minor,
      daysAll,
      days,
      stats,
      evaluable: days.length >= 4,
      tooShort: days.length < 3,
      immature: daysAll[daysAll.length - 1].date > matureEnd,
      levers: {
        budget: stats.budget ?? undefined,
        troas: leverAt(events, campaign, 'troas', startDay),
        bidstrat: leverAt(events, campaign, 'bidstrat', startDay),
        aimax: leverAt(events, campaign, 'aimax', startDay)
      }
    });
  }
  return out;
}

// ============================================================================
// Transitions: did the change cluster help or hurt?  (A = baseline regime, B = after)
// ============================================================================

type Verdict = 'revert' | 'positive' | 'neutral' | 'hold';

interface Transition {
  campaign: string;
  from: Regime;
  to: Regime;
  clusters: Cluster[];
  changes: string[];
  clusterStart: string;
  clusterEnd: string;
  dCost: number;
  dValue: number;
  mroas: number | null;
  mroasLo: number | null;
  mroasHi: number | null;
  verdict: Verdict;
  confidence: Confidence | null;
  reason: string;
  valuePoor: boolean;
  stillActive: boolean;
  lumpy: boolean;
  drivers?: Drivers; // why the numbers moved (set by analyze)
}

function fmtPno(p: number | null | undefined, digits = 0): string {
  if (p === null || p === undefined || Number.isNaN(p)) return '—';
  if (!Number.isFinite(p)) return '∞';
  if (p > 10) return '>1000%';
  return (p * 100).toFixed(digits) + '%';
}
function fmtRoas(r: number | null | undefined): string {
  return r === null || r === undefined || !Number.isFinite(r) ? '—' : r.toFixed(2);
}
function fmtPnoRange(s: Stats): string {
  return s.pnoLo !== null && s.pnoHi !== null ? ` [${fmtPno(s.pnoLo)}–${fmtPno(s.pnoHi)}]` : '';
}
function clampConf(c: Confidence, max: Confidence): Confidence {
  const order: Confidence[] = ['low', 'medium', 'high'];
  return order[Math.min(order.indexOf(c), order.indexOf(max))];
}

/** How many of the lever changes inside the clusters are still in force today (null = no lever changes). */
function leverStatus(events: LedgerEvent[], campaign: string, clusters: Cluster[]): { changed: number; reverted: number } | null {
  const merged: Partial<Record<LeverKind, LeverChange>> = {};
  for (const c of clusters) {
    (Object.keys(c.levers) as LeverKind[]).forEach((k) => {
      const lc = c.levers[k]!;
      merged[k] = merged[k] ? { from: merged[k]!.from, to: lc.to } : { from: lc.from, to: lc.to };
    });
  }
  const kinds = Object.keys(merged) as LeverKind[];
  if (kinds.length === 0) return null;
  let reverted = 0;
  for (const k of kinds) {
    const cur = lastLeverTo(events, campaign, k);
    if (cur === undefined) continue;
    let pre = merged[k]!.from;
    if (k === 'aimax' && pre === null) pre = false;
    if (k === 'budget') {
      if (typeof pre === 'number' && typeof cur === 'number' && pre > 0 && Math.abs(cur / pre - 1) < 0.15) reverted++;
    } else if (sameLever(pre, cur)) reverted++;
  }
  return { changed: kinds.length, reverted };
}

function judgeTransition(
  A: Regime,
  B: Regime,
  clusters: Cluster[],
  isLast: boolean,
  events: LedgerEvent[],
  valuePoor: boolean,
  t: number,
  seed: number,
  aov: number | null
): Transition {
  const be = 1 / t;
  const rng = mulberry32(seed);
  const as = A.stats;
  const bs = B.stats;
  const dCost = bs.cpd - as.cpd;
  const dValue = bs.vpd - as.vpd;
  const moved = Math.abs(dCost) >= Math.max(25, 0.08 * as.cpd);
  const mroas = moved ? dValue / dCost : null;
  const ci = moved ? bootMroas(A.days, B.days, rng) : null;
  const lumpy = (bs.topDayShare !== null && bs.topDayShare >= 0.5) || bs.conv < 6;
  const ls = leverStatus(events, B.campaign, clusters);
  const stillActive = ls === null ? isLast : ls.reverted === 0;
  const budgetOnly = clusters.every((c) => c.kinds.every((k) => k === 'budget'));
  const budgetUp = budgetOnly && clusters[0].levers.budget && typeof clusters[0].levers.budget.to === 'number' && typeof clusters[0].levers.budget.from === 'number'
    ? (clusters[clusters.length - 1].levers.budget!.to as number) > (clusters[0].levers.budget.from as number) : false;
  const base = {
    campaign: B.campaign, from: A, to: B, clusters,
    changes: Array.from(new Set(clusters.flatMap((c) => c.changes))),
    clusterStart: clusters[0].start, clusterEnd: clusters[clusters.length - 1].end,
    dCost, dValue, mroas, mroasLo: ci ? ci[0] : null, mroasHi: ci ? ci[1] : null,
    valuePoor, stillActive, lumpy
  };
  const mk = (verdict: Verdict, confidence: Confidence | null, reason: string): Transition => ({ ...base, verdict, confidence, reason });

  if (bs.n < 3) return mk('hold', null, `Only ${bs.n} mature day(s) since the change — too early to judge.`);
  if (!valuePoor) {
    const eb = expectedOrders(bs.cost, aov, t);
    if (eb !== null && eb < MIN_EXPECTED_ORDERS) {
      return mk('hold', null, `Too early to judge: ${bs.n} mature day(s) with ${fmtInt(bs.cost)} CZK of spend would bring only about ${eb.toFixed(1)} orders even at the target PNO (${MIN_EXPECTED_ORDERS}+ are needed for a reliable read), so the result is dominated by chance.`);
    }
  }

  if (valuePoor) {
    const ca = as.costPerConv;
    const cb = bs.costPerConv;
    if (ca !== null && cb !== null) {
      if (cb > 2.5 * ca && bs.convPd < 0.6 * as.convPd) {
        return mk('revert', bs.n >= 5 ? 'high' : 'medium', `Cost per conversion ${ca.toFixed(1)} → ${cb.toFixed(1)} CZK while conversions/day fell ${as.convPd.toFixed(1)} → ${bs.convPd.toFixed(1)}.`);
      }
      if (cb < 0.6 * ca && bs.convPd >= 0.8 * as.convPd) {
        return mk('positive', bs.n >= 5 ? 'medium' : 'low', `Cost per conversion ${ca.toFixed(1)} → ${cb.toFixed(1)} CZK with conversions/day ${as.convPd.toFixed(1)} → ${bs.convPd.toFixed(1)}.`);
      }
    }
    return mk('neutral', null, 'No clear change in cost per conversion.');
  }

  const bp = bs.pno;
  const ap = as.pno;
  const badLevel = bs.pnoLo !== null && bs.pnoLo > t;
  const weakBad = bp > t * 1.15;
  const goodLevel = bs.pnoHi !== null && bs.pnoHi <= t;
  const weakGood = bp <= t;
  const marginalBad = dCost > 0 && ci !== null && ci[1] < be;
  const marginalGood = dCost > 0 && ci !== null && ci[0] >= be;
  const mTxt = mroas !== null ? `marginal ROAS ${mroas.toFixed(2)}${ci ? ` [${ci[0].toFixed(2)}; ${ci[1].toFixed(2)}]` : ''} vs break-even ${be.toFixed(2)}` : '';
  const spend = `spend ${dCost >= 0 ? '+' : ''}${fmtInt(dCost)} CZK/day, value ${dValue >= 0 ? '+' : ''}${fmtInt(dValue)} CZK/day`;
  const cap = (c: Confidence, kind: 'rev' | 'pos'): Confidence => {
    let r = c;
    if (bs.n < 5) r = clampConf(r, kind === 'rev' ? 'medium' : 'low');
    if (as.n < 7) r = clampConf(r, kind === 'rev' ? 'medium' : 'low');
    if (lacksEvidence(as.cost, aov, t)) r = clampConf(r, 'low');
    return r;
  };
  const ciOk = bs.pnoHi !== null && bs.pnoHi <= t * 2;

  // A budget-only change can only explain a result if the budget was actually binding and spend followed it.
  if (budgetOnly && moved) {
    if (budgetUp && dCost <= 0) return mk('neutral', null, `Budget was raised but spend did not follow (${spend}; utilisation ${as.util !== null ? Math.round(as.util * 100) + '%' : 'n/a'} → ${bs.util !== null ? Math.round(bs.util * 100) + '%' : 'n/a'}). The budget was not the constraint, so the change in results is not attributable to it.`);
    if (!budgetUp && dCost >= 0) return mk('neutral', null, `Budget was cut but spend did not fall (${spend}). The new budget was above actual spend, so the change in results is not attributable to it.`);
  }
  if (budgetOnly && !moved) return mk('neutral', null, `Budget changed but spend stayed flat (${spend}) — the budget was not binding.`);

  if (dCost > 0 && moved) {
    if (marginalBad || (badLevel && bp > ap * 1.1)) {
      return mk('revert', cap(marginalBad && badLevel ? 'high' : 'medium', 'rev'), `${spend}; PNO ${fmtPno(ap)} → ${fmtPno(bp)}; ${mTxt}.`);
    }
    if (marginalGood || (weakGood && mroas !== null && mroas >= be * 0.9)) {
      const c: Confidence = marginalGood && !lumpy ? 'high' : weakGood && !lumpy && ciOk ? 'medium' : 'low';
      return mk('positive', cap(c, 'pos'), `${spend}; PNO ${fmtPno(ap)} → ${fmtPno(bp)}; ${mTxt}.`);
    }
    if (weakBad && mroas !== null && mroas < be) {
      return mk('revert', 'low', `${spend}; PNO ${fmtPno(ap)} → ${fmtPno(bp)}; ${mTxt}.`);
    }
    return mk('neutral', null, `${spend}; PNO ${fmtPno(ap)} → ${fmtPno(bp)}${mTxt ? '; ' + mTxt : ''}. Not distinguishable from noise.`);
  }
  if (dCost < 0 && moved) {
    if (mroas !== null && mroas < be * 0.8) {
      const c: Confidence = ci && ci[1] < be ? 'medium' : 'low';
      const what = dValue >= 0 ? `Spend fell ${fmtInt(-dCost)} CZK/day while value rose ${fmtInt(dValue)} CZK/day` : `Spend cut ${fmtInt(-dCost)} CZK/day removed only ${fmtInt(-dValue)} CZK/day of value`;
      return mk('positive', cap(c, 'pos'), `${what} (${mTxt}) — the removed spend was below break-even.`);
    }
    if (mroas !== null && ci && ci[0] >= be * 1.2 && ap <= t) {
      return mk('revert', 'medium', `Spend cut ${fmtInt(-dCost)} CZK/day lost ${fmtInt(-dValue)} CZK/day of value (${mTxt}) — the removed spend was profitable.`);
    }
    return mk('neutral', null, `${spend}; PNO ${fmtPno(ap)} → ${fmtPno(bp)}.`);
  }
  if (weakGood && ap > t * 1.15) {
    const c: Confidence = goodLevel && as.pnoLo !== null && as.pnoLo > t && !lumpy ? 'high' : !lumpy && ciOk ? 'medium' : 'low';
    return mk('positive', cap(c, 'pos'), `Same spend level, PNO ${fmtPno(ap)} → ${fmtPno(bp)}${fmtPnoRange(bs)}.${lumpy ? ' Few orders / one dominant day — treat as indicative.' : ''}`);
  }
  if (weakBad && bp > ap * 1.3) {
    return mk('revert', badLevel ? 'medium' : 'low', `Same spend level, PNO ${fmtPno(ap)} → ${fmtPno(bp)}${fmtPnoRange(bs)}.`);
  }
  return mk('neutral', null, `PNO ${fmtPno(ap)} → ${fmtPno(bp)}; no clear effect.`);
}

function buildTransitions(
  regimes: Regime[],
  clusters: Cluster[],
  events: LedgerEvent[],
  valuePoor: boolean,
  t: number,
  seed: number,
  aov: number | null
): Transition[] {
  const out: Transition[] = [];
  for (let i = 1; i < regimes.length; i++) {
    const B = regimes[i];
    if (B.clusterIdx < 0) continue;
    let A: Regime | null = null;
    for (let j = i - 1; j >= 0; j--) {
      if (regimes[j].evaluable) {
        A = regimes[j];
        break;
      }
    }
    if (!A) continue;
    const between = clusters.slice(A.clusterIdx + 1, B.clusterIdx + 1);
    if (between.length === 0) continue;
    out.push(judgeTransition(A, B, between, i === regimes.length - 1, events, valuePoor, t, seed + i * 7919, aov));
  }
  // Current evidence beats stale evidence: a "bad" early result whose setting is still in force but has
  // since delivered good results was ramp-up / learning, not a harmful change.
  for (const tr of out) {
    if (tr.verdict !== 'revert' || !tr.stillActive) continue;
    const later = regimes.filter((r) => r.index > tr.to.index && r.days.length >= 5);
    const L = later.length ? later[later.length - 1] : null;
    if (!L) continue;
    const ok = valuePoor
      ? L.stats.costPerConv !== null && tr.from.stats.costPerConv !== null && L.stats.costPerConv <= 1.5 * tr.from.stats.costPerConv
      : L.stats.pno <= t;
    if (ok) {
      tr.verdict = 'neutral';
      tr.confidence = null;
      tr.reason += ` Superseded: the setting is still in force and a later period (${L.start} → ${L.end}) delivered ${valuePoor ? 'normal cost per conversion' : 'PNO ' + fmtPno(L.stats.pno)}, so the early result was most likely ramp-up/learning.`;
    }
  }
  return out;
}
// ============================================================================
// ENGINE · PART E — drivers: why did PNO / value move?
//
//   PNO   = CPC ÷ (CVR × AOV)                      → ln PNO = ln CPC − ln CVR − ln AOV      (exact)
//   Value = eligible impressions × IS × CTR × CVR × AOV                                  (exact)
//
// Eligible impressions are estimated as Impr ÷ Search impr. share. The change in value between two periods
// is split over the factors with the log-mean (LMDI) weights, so the contributions add up exactly to the
// total change. This is accounting, not causality: it tells WHERE the change came from, not what caused it.
// ============================================================================

type DriverKey = 'elig' | 'is' | 'reach' | 'ctr' | 'cvr' | 'aov';
type DiagnosisKey = 'convBreak' | 'dilution' | 'pressure' | 'tight' | 'basket' | 'demand';

interface DriverSide {
  n: number;
  cost: number; // per day
  value: number; // per day
  orders: number; // per day
  clicks: number; // per day
  impr: number; // per day
  elig: number | null; // eligible impressions per day (needs impression-share data)
  is: number | null;
  ctr: number;
  cvr: number;
  aov: number;
  cpc: number;
  pno: number;
  lostRank: number | null;
  lostBudget: number | null;
}

interface DriverFactor {
  key: DriverKey;
  label: string;
  before: number;
  after: number;
  contrib: number; // CZK of value per day
}

interface PnoPart {
  key: 'cpc' | 'cvr' | 'aov';
  label: string;
  before: number;
  after: number;
  log: number; // contribution to ln(PNO after / PNO before); positive = made PNO worse
}

interface Drivers {
  valid: boolean;
  reason: string | null;
  basis: 'purchases' | 'conversions';
  layer: 'is' | 'reach';
  before: DriverSide | null;
  after: DriverSide | null;
  dValue: number;
  factors: DriverFactor[];
  pnoParts: PnoPart[];
  lnPno: number;
  diagnosis: { key: DiagnosisKey; label: string } | null;
  thin: boolean; // fewer than 6 orders in one of the periods — rates are indicative only
  why: string;
}

/** P(X ≤ k) when lower, else P(X ≥ k), for X ~ Poisson(mean). */
function poissonTail(k: number, mean: number, lower: boolean): number {
  const kk = Math.max(0, Math.round(k));
  if (mean <= 0) return lower ? 1 : kk === 0 ? 1 : 0;
  const upto = lower ? kk : kk - 1;
  let logTerm = -mean;
  let cdf = 0;
  for (let i = 0; i <= upto; i++) {
    if (i > 0) logTerm += Math.log(mean / i);
    cdf += Math.exp(logTerm);
  }
  return lower ? Math.min(1, cdf) : Math.max(0, 1 - cdf);
}

function logMean(a: number, b: number): number {
  return Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(a)) ? a : (a - b) / (Math.log(a) - Math.log(b));
}

function fmtRate(x: number): string {
  return (x * 100).toFixed(x < 0.1 ? 2 : 1) + '%';
}

function fmtChg(a: number, b: number): string {
  if (!(a > 0)) return 'n/a';
  const p = Math.round((b / a - 1) * 100);
  return (p >= 0 ? '+' : '−') + Math.abs(p) + '%';
}

function driverSide(days: DayAgg[], haveActions: boolean): DriverSide | null {
  const n = days.length;
  if (n === 0) return null;
  const cost = sumOf(days.map((d) => d.cost));
  const value = sumOf(days.map((d) => d.value));
  const orders = sumOf(days.map((d) => (haveActions ? d.purch ?? 0 : d.conv)));
  const clicks = sumOf(days.map((d) => d.clicks));
  const impr = sumOf(days.map((d) => d.impr));
  let covImpr = 0;
  let elig = 0;
  for (const d of days) {
    if (d.searchIS !== null && d.searchIS > 0 && d.impr > 0) {
      covImpr += d.impr;
      elig += d.impr / d.searchIS;
    }
  }
  const covered = impr > 0 ? covImpr / impr : 0;
  const eligTotal = covered >= 0.8 && elig > 0 ? elig * (impr / covImpr) : null;
  const weighted = (pick: (d: DayAgg) => number | null): number | null => {
    let w = 0;
    let s = 0;
    for (const d of days) {
      const v = pick(d);
      if (v !== null && d.impr > 0) {
        w += d.impr;
        s += v * d.impr;
      }
    }
    return w > 0 ? s / w : null;
  };
  return {
    n,
    cost: cost / n,
    value: value / n,
    orders: orders / n,
    clicks: clicks / n,
    impr: impr / n,
    elig: eligTotal !== null ? eligTotal / n : null,
    is: eligTotal !== null ? impr / eligTotal : null,
    ctr: impr > 0 ? clicks / impr : 0,
    cvr: clicks > 0 ? orders / clicks : 0,
    aov: orders > 0 ? value / orders : 0,
    cpc: clicks > 0 ? cost / clicks : 0,
    pno: value > 0 ? cost / value : Infinity,
    lostRank: weighted((d) => d.lostRank),
    lostBudget: weighted((d) => d.lostBudget)
  };
}

function emptyDrivers(reason: string, basis: 'purchases' | 'conversions'): Drivers {
  return { valid: false, reason, basis, layer: 'reach', before: null, after: null, dValue: 0, factors: [], pnoParts: [], lnPno: 0, diagnosis: null, thin: false, why: reason };
}

/** Splits the move from period A to period B into drivers. Both periods should be mature days only. */
function computeDrivers(daysA: DayAgg[], daysB: DayAgg[], haveActions: boolean): Drivers {
  const basis: 'purchases' | 'conversions' = haveActions ? 'purchases' : 'conversions';
  const a = driverSide(daysA, haveActions);
  const b = driverSide(daysB, haveActions);
  if (!a || !b || a.n < 4 || b.n < 4) return emptyDrivers('Each period needs at least 4 mature days.', basis);
  if (!(a.orders > 0) || !(b.orders > 0) || !(a.value > 0) || !(b.value > 0) || !(a.clicks > 0) || !(b.clicks > 0) || !(a.impr > 0) || !(b.impr > 0)) {
    return emptyDrivers(`No ${basis === 'purchases' ? 'purchases' : 'conversions'} (or no value) in one of the periods — a split into rates is not defined. Compare cost and value directly.`, basis);
  }
  const useIs = a.elig !== null && b.elig !== null && a.is !== null && b.is !== null;
  const layer: 'is' | 'reach' = useIs ? 'is' : 'reach';
  const defs: { key: DriverKey; label: string; x0: number; x1: number }[] = useIs
    ? [
        { key: 'elig', label: 'Search demand (eligible impressions)', x0: a.elig as number, x1: b.elig as number },
        { key: 'is', label: 'Impression share', x0: a.is as number, x1: b.is as number },
        { key: 'ctr', label: 'Click-through rate', x0: a.ctr, x1: b.ctr },
        { key: 'cvr', label: basis === 'purchases' ? 'Purchase conversion rate' : 'Conversion rate (all conversions)', x0: a.cvr, x1: b.cvr },
        { key: 'aov', label: 'Order value', x0: a.aov, x1: b.aov }
      ]
    : [
        { key: 'reach', label: 'Reach (impressions)', x0: a.impr, x1: b.impr },
        { key: 'ctr', label: 'Click-through rate', x0: a.ctr, x1: b.ctr },
        { key: 'cvr', label: basis === 'purchases' ? 'Purchase conversion rate' : 'Conversion rate (all conversions)', x0: a.cvr, x1: b.cvr },
        { key: 'aov', label: 'Order value', x0: a.aov, x1: b.aov }
      ];
  if (defs.some((x) => !(x.x0 > 0) || !(x.x1 > 0))) return emptyDrivers('A factor is zero in one of the periods — the split is not defined.', basis);
  const L = logMean(b.value, a.value);
  const factors: DriverFactor[] = defs.map((x) => ({ key: x.key, label: x.label, before: x.x0, after: x.x1, contrib: L * Math.log(x.x1 / x.x0) }));
  const pnoParts: PnoPart[] = [
    { key: 'cpc', label: 'Cost per click', before: a.cpc, after: b.cpc, log: Math.log(b.cpc / a.cpc) },
    { key: 'cvr', label: basis === 'purchases' ? 'Purchase conversion rate' : 'Conversion rate', before: a.cvr, after: b.cvr, log: -Math.log(b.cvr / a.cvr) },
    { key: 'aov', label: 'Order value', before: a.aov, after: b.aov, log: -Math.log(b.aov / a.aov) }
  ];
  const lnPno = Math.log(b.pno / a.pno);

  // ---- diagnosis (simple signatures; the full pattern library builds on the same numbers) ----
  const rCpc = b.cpc / a.cpc;
  const rCtr = b.ctr / a.ctr;
  const rCvr = b.cvr / a.cvr;
  const rReach = useIs ? (b.elig as number) * (b.is as number) / ((a.elig as number) * (a.is as number)) : b.impr / a.impr;
  const dIs = useIs ? (b.is as number) - (a.is as number) : 0;
  const rElig = useIs ? (b.elig as number) / (a.elig as number) : rReach;
  const dRank = a.lostRank !== null && b.lostRank !== null ? b.lostRank - a.lostRank : 0;
  const aovPart = pnoParts[2];
  const totalAbs = sumOf(pnoParts.map((p) => Math.abs(p.log)));
  // Few orders make the rates noisy — unless the small count is itself wildly off what the other period's rate predicts.
  const na = a.orders * a.n;
  const nb = b.orders * b.n;
  let thin = false;
  if (Math.min(na, nb) < 6) {
    const smallIsA = na < nb;
    const kSmall = smallIsA ? na : nb;
    const clicksSmall = (smallIsA ? a.clicks * a.n : b.clicks * b.n);
    const rateOther = smallIsA ? nb / (b.clicks * b.n) : na / (a.clicks * a.n);
    const mean = rateOther * clicksSmall;
    thin = !(poissonTail(kSmall, mean, kSmall <= mean) < 0.01);
  }
  const worse = lnPno >= 0.15;
  let diagnosis: Drivers['diagnosis'] = null;
  if (thin) {
    diagnosis = null;
  } else if (worse && rCvr <= 0.7 && rCtr >= 0.85 && rCpc <= 1.15 && rReach >= 0.8) {
    diagnosis = { key: 'convBreak', label: 'Conversion break: visitors arrive as before but buy far less — check site, stock, prices, checkout and tracking' };
  } else if (worse && (dIs >= 0.05 || rReach >= 1.25) && rCtr <= 0.9 && rCvr <= 0.8 && rCpc >= 0.85 && rCpc <= 1.15) {
    diagnosis = { key: 'dilution', label: 'Dilution: the extra reach converts worse (broader queries / more impressions at lower intent)' };
  } else if (lnPno >= 0.05 && rCpc >= 1.15 && (dRank >= 0.05 || dIs <= -0.05) && rCvr >= 0.85) {
    diagnosis = { key: 'pressure', label: 'Auction pressure: clicks got more expensive while rank was lost — competitors, ad rank or relevance' };
  } else if (b.pno < a.pno && dIs <= -0.05 && dRank >= 0.05 && b.value < a.value * 0.9) {
    diagnosis = { key: 'tight', label: 'Efficiency squeeze: PNO improved but volume was lost to ad rank — the target / bids may be too tight' };
  } else if (totalAbs > 0 && Math.abs(aovPart.log) >= 0.3 && Math.abs(aovPart.log) / totalAbs >= 0.6) {
    diagnosis = { key: 'basket', label: 'Basket shift: the result is driven by order value (mix, price, promotion), not by the conversion rate' };
  } else if (lnPno >= 0.05 && rElig <= 0.8 && Math.abs(dIs) < 0.05) {
    diagnosis = { key: 'demand', label: 'Demand drop: fewer eligible searches while impression share held — not a campaign problem' };
  }

  // ---- plain-language "why" ----
  const sorted = pnoParts.slice().sort((x, y) => Math.abs(y.log) - Math.abs(x.log));
  const phrase = (p: PnoPart): string => {
    if (p.key === 'cpc') return `cost per click ${p.before.toFixed(2)} → ${p.after.toFixed(2)} (${fmtChg(p.before, p.after)})`;
    if (p.key === 'cvr') return `${basis === 'purchases' ? 'purchase conversion rate' : 'conversion rate'} ${fmtRate(p.before)} → ${fmtRate(p.after)} (${fmtChg(p.before, p.after)})`;
    return `order value ${fmtInt(p.before)} → ${fmtInt(p.after)} CZK (${fmtChg(p.before, p.after)})`;
  };
  const moved = sorted.filter((p) => Math.abs(p.log) >= 0.08);
  const flat = sorted.filter((p) => Math.abs(p.log) < 0.08).map((p) => (p.key === 'cpc' ? 'cost per click' : p.key === 'cvr' ? 'conversion rate' : 'order value'));
  let why = `PNO ${fmtPno(a.pno)} → ${fmtPno(b.pno)}: `;
  if (moved.length === 0) why += 'no single factor moved noticeably.';
  else {
    const top = moved[0];
    const share = totalAbs > 0 ? Math.round((Math.abs(top.log) / totalAbs) * 100) : 0;
    why += `mainly ${phrase(top)} — ${share}% of the move`;
    if (moved[1] && Math.abs(moved[1].log) / totalAbs >= 0.2) why += `; also ${phrase(moved[1])}`;
    if (flat.length) why += `; ${flat.join(' and ')} unchanged`;
    why += '.';
  }
  if (useIs) {
    const bits: string[] = [];
    if (Math.abs(dIs) >= 0.03) bits.push(`impression share ${Math.round((a.is as number) * 100)}% → ${Math.round((b.is as number) * 100)}%`);
    if (a.lostRank !== null && b.lostRank !== null && Math.abs(dRank) >= 0.03) bits.push(`lost to rank ${Math.round(a.lostRank * 100)}% → ${Math.round(b.lostRank * 100)}%`);
    if (a.lostBudget !== null && b.lostBudget !== null && Math.abs(b.lostBudget - a.lostBudget) >= 0.03) bits.push(`lost to budget ${Math.round(a.lostBudget * 100)}% → ${Math.round(b.lostBudget * 100)}%`);
    if (Math.abs(Math.log(rElig)) >= 0.15) bits.push(`eligible searches ${fmtChg(a.elig as number, b.elig as number)}`);
    if (Math.abs(Math.log(rCtr)) >= 0.15) bits.push(`CTR ${fmtRate(a.ctr)} → ${fmtRate(b.ctr)}`);
    if (bits.length) why += ' Reach: ' + bits.join(', ') + '.';
  } else if (Math.abs(Math.log(rReach)) >= 0.15 || Math.abs(Math.log(rCtr)) >= 0.15) {
    why += ` Reach: impressions ${fmtChg(a.impr, b.impr)}, CTR ${fmtRate(a.ctr)} → ${fmtRate(b.ctr)}.`;
  }
  if (diagnosis) why += ' → ' + diagnosis.label + '.';
  if (thin) why += ' (Fewer than 6 orders in one of the periods — the rates are indicative only.)';
  if (basis === 'conversions') why += ' (Rates use all conversions incl. micro-conversions — add the conversion-action file for a reliable split.)';

  return { valid: true, reason: null, basis, layer, before: a, after: b, dValue: b.value - a.value, factors, pnoParts, lnPno, diagnosis, thin, why };
}
// ============================================================================
// ENGINE · PART F — segments (ST strategic · GN generic · CW brand)
//
// A campaign is assigned to a segment by (1) a manual override, else (2) the first rule whose name condition
// (and optional campaign-type condition) matches, else (3) the default segment. Each segment only accepts
// certain campaign types; a name match on a type the segment does not accept falls back (default: GN) and is
// flagged. Each segment has its own KPI, which is translated into the PNO target the rest of the engine uses:
//   GN  PNO or ROAS target                       → PNO = 1 / ROAS
//   CW  PNO, ROAS or CPA primary (+ guardrails)  → PNO = CPA ÷ order value
//   ST  impression-share goal; PNO is a guardrail (stop-loss), not a goal
// ============================================================================

type SegKey = 'ST' | 'GN' | 'CW' | 'NONE';
type SegReal = 'ST' | 'GN' | 'CW';
type CampType = 'search' | 'shopping' | 'pmax' | 'other';
type MatchOp = 'contains' | 'startsWith' | 'endsWith' | 'regex';

interface SegRule {
  id: string;
  segment: SegReal;
  op: MatchOp;
  value: string;
  types: CampType[] | null; // null = any type
}

interface SegmentConfig {
  enabled: boolean;
  rules: SegRule[];
  defaultSegment: SegKey;
  mismatch: 'GN' | 'NONE'; // where a name match on a disallowed type goes
  allowed: Record<SegReal, CampType[]>;
  kpi: {
    GN: { metric: 'PNO' | 'ROAS'; value: number | null }; // null = global target
    CW: { metric: 'PNO' | 'ROAS' | 'CPA'; value: number | null; pnoMax: number | null; cpaMax: number | null };
    ST: { isTarget: number; pnoMax: number | null }; // null pnoMax = 1.5 × global target
  };
  overrides: Record<string, SegKey>;
}

interface SegAssign {
  segment: SegKey;
  source: 'override' | 'rule' | 'default' | 'mismatch' | 'type';
  ruleId: string | null;
  type: CampType;
  note: string | null;
}

const SEG_LABEL: Record<SegKey, string> = { ST: 'Strategic (ST)', GN: 'Generic (GN)', CW: 'Brand (CW)', NONE: 'Unassigned' };
const SEG_KEYS: SegReal[] = ['ST', 'GN', 'CW'];
const CAMP_TYPES: CampType[] = ['search', 'shopping', 'pmax', 'other'];
const TYPE_LABEL: Record<CampType, string> = { search: 'Search', shopping: 'Shopping', pmax: 'Performance Max', other: 'Other' };
const ST_PNO_GUARD_FACTOR = 1.5;

function campTypeOf(raw: string | null): CampType {
  const s = (raw ?? '').toLowerCase();
  if (/performance\s*max|pmax/.test(s)) return 'pmax';
  if (/shopping/.test(s)) return 'shopping';
  if (/search/.test(s)) return 'search';
  return 'other';
}

function defaultSegmentConfig(): SegmentConfig {
  return {
    enabled: false,
    rules: [
      { id: 'r1', segment: 'CW', op: 'regex', value: '\\b(brand\\w*|brandov\\w*|cw)\\b', types: null },
      { id: 'r2', segment: 'ST', op: 'regex', value: '\\b(st|strategic\\w*|strategick\\w*)\\b', types: null },
      { id: 'r3', segment: 'GN', op: 'regex', value: '\\b(gn|generic\\w*|generick\\w*)\\b', types: null }
    ],
    defaultSegment: 'GN',
    mismatch: 'GN',
    allowed: { ST: ['search'], GN: ['search', 'shopping', 'pmax'], CW: ['search', 'shopping'] },
    kpi: {
      GN: { metric: 'PNO', value: null },
      CW: { metric: 'PNO', value: null, pnoMax: null, cpaMax: null },
      ST: { isTarget: 0.7, pnoMax: null }
    },
    overrides: {}
  };
}

function numOrNull(x: unknown): number | null {
  return typeof x === 'number' && Number.isFinite(x) ? x : null;
}

/** Validates an imported / stored config and fills gaps from the defaults. Never throws. */
function normalizeSegmentConfig(raw: unknown): SegmentConfig {
  const d = defaultSegmentConfig();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  const isSeg = (x: unknown): x is SegKey => x === 'ST' || x === 'GN' || x === 'CW' || x === 'NONE';
  const isReal = (x: unknown): x is SegReal => x === 'ST' || x === 'GN' || x === 'CW';
  const isType = (x: unknown): x is CampType => x === 'search' || x === 'shopping' || x === 'pmax' || x === 'other';
  const isOp = (x: unknown): x is MatchOp => x === 'contains' || x === 'startsWith' || x === 'endsWith' || x === 'regex';
  const out: SegmentConfig = { ...d, enabled: r.enabled === true };
  if (Array.isArray(r.rules)) {
    const rules: SegRule[] = [];
    r.rules.forEach((x, i) => {
      if (!x || typeof x !== 'object') return;
      const o = x as Record<string, unknown>;
      if (!isReal(o.segment) || !isOp(o.op) || typeof o.value !== 'string') return;
      const types = Array.isArray(o.types) ? o.types.filter(isType) : null;
      rules.push({ id: typeof o.id === 'string' && o.id ? o.id : 'r' + (i + 1), segment: o.segment, op: o.op, value: o.value, types: types && types.length && types.length < CAMP_TYPES.length ? types : null });
    });
    out.rules = rules;
  }
  if (isSeg(r.defaultSegment)) out.defaultSegment = r.defaultSegment;
  if (r.mismatch === 'GN' || r.mismatch === 'NONE') out.mismatch = r.mismatch;
  if (r.allowed && typeof r.allowed === 'object') {
    const a = r.allowed as Record<string, unknown>;
    SEG_KEYS.forEach((k) => {
      if (Array.isArray(a[k])) out.allowed[k] = (a[k] as unknown[]).filter(isType);
    });
  }
  if (r.kpi && typeof r.kpi === 'object') {
    const k = r.kpi as Record<string, Record<string, unknown> | undefined>;
    if (k.GN) {
      if (k.GN.metric === 'PNO' || k.GN.metric === 'ROAS') out.kpi.GN.metric = k.GN.metric;
      out.kpi.GN.value = numOrNull(k.GN.value);
    }
    if (k.CW) {
      if (k.CW.metric === 'PNO' || k.CW.metric === 'ROAS' || k.CW.metric === 'CPA') out.kpi.CW.metric = k.CW.metric;
      out.kpi.CW.value = numOrNull(k.CW.value);
      out.kpi.CW.pnoMax = numOrNull(k.CW.pnoMax);
      out.kpi.CW.cpaMax = numOrNull(k.CW.cpaMax);
    }
    if (k.ST) {
      const is = numOrNull(k.ST.isTarget);
      if (is !== null && is > 0 && is <= 1) out.kpi.ST.isTarget = is;
      out.kpi.ST.pnoMax = numOrNull(k.ST.pnoMax);
    }
  }
  if (r.overrides && typeof r.overrides === 'object') {
    Object.entries(r.overrides as Record<string, unknown>).forEach(([c, s]) => {
      if (isSeg(s)) out.overrides[c] = s;
    });
  }
  return out;
}

function ruleRegex(rule: SegRule): RegExp | null {
  if (rule.op !== 'regex') return null;
  try {
    return new RegExp(rule.value, 'i');
  } catch {
    return null;
  }
}

/** null = fine, otherwise a message. */
function ruleProblem(rule: SegRule): string | null {
  if (!rule.value.trim()) return 'Empty text — the rule never matches.';
  if (rule.op === 'regex') {
    try {
      new RegExp(rule.value, 'i');
    } catch (e) {
      return 'Invalid regular expression.';
    }
  }
  return null;
}

function ruleMatches(rule: SegRule, name: string, type: CampType): boolean {
  if (rule.types !== null && !rule.types.includes(type)) return false;
  const v = rule.value.trim();
  if (!v) return false;
  const n = name.toLowerCase();
  const q = v.toLowerCase();
  if (rule.op === 'contains') return n.includes(q);
  if (rule.op === 'startsWith') return n.startsWith(q);
  if (rule.op === 'endsWith') return n.endsWith(q);
  const re = ruleRegex(rule);
  return re !== null && re.test(name);
}

function assignSegments(items: { campaign: string; type: string | null }[], cfg: SegmentConfig): Map<string, SegAssign> {
  const out = new Map<string, SegAssign>();
  const allows = (seg: SegKey, ct: CampType): boolean => seg === 'NONE' || cfg.allowed[seg].includes(ct);
  for (const it of items) {
    const ct = campTypeOf(it.type);
    const ov = cfg.overrides[it.campaign];
    if (ov !== undefined) {
      out.set(it.campaign, { segment: ov, source: 'override', ruleId: null, type: ct, note: allows(ov, ct) ? null : `Manual choice: ${SEG_LABEL[ov]} normally does not include ${TYPE_LABEL[ct]} campaigns.` });
      continue;
    }
    const rule = cfg.rules.find((r) => ruleMatches(r, it.campaign, ct));
    if (rule) {
      if (allows(rule.segment, ct)) {
        out.set(it.campaign, { segment: rule.segment, source: 'rule', ruleId: rule.id, type: ct, note: null });
      } else {
        const fb: SegKey = allows(cfg.mismatch, ct) ? cfg.mismatch : 'NONE';
        out.set(it.campaign, { segment: fb, source: 'mismatch', ruleId: rule.id, type: ct, note: `Name matches ${rule.segment}, but ${TYPE_LABEL[ct]} is not allowed for ${rule.segment} → ${SEG_LABEL[fb]}.` });
      }
      continue;
    }
    if (allows(cfg.defaultSegment, ct)) out.set(it.campaign, { segment: cfg.defaultSegment, source: 'default', ruleId: null, type: ct, note: null });
    else out.set(it.campaign, { segment: 'NONE', source: 'type', ruleId: null, type: ct, note: `No rule matched and ${TYPE_LABEL[ct]} is not allowed for the default segment ${SEG_LABEL[cfg.defaultSegment]}.` });
  }
  return out;
}

interface SegTarget {
  pno: number; // PNO the engine judges this campaign against
  text: string; // human description of the KPI
  note: string | null;
}

/** Translates the segment's KPI into the PNO target used by the engine. */
function segmentTarget(seg: SegKey, cfg: SegmentConfig | null, globalPno: number, aov: number | null): SegTarget {
  const g: SegTarget = { pno: globalPno, text: `PNO ≤ ${Math.round(globalPno * 1000) / 10}%`, note: null };
  if (!cfg || !cfg.enabled || seg === 'NONE') return g;
  const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
  if (seg === 'GN' || seg === 'CW') {
    const k = seg === 'GN' ? cfg.kpi.GN : cfg.kpi.CW;
    if (k.metric === 'ROAS') {
      if (k.value !== null && k.value > 0) return { pno: 1 / k.value, text: `ROAS ≥ ${k.value.toFixed(2)}, i.e. PNO ≤ ${pct(1 / k.value)}`, note: null };
      return g;
    }
    if (k.metric === 'CPA') {
      if (k.value !== null && k.value > 0) {
        if (aov !== null && aov > 0) return { pno: Math.min(1, k.value / aov), text: `CPA ≤ ${fmtInt(k.value)}, i.e. about PNO ${pct(Math.min(1, k.value / aov))} at this campaign's order value ${fmtInt(aov)}`, note: null };
        return { ...g, note: 'CPA target could not be converted (no order value yet) — the global PNO target is used.' };
      }
      return { ...g, note: 'CPA target is empty — the global PNO target is used.' };
    }
    if (k.value !== null && k.value > 0) return { pno: k.value, text: `PNO ≤ ${pct(k.value)}`, note: null };
    return g;
  }
  const st = cfg.kpi.ST;
  const guard = st.pnoMax !== null && st.pnoMax > 0 ? st.pnoMax : Math.min(1, globalPno * ST_PNO_GUARD_FACTOR);
  return { pno: guard, text: `Impression share ≥ ${Math.round(st.isTarget * 100)}% · guardrail PNO ≤ ${pct(guard)}`, note: null };
}

/** Plain, type-specific places to act. */
function typeLevers(ct: CampType): { grow: string; trim: string; rank: string } {
  if (ct === 'search') {
    return {
      grow: 'Search: raise the budget; loosen bids / target; add exact and phrase keywords for the missing queries.',
      trim: 'Search: add negatives from the search-terms report, tighten match types, lower bids on weak keywords.',
      rank: 'Search: improve ad relevance and landing page (Quality Score), raise bids / lower the target on the strong keywords.'
    };
  }
  if (ct === 'shopping') {
    return {
      grow: 'Shopping: raise the budget or priority; raise bids on product groups that beat the target.',
      trim: 'Shopping: lower bids / exclude weak product groups; check price, availability and titles in the feed.',
      rank: 'Shopping: feed quality (titles, GTIN, price competitiveness); raise bids on the strong product groups.'
    };
  }
  if (ct === 'pmax') {
    return {
      grow: 'Performance Max: raise the budget or lower the target ROAS in steps of ≤ 10 %; refresh assets; widen the feed scope.',
      trim: 'Performance Max: raise the target ROAS in steps; exclude weak products via feed labels; review brand exclusions and the asset-group split.',
      rank: 'Performance Max: rank-loss is not reported — check the target ROAS (too high throttles delivery), the feed and the assets.'
    };
  }
  return { grow: 'Raise the budget or loosen the bidding target in small steps.', trim: 'Tighten targeting or lower bids in small steps.', rank: 'Review bids, relevance and landing pages.' };
}

// ----------------------------------------------------------------------------
// Roll-ups per segment (scorecard)
// ----------------------------------------------------------------------------

interface SegByType {
  type: CampType;
  n: number;
  cost: number;
  value: number;
  pno: number;
  isW: number | null;
}

interface SegmentRollup {
  key: SegKey;
  label: string;
  n: number;
  campaigns: string[];
  cost: number;
  value: number;
  pno: number;
  roas: number | null;
  cpa: number | null;
  isW: number | null;
  kpiText: string;
  actualText: string;
  status: 'ok' | 'miss' | 'na';
  guardText: string | null;
  guardStatus: 'ok' | 'miss' | 'na' | null;
  byType: SegByType[];
  flagged: number;
}

function impWeighted(vs: CampaignView[], pick: (v: CampaignView) => number | null): number | null {
  let w = 0;
  let s = 0;
  for (const v of vs) {
    const x = pick(v);
    if (x !== null && v.win.impr > 0) {
      w += v.win.impr;
      s += x * v.win.impr;
    }
  }
  return w > 0 ? s / w : null;
}

function buildSegmentRollups(views: CampaignView[], cfg: SegmentConfig, globalPno: number): SegmentRollup[] {
  const out: SegmentRollup[] = [];
  const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
  (['ST', 'GN', 'CW', 'NONE'] as SegKey[]).forEach((key) => {
    const vs = views.filter((v) => v.segment === key);
    if (vs.length === 0) return;
    const scored = vs.filter((v) => !v.valuePoor && v.win.n > 0);
    const cost = sumOf(scored.map((v) => v.win.cost));
    const value = sumOf(scored.map((v) => v.win.value));
    const pno = value > 0 ? cost / value : Infinity;
    const orders = sumOf(scored.map((v) => (v.cpa !== null && v.cpa > 0 ? v.win.cost / v.cpa : 0)));
    const cpa = orders > 0 ? cost / orders : null;
    const isW = impWeighted(vs, (v) => v.isW);
    const tg = segmentTarget(key, cfg, globalPno, null);
    const wTarget = cost > 0 ? sumOf(scored.map((v) => v.win.cost * v.target)) / cost : globalPno;
    let kpiText = tg.text;
    let actualText = `PNO ${fmtPno(pno, 1)} · ROAS ${fmtRoas(value > 0 ? value / cost : null)}`;
    let status: SegmentRollup['status'] = 'na';
    let guardText: string | null = null;
    let guardStatus: SegmentRollup['guardStatus'] = null;
    if (key === 'ST') {
      const k = cfg.kpi.ST;
      actualText = isW !== null ? `IS ${Math.round(isW * 100)}%` : 'IS n/a (no impression-share data)';
      status = isW === null ? 'na' : isW >= k.isTarget ? 'ok' : 'miss';
      kpiText = `Impression share ≥ ${Math.round(k.isTarget * 100)}%`;
      guardText = `Guardrail PNO ≤ ${pct(wTarget)} · actual ${fmtPno(pno, 1)} (ROAS ${fmtRoas(value > 0 ? value / cost : null)})`;
      guardStatus = value > 0 ? (pno <= wTarget ? 'ok' : 'miss') : 'na';
    } else {
      const metric = key === 'GN' ? cfg.kpi.GN.metric : key === 'CW' ? cfg.kpi.CW.metric : 'PNO';
      const val = key === 'GN' ? cfg.kpi.GN.value : key === 'CW' ? cfg.kpi.CW.value : null;
      if (metric === 'CPA' && val !== null && val > 0) {
        kpiText = `CPA ≤ ${fmtInt(val)} per purchase`;
        actualText = `CPA ${cpa !== null ? fmtInt(cpa) : 'n/a'} · PNO ${fmtPno(pno, 1)}`;
        status = cpa === null ? 'na' : cpa <= val ? 'ok' : 'miss';
      } else {
        status = value > 0 ? (pno <= wTarget ? 'ok' : 'miss') : 'na';
      }
      if (key === 'CW') {
        const g: string[] = [];
        let gs: 'ok' | 'miss' | 'na' = 'ok';
        if (cfg.kpi.CW.pnoMax !== null && metric !== 'PNO') {
          g.push(`PNO ≤ ${pct(cfg.kpi.CW.pnoMax)} (actual ${fmtPno(pno, 1)})`);
          if (pno > cfg.kpi.CW.pnoMax) gs = 'miss';
        }
        if (cfg.kpi.CW.cpaMax !== null && metric !== 'CPA') {
          g.push(`CPA ≤ ${fmtInt(cfg.kpi.CW.cpaMax)} (actual ${cpa !== null ? fmtInt(cpa) : 'n/a'})`);
          if (cpa !== null && cpa > cfg.kpi.CW.cpaMax) gs = 'miss';
        }
        if (g.length) {
          guardText = 'Guardrail ' + g.join(' · ');
          guardStatus = gs;
        }
      }
    }
    const byType: SegByType[] = [];
    CAMP_TYPES.forEach((ct) => {
      const tv = vs.filter((v) => v.cType === ct);
      if (!tv.length) return;
      const ts = tv.filter((v) => !v.valuePoor && v.win.n > 0);
      const tc = sumOf(ts.map((v) => v.win.cost));
      const tval = sumOf(ts.map((v) => v.win.value));
      byType.push({ type: ct, n: tv.length, cost: tc, value: tval, pno: tval > 0 ? tc / tval : Infinity, isW: impWeighted(tv, (v) => v.isW) });
    });
    out.push({
      key, label: SEG_LABEL[key], n: vs.length, campaigns: vs.map((v) => v.campaign), cost, value, pno, roas: cost > 0 ? value / cost : null, cpa, isW,
      kpiText, actualText, status, guardText, guardStatus, byType, flagged: vs.filter((v) => v.segAssign !== null && v.segAssign.note !== null).length
    });
  });
  return out;
}

// ----------------------------------------------------------------------------
// Segment findings: ST impression-share goal, CW guardrails, mismatch notes
// ----------------------------------------------------------------------------

function buildSegmentFindings(views: CampaignView[], cfg: SegmentConfig, W: number, id: (p: string) => string): Finding[] {
  const out: Finding[] = [];
  const pc = (x: number) => Math.round(x * 100) + '%';
  const round10 = (x: number) => Math.round(x / 10) * 10;
  for (const v of views) {
    const cn = shortName(v.campaign);
    const lv = typeLevers(v.cType);
    if (v.segment === 'ST' && v.win.n >= 7) {
      const k = cfg.kpi.ST;
      if (v.isW === null) {
        if (v.cType === 'search') {
          out.push({
            id: id('info'), tier: 'info', campaign: v.campaign, title: `${cn}: no impression-share data`,
            plain: 'This strategic campaign is judged on impression share, but the export has no Search impression share for it in the scorecard window.',
            numbers: [], doThis: 'Re-export file 2 with the "Search impr. share" and "Search lost IS (rank / budget)" columns.', rule: '', confidence: null, impact: 0
          });
        }
        continue;
      }
      const lb = v.lostBudgetW ?? 0;
      const lr = v.lostRankW ?? 0;
      const pnoOk = v.win.value > 0 && v.win.pno <= v.target;
      const gap = k.isTarget - v.isW;
      const nums = [
        `Impression share ${pc(v.isW)} vs goal ${pc(k.isTarget)} · lost to budget ${pc(lb)} · lost to rank ${pc(lr)}`,
        `PNO ${fmtPno(v.win.pno)} (ROAS ${fmtRoas(v.win.roas)}) vs guardrail ${fmtPno(v.target)} · last ${W} days: cost ${fmtInt(v.win.cost)}, value ${fmtInt(v.win.value)}`
      ];
      if (gap > 0.03 && lb >= lr && lb >= 0.03) {
        const extra = (v.win.cost / v.win.n) * Math.min(gap, lb) / Math.max(v.isW, 0.05);
        if (pnoOk) {
          const next = v.budgetNow !== null ? round10(v.budgetNow + extra) : null;
          out.push({
            id: id('week'), tier: 'week', campaign: v.campaign,
            title: `${cn}: impression share ${pc(v.isW)} vs goal ${pc(k.isTarget)} — budget is the limit`,
            plain: `It loses ${pc(lb)} of impressions to budget and ${pc(lr)} to rank, and PNO ${fmtPno(v.win.pno)} is inside the guardrail ${fmtPno(v.target)}. More budget is the lever.`,
            numbers: [...nums, `Rough size: about +${fmtInt(extra)} CZK/day (impression share is assumed linear in spend; the extra impressions are usually less efficient)`],
            doThis: `Raise the daily budget${next !== null && v.budgetNow !== null ? ` from ${fmtInt(v.budgetNow)} to about ${fmtInt(next)}` : ''} in steps of ≤ 30 %. ${lv.grow}`,
            rule: `Read after 7–14 days: keep the step while impression share moves toward ${pc(k.isTarget)} and PNO stays ≤ ${fmtPno(v.target)}; otherwise go back.`,
            confidence: v.win.n >= 14 ? 'medium' : 'low', impact: extra * W
          });
        } else {
          out.push({
            id: id('week'), tier: 'week', campaign: v.campaign,
            title: `${cn}: impression-share goal and PNO guardrail conflict`,
            plain: `Impression share ${pc(v.isW)} is below the goal ${pc(k.isTarget)} because of budget (${pc(lb)} lost), but PNO ${fmtPno(v.win.pno)} is already above the guardrail ${fmtPno(v.target)}. More budget would buy more of the inefficient traffic.`,
            numbers: nums,
            doThis: `Do not add budget. Decide: relax the guardrail for this strategic campaign, or accept the lower impression share. ${lv.trim}`,
            rule: 'Revisit when PNO is back inside the guardrail.', confidence: v.win.n >= 14 ? 'medium' : 'low', impact: Math.max(0, v.win.cost - v.target * v.win.value)
          });
        }
      } else if (gap > 0.03 && lr >= 0.03) {
        out.push({
          id: id('week'), tier: 'week', campaign: v.campaign,
          title: `${cn}: impression share ${pc(v.isW)} vs goal ${pc(k.isTarget)} — ad rank is the limit`,
          plain: `It loses ${pc(lr)} of impressions to rank and only ${pc(lb)} to budget, so a bigger budget will not help.`,
          numbers: nums,
          doThis: pnoOk ? `${lv.rank} PNO is inside the guardrail, so there is room to be more aggressive in small steps.` : `${lv.rank} PNO is above the guardrail, so fix relevance and efficiency first — do not raise bids.`,
          rule: `Read after 14 days; success = impression share ≥ ${pc(k.isTarget)} with PNO ≤ ${fmtPno(v.target)}.`,
          confidence: 'medium', impact: Math.max(0, v.target * v.win.value - v.win.cost)
        });
      } else if (v.isW >= k.isTarget + 0.15 && !pnoOk && v.win.value > 0) {
        out.push({
          id: id('week'), tier: 'week', campaign: v.campaign,
          title: `${cn}: impression share ${pc(v.isW)} is well above the goal, PNO is over the guardrail`,
          plain: `You hold ${pc(v.isW)} of impressions against a goal of ${pc(k.isTarget)}, while PNO ${fmtPno(v.win.pno)} exceeds the guardrail ${fmtPno(v.target)}. Part of the reach is more expensive than the goal needs.`,
          numbers: nums,
          doThis: `Trim until impression share is near ${pc(k.isTarget)}. ${lv.trim}`,
          rule: `Stop trimming when impression share reaches the goal or PNO is back at ${fmtPno(v.target)}.`,
          confidence: 'medium', impact: Math.max(0, v.win.cost - v.target * v.win.value)
        });
      }
    }
    if (v.segment === 'CW' && !v.valuePoor && v.win.n >= 7 && v.win.value > 0) {
      const k = cfg.kpi.CW;
      const orders = v.cpa !== null && v.cpa > 0 ? v.win.cost / v.cpa : 0;
      if (k.pnoMax !== null && k.metric !== 'PNO' && v.win.pno > k.pnoMax && !lacksEvidence(v.win.cost, v.aov, k.pnoMax)) {
        out.push({
          id: id('week'), tier: 'week', campaign: v.campaign,
          title: `${cn}: brand guardrail broken — PNO ${fmtPno(v.win.pno)} > ${fmtPno(k.pnoMax)}`,
          plain: `The primary KPI — ${v.targetText} — may be met, but PNO is above the guardrail ${fmtPno(k.pnoMax)} (ROAS ${fmtRoas(v.win.roas)}).`,
          numbers: [`Last ${W} days: cost ${fmtInt(v.win.cost)} · value ${fmtInt(v.win.value)} · CPA ${v.cpa !== null ? fmtInt(v.cpa) : 'n/a'}`],
          doThis: lv.trim, rule: `Re-check after 14 days; target PNO ≤ ${fmtPno(k.pnoMax)}.`, confidence: 'medium', impact: Math.max(0, v.win.cost - k.pnoMax * v.win.value)
        });
      }
      if (k.cpaMax !== null && k.metric !== 'CPA' && v.cpa !== null && v.cpa > k.cpaMax && orders >= 6) {
        out.push({
          id: id('week'), tier: 'week', campaign: v.campaign,
          title: `${cn}: brand guardrail broken — CPA ${fmtInt(v.cpa)} > ${fmtInt(k.cpaMax)}`,
          plain: `The primary KPI — ${v.targetText} — may be met, but the cost per purchase is above the guardrail ${fmtInt(k.cpaMax)}.`,
          numbers: [`Last ${W} days: ${orders.toFixed(0)} purchases · cost ${fmtInt(v.win.cost)}`],
          doThis: lv.trim, rule: `Re-check after 14 days; target CPA ≤ ${fmtInt(k.cpaMax)}.`, confidence: 'medium', impact: Math.max(0, (v.cpa - k.cpaMax) * orders)
        });
      }
    }
  }
  const flagged = views.filter((v) => v.segAssign !== null && v.segAssign.note !== null && v.segAssign.source !== 'override');
  if (flagged.length) {
    out.push({
      id: id('info'), tier: 'info', campaign: null,
      title: `${flagged.length} campaign(s) do not fit their segment's allowed campaign types`,
      plain: 'The name rule points to a segment that does not accept this campaign type, so the fallback segment is used. Rename the campaign, add a type condition to the rule, or set the segment manually.',
      numbers: flagged.slice(0, 8).map((v) => `${shortName(v.campaign)} — ${(v.segAssign as SegAssign).note}`),
      doThis: 'Check the assignment table in the Segments panel.', rule: '', confidence: null, impact: 0
    });
  }
  return out;
}
// ============================================================================
// ENGINE · PART G — patterns
//
//   1. Changepoint scan: finds days where a campaign's traffic (clicks), click price (CPC) or sales level
//      shifted. Significance comes from a block permutation test (whole weeks are shuffled, so the weekday
//      rhythm stays inside the blocks and does not fake a shift).
//   2. Every shift is joined to the change ledger ("explained by …" / "nothing logged") and compared with a
//      control group — other campaigns that were left alone around that day — to separate a campaign problem
//      from a market / season / tracking effect.
//   3. Detectors for patterns that are not a shift: a run of zero-sales days (tracking / site suspect),
//      spend spikes, a strong weekday rhythm.
//   4. Response curve: sales per day against cost per day across a campaign's stable periods → elasticity,
//      marginal ROAS at the current spend and the spend where the marginal ROAS meets the break-even.
// This is observational: a "campaign-specific" verdict says the move was not shared by comparable campaigns,
// not that the cause is known.
// ============================================================================

type SeriesKey = 'clicks' | 'cpc' | 'value';

const SERIES_LABEL: Record<SeriesKey, string> = { clicks: 'Clicks per day', cpc: 'Cost per click', value: 'Sales per day' };
const SCAN_MIN_DAYS = 28;
const SCAN_SEG = 7;
const SCAN_LAMBDA = 100; // squared z: a split must beat the series' own robust noise by z ≥ 10
const WEEK_MIN = 9;
const WEEK_SEG = 3;
const SCAN_MIN_RATIO = 1.25;
const CTRL_WINDOW = 14;

interface SeriesPoint {
  date: string;
  x: number; // transformed value used by the test
  raw: number;
}

interface ShiftSeries {
  key: SeriesKey;
  label: string;
  before: number;
  after: number;
  ratio: number;
  z: number; // size of the shift in units of the series' own noise
}

type ControlVerdict = 'campaign' | 'market' | 'inconclusive' | 'none';

interface Shift {
  campaign: string;
  day: string; // first day at the new level
  series: ShiftSeries[];
  name: string; // plain-language pattern name
  valueBefore: number; // sales per day, CTRL_WINDOW days before
  valueAfter: number;
  impactPerDay: number;
  direction: 'up' | 'down' | 'mixed';
  explainedBy: Cluster | null;
  ledgerText: string;
  controlVerdict: ControlVerdict;
  controlText: string;
  controlN: number;
  controlRatio: number | null;
  ownRatio: number | null;
  drivers: Drivers | null;
  ongoing: boolean; // the newest mature days are still at the new level
}

interface MarketEvent {
  day: string;
  campaigns: string[]; // campaigns that moved the same way
  total: number; // campaigns that could be compared
  direction: 'up' | 'down';
  wide: boolean; // most campaigns moved together
  series: ShiftSeries[];
  loggedCampaigns: number; // campaigns with a logged change in the 7 days before
  text: string;
}

interface PatternFlag {
  id: string;
  kind: 'zeroStreak' | 'spendSpike' | 'weekday';
  campaign: string | null;
  tier: 'now' | 'week' | 'info';
  title: string;
  plain: string;
  numbers: string[];
  doThis: string;
  rule: string;
  impact: number;
}

interface ResponsePoint {
  label: string;
  cost: number; // per day
  value: number; // per day
  days: number;
  current: boolean;
}

interface ResponseCurve {
  n: number;
  b: number; // elasticity of sales to spend
  a: number; // ln-intercept
  r2: number;
  points: ResponsePoint[];
  spread: number; // max / min cost
  currentCost: number;
  currentValue: number;
  mroas: number; // marginal ROAS at the current spend = b × average ROAS
  breakEven: number; // 1 / target PNO
  optimalCost: number | null; // spend where marginal ROAS = break-even (b < 1)
  confidence: Confidence;
  note: string;
}

interface PatternsResult {
  shifts: Shift[];
  market: MarketEvent[];
  flags: PatternFlag[];
}

function medianOf(a: number[]): number {
  if (a.length === 0) return 0;
  const s = a.slice().sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function buildSeries(days: DayAgg[], key: SeriesKey): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  for (const d of days) {
    if (key === 'clicks') {
      if (d.cost <= 0 && d.clicks <= 0) continue;
      out.push({ date: d.date, x: Math.log(d.clicks + 1), raw: d.clicks });
    } else if (key === 'cpc') {
      if (d.clicks <= 0 || d.cost <= 0) continue;
      const c = d.cost / d.clicks;
      out.push({ date: d.date, x: Math.log(c), raw: c });
    } else {
      if (d.cost <= 0 && d.clicks <= 0) continue;
      out.push({ date: d.date, x: Math.sqrt(Math.max(0, d.value)), raw: d.value });
    }
  }
  return out;
}

interface RawShift {
  date: string;
  key: SeriesKey;
  before: number;
  after: number;
  z: number;
}

/** Noise level of a series from its lag differences (a step or trend only touches a few of them): robust, weekday-proof at lag 7. */
function robustSigma(x: number[], lag: number): number {
  const d: number[] = [];
  for (let i = lag; i < x.length; i++) d.push(x[i] - x[i - lag]);
  if (d.length < 4) return 0;
  const m = medianOf(d);
  return (1.4826 * medianOf(d.map((v) => Math.abs(v - m)))) / Math.SQRT2;
}

/**
 * Binary segmentation on a mean-shift model. A split is accepted when n_l·n_r/n · (mean_l − mean_r)² / σ² ≥ λ,
 * with σ estimated robustly from the series' own lag differences, so a steady campaign needs a small jump and a
 * noisy one a large jump. Steps already found do not inflate the noise estimate.
 */
function scanSeries(pts: SeriesPoint[], key: SeriesKey, weekly: boolean): RawShift[] {
  const out: RawShift[] = [];
  const minSeg = weekly ? WEEK_SEG : SCAN_SEG;
  const minLen = weekly ? WEEK_MIN : SCAN_MIN_DAYS;
  const x = pts.map((p) => p.x);
  const n = x.length;
  if (n < minLen) return out;
  const mean = sumOf(x) / n;
  const sd = Math.sqrt(sumOf(x.map((v) => (v - mean) * (v - mean))) / Math.max(1, n - 1));
  const sigma = Math.max(robustSigma(x, weekly ? 1 : 7), 0.1 * sd, 1e-9);
  const s1 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) s1[i + 1] = s1[i] + x[i];
  const rec = (lo: number, hi: number, depth: number): void => {
    const len = hi - lo;
    if (len < minLen || depth >= 4) return;
    let best = { k: -1, g: 0 };
    for (let k = lo + minSeg; k <= hi - minSeg; k++) {
      const nl = k - lo;
      const nr = hi - k;
      const ml = (s1[k] - s1[lo]) / nl;
      const mr = (s1[hi] - s1[k]) / nr;
      const g = ((nl * nr) / len) * (ml - mr) * (ml - mr) / (sigma * sigma);
      if (g > best.g) best = { k, g };
    }
    if (best.k < 0 || best.g < SCAN_LAMBDA) return;
    const left = pts.slice(lo, best.k);
    const right = pts.slice(best.k, hi);
    const mb = sumOf(left.map((q) => q.raw)) / left.length;
    const ma = sumOf(right.map((q) => q.raw)) / right.length;
    const lowVolume = key === 'clicks' ? Math.max(mb, ma) < 3 : key === 'value' ? Math.max(mb, ma) <= 0 : false;
    const ratio = mb > 0 ? ma / mb : ma > 0 ? Infinity : 1;
    if (lowVolume || !(ratio >= SCAN_MIN_RATIO || ratio <= 1 / SCAN_MIN_RATIO)) return;
    out.push({ date: right[0].date, key, before: mb, after: ma, z: Math.sqrt(best.g) });
    rec(lo, best.k, depth + 1);
    rec(best.k, hi, depth + 1);
  };
  rec(0, n, 0);
  return out;
}

function sumWindow(days: DayAgg[], from: string, to: string, pick: (d: DayAgg) => number): { sum: number; n: number } {
  let s = 0;
  let n = 0;
  for (const d of days) {
    if (d.date >= from && d.date <= to) {
      s += pick(d);
      n++;
    }
  }
  return { sum: s, n };
}

/** '+25%', '−40%', '×12', 'from ~0' — safe for huge or undefined ratios. */
function fmtRatio(r: number | null): string {
  if (r === null || !Number.isFinite(r)) return 'from ~0';
  if (r >= 1000) return 'from ~0';
  if (r >= 10) return '×' + (r >= 100 ? Math.round(r) : r.toFixed(0));
  const p = Math.round((r - 1) * 100);
  return (p >= 0 ? '+' : '−') + Math.abs(p) + '%';
}

function shiftName(series: ShiftSeries[], valueRatio: number | null): string {
  const get = (k: SeriesKey) => series.find((s) => s.key === k);
  const c = get('clicks');
  const p = get('cpc');
  const v = get('value');
  const up = (s: ShiftSeries | undefined) => (s ? s.ratio > 1 : false);
  if (p && c) return up(p) ? (up(c) ? 'Traffic and click price both up' : 'Fewer clicks at a higher price (auction pressure)') : up(c) ? 'More clicks at a lower price' : 'Traffic and click price both down';
  if (c && !v && valueRatio !== null) {
    if (up(c)) return valueRatio < 0.9 ? 'More traffic, sales did not follow' : valueRatio > 1.1 ? 'Traffic and sales up together' : 'More traffic, sales flat';
    return valueRatio > 1.1 ? 'Fewer clicks, sales held up' : valueRatio < 0.9 ? 'Traffic and sales fell together' : 'Fewer clicks, sales flat';
  }
  if (c && v) return up(c) ? (up(v) ? 'Traffic and sales up together' : 'More traffic, sales did not follow') : up(v) ? 'Fewer clicks, sales held up' : 'Traffic and sales fell together';
  if (p) return up(p) ? 'Click price up' : 'Click price down';
  if (c) return up(c) ? 'Traffic up' : 'Traffic down (reach lost)';
  if (v) return up(v) ? 'Sales per day up (traffic and click price unchanged)' : 'Sales per day down (traffic and click price unchanged) — conversion or basket';
  return 'Level shift';
}

/** Weekly sales per day (weeks counted back from the last mature day; a week needs 5+ days). */
function weeklyValueSeries(days: DayAgg[], matureEnd: string): SeriesPoint[] {
  const buckets = new Map<number, DayAgg[]>();
  days.forEach((d) => {
    if (d.cost <= 0 && d.clicks <= 0) return;
    const k = Math.floor(daysBetween(d.date, matureEnd) / 7);
    const l = buckets.get(k) ?? [];
    l.push(d);
    buckets.set(k, l);
  });
  const out: SeriesPoint[] = [];
  Array.from(buckets.keys()).sort((a, b) => b - a).forEach((k) => {
    const l = buckets.get(k) as DayAgg[];
    if (l.length < 5) return;
    const perDay = sumOf(l.map((d) => d.value)) / l.length;
    out.push({ date: l.map((d) => d.date).sort()[0], x: Math.sqrt(Math.max(0, perDay)), raw: perDay });
  });
  return out;
}

function groupRaw(raws: RawShift[]): RawShift[][] {
  const sorted = raws.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const groups: RawShift[][] = [];
  for (const r of sorted) {
    const g = groups[groups.length - 1];
    if (g && daysBetween(g[g.length - 1].date, r.date) <= 3) g.push(r);
    else groups.push([r]);
  }
  return groups;
}

function summarizeGroup(g: RawShift[]): { series: ShiftSeries[]; day: string } {
  const keys: SeriesKey[] = ['clicks', 'cpc', 'value'];
  const byKey = new Map<SeriesKey, RawShift>();
  g.forEach((r) => {
    const ex = byKey.get(r.key);
    if (!ex || r.z > ex.z) byKey.set(r.key, r);
  });
  const series: ShiftSeries[] = keys.filter((k) => byKey.has(k)).map((k) => {
    const r = byKey.get(k) as RawShift;
    return { key: k, label: SERIES_LABEL[k], before: r.before, after: r.after, ratio: r.before > 0 ? r.after / r.before : Infinity, z: r.z };
  });
  const days = g.map((r) => r.date).sort();
  return { series, day: days[Math.floor(days.length / 2)] };
}

function scanShifts(views: CampaignView[], matureEnd: string, haveActions: boolean): Shift[] {
  const out: Shift[] = [];
  const keys: SeriesKey[] = ['clicks', 'cpc', 'value'];
  for (const v of views) {
    const mature = v.daily.filter((d) => d.date <= matureEnd);
    if (mature.length < SCAN_MIN_DAYS) continue;
    const raws: RawShift[] = [];
    for (const k of keys) {
      if (k === 'value' && v.valuePoor) continue;
      if (k === 'value') raws.push(...scanSeries(weeklyValueSeries(mature, matureEnd), k, true));
      else raws.push(...scanSeries(buildSeries(mature, k), k, false));
    }
    if (raws.length === 0) continue;
    for (const g of groupRaw(raws)) {
      const { series, day } = summarizeGroup(g);
      const bFrom = addDays(day, -CTRL_WINDOW);
      const bTo = addDays(day, -1);
      const aTo = addDays(day, CTRL_WINDOW - 1);
      const daysB = mature.filter((d) => d.date >= bFrom && d.date <= bTo);
      const daysA = mature.filter((d) => d.date >= day && d.date <= aTo);
      const vb = daysB.length ? sumOf(daysB.map((d) => d.value)) / daysB.length : 0;
      const va = daysA.length ? sumOf(daysA.map((d) => d.value)) / daysA.length : 0;
      // ledger join: a change cluster of this campaign shortly before (or on) the shift
      const cand = v.clusters.filter((c) => c.start >= addDays(day, -7) && c.start <= addDays(day, 1));
      const explainedBy = cand.length ? cand[cand.length - 1] : null;
      const ledgerText = explainedBy
        ? `Follows a logged change on ${explainedBy.start}: ${explainedBy.changes.slice(0, 3).join(' · ')}`
        : 'No change logged for this campaign in the 7 days before — look for an outside cause (competitors, promotion, stock, site, tracking, season).';
      // control group: comparable campaigns left alone around the day
      const undisturbed = (o: CampaignView) =>
        o.campaign !== v.campaign && !o.valuePoor && !o.clusters.some((c) => c.start >= addDays(day, -10) && c.start <= addDays(day, 10));
      let pool = views.filter((o) => undisturbed(o) && o.cType === v.cType);
      if (pool.length < 2) pool = views.filter(undisturbed);
      const useValue = series.some((s) => s.key === 'value') || !series.some((s) => s.key === 'clicks');
      const pick = (d: DayAgg) => (useValue ? d.value : d.clicks);
      let cb = 0;
      let ca = 0;
      let cn = 0;
      for (const o of pool) {
        const ob = sumWindow(o.daily.filter((d) => d.date <= matureEnd), bFrom, bTo, pick);
        const oa = sumWindow(o.daily.filter((d) => d.date <= matureEnd), day, aTo, pick);
        if (ob.n >= 7 && oa.n >= 7 && ob.sum > 0) {
          cb += ob.sum / ob.n;
          ca += oa.sum / oa.n;
          cn++;
        }
      }
      const ownB = useValue ? vb : daysB.length ? sumOf(daysB.map((d) => d.clicks)) / daysB.length : 0;
      const ownA = useValue ? va : daysA.length ? sumOf(daysA.map((d) => d.clicks)) / daysA.length : 0;
      const ownRatio = ownB > 0 ? ownA / ownB : null;
      const ctrlRatio = cn >= 2 && cb > 0 ? ca / cb : null;
      let verdict: ControlVerdict = 'none';
      let controlText = cn === 0 ? 'No comparable campaign was left alone around that day, so there is nothing to compare with.' : `Only ${cn} comparable campaign was left alone around that day — at least 2 are needed for a verdict.`;
      if (ctrlRatio !== null && ownRatio !== null && ownRatio > 0 && ctrlRatio > 0) {
        const lo = Math.log(ownRatio);
        const lc = Math.log(ctrlRatio);
        const metric = useValue ? 'sales' : 'clicks';
        if (Math.abs(lc) >= 0.15 && Math.abs(lo - lc) < 0.15) {
          verdict = 'market';
          controlText = `${cn} comparable campaign(s) moved the same way (${metric} ${fmtRatio(ctrlRatio)}) — more likely a market, season or tracking effect than something in this campaign.`;
        } else if (Math.abs(lo - lc) >= 0.25) {
          verdict = 'campaign';
          controlText = `${cn} comparable campaign(s) moved only ${fmtRatio(ctrlRatio)} in ${metric} while this one moved ${fmtRatio(ownRatio)} — specific to this campaign.`;
        } else {
          verdict = 'inconclusive';
          controlText = `${cn} comparable campaign(s) moved ${fmtRatio(ctrlRatio)} in ${metric} vs ${fmtRatio(ownRatio)} here — not clearly different.`;
        }
      }
      const drivers = !v.valuePoor && daysB.length >= 4 && daysA.length >= 4 ? computeDrivers(daysB, daysA, haveActions) : null;
      const lastDays = mature.slice(-7);
      const lastVal = lastDays.length ? sumOf(lastDays.map((d) => d.value)) / lastDays.length : 0;
      const ongoing = va > 0 || vb > 0 ? (va >= vb ? lastVal >= vb + 0.5 * (va - vb) : lastVal <= vb - 0.5 * (vb - va)) : false;
      const downs = series.filter((s) => s.ratio < 1).length;
      const direction: Shift['direction'] = downs === series.length ? 'down' : downs === 0 ? 'up' : 'mixed';
      out.push({
        campaign: v.campaign, day, series, name: shiftName(series, vb > 0 ? va / vb : null), valueBefore: vb, valueAfter: va, impactPerDay: va - vb,
        direction, explainedBy, ledgerText, controlVerdict: verdict, controlText, controlN: cn, controlRatio: ctrlRatio, ownRatio,
        drivers: drivers && drivers.valid ? drivers : null, ongoing
      });
    }
  }
  out.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.campaign < b.campaign ? -1 : 1));
  return out;
}

/** Scans the account total (all value-bearing campaigns summed) — a market, season or tracking move shows here long before it is visible in each noisy campaign. */
function scanAccount(views: CampaignView[], matureEnd: string): MarketEvent[] {
  const sc = views.filter((v) => !v.valuePoor);
  if (sc.length < 3) return [];
  const byDay = new Map<string, DayAgg>();
  for (const v of sc) {
    for (const d of v.daily) {
      if (d.date > matureEnd) continue;
      const a = byDay.get(d.date) ?? { date: d.date, cost: 0, value: 0, conv: 0, clicks: 0, impr: 0, purch: null, lostRank: null, lostBudget: null, searchIS: null, budget: null };
      a.cost += d.cost;
      a.value += d.value;
      a.clicks += d.clicks;
      a.impr += d.impr;
      byDay.set(d.date, a);
    }
  }
  const days = Array.from(byDay.values()).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (days.length < SCAN_MIN_DAYS) return [];
  const raws: RawShift[] = [];
  (['clicks', 'cpc', 'value'] as SeriesKey[]).forEach((k) => {
    if (k === 'value') raws.push(...scanSeries(weeklyValueSeries(days, matureEnd), k, true));
    else raws.push(...scanSeries(buildSeries(days, k), k, false));
  });
  const out: MarketEvent[] = [];
  for (const g of groupRaw(raws)) {
    const { series, day } = summarizeGroup(g);
    const down = series.filter((s) => s.ratio < 1).length * 2 >= series.length;
    const dir: 'up' | 'down' = down ? 'down' : 'up';
    const bFrom = addDays(day, -CTRL_WINDOW);
    const bTo = addDays(day, -1);
    const aTo = addDays(day, CTRL_WINDOW - 1);
    const useValue = series.some((s) => s.key === 'value') || !series.some((s) => s.key === 'clicks');
    const pick = (d: DayAgg) => (useValue ? d.value : d.clicks);
    const movers: string[] = [];
    let comparable = 0;
    for (const v of sc) {
      const dd = v.daily.filter((d) => d.date <= matureEnd);
      const b = sumWindow(dd, bFrom, bTo, pick);
      const a = sumWindow(dd, day, aTo, pick);
      if (b.n < 7 || a.n < 7 || b.sum <= 0) continue;
      comparable++;
      const lr = Math.log((a.sum / a.n + 1e-9) / (b.sum / b.n));
      if ((dir === 'down' && lr <= -0.15) || (dir === 'up' && lr >= 0.15)) movers.push(v.campaign);
    }
    if (comparable < 3) continue;
    const logged = sc.filter((v) => v.clusters.some((c) => c.start >= addDays(day, -7) && c.start <= addDays(day, 1))).length;
    const wide = movers.length >= 0.6 * comparable;
    const name = shiftName(series, null);
    out.push({
      day, campaigns: movers, total: comparable, direction: dir, wide, series, loggedCampaigns: logged,
      text: wide
        ? `The account total shifted ${dir} around ${day} (${name.toLowerCase()}), and ${movers.length} of ${comparable} campaigns moved the same way. A move this wide is rarely one campaign's doing.${logged >= 3 ? ` ${logged} campaigns also had a logged change in the 7 days before, so a bulk edit is the first suspect.` : ' Check tracking, site, stock, promotions and season first.'}`
        : `The account total shifted ${dir} around ${day} (${name.toLowerCase()}), carried by ${movers.length} of ${comparable} campaigns.${logged > 0 ? ` ${logged} campaign(s) had a logged change shortly before.` : ' Nothing was logged shortly before.'}`
    });
  }
  return out.sort((a, b) => (a.day < b.day ? 1 : -1));
}

// ----------------------------------------------------------------------------
// Detectors that are not shifts
// ----------------------------------------------------------------------------

function detectFlags(views: CampaignView[], matureEnd: string, windowDays: number, globalPno: number, id: (p: string) => string): PatternFlag[] {
  const out: PatternFlag[] = [];
  // ---- zero-sales streak -----------------------------------------------------------------
  interface Streak { v: CampaignView; len: number; clicks: number; cost: number; p0: number; prob: number; from: string }
  const streaks: Streak[] = [];
  const eligible: CampaignView[] = [];
  for (const v of views) {
    if (v.valuePoor) continue;
    const mature = v.daily.filter((d) => d.date <= matureEnd && (d.cost > 0 || d.clicks > 0));
    if (mature.length < 21) continue;
    let k = mature.length - 1;
    let clicks = 0;
    let cost = 0;
    while (k >= 0 && mature[k].value <= 0 && mature[k].clicks > 0) {
      clicks += mature[k].clicks;
      cost += mature[k].cost;
      k--;
    }
    const len = mature.length - 1 - k;
    const prior = mature.slice(Math.max(0, k - 27), k + 1).filter((d) => d.clicks > 0);
    if (prior.length < 14) continue;
    const p0 = prior.filter((d) => d.value > 0).length / prior.length;
    if (p0 < 0.5) continue;
    eligible.push(v);
    if (len >= 3 && clicks >= 30) streaks.push({ v, len, clicks, cost, p0, prob: Math.pow(1 - p0, len), from: mature[k + 1].date });
  }
  for (const s of streaks) {
    if (s.prob > 0.005) continue;
    const others = streaks.filter((o) => o.v.campaign !== s.v.campaign && o.prob <= 0.05).length;
    const wide = eligible.length >= 2 && streaks.filter((o) => o.prob <= 0.05).length >= Math.max(2, Math.ceil(0.5 * eligible.length));
    out.push({
      id: id('pat'), kind: 'zeroStreak', campaign: s.v.campaign, tier: 'now',
      title: `${shortName(s.v.campaign)}: no sales for ${s.len} days in a row${wide ? ' — and the same on other campaigns' : ''}`,
      plain: `Since ${s.from} the campaign got ${fmtInt(s.clicks)} clicks and ${fmtInt(s.cost)} CZK of spend but not a single sale, although in the 4 weeks before it had sales on ${Math.round(s.p0 * 100)}% of days. By chance this would happen less than once in ${fmtInt(1 / Math.max(s.prob, 1e-6))} such runs.${wide ? ' When most campaigns stop converting together, it is almost always tracking, the checkout or the site, not the ads.' : ''}`,
      numbers: [`Zero-sales run: ${s.from} → ${matureEnd} (${s.len} days) · ${others} other campaign(s) in a similar run`],
      doThis: 'Check the checkout and the purchase tag first (GA4 / Google Ads conversion status, a test order), then stock, feed disapprovals, landing-page errors. If the site is fine, pause only this campaign\'s spend until you know.',
      rule: 'Re-open the data after the fix; conversions can be back-filled, so do not judge these days later without checking the conversion-time vs click-time setting.',
      impact: s.cost
    });
  }
  // ---- spend spikes -----------------------------------------------------------------------
  for (const v of views) {
    const mature = v.daily.filter((d) => d.date <= matureEnd);
    const recent = mature.filter((d) => d.date > addDays(matureEnd, -30));
    const spikes: DayAgg[] = [];
    for (const d of recent) {
      if (v.clusters.some((c) => c.start <= d.date && c.start >= addDays(d.date, -14))) continue; // explained by a logged change
      const prev = mature.filter((x) => x.date < d.date && x.date >= addDays(d.date, -14) && x.cost > 0).map((x) => x.cost);
      if (prev.length < 7) continue;
      const med = medianOf(prev);
      if (d.cost >= 2.5 * med && d.cost > 0 && (d.value <= 0 || d.cost / d.value > 2 * v.target)) spikes.push(d);
    }
    // three or more spike days in a row are a new level, not a spike
    const isolated = spikes.filter((d) => {
      const near = spikes.filter((o) => Math.abs(daysBetween(o.date, d.date)) <= 1).length;
      return near < 3;
    });
    spikes.length = 0;
    spikes.push(...isolated);
    if (spikes.length > 0 && !v.valuePoor) {
      const extra = sumOf(spikes.map((d) => d.cost));
      out.push({
        id: id('pat'), kind: 'spendSpike', campaign: v.campaign, tier: 'info',
        title: `${shortName(v.campaign)}: ${spikes.length} day(s) of unusually high spend without the sales`,
        plain: `Spend jumped to at least 2.5× its usual level on ${spikes.map((d) => d.date).join(', ')} while PNO on those days was above twice the target. Together ${fmtInt(extra)} CZK.`,
        numbers: spikes.slice(0, 4).map((d) => `${d.date}: cost ${fmtInt(d.cost)}, sales ${fmtInt(d.value)}`),
        doThis: 'Open the day in the change history and the auction insights: a budget or bid edit, a feed/asset change or a new query expansion usually explains it.',
        rule: 'If it repeats, add a daily budget alert / automated rule at 2× the normal daily spend.',
        impact: extra
      });
    }
  }
  // ---- weekday rhythm (account) -------------------------------------------------------------
  const scored = views.filter((v) => !v.valuePoor);
  const last: Record<number, { cost: number; value: number; n: number }> = {};
  for (let i = 0; i < 7; i++) last[i] = { cost: 0, value: 0, n: 0 };
  const from = addDays(matureEnd, -(Math.max(8, Math.min(12, Math.floor(windowDays / 7) * 2)) * 7 - 1));
  const dayTot = new Map<string, { cost: number; value: number }>();
  for (const v of scored) {
    for (const d of v.daily) {
      if (d.date < from || d.date > matureEnd) continue;
      const t = dayTot.get(d.date) ?? { cost: 0, value: 0 };
      t.cost += d.cost;
      t.value += d.value;
      dayTot.set(d.date, t);
    }
  }
  dayTot.forEach((t, date) => {
    const dow = new Date(date + 'T00:00:00Z').getUTCDay();
    last[dow].cost += t.cost;
    last[dow].value += t.value;
    last[dow].n++;
  });
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const rows = Object.keys(last).map((k) => ({ dow: Number(k), ...last[Number(k)] })).filter((r) => r.n >= 6 && r.value > 0);
  if (rows.length === 7) {
    const tot = sumOf(rows.map((r) => r.cost));
    const tv = sumOf(rows.map((r) => r.value));
    const avgV = rows.map((r) => r.value / r.n);
    const ratio = Math.max(...avgV) / Math.min(...avgV);
    const pnos = rows.map((r) => ({ name: names[r.dow], pno: r.cost / r.value, share: r.cost / tot }));
    const bestD = pnos.reduce((m, r) => (r.pno < m.pno ? r : m), pnos[0]);
    const worstD = pnos.reduce((m, r) => (r.pno > m.pno ? r : m), pnos[0]);
    // is the weekday spread more than chance? shuffle the day totals across weekday labels
    const vals: number[] = [];
    const labs: number[] = [];
    dayTot.forEach((t, date) => { vals.push(t.value); labs.push(new Date(date + 'T00:00:00Z').getUTCDay()); });
    const spreadOf = (lab: number[]): number => {
      const s = new Array(7).fill(0);
      const c = new Array(7).fill(0);
      vals.forEach((x, i) => { s[lab[i]] += x; c[lab[i]]++; });
      const m = s.map((x, i) => (c[i] > 0 ? x / c[i] : 0)).filter((x) => x > 0);
      return m.length === 7 ? Math.max(...m) / Math.min(...m) : 1;
    };
    const obs = spreadOf(labs);
    const rngW = mulberry32(5150);
    let ge = 0;
    for (let b = 0; b < 300; b++) {
      const sh = labs.slice();
      for (let i = sh.length - 1; i > 0; i--) {
        const j = Math.floor(rngW() * (i + 1));
        const tmp = sh[i];
        sh[i] = sh[j];
        sh[j] = tmp;
      }
      if (spreadOf(sh) >= obs) ge++;
    }
    const weekdayP = (1 + ge) / 301;
    if (weekdayP <= 0.02 && (ratio >= 1.6 || worstD.pno > 1.5 * bestD.pno)) {
      out.push({
        id: id('pat'), kind: 'weekday', campaign: null, tier: 'info',
        title: `Weekday rhythm: ${names[rows[avgV.indexOf(Math.max(...avgV))].dow]} is the strongest day, ${names[rows[avgV.indexOf(Math.min(...avgV))].dow]} the weakest`,
        plain: `Sales per day differ ${ratio.toFixed(1)}× between the best and the worst weekday (PNO ${fmtPno(bestD.pno, 1)} on ${bestD.name} vs ${fmtPno(worstD.pno, 1)} on ${worstD.name}; account ${fmtPno(tot / tv, 1)}). Judge any change over whole weeks, never over a few days.`,
        numbers: pnos.map((r) => `${r.name}: PNO ${fmtPno(r.pno, 1)} · ${Math.round(r.share * 100)}% of spend`),
        doThis: worstD.pno > 1.5 * bestD.pno && worstD.pno > globalPno ? `Test an ad schedule: lower bids (or budget) on ${worstD.name}, keep or raise them on ${bestD.name}.` : 'No schedule change needed; just read results in full weeks.',
        rule: 'Run the schedule as a 50/50 experiment for at least 3 weeks before keeping it.',
        impact: 0
      });
    }
  }
  return out;
}

// ----------------------------------------------------------------------------
// Response curve (stable periods → sales as a power of spend)
// ----------------------------------------------------------------------------

function fitResponse(v: CampaignView): ResponseCurve | null {
  if (v.valuePoor) return null;
  const pts: ResponsePoint[] = v.regimes
    .filter((r) => r.evaluable && r.days.length >= 5 && r.stats.cpd > 0 && r.stats.vpd > 0)
    .map((r) => ({ label: `${r.start} → ${r.end}`, cost: r.stats.cpd, value: r.stats.vpd, days: r.days.length, current: false }));
  if (pts.length < 4) return null;
  const minC = Math.min(...pts.map((p) => p.cost));
  const maxC = Math.max(...pts.map((p) => p.cost));
  const spread = maxC / minC;
  if (spread < 1.3) return null;
  const w = pts.map((p) => p.days);
  const W = sumOf(w);
  const xs = pts.map((p) => Math.log(p.cost));
  const ys = pts.map((p) => Math.log(p.value));
  const mx = sumOf(xs.map((x, i) => x * w[i])) / W;
  const my = sumOf(ys.map((y, i) => y * w[i])) / W;
  const sxx = sumOf(xs.map((x, i) => w[i] * (x - mx) * (x - mx)));
  const sxy = sumOf(xs.map((x, i) => w[i] * (x - mx) * (ys[i] - my)));
  const syy = sumOf(ys.map((y, i) => w[i] * (y - my) * (y - my)));
  if (sxx <= 0) return null;
  const bRaw = sxy / sxx;
  const b = Math.max(0, Math.min(1.5, bRaw));
  const a = my - b * mx;
  const r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : 0;
  const last = pts[pts.length - 1];
  last.current = true;
  const roasNow = last.value / last.cost;
  const mroas = b * roasNow;
  const breakEven = 1 / v.target;
  const optimalCost = b > 0.05 && b < 0.98 ? Math.pow(Math.exp(a) * b * v.target, 1 / (1 - b)) : null;
  const confidence: Confidence = pts.length >= 6 && r2 >= 0.6 && spread >= 1.6 ? 'medium' : 'low';
  const note = r2 < 0.3
    ? 'Spend and sales are not clearly related across these periods — treat the curve as unusable.'
    : b >= 1
    ? 'Sales grew at least in proportion to spend across the periods — no saturation visible.'
    : `Each +10% of spend brought about +${(b * 10).toFixed(1)}% of sales across the periods.`;
  return { n: pts.length, b, a, r2, points: pts, spread, currentCost: last.cost, currentValue: last.value, mroas, breakEven, optimalCost, confidence, note };
}

function buildPatterns(views: CampaignView[], matureEnd: string, windowDays: number, globalPno: number, haveActions: boolean, id: (p: string) => string): PatternsResult {
  const shifts = scanShifts(views, matureEnd, haveActions);
  const market = scanAccount(views, matureEnd);
  const flags = detectFlags(views, matureEnd, windowDays, globalPno, id);
  return { shifts, market, flags };
}

/** Plan items derived from patterns (kept conservative: only what the evidence supports). */
function patternFindings(P: PatternsResult, views: CampaignView[], id: (p: string) => string): Finding[] {
  const out: Finding[] = [];
  P.flags.forEach((f) => out.push({ id: f.id, tier: f.tier, campaign: f.campaign, title: f.title, plain: f.plain, numbers: f.numbers, doThis: f.doThis, rule: f.rule, confidence: f.tier === 'now' ? 'high' : null, impact: f.impact }));
  P.shifts.forEach((s) => {
    const v = views.find((x) => x.campaign === s.campaign);
    if (!v) return;
    const maxZ = Math.max(...s.series.map((x) => x.z));
    if (s.direction === 'down' && s.explainedBy === null && s.controlVerdict === 'campaign' && (s.series.length >= 2 || s.series.some((x) => x.key === 'value')) && s.ongoing && s.impactPerDay < 0 && maxZ >= 12 && -s.impactPerDay * 28 >= 1000) {
      out.push({
        id: id('pat'), tier: 'week', campaign: s.campaign,
        title: `${shortName(s.campaign)}: unexplained drop from ${s.day} — ${s.name.toLowerCase()}`,
        plain: `Sales fell from about ${fmtInt(s.valueBefore)} to ${fmtInt(s.valueAfter)} CZK per day (${fmtInt(-s.impactPerDay)} CZK/day) and have stayed there. Nothing was changed in this campaign, and comparable campaigns did not drop like this.`,
        numbers: [s.controlText, ...s.series.map((x) => `${x.label}: ${x.before.toFixed(x.key === 'cpc' ? 2 : 0)} → ${x.after.toFixed(x.key === 'cpc' ? 2 : 0)} (${fmtRatio(x.ratio)}; ${x.z.toFixed(1)}× the series' normal noise)`), ...(s.drivers ? ['Why: ' + s.drivers.why] : [])],
        doThis: 'Look outside the campaign settings first: disapproved products / feed errors, landing-page or stock problems, a competitor entering the auctions, a seasonal peak that ended, a tracking change on that day.',
        rule: 'If nothing external explains it within a week and the level does not recover, treat it as the new baseline and re-set the target / budget to it.',
        confidence: 'medium', impact: -s.impactPerDay * 28
      });
    }
  });
  P.market.filter((m) => m.direction === 'down' && m.wide).slice(0, 2).forEach((m) => out.push({
    id: id('pat'), tier: 'info', campaign: null,
    title: `${m.day}: ${m.campaigns.length} of ${m.total} campaigns dropped together`,
    plain: m.text, numbers: [m.series.map((x) => `${x.label}: ${x.before.toFixed(x.key === 'cpc' ? 2 : 0)} → ${x.after.toFixed(x.key === 'cpc' ? 2 : 0)} (${fmtRatio(x.ratio)})`).join(' · '), m.campaigns.map(shortName).join(' · ')],
    doThis: 'Do not blame the individual campaign settings for this period; check account-wide causes first.', rule: '', confidence: null, impact: 0
  }));
  views.forEach((v) => {
    const c = v.curve;
    if (c && c.confidence === 'medium' && c.optimalCost !== null && c.mroas < c.breakEven * 0.85 && c.optimalCost < c.currentCost * 0.85) {
      out.push({
        id: id('pat'), tier: 'week', campaign: v.campaign,
        title: `${shortName(v.campaign)}: the last CZK of spend does not pay — saturation`,
        plain: `Across ${c.n} stable periods, sales grew only about ${(c.b * 10).toFixed(1)}% for every +10% of spend (elasticity ${c.b.toFixed(2)}). At today's ${fmtInt(c.currentCost)} CZK/day the marginal ROAS is about ${c.mroas.toFixed(2)}, below the break-even ${c.breakEven.toFixed(2)}.`,
        numbers: [`Fitted spend where marginal ROAS = break-even: about ${fmtInt(c.optimalCost)} CZK/day (now ${fmtInt(c.currentCost)})`, `Fit: ${c.n} periods, R² ${c.r2.toFixed(2)}, spend range ×${c.spread.toFixed(1)}`],
        doThis: `Trim the budget step by step toward ${fmtInt(c.optimalCost)} CZK/day (≤ 20 % per step), reading each step over 7–14 days.`,
        rule: 'Indicative: the periods differ in season and set-up, not only in spend. Stop trimming when sales fall faster than spend.',
        confidence: 'low', impact: Math.max(0, (c.currentCost - c.optimalCost) * (1 - c.mroas / c.breakEven)) * 28 * 0.2
      });
    }
  });
  return out;
}
// ============================================================================
// ENGINE · PART D — scorecard, account view, findings (the action plan)
// ============================================================================

type Tier = 'now' | 'week' | 'wait' | 'reuse' | 'avoid' | 'info';

type StatusKey = 'early' | 'ontrack' | 'watch' | 'worse' | 'stoploss';

interface FindingStatus {
  key: StatusKey;
  label: string;
}

interface Finding {
  id: string;
  tier: Tier;
  campaign: string | null;
  title: string;
  plain: string;
  numbers: string[];
  doThis: string;
  rule: string;
  confidence: Confidence | null;
  impact: number; // CZK, used for ranking inside a tier
  status?: FindingStatus; // live read of a pending change (hands-off items)
  segment?: SegKey;
  want?: Partial<Record<LeverKind, LeverVal>>; // lever values the advice asks for (used to check follow-up)
}

interface CampaignView {
  campaign: string;
  state: string | null;
  type: string | null;
  bidType: string | null;
  troasNow: number | null;
  budgetNow: number | null;
  valuePoor: boolean;
  drivers: Drivers | null; // last window vs the window before
  target: number; // PNO this campaign is judged against (segment KPI translated to PNO)
  targetText: string;
  targetNote: string | null;
  segment: SegKey;
  segAssign: SegAssign | null;
  cType: CampType;
  isW: number | null; // impression share over the scorecard window (impression-weighted)
  lostRankW: number | null;
  lostBudgetW: number | null;
  cpa: number | null; // cost per purchase (per conversion without file 4) over the window
  curve: ResponseCurve | null;
  aov: number | null; // value per order over mature days (purchases if known)
  activeRecently: boolean;
  daily: DayAgg[];
  clusters: Cluster[];
  regimes: Regime[];
  transitions: Transition[];
  win: Stats; // scorecard window (mature days)
  all: Stats; // whole period (mature days)
  latest: { n: number; cost: number; value: number }; // lag-window days (not final)
  excess: number; // cost − target × value inside the window
  beCpc: number | null;
  cpcHeadroom: number | null;
  microShare: number | null; // share of conversions that are not purchases (needs conversion-action file)
  freshClusters: Cluster[];
  decisionDate: string | null;
}

interface WeeklyRow {
  start: string;
  end: string;
  cost: number;
  value: number;
  conv: number;
  pno: number;
  roas: number | null;
  immature: boolean;
}

interface BundleDay {
  day: string;
  campaigns: string[];
  spendShare: number;
}

interface Params {
  target: number;
  lag: number;
  windowDays: number;
  seg?: SegmentConfig | null;
}

interface Inputs {
  perf: PerfRow[];
  actions: ConvActionRow[] | null;
  campaigns: CampaignInfo[] | null;
  ledger: LedgerEntry[];
}

interface Analysis {
  params: Params;
  minDay: string;
  maxDay: string;
  matureEnd: string;
  windowStart: string;
  haveActions: boolean;
  campaigns: CampaignView[];
  account: {
    cost: number;
    value: number;
    pno: number;
    roas: number | null;
    excess: number;
    worst: { campaign: string; pno: number; roas: number | null } | null;
    exWorstPno: number | null;
  };
  weekly: WeeklyRow[];
  segEnabled: boolean;
  segments: SegmentRollup[];
  patterns: PatternsResult;
  findings: Finding[];
  bundles: BundleDay[];
  dayChanges: DayChange[];
  warnings: string[];
}

const TIER_ORDER: Tier[] = ['now', 'week', 'wait', 'reuse', 'avoid', 'info'];
const CONF_RANK: Record<Confidence, number> = { high: 3, medium: 2, low: 1 };

function shortName(c: string): string {
  return c.replace(/^D-(SEA|SHO):\s*/, '').replace(/^PMax:\s*D-(SEA|SHO):\s*/, 'PMax: ');
}

function pctInt(x: number | null): string {
  return x === null || !Number.isFinite(x) ? 'n/a' : Math.round(x * 100) + '%';
}

function leverToText(kind: LeverKind, v: LeverVal | undefined): string {
  if (v === undefined) return 'unknown';
  if (kind === 'budget') return typeof v === 'number' ? fmtInt(v) + ' CZK/day' : 'unknown';
  if (kind === 'troas') return v === null ? 'no target ROAS' : fmtRoasPct(v);
  if (kind === 'aimax') return v ? 'AI Max ON' : 'AI Max OFF';
  return String(v);
}

function lastEventDay(events: LedgerEvent[], campaign: string, kind: LeverKind): string | null {
  let d: string | null = null;
  for (const e of events) if (e.campaign === campaign && e.kind === kind) d = e.day;
  return d;
}

// ============================================================================
// analyze()
// ============================================================================

function analyze(inputs: Inputs, params: Params): Analysis {
  const segCfg = params.seg && params.seg.enabled ? params.seg : null;
  const warnings: string[] = [];
  const { perf } = inputs;
  const minDay = perf.reduce((m, r) => (r.date < m ? r.date : m), perf[0].date);
  const maxDay = perf.reduce((m, r) => (r.date > m ? r.date : m), perf[0].date);
  const matureEnd = addDays(maxDay, -params.lag);
  let windowStart = addDays(matureEnd, -(params.windowDays - 1));
  if (windowStart < minDay) windowStart = minDay;

  const info = new Map<string, CampaignInfo>();
  (inputs.campaigns ?? []).forEach((c) => info.set(c.campaign, c));
  const known = new Set(perf.map((r) => r.campaign));
  const events = extractEvents(inputs.ledger, known);
  const dayChanges = buildDayChanges(events);
  const clustersBy = buildClusters(dayChanges);
  const dailyBy = buildDailyByCampaign(perf, inputs.actions, events, info);
  const typeOf = new Map<string, string | null>();
  perf.forEach((r) => { if (!typeOf.has(r.campaign) || typeOf.get(r.campaign) === null) typeOf.set(r.campaign, r.type ?? info.get(r.campaign)?.type ?? null); });
  const assigns = segCfg ? assignSegments(Array.from(known).map((c) => ({ campaign: c, type: typeOf.get(c) ?? null })), segCfg) : null;

  // ---- coverage checks ------------------------------------------------------
  const ledgerMin = inputs.ledger.reduce<string | null>((m, e) => (m === null || e.day < m ? e.day : m), null);
  if (ledgerMin && ledgerMin > addDays(minDay, 3)) {
    warnings.push(`Change history starts ${ledgerMin}, performance data starts ${minDay}. Changes before ${ledgerMin} are invisible, so the oldest regime may hide undocumented changes.`);
  }
  if (known.size <= 1) warnings.push('The performance export contains only one campaign. Re-export without a campaign filter — the account-level view and most findings need all campaigns.');
  const unknownLedger = new Set(events.map((e) => e.campaign).filter((c) => !known.has(c)));
  if (unknownLedger.size > 0) {
    warnings.push(`${unknownLedger.size} campaign(s) in the change history have no rows in the performance export (paused/removed or filtered out): ${Array.from(unknownLedger).slice(0, 4).map(shortName).join(', ')}${unknownLedger.size > 4 ? ', …' : ''}.`);
  }
  if (!inputs.actions) warnings.push('No conversion-action file: purchases vs. micro-conversions (calls, directions, store visits) cannot be separated. Value-based PNO/ROAS is still valid.');
  if (!inputs.campaigns) warnings.push('No campaign table: budgets before the first logged budget change and current bidding settings are unknown.');
  if (inputs.campaigns) {
    known.forEach((c) => {
      const be2 = budgetEvents(events, c);
      const ci = info.get(c);
      if (be2.length && ci?.budget != null) {
        const last = be2[be2.length - 1].to as number;
        if (Math.abs(last / ci.budget - 1) > 0.02) warnings.push(`Budget mismatch for "${shortName(c)}": change history ends at ${fmtInt(last)}, campaign table says ${fmtInt(ci.budget)}.`);
      }
    });
  }

  // ---- per-campaign view ------------------------------------------------------
  const views: CampaignView[] = [];
  let seed = 1000;
  dailyBy.forEach((daily, campaign) => {
    seed += 17;
    const ci = info.get(campaign);
    const clusters = clustersBy.get(campaign) ?? [];
    const matureDays = daily.filter((d) => d.date <= matureEnd);
    const totalConv = sumOf(matureDays.map((d) => d.conv));
    const totalVal = sumOf(matureDays.map((d) => d.value));
    const valuePoor = totalConv >= 50 && totalVal / totalConv < 50;
    const orders = inputs.actions ? sumOf(matureDays.map((d) => d.purch ?? 0)) : totalConv;
    const aov = orders > 0 && totalVal > 0 ? totalVal / orders : null;
    const sa = assigns ? assigns.get(campaign) ?? null : null;
    const seg: SegKey = sa ? sa.segment : 'NONE';
    const tg = segmentTarget(seg, segCfg, params.target, aov);
    const t = tg.pno;
    const regimes = buildRegimes(campaign, daily, clusters, dayChanges, events, matureEnd, seed);
    const transitions = buildTransitions(regimes, clusters, events, valuePoor, t, seed * 3, aov);
    const haveActions = inputs.actions !== null;
    if (!valuePoor) transitions.forEach((tr) => { tr.drivers = computeDrivers(tr.from.days, tr.to.days, haveActions); });
    const winDays = matureDays.filter((d) => d.date >= windowStart);
    const prevStart = addDays(windowStart, -params.windowDays);
    const prevDays = matureDays.filter((d) => d.date >= prevStart && d.date < windowStart);
    const winDrivers = valuePoor || prevDays.length < 4 || winDays.length < 4 ? null : computeDrivers(prevDays, winDays, haveActions);
    const rng = mulberry32(seed + 5);
    const win = computeStats(winDays, rng);
    const all = computeStats(matureDays, rng);
    const dsW = driverSide(winDays, haveActions);
    const ordersW = dsW ? dsW.orders * dsW.n : 0;
    const lagDays = daily.filter((d) => d.date > matureEnd);
    const fresh = clusters.filter((c) => c.end >= addDays(maxDay, -13));
    const lastEnd = clusters.length ? clusters[clusters.length - 1].end : null;
    const budgetEv = budgetEvents(events, campaign);
    const budgetNow = ci?.budget ?? (budgetEv.length ? (budgetEv[budgetEv.length - 1].to as number) : null);
    const beCpc = win.vpc !== null ? t * win.vpc : null;
    const microShare = inputs.actions && win.conv > 0 && win.purch !== null ? Math.max(0, 1 - win.purch / win.conv) : null;
    views.push({
      campaign,
      state: daily[daily.length - 1] ? perf.filter((r) => r.campaign === campaign).slice(-1)[0]?.state ?? ci?.state ?? null : null,
      type: perf.find((r) => r.campaign === campaign)?.type ?? ci?.type ?? null,
      bidType: ci?.bidType ?? null,
      troasNow: (lastLeverTo(events, campaign, 'troas') as number | null | undefined) ?? ci?.troas ?? null,
      budgetNow,
      valuePoor, aov, drivers: winDrivers,
      target: t, targetText: tg.text, targetNote: tg.note, segment: seg, segAssign: sa,
      cType: campTypeOf(typeOf.get(campaign) ?? null),
      isW: dsW && dsW.is !== null ? dsW.is : win.searchIS,
      lostRankW: dsW && dsW.is !== null ? dsW.lostRank : win.lostRank,
      lostBudgetW: dsW && dsW.is !== null ? dsW.lostBudget : win.lostBudget,
      cpa: ordersW > 0 ? win.cost / ordersW : null,
      curve: null,
      activeRecently: daily.some((d) => d.date > addDays(maxDay, -3) && d.cost > 0),
      daily, clusters, regimes, transitions, win, all,
      latest: { n: lagDays.length, cost: sumOf(lagDays.map((d) => d.cost)), value: sumOf(lagDays.map((d) => d.value)) },
      excess: win.cost - t * win.value,
      beCpc,
      cpcHeadroom: beCpc !== null && win.cpc ? beCpc / win.cpc - 1 : null,
      microShare,
      freshClusters: fresh,
      decisionDate: fresh.length && lastEnd ? addDays(lastEnd, 14) : null
    });
  });
  views.sort((a, b) => b.win.cost - a.win.cost);

  // ---- account ---------------------------------------------------------------
  const scored = views.filter((v) => !v.valuePoor && v.win.n > 0);
  const aCost = sumOf(scored.map((v) => v.win.cost));
  const aValue = sumOf(scored.map((v) => v.win.value));
  const worst = scored.length ? scored.reduce((m, v) => (v.excess > m.excess ? v : m), scored[0]) : null;
  const exCost = worst ? aCost - worst.win.cost : null;
  const exVal = worst ? aValue - worst.win.value : null;
  const account = {
    cost: aCost, value: aValue,
    pno: aValue > 0 ? aCost / aValue : Infinity,
    roas: aCost > 0 ? aValue / aCost : null,
    excess: sumOf(scored.map((v) => v.excess)),
    worst: worst && worst.excess > 0 ? { campaign: worst.campaign, pno: worst.win.pno, roas: worst.win.roas } : null,
    exWorstPno: worst && exCost !== null && exVal !== null && exVal > 0 ? exCost / exVal : null
  };

  // ---- weekly (blocks of 7 days counted back from the last day) ------------------
  const valuePoorSet = new Set(views.filter((v) => v.valuePoor).map((v) => v.campaign));
  const weekly: WeeklyRow[] = [];
  const totalDays = daysBetween(minDay, maxDay) + 1;
  const nWeeks = Math.floor(totalDays / 7);
  for (let k = nWeeks - 1; k >= 0; k--) {
    const end = addDays(maxDay, -7 * k);
    const start = addDays(end, -6);
    const rows = perf.filter((r) => r.date >= start && r.date <= end && !valuePoorSet.has(r.campaign));
    const cost = sumOf(rows.map((r) => r.cost));
    const value = sumOf(rows.map((r) => r.value));
    weekly.push({ start, end, cost, value, conv: sumOf(rows.map((r) => r.conv)), pno: value > 0 ? cost / value : Infinity, roas: cost > 0 ? value / cost : null, immature: end > matureEnd });
  }

  // ---- bundle days (many campaigns changed at once → confounded readings) ---------
  const bundles: BundleDay[] = [];
  const changeDays = new Map<string, Set<string>>();
  clustersBy.forEach((list, c) => {
    list.forEach((cl) => {
      for (let d = cl.start; d <= cl.end; d = addDays(d, 1)) {
        const s = changeDays.get(d) ?? new Set<string>();
        s.add(c);
        changeDays.set(d, s);
      }
    });
  });
  changeDays.forEach((set, day) => {
    if (day < addDays(maxDay, -30)) return;
    const dayRows = perf.filter((r) => r.date === day);
    const tot = sumOf(dayRows.map((r) => r.cost));
    const ch = sumOf(dayRows.filter((r) => set.has(r.campaign)).map((r) => r.cost));
    if (set.size >= 3 && tot > 0 && ch / tot >= 0.6) bundles.push({ day, campaigns: Array.from(set), spendShare: ch / tot });
  });
  bundles.sort((a, b) => (a.day < b.day ? 1 : -1));

  views.forEach((v) => { v.curve = fitResponse(v); });
  let pseq = 0;
  const pid = (p: string) => `${p}-p${++pseq}`;
  const patterns = buildPatterns(views, matureEnd, params.windowDays, params.target, inputs.actions !== null, pid);
  const findings = buildFindings(views, events, dayChanges, bundles, params, maxDay, inputs.actions !== null, segCfg);
  {
    const segOf2 = new Map(views.map((v) => [v.campaign, v.segment] as [string, SegKey]));
    const extra = patternFindings(patterns, views, pid);
    extra.forEach((f) => { if (f.campaign) f.segment = segOf2.get(f.campaign); });
    findings.push(...extra);
    findings.sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier) || b.impact - a.impact);
  }
  const segments = segCfg ? buildSegmentRollups(views, segCfg, params.target) : [];

  return {
    params, minDay, maxDay, matureEnd, windowStart, haveActions: inputs.actions !== null, campaigns: views, account, weekly,
    segEnabled: segCfg !== null, segments, patterns,
    findings, bundles, dayChanges, warnings
  };
}

// ============================================================================
// Findings
// ============================================================================

function buildFindings(
  views: CampaignView[],
  events: LedgerEvent[],
  dayChanges: DayChange[],
  bundles: BundleDay[],
  params: Params,
  maxDay: string,
  haveActions: boolean,
  segCfg: SegmentConfig | null
): Finding[] {
  const W = params.windowDays;
  const out: Finding[] = [];
  const usedTransitions = new Set<Transition>();
  let seq = 0;
  const id = (p: string) => `${p}-${++seq}`;
  const restoredBudget = new Map<string, number>();

  const periodLine = (label: string, r: Regime) =>
    `${label} ${r.start} → ${r.end} (${r.stats.n} days, budget ${r.stats.budget !== null ? fmtInt(r.stats.budget) : 'n/a'}): PNO ${fmtPno(r.stats.pno)}${fmtPnoRange(r.stats)} · ROAS ${fmtRoas(r.stats.roas)}`;

  for (const v of views) {
    const t = v.target;
    const be = 1 / t;
    const stopA = t + 0.05;
    const stopB = t + 0.15;
    const cn = shortName(v.campaign);
    const evaluable = v.regimes.filter((r) => r.evaluable);

    // ---------- NOW: roll back to the best proven setup --------------------------
    if (!v.valuePoor && evaluable.length >= 2) {
      const L = evaluable[evaluable.length - 1];
      const earlier = evaluable.filter((r) => r.index < L.index && r.days.length >= 5 && r.stats.pno <= t);
      const G = earlier.length ? earlier.reduce((m, r) => (r.stats.pno < m.stats.pno ? r : m), earlier[0]) : null;
      const bad = L.stats.pno > t * 1.15 && ((L.stats.pnoLo !== null && L.stats.pnoLo > t) || L.stats.pno > t * 1.5);
      const histL = v.regimes.filter((r) => r.index < L.index).flatMap((r) => r.days);
      const pL = permP(histL, L.days, t, mulberry32(4242 + L.index));
      const thin = lacksEvidence(L.stats.cost, v.aov, t);
      const unsure = thin || pL === null || pL > P_ACT;
      if (G && bad && unsure && v.win.pno > t * 1.15 && v.excess > 500 && v.activeRecently && v.freshClusters.length === 0) {
        const eo = expectedOrders(L.stats.cost, v.aov, t) ?? 0;
        out.push({
          id: id('wait'), tier: 'wait', campaign: v.campaign,
          title: `${cn}: looks bad, but the evidence is too thin to act on`,
          plain: thin
            ? `The latest stable period (${L.start} → ${L.end}, ${L.stats.n} days) shows PNO ${fmtPno(L.stats.pno)}, but ${fmtInt(L.stats.cost)} CZK of spend would bring only about ${eo.toFixed(1)} orders even at the target — ${MIN_EXPECTED_ORDERS}+ are needed for a reliable read. With so few orders one big basket more or less flips the result.`
            : `The latest stable period (${L.start} → ${L.end}, ${L.stats.n} days) shows PNO ${fmtPno(L.stats.pno)} and is worse than the campaign's own history, but not by enough to rule out bad luck (chance of seeing this by luck: ${fmtChance(pL)}). Campaigns with few, large orders have streaks like this and often recover without any change.`,
          numbers: [periodLine('Latest period:', L), periodLine('Best proven period:', G)],
          doThis: 'Change nothing yet. Re-export in about 7 days; if the picture is still bad with enough orders the roll-back item will appear.',
          rule: `Act when the period reaches ~${MIN_EXPECTED_ORDERS} expected orders at target, or immediately if the account owner sees a tracking / stock problem.`,
          confidence: null, impact: v.excess,
          status: { key: 'early', label: thin ? `Too early — about ${eo.toFixed(1)} of ${MIN_EXPECTED_ORDERS} orders needed` : `Not conclusive — chance of bad luck ${fmtChance(pL)}` }
        });
      }
      if (G && bad && !unsure && v.win.pno > t * 1.15 && v.excess > 500 && v.activeRecently) {
        const fresh = v.freshClusters.length > 0;
        const parts: string[] = [];
        const budgetCur = v.budgetNow;
        let hedge: number | null = null;
        const want: Partial<Record<LeverKind, LeverVal>> = {};
        if (G.stats.budget !== null && budgetCur !== null && budgetCur > G.stats.budget * 1.15) {
          hedge = fresh ? Math.round((G.stats.budget * 1.5) / 10) * 10 : Math.round(G.stats.budget / 10) * 10;
          restoredBudget.set(v.campaign, hedge);
          want.budget = hedge;
          parts.push(`Daily budget ${fmtInt(budgetCur)} → ${fmtInt(hedge)} CZK${fresh ? ` (proven level was ${fmtInt(G.stats.budget)}; the extra 50 % keeps the newest test alive)` : ''}`);
        }
        (['troas', 'bidstrat', 'aimax'] as LeverKind[]).forEach((k) => {
          const cur = k === 'troas' ? v.troasNow : lastLeverTo(events, v.campaign, k);
          const was = G.levers[k];
          const le = lastEventDay(events, v.campaign, k);
          const isFresh = le !== null && le >= addDays(maxDay, -13);
          if (was === undefined || cur === undefined || isFresh) return;
          const same = k === 'aimax' ? Boolean(cur) === Boolean(was) : sameLever(cur as LeverVal, was);
          if (!same) want[k] = was as LeverVal;
          if (!same) parts.push(`${k === 'troas' ? 'Target ROAS' : k === 'bidstrat' ? 'Bidding' : 'AI Max'}: ${leverToText(k, cur as LeverVal)} → ${leverToText(k, was)}`);
        });
        const evid = v.transitions.filter((tr) => tr.verdict === 'revert' && tr.stillActive && tr.to.index > G.index && tr.to.index <= L.index && (tr.confidence === 'high' || tr.confidence === 'medium'));
        evid.forEach((tr) => usedTransitions.add(tr));
        const conf: Confidence = evid.some((tr) => tr.confidence === 'high') ? 'high' : 'medium';
        out.push({
          id: id('now'), tier: 'now', campaign: v.campaign,
          title: `${cn}: roll back to the setup that worked (${G.start} → ${G.end})`,
          plain: `Over the last ${W} days it spent ${fmtInt(v.win.cost)} CZK for ${fmtInt(v.win.value)} CZK of sales — PNO ${fmtPno(v.win.pno)}, ROAS ${fmtRoas(v.win.roas)} against your ${Math.round(t * 100)}% / ${be.toFixed(2)} target. That is about ${fmtInt(v.excess)} CZK more than the target allows.`,
          numbers: [
            periodLine('Best proven period:', G),
            periodLine('Latest evaluated period:', L),
            `Chance that this period is just bad luck versus the campaign's own history: ${fmtChance(pL)}`,
            ...evid.flatMap((tr) => [`${tr.clusterStart}: ${tr.changes.join(' · ')} → ${tr.reason}`, ...(tr.drivers && tr.drivers.valid ? ['Why: ' + tr.drivers.why] : [])]),
            ...(fresh && v.freshClusters.length ? [`Newer changes (${v.freshClusters.map((c) => c.start).join(', ')}) are too fresh to judge — see the "hands off" item.`] : [])
          ],
          doThis: parts.length ? parts.join(' · ') : `Undo the changes made after ${G.end}: ${Array.from(new Set(v.clusters.filter((c) => c.start > G.end).flatMap((c) => c.changes))).slice(0, 5).join('; ')}.`,
          rule: `Re-check after 14 days. Step the budget up again only in steps of ≤30 % and keep a step only if the extra spend returns ROAS ≥ ${be.toFixed(2)} (break-even for PNO ${Math.round(t * 100)}%).`,
          confidence: conf, impact: v.excess, want: Object.keys(want).length ? want : undefined
        });
      }
    }

    // ---------- NOW: chronic loser → pause (a fresh test is handled by the "hands off" item) ----
    const chronic = !v.valuePoor && v.all.cost >= 1500 && v.all.pno > 2 * t && !v.regimes.some((r) => r.days.length >= 5 && r.stats.pno <= t);
    if (chronic && v.activeRecently && v.freshClusters.length === 0 && !lacksEvidence(v.all.cost, v.aov, t)) {
      const rc = v.latest.n > 0 ? v.latest.cost / v.latest.n : v.all.cpd;
      out.push({
        id: id('now'), tier: 'now', campaign: v.campaign,
        title: `${cn}: pause it`,
        plain: `Over the whole period it spent ${fmtInt(v.all.cost)} CZK for ${fmtInt(v.all.value)} CZK of sales — PNO ${fmtPno(v.all.pno)}, ROAS ${fmtRoas(v.all.roas)}. No period with any setup reached your ${Math.round(t * 100)}% target.`,
        numbers: v.regimes.filter((r) => r.days.length >= 3).slice(-4).map((r) => periodLine(r.changes.length ? r.changes.slice(0, 2).join(' · ') + ':' : 'Baseline:', r)),
        doThis: `Pause the campaign (current run-rate about ${fmtInt(rc)} CZK/day). Relaunch only as a capped test with a written success rule.`,
        rule: `Relaunch condition: a test of ≥ 7 days at PNO ≤ ${Math.round(t * 100)}%.`,
        confidence: v.all.n >= 14 ? 'medium' : 'low', impact: rc * W
      });
    }

    // ---------- WEEK: rank-limited winner → scale via bids/targets -----------------
    if (v.segment !== 'ST' && !v.valuePoor && v.win.n >= 14 && v.win.pno <= 0.85 * t && (v.win.lostRank ?? 0) >= 0.2 && (v.win.util === null || v.win.util < 0.85) && v.win.value > 0) {
      const surplus = t * v.win.value - v.win.cost;
      const hasTroas = v.troasNow !== null || /roas/i.test(v.bidType ?? '');
      const manual = /manual|cpc \(enhanced\)/i.test(v.bidType ?? '');
      const how = hasTroas
        ? `Lower the target ROAS in steps of ~10 % (now ${v.troasNow !== null ? Math.round(v.troasNow * 100) + '%' : 'set'}; do not go below ${Math.round(be * 100)} %, the break-even).`
        : manual
          ? 'Raise max CPC by 10–15 % on the keywords that already convert.'
          : 'Make bidding more aggressive (lower the target / raise bids) in small steps.';
      const waitTxt = v.decisionDate ? ` Start after ${v.decisionDate} — recent changes are still being read.` : '';
      out.push({
        id: id('week'), tier: 'week', campaign: v.campaign,
        title: `${cn}: grow it through bids/targets — not budget`,
        plain: `PNO ${fmtPno(v.win.pno)} (ROAS ${fmtRoas(v.win.roas)}) against a ${Math.round(t * 100)}% target leaves about ${fmtInt(surplus)} CZK of headroom over ${W} days. It loses ${pctInt(v.win.lostRank)} of impressions to ad rank but only ${pctInt(v.win.lostBudget)} to budget, and uses ${pctInt(v.win.util)} of its budget — so more budget will not bring more traffic.`,
        numbers: [
          v.beCpc !== null && v.win.cpc !== null ? `Break-even CPC at PNO ${Math.round(t * 100)}%: ${v.beCpc.toFixed(2)} vs actual ${v.win.cpc.toFixed(2)} (headroom ${v.cpcHeadroom !== null ? (v.cpcHeadroom >= 0 ? '+' : '') + Math.round(v.cpcHeadroom * 100) + '%' : 'n/a'})` : 'CPC data unavailable',
          `Last ${W} days: cost ${fmtInt(v.win.cost)} · value ${fmtInt(v.win.value)} · ${v.win.n} days`
        ],
        doThis: how + waitTxt,
        rule: `Run it as a 50/50 campaign experiment for 14 days. Stop-loss: 7-day PNO > ${Math.round(stopA * 100)}% → roll back. Keep it only if the extra spend returns ROAS ≥ ${be.toFixed(2)}.`,
        confidence: 'medium', impact: surplus
      });
    }

    // ---------- WEEK: budget-bound winner → raise the budget in steps ----------------
    {
      const lastEval = evaluable.length ? evaluable[evaluable.length - 1] : null;
      const rankLimited = (v.win.lostRank ?? 0) >= 0.2 && (v.win.util === null || v.win.util < 0.85);
      const budgetBound = (v.win.lostBudget ?? 0) >= 0.1 || (v.win.util !== null && v.win.util >= 0.95);
      if (v.segment !== 'ST' && !v.valuePoor && !rankLimited && budgetBound && v.win.n >= 14 && v.win.pno <= 0.85 * t && v.win.value > 0 && (!lastEval || lastEval.stats.pno <= t) && v.budgetNow !== null) {
        const surplus = t * v.win.value - v.win.cost;
        const next = Math.round((v.budgetNow * 1.2) / 10) * 10;
        const waitTxt = v.decisionDate ? ` Start after ${v.decisionDate} — recent changes are still being read.` : '';
        out.push({
          id: id('week'), tier: 'week', campaign: v.campaign,
          title: `${cn}: it is budget-bound and profitable — raise the budget in steps`,
          plain: `PNO ${fmtPno(v.win.pno)} (ROAS ${fmtRoas(v.win.roas)}) against a ${Math.round(t * 100)}% target, and it spends ${pctInt(v.win.util)} of its budget${v.win.lostBudget !== null ? `, losing ${pctInt(v.win.lostBudget)} of impressions to budget` : ''}. About ${fmtInt(surplus)} CZK of headroom over ${W} days.`,
          numbers: [`Last ${W} days: cost ${fmtInt(v.win.cost)} · value ${fmtInt(v.win.value)} · ${v.win.n} days`, `Current daily budget ${fmtInt(v.budgetNow)} CZK`],
          doThis: `Raise the daily budget ${fmtInt(v.budgetNow)} → ${fmtInt(next)} CZK (+20 %), one step, no other change in the same campaign.${waitTxt}`,
          rule: `Read after 7–14 days. Keep the step if the extra spend returns ROAS ≥ ${be.toFixed(2)}; otherwise go back. Next step only after a clean read.`,
          confidence: 'medium', impact: surplus
        });
      }
    }

    // ---------- WEEK: micro-conversions mixed into conversion counts ---------------
    if (haveActions && !v.valuePoor && v.microShare !== null && v.microShare >= 0.25 && v.win.conv >= 20) {
      out.push({
        id: id('week'), tier: 'week', campaign: v.campaign,
        title: `${cn}: micro-conversions are mixed into the conversion counts`,
        plain: `${pctInt(v.microShare)} of this campaign's conversions in the last ${W} days are not purchases (calls, directions, store visits). Conversions, CPA and conversion rate in Ads are inflated; value-based PNO/ROAS stays correct.`,
        numbers: [`Conversions ${v.win.conv.toFixed(1)}, of which purchases ${v.win.purch !== null ? v.win.purch.toFixed(1) : 'n/a'}`],
        doThis: 'In Goals, keep Purchase as the only primary action for this campaign; set calls / directions / store visits to secondary.',
        rule: 'Judge the campaign on value-based PNO / ROAS only.',
        confidence: 'high', impact: 0
      });
    }

    // ---------- WEEK: value-poor (micro-conversion) campaigns ------------------------
    if (v.valuePoor) {
      const regs = v.regimes.filter((r) => r.days.length >= 5 && r.stats.costPerConv !== null);
      const best = regs.length ? regs.reduce((m, r) => ((r.stats.costPerConv as number) < (m.stats.costPerConv as number) ? r : m), regs[0]) : null;
      const worstR = regs.length ? regs.reduce((m, r) => ((r.stats.costPerConv as number) > (m.stats.costPerConv as number) ? r : m), regs[0]) : null;
      out.push({
        id: id('week'), tier: 'week', campaign: v.campaign,
        title: `${cn}: no real value on its conversions — judge it by cost per conversion`,
        plain: `Conversions here are worth ~${fmtRoas(v.all.conv > 0 ? v.all.value / v.all.conv : null)} CZK each (directions, calls, store visits), so PNO/ROAS (${fmtPno(v.win.pno)} / ${fmtRoas(v.win.roas)}) say nothing about profitability. It cost ${fmtInt(v.win.cost)} CZK in ${W} days at ${v.win.costPerConv !== null ? v.win.costPerConv.toFixed(1) : 'n/a'} CZK per conversion.`,
        numbers: [
          ...(best ? [`Healthiest period: ${best.start} → ${best.end}: ${(best.stats.costPerConv as number).toFixed(1)} CZK per conversion, ${best.stats.convPd.toFixed(0)} conversions/day`] : []),
          ...(worstR && worstR !== best ? [`Worst period: ${worstR.start} → ${worstR.end}: ${(worstR.stats.costPerConv as number).toFixed(1)} CZK per conversion, ${worstR.stats.convPd.toFixed(1)} conversions/day`] : [])
        ],
        doThis: 'Agree with the client what a store visit / directions click is worth. Until then keep Maximize conversions with a daily cap and never use value-based bidding or a target ROAS on 1-CZK conversions.',
        rule: best ? `Treat cost per conversion above ${((best.stats.costPerConv as number) * 2.5).toFixed(0)} CZK (2.5× the healthy period) as a signal to roll the last change back.` : 'Set a cost-per-conversion ceiling once you have a healthy period.',
        confidence: 'medium', impact: 0
      });
    }

    // ---------- WAIT: fresh changes ---------------------------------------------------
    if (v.freshClusters.length > 0 && v.decisionDate) {
      const first = v.freshClusters[0];
      const lastFresh = v.freshClusters[v.freshClusters.length - 1];
      const prior: string[] = [];
      const seen = new Set<LeverKind>();
      for (const c of v.freshClusters) {
        (Object.keys(c.levers) as LeverKind[]).forEach((k) => {
          if (seen.has(k)) return;
          seen.add(k);
          const lc = c.levers[k]!;
          if (k === 'budget') {
            const rb = restoredBudget.get(v.campaign);
            prior.push(rb !== undefined ? `budget ${fmtInt(rb)} (see the roll-back item)` : `budget ${leverToText('budget', lc.from)}`);
          } else if (k === 'aimax') prior.push(leverToText('aimax', lc.from === null ? false : lc.from));
          else prior.push(`${k === 'troas' ? 'target ROAS' : 'bidding'} ${leverToText(k, lc.from)}`);
        });
      }
      const sinceMature = v.regimes.length ? v.regimes[v.regimes.length - 1] : null;
      const since = sinceMature && sinceMature.start > lastFresh.end ? sinceMature : null;
      const beforeR = [...v.regimes].reverse().find((r) => r.end < first.start && r.evaluable) ?? null;
      const beforeTxt = beforeR
        ? v.valuePoor
          ? `Period before the first fresh change (${beforeR.start} → ${beforeR.end}): ${beforeR.stats.costPerConv !== null ? beforeR.stats.costPerConv.toFixed(1) : 'n/a'} CZK per conversion, ${beforeR.stats.convPd.toFixed(1)} conversions/day`
          : `Period before the first fresh change (${beforeR.start} → ${beforeR.end}): PNO ${fmtPno(beforeR.stats.pno)} · ROAS ${fmtRoas(beforeR.stats.roas)}`
        : `No evaluable period before the first fresh change (${first.start}).`;
      const healthyCpc = v.valuePoor ? (() => {
        const rs = v.regimes.filter((r) => r.days.length >= 5 && r.stats.costPerConv !== null);
        return rs.length ? Math.min(...rs.map((r) => r.stats.costPerConv as number)) : null;
      })() : null;
      const restored = restoredBudget.get(v.campaign);
      const ruleTxt = chronic
        ? `On ${v.decisionDate}: PNO over the 14 days > ${Math.round(stopA * 100)}% → pause the campaign (it has not reached ${Math.round(t * 100)}% in any period so far). If PNO is already > ${Math.round(stopB * 100)}% with a meaningful number of clicks before that date → pause immediately.`
        : v.valuePoor
          ? `On ${v.decisionDate}: ${healthyCpc !== null ? `cost per conversion > ${(healthyCpc * 2.5).toFixed(0)} CZK (2.5× the healthy period) or conversions/day below 60 % of the healthy period` : 'cost per conversion more than 2.5× the pre-change level'} → go back to ${prior.length ? prior.join(', ') : 'the previous settings'}.`
          : `On ${v.decisionDate}: PNO over the 14 days > ${Math.round(stopA * 100)}% → go back to ${prior.length ? prior.join(', ') : 'the previous settings'}. If PNO is already > ${Math.round(stopB * 100)}% with a meaningful number of clicks before that date → roll back immediately.`;
      // ---- live read of the pending change (what the data says so far) ----
      const ss = since ? since.stats : null;
      const nowMature = ss ? ss.n : 0;
      const pS = since && !v.valuePoor ? permP(v.regimes.filter((r) => r.index < since.index).flatMap((r) => r.days), since.days, t, mulberry32(777 + since.index)) : null;
      let status: FindingStatus;
      if (!ss || nowMature < 4) {
        status = { key: 'early', label: `Too early — ${nowMature} usable mature day(s); conversions are still arriving` };
      } else if (v.valuePoor) {
        const ref = beforeR && beforeR.stats.costPerConv !== null ? beforeR.stats.costPerConv : healthyCpc;
        const cpcNow = ss.costPerConv;
        if (ref !== null && cpcNow !== null && cpcNow > 2.5 * ref && (!beforeR || ss.convPd < 0.6 * beforeR.stats.convPd)) {
          status = { key: 'stoploss', label: `Stop-loss hit — ${cpcNow.toFixed(1)} CZK per conversion vs ${ref.toFixed(1)} before` };
        } else if (ref !== null && cpcNow !== null && cpcNow <= 1.5 * ref) {
          status = { key: 'ontrack', label: `On track — ${cpcNow.toFixed(1)} CZK per conversion vs ${ref.toFixed(1)} before` };
        } else status = { key: 'watch', label: 'Drifting — keep watching cost per conversion' };
      } else {
        const eo = expectedOrders(ss.cost, v.aov, t);
        if (eo !== null && eo < MIN_EXPECTED_ORDERS) {
          status = { key: 'early', label: `Too early — ${nowMature} mature days, about ${eo.toFixed(1)} of ${MIN_EXPECTED_ORDERS} orders needed for a reliable read (PNO so far ${fmtPno(ss.pno)}, noisy)` };
        } else if (ss.pnoLo !== null && ss.pnoLo > t && ss.pno > stopB && pS !== null && pS <= P_ACT) {
          status = { key: 'stoploss', label: `Stop-loss hit — PNO ${fmtPno(ss.pno)}${fmtPnoRange(ss)} over ${nowMature} mature days (limit ${Math.round(stopB * 100)}%); chance of bad luck ${fmtChance(pS)}` };
        } else if (ss.pno > stopA) {
          status = { key: 'worse', label: `Worse than target — PNO ${fmtPno(ss.pno)}${fmtPnoRange(ss)}, not conclusive (chance of bad luck ${fmtChance(pS)}); hold the budget and decide on ${v.decisionDate}` };
        } else if (ss.pno <= t) {
          status = { key: 'ontrack', label: `On track — PNO ${fmtPno(ss.pno)}${fmtPnoRange(ss)} over ${nowMature} mature days` };
        } else status = { key: 'watch', label: `Slightly above target — PNO ${fmtPno(ss.pno)}${fmtPnoRange(ss)}; keep watching` };
      }
      out.push({
        id: id('wait'), tier: 'wait', campaign: v.campaign,
        title: `${cn}: hands off until ${v.decisionDate}`,
        plain: `Changed ${v.freshClusters.map((c) => c.start.slice(5)).join(', ')}: ${Array.from(new Set(v.freshClusters.flatMap((c) => c.changes))).slice(0, 5).join('; ')}. Conversions arrive with a lag and smart bidding needs 7–14 days to settle, so the result cannot be read with confidence yet.`,
        numbers: [
          since && since.stats.n > 0 ? `Mature days since the change: ${since.stats.n}, PNO ${fmtPno(since.stats.pno)} (noisy)` : 'No mature days since the last change yet.',
          `Latest days (not final): ${v.latest.n} day(s), cost ${fmtInt(v.latest.cost)}, value ${fmtInt(v.latest.value)}`,
          beforeTxt
        ],
        doThis: status.key === 'stoploss'
          ? (chronic ? 'Pause the campaign now — the stop-loss has been hit.' : `Stop-loss hit: go back to ${prior.length ? prior.join(', ') : 'the previous settings'} now, do not wait for ${v.decisionDate}.`)
          : restored !== undefined
            ? `Apart from the budget step in the roll-back item, change nothing in this campaign until ${v.decisionDate}.`
            : `Do not change anything else in this campaign until ${v.decisionDate}.`,
        rule: ruleTxt,
        confidence: null, impact: v.win.cost, status
      });
      if (status.key === 'stoploss' && ss && !out.some((f) => f.tier === 'now' && f.campaign === v.campaign)) {
        const exc = Math.max(0, ss.cost - t * ss.value);
        out.push({
          id: id('now'), tier: 'now', campaign: v.campaign,
          title: `${cn}: stop-loss hit — ${chronic ? 'pause it' : 'go back to the previous settings'}`,
          plain: `Since the latest change the campaign ran ${nowMature} mature days at PNO ${fmtPno(ss.pno)}${fmtPnoRange(ss)} (ROAS ${fmtRoas(ss.roas)}) with enough orders to read it. That is above the stop-loss limit of ${Math.round(stopB * 100)}%.`,
          numbers: [status.label, beforeTxt],
          doThis: chronic ? 'Pause the campaign.' : `Go back to ${prior.length ? prior.join(', ') : 'the previous settings'}.`,
          rule: `Re-check after 14 days. Relaunch the change only as a capped test with a written stop-loss.`,
          confidence: nowMature >= 7 ? 'high' : 'medium', impact: exc, status
        });
      }
    }
  }

  // ---------- REUSE: positive transitions -------------------------------------------------
  const reuse: Finding[] = [];
  for (const v of views) {
    const t = v.target;
    const cn = shortName(v.campaign);
    v.transitions.filter((tr) => tr.verdict === 'positive' && tr.confidence !== null).forEach((tr) => {
      if (tr.changes.every((c) => /^Budget/.test(c)) && tr.dCost <= 0) return;
      if (tr.to.stats.n < 5) return;
      if (!tr.valuePoor && !(tr.to.stats.pno <= t * 1.15)) return;
      if (reuse.some((r) => r.campaign === v.campaign && r.title.includes(tr.clusterStart))) return;
      reuse.push({
        id: id('reuse'), tier: 'reuse', campaign: v.campaign,
        title: `${cn}: ${tr.changes.slice(0, 3).join(' · ')} (${tr.clusterStart})`,
        plain: tr.valuePoor
          ? `Worked: ${tr.reason}`
          : tr.to.stats.pno > tr.from.stats.pno
            ? `Scaled safely: spend ${tr.dCost >= 0 ? '+' : ''}${fmtInt(tr.dCost)} CZK/day and PNO stayed under target (${fmtPno(tr.from.stats.pno)} → ${fmtPno(tr.to.stats.pno)}${fmtPnoRange(tr.to.stats)}, ROAS ${fmtRoas(tr.from.stats.roas)} → ${fmtRoas(tr.to.stats.roas)}).`
            : `Worked: PNO ${fmtPno(tr.from.stats.pno)} → ${fmtPno(tr.to.stats.pno)}${fmtPnoRange(tr.to.stats)}, ROAS ${fmtRoas(tr.from.stats.roas)} → ${fmtRoas(tr.to.stats.roas)}.`,
        numbers: [tr.reason, ...(tr.drivers && tr.drivers.valid ? ['Why: ' + tr.drivers.why] : []), `Before: ${tr.from.start} → ${tr.from.end} (${tr.from.stats.n} days) · After: ${tr.to.start} → ${tr.to.end} (${tr.to.stats.n} days${tr.lumpy ? ', few orders / one dominant day' : ''})`],
        doThis: 'Keep this setting, and reuse the pattern on similar campaigns / the next season.',
        rule: tr.confidence === 'low' ? 'Indicative only (short period, wide interval) — confirm on the next data refresh before copying it.' : 'Re-verify at the next audit; a different season can change the result.',
        confidence: tr.confidence,
        impact: Math.max(0, tr.from.stats.cost - t * tr.from.stats.value) / Math.max(1, tr.from.stats.n) * 28
      });
    });
  }
  reuse.sort((a, b) => CONF_RANK[b.confidence ?? 'low'] - CONF_RANK[a.confidence ?? 'low'] || b.impact - a.impact);
  out.push(...reuse.slice(0, 6));

  // ---------- AVOID: lessons from reverted/failed changes -----------------------------------
  const avoid: { f: Finding; key: string; rank: number }[] = [];
  for (const v of views) {
    const t = v.target;
    const cn = shortName(v.campaign);
    v.transitions.filter((tr) => tr.verdict === 'revert' && (tr.confidence === 'high' || tr.confidence === 'medium') && !usedTransitions.has(tr)).forEach((tr) => {
      const costOver = tr.valuePoor
        ? Math.max(0, tr.to.stats.cost - (tr.from.stats.costPerConv ?? 0) * tr.to.stats.conv)
        : Math.max(0, tr.to.stats.cost - t * tr.to.stats.value);
      const key = v.campaign + '|' + tr.clusters[0].start;
      avoid.push({
        key, rank: CONF_RANK[tr.confidence as Confidence] * 1e6 + tr.to.stats.n,
        f: {
          id: id('avoid'), tier: 'avoid', campaign: v.campaign,
          title: `${cn}: ${tr.changes.slice(0, 3).join(' · ')} (${tr.clusterStart}) — don't repeat`,
          plain: tr.valuePoor
            ? `It made the campaign far less efficient: ${tr.reason}`
            : `It cost about ${fmtInt(costOver)} CZK more than the target allowed (PNO ${fmtPno(tr.from.stats.pno)} → ${fmtPno(tr.to.stats.pno)}).`,
          numbers: [tr.reason, ...(tr.drivers && tr.drivers.valid ? ['Why: ' + tr.drivers.why] : []), `Period: ${tr.to.start} → ${tr.to.end} (${tr.to.stats.n} days)${tr.stillActive ? ' · setting is STILL IN EFFECT' : ' · already undone or changed since'}`],
          doThis: tr.stillActive ? 'Check whether this setting is still intended — the evidence says it hurt.' : 'Add it to the "do not repeat" list for this account.',
          rule: 'If you test it again: cap the daily budget, define the stop-loss before launch and test it alone (not in a bundle with other changes).',
          confidence: tr.confidence, impact: costOver
        }
      });
    });
  }
  const bestByKey = new Map<string, { f: Finding; key: string; rank: number }>();
  avoid.forEach((a) => {
    const ex = bestByKey.get(a.key);
    if (!ex || a.rank > ex.rank) bestByKey.set(a.key, a);
  });
  out.push(...Array.from(bestByKey.values()).map((a) => a.f).sort((a, b) => b.impact - a.impact).slice(0, 6));

  // ---------- INFO ------------------------------------------------------------------------------
  dayChanges.filter((d) => d.flaps.length && d.day >= addDays(maxDay, -45)).slice(-4).forEach((d) => {
    d.flaps.forEach((fl) => {
      out.push({
        id: id('info'), tier: 'info', campaign: d.campaign,
        title: `${shortName(d.campaign)}: ${fl.kind === 'budget' ? 'budget' : 'target ROAS'} changed ${fl.path.length - 1}× on ${d.day}`,
        plain: `Path: ${fl.path.map((p) => (fl.kind === 'budget' ? fmtInt(Number(p)) : p === null ? 'none' : fmtRoasPct(p))).join(' → ')}. Every change can restart smart-bidding learning and makes the day impossible to evaluate.`,
        numbers: [], doThis: 'Decide the value first, change once.', rule: '', confidence: null, impact: 0
      });
    });
  });
  bundles.slice(0, 3).forEach((b) => {
    out.push({
      id: id('info'), tier: 'info', campaign: null,
      title: `${b.day}: ${b.campaigns.length} campaigns changed at once (${Math.round(b.spendShare * 100)}% of that day's spend)`,
      plain: 'When most of the spend is touched on the same day, the following 14 days cannot be attributed to any single change.',
      numbers: [b.campaigns.map(shortName).join(' · ')], doThis: 'Change one lever per campaign at a time, or in a staggered order.', rule: '', confidence: null, impact: 0
    });
  });
  const brandViews = views.filter((v) => /brand/i.test(v.campaign) && !v.valuePoor && v.win.cost > 500 && v.win.value > 0);
  if (brandViews.length >= 2) {
    const lo = brandViews.reduce((m, v) => (v.win.pno < m.win.pno ? v : m), brandViews[0]);
    const hi = brandViews.reduce((m, v) => (v.win.pno > m.win.pno ? v : m), brandViews[0]);
    if (hi.win.pno > 2.5 * lo.win.pno && hi.win.pno > hi.target) {
      out.push({
        id: id('info'), tier: 'info', campaign: null,
        title: `Brand overlap check: ${shortName(hi.campaign)} vs ${shortName(lo.campaign)}`,
        plain: `Two brand campaigns with very different efficiency: PNO ${fmtPno(hi.win.pno)} vs ${fmtPno(lo.win.pno)}. The weaker one may be buying the same brand queries at a higher price or expanding into weak queries.`,
        numbers: [], doThis: 'Export search terms for both campaigns and check overlap / negative the expanded queries.', rule: '', confidence: null, impact: 0
      });
    }
  }

  if (segCfg) out.push(...buildSegmentFindings(views, segCfg, W, id));
  const segOf = new Map(views.map((v) => [v.campaign, v.segment] as [string, SegKey]));
  out.forEach((f) => { if (f.campaign) f.segment = segOf.get(f.campaign); });
  out.sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier) || b.impact - a.impact);
  return out;
}

// ============================================================================
// CSV export of the action plan
// ============================================================================

function findingsToCsv(findings: Finding[]): string {
  const header = ['Tier', 'Segment', 'Campaign', 'Title', 'Status', 'Why', 'Evidence', 'Do this', 'Decision rule', 'Confidence', 'Impact CZK'];
  const rows = findings.map((f) => [f.tier, f.segment && f.segment !== 'NONE' ? f.segment : '', f.campaign ?? '', f.title, f.status ? f.status.label : '', f.plain, f.numbers.join(' | '), f.doThis, f.rule, f.confidence ?? '', Math.round(f.impact)]);
  return [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
}
// ============================================================================
// ENGINE · PART H — journal: saved plans, follow-up, lessons
//
// The journal is a small JSON document kept per client (browser storage + download/import). It holds only what the
// next session needs, never raw daily data:
//   snapshots  one per saved plan: the plan items (stable keys), the campaign settings and 28-day numbers at that time
//   decisions  what the media buyer said about each item of a snapshot (done / skip / later)
//   lessons    reuse / don't-repeat knowledge that outlives the 90-day export window
// Follow-up = the new exports compared with the latest older snapshot: was each item executed (ledger), what did
// it do (transition engine), what did not doing it cost, and what is new. Observational, not causal.
// ============================================================================

type ItemKind =
  | 'rollback' | 'stoploss' | 'pause' | 'growBids' | 'raiseBudget' | 'handsOff'
  | 'micro' | 'valuePoor' | 'thin' | 'reuse' | 'avoid' | 'stIs' | 'guardrail'
  | 'tracking' | 'unexplained' | 'saturation' | 'spike' | 'other';

type DecisionStatus = 'done' | 'skip' | 'later';

interface Decision {
  status: DecisionStatus;
  date: string; // when the buyer marked it (YYYY-MM-DD)
  note?: string;
}

interface SnapItem {
  key: string;
  kind: ItemKind;
  tier: Tier;
  campaign: string | null;
  title: string;
  doThis: string;
  impact: number;
  confidence: Confidence | null;
  pnoThen: number | null;
  excessThen: number | null;
  want?: Partial<Record<LeverKind, number | string | boolean>>; // lever values the advice asked for
}

interface SnapCampaign {
  segment: SegKey;
  target: number;
  budget: number | null;
  troas: number | null;
  bidType: string | null;
  aov: number | null;
  decisionDate: string | null;
  n: number;
  cost: number;
  value: number;
  pno: number | null;
  roas: number | null;
  cpa: number | null;
  isW: number | null;
}

interface Snapshot {
  id: string; // = dataEnd (a second save for the same data replaces the first)
  createdAt: string;
  dataEnd: string;
  matureEnd: string;
  windowDays: number;
  globalTarget: number;
  segEnabled: boolean;
  account: { cost: number; value: number; pno: number | null; roas: number | null };
  campaigns: Record<string, SnapCampaign>;
  items: SnapItem[];
}

interface Lesson {
  key: string;
  kind: 'reuse' | 'avoid';
  campaign: string | null;
  text: string;
  since: string;
  source: 'analysis' | 'followup';
}

interface Journal {
  version: 1;
  label: string;
  campaignNames: string[];
  snapshots: Snapshot[];
  decisions: Record<string, Decision>; // `${snapshotId}::${itemKey}`
  lessons: Lesson[];
}

const MAX_SNAPSHOTS = 12;
const MAX_LESSONS = 100;
const MAX_ITEMS = 120;
const JOURNAL_MATCH_MIN = 0.5;

// ---------------------------------------------------------------------------------------------------------------
// item identity
// ---------------------------------------------------------------------------------------------------------------

function classifyKind(f: Finding): ItemKind {
  if (f.tier === 'reuse') return 'reuse';
  if (f.tier === 'avoid') return 'avoid';
  const t = f.title.toLowerCase();
  if (/roll back to the setup/.test(t)) return 'rollback';
  if (/stop-loss hit/.test(t)) return 'stoploss';
  if (/: pause it$/.test(t)) return 'pause';
  if (/grow it through bids/.test(t)) return 'growBids';
  if (/raise the budget in steps/.test(t)) return 'raiseBudget';
  if (/hands off until/.test(t)) return 'handsOff';
  if (/micro-conversions/.test(t)) return 'micro';
  if (/no real value on its conversions/.test(t)) return 'valuePoor';
  if (/evidence is too thin/.test(t)) return 'thin';
  if (/impression share|impression-share/.test(t)) return 'stIs';
  if (/guardrail broken/.test(t)) return 'guardrail';
  if (/no sales for \d+ days/.test(t)) return 'tracking';
  if (/unexplained drop/.test(t)) return 'unexplained';
  if (/saturation/.test(t)) return 'saturation';
  if (/unusually high spend/.test(t)) return 'spike';
  return 'other';
}

function slugOf(s: string, keepDigits: boolean): string {
  let x = s.toLowerCase().replace(/\(\d{4}-\d{2}-\d{2}\)/g, '').replace(/\d{4}-\d{2}-\d{2}/g, '').replace(/ — don't repeat/g, '');
  x = keepDigits ? x.replace(/[^a-z0-9%→>]+/g, ' ') : x.replace(/[^a-z]+/g, ' ');
  return x.trim().split(/\s+/).slice(0, 12).join('-');
}

/** Stable across sessions: same campaign + same kind of advice ⇒ same key, whatever the numbers and dates are. */
function itemKey(f: Finding): string {
  const kind = classifyKind(f);
  const camp = f.campaign ?? 'account';
  let body = f.title;
  if (f.campaign) {
    const cn = shortName(f.campaign) + ': ';
    if (body.startsWith(cn)) body = body.slice(cn.length);
  }
  if (kind === 'reuse' || kind === 'avoid') return `${camp}|${kind}|${slugOf(body, true)}`;
  if (kind === 'stIs' || kind === 'guardrail' || kind === 'other') return `${camp}|${kind}|${slugOf(body, false)}`;
  return `${camp}|${kind}`;
}

function decisionKey(snapId: string, key: string): string {
  return `${snapId}::${key}`;
}

// ---------------------------------------------------------------------------------------------------------------
// snapshot
// ---------------------------------------------------------------------------------------------------------------

function cutStr(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
function finiteOrNull(x: number | null | undefined): number | null {
  return typeof x === 'number' && Number.isFinite(x) ? x : null;
}

function cleanWant(w: Finding['want']): SnapItem['want'] {
  if (!w) return undefined;
  const out: NonNullable<SnapItem['want']> = {};
  (['budget', 'troas', 'bidstrat', 'aimax'] as LeverKind[]).forEach((k) => {
    const x = w[k];
    if (typeof x === 'number' && Number.isFinite(x)) out[k] = x;
    else if (typeof x === 'string' || typeof x === 'boolean') out[k] = x;
  });
  return Object.keys(out).length ? out : undefined;
}

function makeSnapshot(A: Analysis, createdAt: string): Snapshot {
  const campaigns: Record<string, SnapCampaign> = {};
  for (const v of A.campaigns) {
    campaigns[v.campaign] = {
      segment: v.segment,
      target: v.target,
      budget: finiteOrNull(v.budgetNow),
      troas: finiteOrNull(v.troasNow),
      bidType: v.bidType,
      aov: finiteOrNull(v.aov),
      decisionDate: v.decisionDate,
      n: v.win.n,
      cost: v.win.cost,
      value: v.win.value,
      pno: finiteOrNull(v.win.pno),
      roas: finiteOrNull(v.win.roas),
      cpa: finiteOrNull(v.cpa),
      isW: finiteOrNull(v.isW)
    };
  }
  const seen = new Set<string>();
  const items: SnapItem[] = [];
  for (const f of A.findings) {
    const key = itemKey(f);
    if (seen.has(key)) continue;
    seen.add(key);
    const v = f.campaign ? A.campaigns.find((c) => c.campaign === f.campaign) : undefined;
    items.push({
      key,
      kind: classifyKind(f),
      tier: f.tier,
      campaign: f.campaign,
      title: cutStr(f.title, 220),
      doThis: cutStr(f.doThis, 400),
      impact: Math.round(f.impact),
      confidence: f.confidence,
      pnoThen: v ? finiteOrNull(v.win.pno) : null,
      excessThen: v ? Math.round(v.excess) : null,
      want: cleanWant(f.want)
    });
    if (items.length >= MAX_ITEMS) break;
  }
  return {
    id: A.maxDay,
    createdAt,
    dataEnd: A.maxDay,
    matureEnd: A.matureEnd,
    windowDays: A.params.windowDays,
    globalTarget: A.params.target,
    segEnabled: A.segEnabled,
    account: { cost: A.account.cost, value: A.account.value, pno: finiteOrNull(A.account.pno), roas: finiteOrNull(A.account.roas) },
    campaigns,
    items
  };
}

// ---------------------------------------------------------------------------------------------------------------
// journal housekeeping
// ---------------------------------------------------------------------------------------------------------------

function emptyJournal(label: string, A: Analysis): Journal {
  return { version: 1, label, campaignNames: A.campaigns.map((c) => c.campaign).sort(), snapshots: [], decisions: {}, lessons: [] };
}

function jaccard(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const sa = new Set(a);
  const sb = new Set(b);
  let inter = 0;
  sa.forEach((x) => {
    if (sb.has(x)) inter++;
  });
  return inter / (sa.size + sb.size - inter);
}

/** Index of the journal whose campaign list overlaps the loaded data most (≥ 50 %), or −1. */
function matchJournal(list: Journal[], A: Analysis): number {
  const names = A.campaigns.map((c) => c.campaign);
  let best = -1;
  let bestJ = JOURNAL_MATCH_MIN - 1e-9;
  list.forEach((j, i) => {
    const s = jaccard(j.campaignNames, names);
    if (s > bestJ) {
      bestJ = s;
      best = i;
    }
  });
  return best;
}

function isStr(x: unknown): x is string {
  return typeof x === 'string';
}
function isNum(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}
function isRec(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIERS_OK: Tier[] = ['now', 'week', 'wait', 'reuse', 'avoid', 'info'];
const KINDS_OK: ItemKind[] = ['rollback', 'stoploss', 'pause', 'growBids', 'raiseBudget', 'handsOff', 'micro', 'valuePoor', 'thin', 'reuse', 'avoid', 'stIs', 'guardrail', 'tracking', 'unexplained', 'saturation', 'spike', 'other'];
const SEGS_OK: SegKey[] = ['ST', 'GN', 'CW', 'NONE'];

function normalizeSnapshot(raw: unknown): Snapshot | null {
  if (!isRec(raw) || !isStr(raw.dataEnd) || !DAY_RE.test(raw.dataEnd)) return null;
  const items: SnapItem[] = [];
  if (Array.isArray(raw.items)) {
    for (const it of raw.items.slice(0, MAX_ITEMS)) {
      if (!isRec(it) || !isStr(it.key) || !isStr(it.title)) continue;
      const kind = KINDS_OK.includes(it.kind as ItemKind) ? (it.kind as ItemKind) : 'other';
      const tier = TIERS_OK.includes(it.tier as Tier) ? (it.tier as Tier) : 'info';
      const conf = it.confidence === 'high' || it.confidence === 'medium' || it.confidence === 'low' ? it.confidence : null;
      items.push({
        key: cutStr(it.key, 300),
        kind,
        tier,
        campaign: isStr(it.campaign) ? it.campaign : null,
        title: cutStr(it.title, 220),
        doThis: isStr(it.doThis) ? cutStr(it.doThis, 400) : '',
        impact: isNum(it.impact) ? it.impact : 0,
        confidence: conf,
        pnoThen: numOrNull(it.pnoThen),
        excessThen: numOrNull(it.excessThen),
        want: isRec(it.want) ? cleanWant(it.want as Finding['want']) : undefined
      });
    }
  }
  const campaigns: Record<string, SnapCampaign> = {};
  if (isRec(raw.campaigns)) {
    for (const [name, c] of Object.entries(raw.campaigns)) {
      if (!isRec(c)) continue;
      campaigns[name] = {
        segment: SEGS_OK.includes(c.segment as SegKey) ? (c.segment as SegKey) : 'GN',
        target: isNum(c.target) && c.target > 0 ? c.target : 0.3,
        budget: numOrNull(c.budget),
        troas: numOrNull(c.troas),
        bidType: isStr(c.bidType) ? c.bidType : null,
        aov: numOrNull(c.aov),
        decisionDate: isStr(c.decisionDate) && DAY_RE.test(c.decisionDate) ? c.decisionDate : null,
        n: isNum(c.n) ? c.n : 0,
        cost: isNum(c.cost) ? c.cost : 0,
        value: isNum(c.value) ? c.value : 0,
        pno: numOrNull(c.pno),
        roas: numOrNull(c.roas),
        cpa: numOrNull(c.cpa),
        isW: numOrNull(c.isW)
      };
    }
  }
  const acc = isRec(raw.account) ? raw.account : {};
  return {
    id: raw.dataEnd,
    createdAt: isStr(raw.createdAt) && DAY_RE.test(raw.createdAt) ? raw.createdAt : raw.dataEnd,
    dataEnd: raw.dataEnd,
    matureEnd: isStr(raw.matureEnd) && DAY_RE.test(raw.matureEnd) ? raw.matureEnd : raw.dataEnd,
    windowDays: isNum(raw.windowDays) ? raw.windowDays : 28,
    globalTarget: isNum(raw.globalTarget) && raw.globalTarget > 0 ? raw.globalTarget : 0.3,
    segEnabled: raw.segEnabled === true,
    account: { cost: isNum(acc.cost) ? acc.cost : 0, value: isNum(acc.value) ? acc.value : 0, pno: numOrNull(acc.pno), roas: numOrNull(acc.roas) },
    campaigns,
    items
  };
}

/** Validates an imported / stored journal; returns the cleaned journal or an error message. */
function normalizeJournal(raw: unknown): Journal | string {
  if (!isRec(raw)) return 'This is not a journal file (expected a JSON object).';
  if (raw.version !== 1) return 'Unknown journal version — this file was not made by the History Auditor.';
  const snaps: Snapshot[] = [];
  if (Array.isArray(raw.snapshots)) {
    for (const s of raw.snapshots) {
      const n = normalizeSnapshot(s);
      if (n) snaps.push(n);
    }
  }
  const byId = new Map<string, Snapshot>();
  snaps.forEach((s) => byId.set(s.id, s));
  const snapshots = Array.from(byId.values()).sort((a, b) => (a.dataEnd < b.dataEnd ? -1 : 1)).slice(-MAX_SNAPSHOTS);
  const decisions: Record<string, Decision> = {};
  if (isRec(raw.decisions)) {
    for (const [k, d] of Object.entries(raw.decisions)) {
      if (!isRec(d)) continue;
      if (d.status !== 'done' && d.status !== 'skip' && d.status !== 'later') continue;
      decisions[cutStr(k, 400)] = { status: d.status, date: isStr(d.date) && DAY_RE.test(d.date) ? d.date : '1970-01-01', note: isStr(d.note) && d.note ? cutStr(d.note, 300) : undefined };
    }
  }
  const lessons: Lesson[] = [];
  if (Array.isArray(raw.lessons)) {
    for (const l of raw.lessons.slice(0, MAX_LESSONS)) {
      if (!isRec(l) || !isStr(l.key) || !isStr(l.text)) continue;
      if (l.kind !== 'reuse' && l.kind !== 'avoid') continue;
      lessons.push({
        key: cutStr(l.key, 300),
        kind: l.kind,
        campaign: isStr(l.campaign) ? l.campaign : null,
        text: cutStr(l.text, 400),
        since: isStr(l.since) && DAY_RE.test(l.since) ? l.since : '1970-01-01',
        source: l.source === 'followup' ? 'followup' : 'analysis'
      });
    }
  }
  const names = Array.isArray(raw.campaignNames) ? raw.campaignNames.filter(isStr).slice(0, 2000) : [];
  return { version: 1, label: isStr(raw.label) && raw.label.trim() ? cutStr(raw.label.trim(), 80) : 'Journal', campaignNames: names, snapshots, decisions, lessons };
}

function mergeLessons(a: Lesson[], b: Lesson[]): Lesson[] {
  const m = new Map<string, Lesson>();
  for (const l of a.concat(b)) {
    const prev = m.get(l.key);
    if (!prev || l.since > prev.since || (l.since === prev.since && l.source === 'followup')) m.set(l.key, l);
  }
  return Array.from(m.values()).sort((x, y) => (x.since < y.since ? 1 : -1)).slice(0, MAX_LESSONS);
}

/** Union of two journals of the same client (import into an existing journal). */
function mergeJournals(a: Journal, b: Journal): Journal {
  const snaps = new Map<string, Snapshot>();
  a.snapshots.forEach((s) => snaps.set(s.id, s));
  b.snapshots.forEach((s) => {
    const prev = snaps.get(s.id);
    if (!prev || s.createdAt >= prev.createdAt) snaps.set(s.id, s);
  });
  const decisions: Record<string, Decision> = { ...a.decisions };
  for (const [k, d] of Object.entries(b.decisions)) {
    const prev = decisions[k];
    if (!prev || d.date >= prev.date) decisions[k] = d;
  }
  return {
    version: 1,
    label: a.label,
    campaignNames: Array.from(new Set(a.campaignNames.concat(b.campaignNames))).sort(),
    snapshots: Array.from(snaps.values()).sort((x, y) => (x.dataEnd < y.dataEnd ? -1 : 1)).slice(-MAX_SNAPSHOTS),
    decisions,
    lessons: mergeLessons(a.lessons, b.lessons)
  };
}

/** Saves (or replaces) the snapshot for the loaded data; refreshes the campaign list and the analysis lessons. */
function saveSnapshotInto(j: Journal, A: Analysis, createdAt: string, fu: FollowUp | null): Journal {
  const snap = makeSnapshot(A, createdAt);
  const snaps = j.snapshots.filter((s) => s.id !== snap.id).concat([snap]).sort((x, y) => (x.dataEnd < y.dataEnd ? -1 : 1)).slice(-MAX_SNAPSHOTS);
  const names = Array.from(new Set(j.campaignNames.concat(A.campaigns.map((c) => c.campaign)))).sort();
  let lessons = mergeLessons(j.lessons, lessonsFromAnalysis(A));
  if (fu) lessons = mergeLessons(lessons, fu.lessons);
  return { ...j, campaignNames: names, snapshots: snaps, lessons };
}

function setDecision(j: Journal, snapId: string, key: string, d: Decision | null): Journal {
  const decisions = { ...j.decisions };
  const k = decisionKey(snapId, key);
  if (d) decisions[k] = d;
  else delete decisions[k];
  return { ...j, decisions };
}

// ---------------------------------------------------------------------------------------------------------------
// lessons
// ---------------------------------------------------------------------------------------------------------------

function lessonsFromAnalysis(A: Analysis): Lesson[] {
  const out: Lesson[] = [];
  for (const f of A.findings) {
    if (f.tier !== 'reuse' && f.tier !== 'avoid') continue;
    out.push({ key: itemKey(f), kind: f.tier, campaign: f.campaign, text: cutStr(f.title + ' — ' + (f.numbers[0] ?? f.plain), 400), since: A.maxDay, source: 'analysis' });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// follow-up
// ---------------------------------------------------------------------------------------------------------------

type FuStatus =
  | 'helped' | 'hurt' | 'noeffect' | 'early' | 'doneUnverified'
  | 'respected' | 'broken' | 'notdone' | 'resolved' | 'skipped' | 'missing';

interface FollowItem {
  key: string;
  item: SnapItem;
  decision: Decision | null;
  status: FuStatus;
  headline: string;
  detail: string[];
  executed: { start: string; text: string; predates: boolean }[];
  conf: Confidence | null; // confidence of the engine's verdict on the executed change
  waitCost: number | null; // spend above the campaign's target since the plan, when it was not acted on
}

interface FollowUp {
  base: Snapshot;
  newDays: number; // calendar days of data after the plan's data
  matureNew: number; // of which mature
  tooEarly: boolean;
  items: FollowItem[]; // actionable items
  informational: SnapItem[]; // items that are knowledge, not actions (micro, value-poor, reuse, avoid ...)
  counts: Record<FuStatus, number>;
  waitCostTotal: number;
  account: { pnoThen: number | null; pnoNow: number; roasThen: number | null; roasNow: number | null };
  unplanned: { campaign: string; start: string; text: string }[];
  caveats: string[];
  lessons: Lesson[];
}

const STATUS_ORDER: FuStatus[] = ['hurt', 'broken', 'notdone', 'early', 'doneUnverified', 'noeffect', 'helped', 'respected', 'resolved', 'skipped', 'missing'];

const ACTION_KINDS: ItemKind[] = ['rollback', 'stoploss', 'pause', 'growBids', 'raiseBudget', 'handsOff', 'stIs', 'guardrail', 'saturation', 'other'];

function clusterText(c: Cluster): string {
  return Array.from(new Set(c.changes)).slice(0, 4).join('; ');
}

type Fit = 'match' | 'contrary' | 'unrelated';

function leverNum(x: LeverVal | undefined): number | null {
  return typeof x === 'number' && Number.isFinite(x) ? x : null;
}

/** Does a logged change do what the advice asked (match), the opposite (contrary), or something else (unrelated)? */
function clusterFit(it: SnapItem, c: Cluster): Fit {
  const L = c.levers;
  const hasLever = Object.keys(L).length > 0;
  const bTo = leverNum(L.budget?.to);
  const bFrom = leverNum(L.budget?.from);
  const tTo = leverNum(L.troas?.to);
  const tFrom = leverNum(L.troas?.from);
  switch (it.kind) {
    case 'raiseBudget':
      if (bTo !== null && bFrom !== null) return bTo > bFrom ? 'match' : 'contrary';
      return 'unrelated';
    case 'growBids':
      if (tTo !== null && tFrom !== null) return tTo < tFrom ? 'match' : 'contrary';
      if (L.bidstrat) return 'match';
      return 'unrelated';
    case 'pause':
      return c.kinds.includes('status') || (bTo !== null && bTo <= 1) ? 'match' : 'unrelated';
    case 'rollback': {
      const w = it.want;
      if (w && Object.keys(w).length) {
        let hit = false;
        if (L.budget && w.budget !== undefined) {
          const wb = leverNum(w.budget as LeverVal);
          if (bTo !== null && wb !== null && bFrom !== null && bTo < bFrom && bTo <= wb * 1.25) hit = true;
        }
        if (L.troas && w.troas !== undefined) {
          const wt = leverNum(w.troas as LeverVal);
          if (tTo !== null && wt !== null && Math.abs(tTo - wt) <= 0.03 * Math.max(wt, 0.01)) hit = true;
        }
        if (L.bidstrat && w.bidstrat !== undefined && String(L.bidstrat.to) === String(w.bidstrat)) hit = true;
        if (L.aimax && w.aimax !== undefined && Boolean(L.aimax.to) === Boolean(w.aimax)) hit = true;
        if (hit) return 'match';
        return hasLever ? 'contrary' : 'unrelated';
      }
      return hasLever || c.kinds.includes('status') ? 'match' : 'unrelated';
    }
    case 'stoploss':
      return hasLever || c.kinds.includes('status') ? 'match' : 'unrelated';
    default:
      return 'match';
  }
}

function sliceDays(v: CampaignView, from: string, to: string): DayAgg[] {
  return v.daily.filter((d) => d.date >= from && d.date <= to);
}

function emptyCounts(): Record<FuStatus, number> {
  return { helped: 0, hurt: 0, noeffect: 0, early: 0, doneUnverified: 0, respected: 0, broken: 0, notdone: 0, resolved: 0, skipped: 0, missing: 0 };
}

function latestBase(j: Journal, A: Analysis): Snapshot | null {
  let best: Snapshot | null = null;
  for (const s of j.snapshots) if (s.dataEnd < A.maxDay && (!best || s.dataEnd > best.dataEnd)) best = s;
  return best;
}

function followUp(A: Analysis, j: Journal): FollowUp | null {
  const S = latestBase(j, A);
  if (!S) return null;
  const rng = mulberry32(11);
  const newDays = daysBetween(S.dataEnd, A.maxDay);
  const matureNew = Math.max(0, daysBetween(S.dataEnd, A.matureEnd));
  const keysNow = new Set(A.findings.map(itemKey));
  const caveats: string[] = [];
  const usedClusters = new Set<string>();
  const items: FollowItem[] = [];
  const informational: SnapItem[] = [];

  const marketAfter = A.patterns.market.filter((m) => m.day > S.dataEnd && m.wide);
  for (const m of marketAfter) {
    caveats.push(`Market-wide ${m.direction === 'down' ? 'drop' : 'jump'} from ${m.day} (${m.campaigns.length} of ${m.total} campaigns moved together) — results of changes made around this date are confounded.`);
  }
  if (matureNew < 7) caveats.push(`Only ${matureNew} mature day(s) of data since the plan (${S.dataEnd}). Conversions arrive with a lag, so most results below are provisional.`);

  for (const it of S.items) {
    if (!ACTION_KINDS.includes(it.kind) || (it.kind === 'other' && (it.tier === 'info' || it.campaign === null)) || it.tier === 'info' || it.tier === 'reuse' || it.tier === 'avoid') {
      informational.push(it);
      continue;
    }
    const decision = j.decisions[decisionKey(S.id, it.key)] ?? null;
    const v = it.campaign ? A.campaigns.find((c) => c.campaign === it.campaign) : undefined;
    const sc = it.campaign ? S.campaigns[it.campaign] : undefined;
    const base: FollowItem = { key: it.key, item: it, decision, status: 'missing', headline: '', detail: [], executed: [], conf: null, waitCost: null };
    if (!v || !sc) {
      base.status = 'missing';
      base.headline = 'The campaign is not in the new export — nothing to compare.';
      items.push(base);
      continue;
    }
    const t = sc.target;
    const post = v.clusters.filter((c) => c.start > S.dataEnd);
    const rel = it.kind === 'handsOff' ? post.filter((c) => Object.keys(c.levers).length > 0 || c.kinds.includes('status')) : post.filter((c) => clusterFit(it, c) === 'match');
    const contrary = it.kind === 'handsOff' ? [] : post.filter((c) => clusterFit(it, c) === 'contrary');
    const stillThere = keysNow.has(it.key);

    // ---- hands-off items: was the waiting respected? -------------------------------------------------------------
    if (it.kind === 'handsOff') {
      const until = sc.decisionDate;
      const broken = until ? rel.filter((c) => c.start <= until) : rel;
      if (broken.length) {
        broken.forEach((c) => usedClusters.add(c.campaign + c.start));
        base.status = 'broken';
        base.executed = broken.map((c) => ({ start: c.start, text: clusterText(c), predates: c.start <= S.createdAt }));
        base.headline = `Hands-off broken on ${broken[0].start}: ${clusterText(broken[0])}.`;
        base.detail.push('A new change restarts the learning period, so the result of the earlier change cannot be read cleanly. Treat the next read as a fresh test and wait again.');
      } else {
        base.status = 'respected';
        base.headline = until && until <= A.matureEnd ? `Respected. The decision date ${until} has passed — see the current plan for the verdict.` : `Respected so far${until ? ` (decision date ${until})` : ''}.`;
      }
      if (decision?.status === 'skip') base.detail.push('You marked this item as skipped.');
      items.push(base);
      continue;
    }

    // ---- executed? (marked + ledger evidence) ---------------------------------------------------------------------
    const marked = decision?.status === 'done';
    if (decision?.status === 'skip') {
      base.status = 'skipped';
      base.headline = 'You skipped this item.';
      if (decision.note) base.detail.push(`Your note: ${decision.note}`);
    }
    const executed = decision?.status === 'skip' ? [] : rel;
    base.executed = executed.map((c) => ({ start: c.start, text: clusterText(c), predates: c.start <= S.createdAt }));
    executed.forEach((c) => usedClusters.add(c.campaign + c.start));

    if (executed.length) {
      const last = executed[executed.length - 1];
      const tr = v.transitions.filter((x) => x.clusterStart > S.dataEnd && x.clusters.some((c) => executed.some((e) => e.start === c.start))).pop();
      const afterFrom = addDays(last.end, 1);
      const after = sliceDays(v, afterFrom, A.matureEnd);
      const st = after.length ? computeStats(after, rng, false) : null;
      const eo = st ? expectedOrders(st.cost, v.aov, t) : null;
      const where = `${executed.map((e) => e.start.slice(5)).join(', ')}`;
      if (it.kind === 'pause') {
        const spent = sliceDays(v, afterFrom, A.maxDay);
        const cpdBase = sc.n > 0 ? sc.cost / sc.n : 0;
        const cpdNow = spent.length ? sumOf(spent.map((d) => d.cost)) / spent.length : 0;
        if (spent.length >= 2 && cpdBase > 0 && cpdNow < 0.1 * cpdBase) {
          const days = spent.length;
          const exBase = sc.cost - t * sc.value;
          const saved = (exBase / Math.max(1, sc.n)) * days;
          base.status = exBase > 0 ? 'helped' : 'noeffect';
          base.headline = `Paused (${where}). Spend dropped from ${fmtInt(cpdBase)} to ${fmtInt(cpdNow)} CZK a day.`;
          base.detail.push(`Estimate: at its previous level the campaign would have run about ${fmtInt(saved)} CZK ${saved >= 0 ? 'above' : 'below'} the target over these ${days} day(s). Based on the level before the plan — not a measurement.`);
        } else {
          base.status = 'doneUnverified';
          base.headline = `A status/budget change was logged (${where}), but the campaign still spends ${fmtInt(cpdNow)} CZK a day (before: ${fmtInt(cpdBase)}).`;
        }
      } else if (tr) {
        const map: Record<Verdict, FuStatus> = { positive: 'helped', revert: 'hurt', neutral: 'noeffect', hold: 'early' };
        base.status = map[tr.verdict];
        base.headline = `Done ${where}: ${tr.verdict === 'positive' ? 'it helped' : tr.verdict === 'revert' ? 'it hurt' : tr.verdict === 'neutral' ? 'no clear effect' : 'too early to tell'}. ${tr.reason}`;
        base.conf = tr.confidence;
        if (tr.confidence === null || tr.confidence === 'low') base.detail.push('Indicative only (short period or wide interval) — confirm on the next refresh before relying on it.');
        base.detail.push(`Marginal ROAS of the change: ${tr.mroas === null ? 'n/a' : tr.mroas.toFixed(2)} (break-even ${(1 / t).toFixed(2)}).`);
      } else if (st && st.n >= 3) {
        base.status = 'early';
        base.headline = `Done ${where}. ${st.n} mature day(s) since: PNO ${fmtPno(st.pno)}${fmtPnoRange(st)}, ROAS ${fmtRoas(st.roas)} (before: PNO ${fmtPno(sc.pno)}, ROAS ${fmtRoas(sc.roas)}).`;
        base.detail.push(eo !== null && eo < MIN_EXPECTED_ORDERS ? `Only about ${eo.toFixed(1)} of ${MIN_EXPECTED_ORDERS} orders needed for a reliable read — do not judge yet.` : 'Not enough mature days for the engine to call it yet.');
      } else {
        base.status = 'early';
        base.headline = `Done ${where}. Not enough mature days since the change to read the result.`;
      }
      if (v.decisionDate && v.freshClusters.length && base.status === 'early') base.detail.push(`The plan now says: hands off until ${v.decisionDate}.`);
      if (executed.some((e) => e.start <= S.createdAt)) base.detail.push('Change dated on or before the day the plan was saved — it may predate the plan.');
      if (executed.length < post.length && post.length > executed.length) {
        const other = post.filter((c) => !executed.includes(c));
        if (other.length) base.detail.push(`Other changes on this campaign since the plan: ${other.map((c) => c.start.slice(5) + ' ' + clusterText(c)).join(' | ')}. The result mixes their effects.`);
      }
      if (!decision) base.detail.push('Detected from the change history — you had not marked it.');
      items.push(base);
      continue;
    }

    // ---- not executed ---------------------------------------------------------------------------------------------
    if (marked) {
      base.status = 'doneUnverified';
      base.headline = 'Marked as done, but the change history shows no matching change on this campaign.';
      if (contrary.length) base.detail.push(`Changes in a different direction than advised were logged: ${contrary.map((c) => c.start.slice(5) + ' ' + clusterText(c)).join(' | ')}.`);
      base.detail.push('Either the change history export ends before the change, or it was made in a different way (for example in another account level). Re-export the change history to confirm.');
      items.push(base);
      continue;
    }
    const mature = sliceDays(v, addDays(S.dataEnd, 1), A.matureEnd);
    const exSince = mature.length >= 3 ? sumOf(mature.map((d) => d.cost)) - t * sumOf(mature.map((d) => d.value)) : null;
    if (decision?.status !== 'skip') {
      if (contrary.length) {
        base.status = 'notdone';
        base.headline = `Not done as advised — instead: ${contrary.map((c) => c.start.slice(5) + ' ' + clusterText(c)).join(' | ')}.`;
        base.headline += stillThere ? ' The problem is still in the current plan.' : '';
        contrary.forEach((c) => usedClusters.add(c.campaign + c.start));
        base.executed = contrary.map((c) => ({ start: c.start, text: clusterText(c), predates: c.start <= S.createdAt }));
      } else if (!stillThere && v.win.pno <= v.target) {
        base.status = 'resolved';
        base.headline = `Not acted on, and no longer in the plan: PNO is now ${fmtPno(v.win.pno)} (target ${fmtPno(v.target)}).`;
      } else {
        base.status = 'notdone';
        base.headline = decision?.status === 'later' ? 'Postponed.' : 'Not acted on.';
        base.headline += stillThere ? ' The problem is still in the current plan.' : ` It dropped out of the plan, but PNO is ${fmtPno(v.win.pno)}.`;
      }
    }
    if (exSince !== null && (it.kind === 'rollback' || it.kind === 'stoploss' || it.kind === 'pause' || it.kind === 'saturation')) {
      base.waitCost = exSince;
      base.detail.push(exSince > 0
        ? `Since the plan the campaign spent ${fmtInt(sumOf(mature.map((d) => d.cost)))} CZK over ${mature.length} mature day(s) — ${fmtInt(exSince)} CZK more than the target allows.`
        : `Since the plan the campaign was within the target (${fmtInt(-exSince)} CZK of headroom over ${mature.length} mature day(s)) — waiting did not cost anything so far.`);
    }
    if (mature.length >= 3) {
      const ss = computeStats(mature, rng, false);
      base.detail.push(`PNO before the plan ${fmtPno(sc.pno)}, since then ${fmtPno(ss.pno)} (${ss.n} mature day(s)).`);
    }
    if (decision?.status === 'skip' && decision.note) base.detail.push(`Your note: ${decision.note}`);
    items.push(base);
  }

  // ---- changes that were not part of the plan ----------------------------------------------------------------------
  const unplanned: FollowUp['unplanned'] = [];
  for (const v of A.campaigns) {
    for (const c of v.clusters) {
      if (c.start > S.dataEnd && !usedClusters.has(c.campaign + c.start)) unplanned.push({ campaign: c.campaign, start: c.start, text: clusterText(c) });
    }
  }
  unplanned.sort((a, b) => (a.start < b.start ? -1 : 1));

  const counts = emptyCounts();
  items.forEach((i) => counts[i.status]++);
  const waitCostTotal = sumOf(items.map((i) => (i.waitCost !== null && i.waitCost > 0 ? i.waitCost : 0)));

  const lessons: Lesson[] = [];
  for (const i of items) {
    if (!i.executed.length || (i.status !== 'helped' && i.status !== 'hurt') || i.conf === null || i.conf === 'low') continue;
    const cn = i.item.campaign ? shortName(i.item.campaign) : 'Account';
    lessons.push({
      key: `${i.item.campaign ?? 'account'}|${i.status === 'helped' ? 'reuse' : 'avoid'}|fu-${i.item.kind}-${i.executed[0].start}`,
      kind: i.status === 'helped' ? 'reuse' : 'avoid',
      campaign: i.item.campaign,
      text: cutStr(`${cn}: ${i.executed.map((e) => e.text).join(' | ')} (${i.executed[0].start}) — ${i.status === 'helped' ? 'worked' : "didn't work, don't repeat"}. ${i.headline}`, 400),
      since: A.maxDay,
      source: 'followup'
    });
  }

  return {
    base: S,
    newDays,
    matureNew,
    tooEarly: matureNew < 3,
    items: items.sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)),
    informational,
    counts,
    waitCostTotal,
    account: { pnoThen: S.account.pno, pnoNow: A.account.pno, roasThen: S.account.roas, roasNow: A.account.roas },
    unplanned,
    caveats,
    lessons
  };
}

// ---------------------------------------------------------------------------------------------------------------
// "revised because…" notes for the current plan
// ---------------------------------------------------------------------------------------------------------------

function followNotes(A: Analysis, fu: FollowUp | null): Map<string, string> {
  const out = new Map<string, string>();
  if (!fu) return out;
  const S = fu.base;
  const byKey = new Map(S.items.map((i) => [i.key, i] as const));
  const fuByKey = new Map(fu.items.map((i) => [i.key, i] as const));
  for (const f of A.findings) {
    const key = itemKey(f);
    const prev = byKey.get(key);
    const parts: string[] = [];
    if (prev) {
      const r = fuByKey.get(key);
      const tierTxt = prev.tier !== f.tier ? ` (was "${prev.tier}", now "${f.tier}")` : '';
      parts.push(`Carried over from the plan of ${S.dataEnd}${tierTxt}.`);
      if (r && r.status === 'notdone') parts.push('It was not acted on in the meantime.');
      if (r && r.status === 'skipped') parts.push('You skipped it last time.');
      if (r && r.status === 'broken') parts.push('The hands-off period was interrupted by a new change.');
    } else if (f.tier !== 'info') {
      parts.push(`New since the plan of ${S.dataEnd}.`);
    }
    if (f.campaign) {
      const post = A.campaigns.find((c) => c.campaign === f.campaign)?.clusters.filter((c) => c.start > S.dataEnd) ?? [];
      if (post.length) {
        const txt = post.map((c) => `${c.start.slice(5)} ${clusterText(c)}`).join(' | ');
        parts.push(`${prev ? 'Revised because' : 'Context:'} the campaign was changed after the last plan — ${txt}.`);
      }
      const prevOther = S.items.filter((i) => i.campaign === f.campaign && i.key !== key && ACTION_KINDS.includes(i.kind) && i.kind !== 'handsOff');
      if (!prev && prevOther.length && post.length) parts.push(`Last plan said: "${prevOther[0].title.replace(/^[^:]+: /, '')}".`);
    }
    if (parts.length) out.set(f.id, parts.join(' '));
  }
  return out;
}
// ============================================================================
// UI
// ============================================================================

const COLORS = {
  bg: '#0d0f13',
  bgPanel: '#14171d',
  bgPanelRaised: '#1a1e26',
  border: '#2a2f3a',
  borderLight: '#383e4c',
  textPrimary: '#e8e6df',
  textSecondary: '#9a9689',
  textMuted: '#67635a',
  amber: '#d9a441',
  amberDim: '#8a6b2e',
  teal: '#3f9c8f',
  tealDim: '#2a655c',
  coral: '#c96350',
  coralDim: '#8a4237',
  green: '#5a9d6e',
  blue: '#6b8fc7',
  blueDim: '#3f5a85'
};

const FONT_DISPLAY = "'Playfair Display', Georgia, serif";
const FONT_MONO = "'DM Mono', 'IBM Plex Mono', monospace";

const secondaryButton: CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 12,
  padding: '8px 14px',
  borderRadius: 3,
  border: `1px solid ${COLORS.border}`,
  backgroundColor: 'transparent',
  color: COLORS.textSecondary,
  cursor: 'pointer'
};

const panel: CSSProperties = {
  border: `1px solid ${COLORS.border}`,
  borderRadius: 4,
  backgroundColor: COLORS.bgPanel,
  padding: 16
};

const labelStyle: CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 11,
  color: COLORS.textMuted,
  textTransform: 'uppercase',
  letterSpacing: '0.05em'
};

const th: CSSProperties = {
  textAlign: 'right',
  padding: '8px 10px',
  borderBottom: `1px solid ${COLORS.border}`,
  color: COLORS.textMuted,
  fontWeight: 400,
  fontSize: 11,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  whiteSpace: 'nowrap'
};
const td: CSSProperties = { textAlign: 'right', padding: '8px 10px', borderBottom: `1px solid ${COLORS.border}`, whiteSpace: 'nowrap' };

// ----------------------------------------------------------------------------
// Export instructions (shown to the user, exactly what to pull from Google Ads)
// ----------------------------------------------------------------------------

interface ExportSpec {
  kind: FileKind;
  n: number;
  title: string;
  need: 'required' | 'drivers';
  usedFor: string;
  where: string[];
  rows?: string[];
  columns?: string[];
  optional?: string[];
  check: string[];
  gotchas: string[];
  tip?: string;
}

const REPORT_EDITOR_TIP =
  'Save as → name it (e.g. "HA · Campaign x Day") so next time you only open it, change the date range and download. The schedule icon can e-mail you the CSV daily or weekly — after the first delivery check the date range in line 2 of the file.';

const EXPORT_SPECS: ExportSpec[] = [
  {
    kind: 'ledger',
    n: 1,
    title: 'Change history',
    need: 'required',
    usedFor: 'The timeline of every budget, bidding, target ROAS, AI Max, keyword, negative, asset and status change. Without it nothing can be linked to a cause.',
    where: [
      'Left menu: Campaigns → Change history.',
      'Date range: Custom — the same range as file 2 (history is kept for 2 years).',
      'Leave every filter empty: all campaigns, all users, all change types.',
      'Click the download icon and choose CSV.'
    ],
    check: [
      'Line 1: Change history report · line 2: the date range',
      'Line 3: Date & time, User, Campaign, Ad group, Changes'
    ],
    gotchas: [
      'The Google Ads interface language must be English — the tool reads the English change wording ("Budget changed from … to …").',
      'Google Ads shows only part of the detail for huge bulk edits; the tool treats them as one bulk change.'
    ]
  },
  {
    kind: 'perf',
    n: 2,
    title: 'Campaign × Day performance',
    need: 'required',
    usedFor: 'Daily cost, sales value, conversions and lost impression share per campaign. PNO, ROAS and every before/after comparison are calculated from this file.',
    where: [
      'Campaigns → Insights & reports → Report editor.',
      'Choose Custom → Table.',
      'Drag the Rows below from the right-hand panel into the Rows section, in this order.',
      'Drag the Columns below into the Columns section.',
      'Date range (top right): Custom — the same range as file 1.',
      'Check that no filter is active (filter icon above the table). Paused and removed campaigns must be included.',
      'Download icon → CSV.'
    ],
    rows: ['Campaign', 'Campaign state', 'Campaign type', 'Day'],
    columns: ['Conversions', 'Conv. value', 'Clicks', 'Impr.', 'Cost', 'Search lost IS (rank)', 'Search lost IS (budget)', 'Search impr. share'],
    optional: ['Search lost top IS (rank / budget)', 'Search lost abs. top IS (rank / budget)', 'Search abs. top IS', 'Impr. (Abs. Top) %', 'Currency code'],
    check: [
      'Line 3: Campaign, Campaign state, Campaign type, Day, Conversions, Conv. value, Clicks, Impr., …',
      'Row count ≈ number of campaigns × number of days (7 campaigns × 92 days = 587 rows)'
    ],
    gotchas: [
      'Do NOT add Budget — Google Ads cannot combine Budget with the impression-share columns. Budget comes from file 3.',
      'A filter silently drops campaigns. The tool warns when it finds only one campaign.'
    ],
    tip: REPORT_EDITOR_TIP
  },
  {
    kind: 'campaigns',
    n: 3,
    title: 'Campaigns table (budget & bidding)',
    need: 'required',
    usedFor: 'Current budget, bid strategy and target ROAS per campaign. Anchors the budget before the first logged change and cross-checks the change history.',
    where: [
      'Campaigns → Campaigns (the main campaign table).',
      'Status filter: include paused campaigns, not only Enabled.',
      'Columns icon → Modify columns: make sure the Columns below are switched on (other columns do no harm).',
      'Download icon → Download → Excel CSV. Do not use XLSX, PDF or Google Sheets.'
    ],
    columns: ['Campaign status', 'Campaign', 'Budget', 'Bid strategy type', 'Target ROAS', 'Campaign type'],
    check: [
      'Line 1: Campaign report',
      'Header contains Campaign status, Campaign, Budget, Target ROAS, Bid strategy type, Campaign type',
      'A UTF-16 file with tabs is normal for "Excel CSV" — the tool reads it'
    ],
    gotchas: ['This is a snapshot of today\'s settings: the date range does not matter and there is no Day column.']
  },
  {
    kind: 'convAction',
    n: 4,
    title: 'Conversion action × Day × Campaign',
    need: 'drivers',
    usedFor: 'Required for the Drivers tab: separates real purchases from micro-conversions (calls, directions, store visits) that inflate conversion counts, so the split into cost per click, conversion rate and order value is trustworthy. Also flags value-poor campaigns.',
    where: [
      'Campaigns → Insights & reports → Report editor → Custom → Table.',
      'Drag the Rows below into Rows (in this order) and the Columns below into Columns.',
      'Date range: Custom — the same range as file 2. No filters.',
      'Download icon → CSV.'
    ],
    rows: ['Campaign', 'Campaign state', 'Campaign type', 'Day', 'Conversion action'],
    columns: ['Conversions', 'Conv. value'],
    check: [
      'Line 3: Campaign, Campaign state, Campaign type, Day, Conversion action, Conversions, Conv. value',
      'At least one conversion action with "purchase" in its name'
    ],
    gotchas: ['Without it the Action plan still works on value-based PNO / ROAS, but the Drivers split would run on ALL conversions and can mislead (in some campaigns most conversions are micro-conversions).'],
    tip: REPORT_EDITOR_TIP
  }
];

const KIND_LABEL: Record<FileKind, string> = {
  ledger: 'Change history',
  perf: 'Campaign × Day performance',
  campaigns: 'Campaigns table',
  convAction: 'Conversion action × Day'
};

// ----------------------------------------------------------------------------
// Small presentational helpers
// ----------------------------------------------------------------------------

function Chip({ color, dim, children }: { color: string; dim?: string; children: ReactNode }) {
  return (
    <span style={{
      display: 'inline-block', fontFamily: FONT_MONO, fontSize: 11, padding: '2px 8px', borderRadius: 3,
      border: `1px solid ${dim ?? color}`, color, whiteSpace: 'nowrap'
    }}>
      {children}
    </span>
  );
}

function confChip(c: Confidence | null): ReactNode {
  if (c === null) return null;
  const color = c === 'high' ? COLORS.green : c === 'medium' ? COLORS.amber : COLORS.textSecondary;
  return <Chip color={color}>{c} confidence</Chip>;
}

function pnoColor(pno: number, t: number): string {
  if (!Number.isFinite(pno)) return COLORS.coral;
  if (pno <= t) return COLORS.green;
  if (pno <= t * 1.15) return COLORS.amber;
  return COLORS.coral;
}

function pctOrDash(x: number | null | undefined): string {
  return x === null || x === undefined || !Number.isFinite(x) ? '—' : Math.round(x * 100) + '%';
}

const TIER_META: Record<Tier, { label: string; sub: string; color: string; dim: string }> = {
  now: { label: 'Do now', sub: 'Roll back or pause — money is leaking today', color: COLORS.coral, dim: COLORS.coralDim },
  week: { label: 'This week', sub: 'Scale winners and fix set-up problems', color: COLORS.amber, dim: COLORS.amberDim },
  wait: { label: 'Hands off', sub: 'Recent changes that cannot be judged yet — with the date and the stop-loss', color: COLORS.blue, dim: COLORS.blueDim },
  reuse: { label: 'Reuse what worked', sub: 'Changes with a measurable positive effect', color: COLORS.green, dim: COLORS.tealDim },
  avoid: { label: "Don't repeat", sub: 'Changes with a measurable negative effect', color: COLORS.coral, dim: COLORS.coralDim },
  info: { label: 'Notes', sub: 'Context that affects how to read the data', color: COLORS.textSecondary, dim: COLORS.border }
};

function downloadText(filename: string, text: string, mime: string): void {
  // BOM for CSV so Excel reads UTF-8; JSON must stay BOM-free for strict parsers.
  const blob = new Blob([mime.includes('json') ? text : '\ufeff' + text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ----------------------------------------------------------------------------
// File cards (what to export + status of what was loaded)
// ----------------------------------------------------------------------------

interface LoadedInfo {
  name: string;
  rows: number;
  minDay: string | null;
  maxDay: string | null;
  skipped: number;
  notes: ParseNote[];
  campaigns?: number;
}

function ChipRow({ label, items, strong }: { label: string; items: string[]; strong?: boolean }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ ...labelStyle, marginBottom: 4 }}>{label}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {items.map((c) => <Chip key={c} color={strong ? COLORS.textPrimary : COLORS.textMuted} dim={strong ? COLORS.borderLight : COLORS.border}>{c}</Chip>)}
      </div>
    </div>
  );
}

function FileCard({ spec, info, open, onToggle, range }: { spec: ExportSpec; info: LoadedInfo | null; open: boolean; onToggle: () => void; range: string }) {
  const badgeColor = spec.need === 'required' ? COLORS.coral : COLORS.amber;
  const badgeText = spec.need === 'required' ? 'REQUIRED' : 'REQUIRED FOR DRIVERS';
  const blocking = info !== null && info.rows === 0;
  const borderColor = info === null ? COLORS.border : blocking ? COLORS.coralDim : COLORS.tealDim;
  const usesRange = spec.kind !== 'campaigns';
  return (
    <div style={{ ...panel, borderColor, fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary, lineHeight: 1.65 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
        <span style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: COLORS.textPrimary }}>{spec.n}. {spec.title}</span>
        <Chip color={badgeColor}>{badgeText}</Chip>
        {info !== null && !blocking && <Chip color={COLORS.green}>loaded</Chip>}
        {blocking && <Chip color={COLORS.coral}>no usable rows</Chip>}
      </div>
      <div style={{ marginBottom: 10 }}>{spec.usedFor}</div>

      {info !== null && (
        <div style={{ marginBottom: 10, padding: 10, backgroundColor: COLORS.bgPanelRaised, borderRadius: 3 }}>
          <div style={{ color: blocking ? COLORS.coral : COLORS.teal }}>
            {info.name} · {info.rows.toLocaleString()} rows
            {info.minDay && info.maxDay ? ` · ${info.minDay} → ${info.maxDay}` : ''}
            {info.campaigns !== undefined ? ` · ${info.campaigns} campaign(s)` : ''}
          </div>
          {info.skipped > 0 && <div>{info.skipped} row(s) skipped (totals, blanks or unreadable).</div>}
          {info.notes.map((n, i) => (
            <div key={i} style={{ color: n.level === 'error' ? COLORS.coral : n.level === 'warn' ? COLORS.amber : COLORS.textSecondary }}>
              · {n.message}
            </div>
          ))}
        </div>
      )}

      <button type="button" onClick={onToggle} style={{ ...secondaryButton, padding: '5px 10px', marginBottom: open ? 10 : 0 }}>
        {open ? 'Hide export steps' : 'Show export steps'}
      </button>

      {open && (
        <div>
          <div style={{ ...labelStyle, marginBottom: 4 }}>Steps in Google Ads</div>
          <ol style={{ margin: '0 0 10px 18px', padding: 0 }}>
            {spec.where.map((w, i) => <li key={i}>{w}</li>)}
          </ol>
          {usesRange && (
            <div style={{ marginBottom: 10, color: COLORS.textPrimary }}>
              Date range to use today: <span style={{ color: COLORS.amber }}>{range}</span>
            </div>
          )}
          {spec.rows && <ChipRow label="Rows (in this order)" items={spec.rows} strong />}
          {spec.columns && <ChipRow label={spec.rows ? 'Columns' : 'Columns that must be present'} items={spec.columns} strong />}
          {spec.optional && <ChipRow label="Optional columns" items={spec.optional} />}
          <div style={{ ...labelStyle, margin: '10px 0 4px' }}>Check the file before you upload it</div>
          <ul style={{ margin: '0 0 0 18px', padding: 0 }}>
            {spec.check.map((g, i) => <li key={i} style={{ color: COLORS.teal }}>{g}</li>)}
          </ul>
          <div style={{ ...labelStyle, margin: '10px 0 4px' }}>Watch out</div>
          <ul style={{ margin: '0 0 0 18px', padding: 0 }}>
            {spec.gotchas.map((g, i) => <li key={i} style={{ color: COLORS.amber }}>{g}</li>)}
          </ul>
          {spec.tip && (
            <div style={{ marginTop: 10, padding: 10, backgroundColor: COLORS.bgPanelRaised, borderRadius: 3 }}>
              <span style={{ ...labelStyle, marginRight: 8 }}>Tip</span>{spec.tip}
            </div>
          )}
        </div>
      )}
    </div>
  );
}


// ----------------------------------------------------------------------------
// Segment mode — configuration panel
// ----------------------------------------------------------------------------

const SEG_COLOR: Record<SegKey, string> = { ST: COLORS.blue, GN: COLORS.teal, CW: COLORS.amber, NONE: COLORS.textMuted };
const SEG_STORAGE_KEY = 'ecombar.history-auditor.segments.v1';

function NumField({ value, onChange, scale = 1, placeholder, width = 84, label }: { value: number | null; onChange: (v: number | null) => void; scale?: number; placeholder?: string; width?: number; label: string }) {
  const show = (v: number | null) => (v === null ? '' : String(Math.round(v * scale * 100) / 100));
  const [txt, setTxt] = useState(show(value));
  useEffect(() => {
    const parsed = txt.trim() === '' ? null : Number(txt.replace(',', '.'));
    if ((parsed === null ? null : Math.round((parsed / scale) * 1e6) / 1e6) !== (value === null ? null : Math.round(value * 1e6) / 1e6)) setTxt(show(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      aria-label={label}
      value={txt}
      placeholder={placeholder}
      inputMode="decimal"
      style={{ ...inputStyle, width }}
      onChange={(e) => {
        setTxt(e.target.value);
        const s = e.target.value.trim();
        if (s === '') { onChange(null); return; }
        const n = Number(s.replace(',', '.'));
        if (Number.isFinite(n) && n > 0) onChange(n / scale);
      }}
    />
  );
}

function SegmentPanel({ cfg, setCfg, items, assigns, globalTarget }: {
  cfg: SegmentConfig;
  setCfg: (c: SegmentConfig) => void;
  items: { campaign: string; type: string | null }[];
  assigns: Map<string, SegAssign>;
  globalTarget: number;
}) {
  const [msg, setMsg] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const sel: CSSProperties = { fontFamily: FONT_MONO, fontSize: 12, padding: '6px 8px', backgroundColor: COLORS.bgPanel, color: COLORS.textPrimary, border: `1px solid ${COLORS.border}`, borderRadius: 3 };
  const upd = (patch: Partial<SegmentConfig>) => setCfg({ ...cfg, ...patch });
  const updRule = (i: number, patch: Partial<SegRule>) => upd({ rules: cfg.rules.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
  const moveRule = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= cfg.rules.length) return;
    const rules = cfg.rules.slice();
    [rules[i], rules[j]] = [rules[j], rules[i]];
    upd({ rules });
  };
  const toggleType = (list: CampType[] | null, ct: CampType): CampType[] | null => {
    const cur = list ?? CAMP_TYPES.slice();
    const next = cur.includes(ct) ? cur.filter((x) => x !== ct) : [...cur, ct];
    return next.length === 0 || next.length === CAMP_TYPES.length ? null : next;
  };
  const pctStr = (x: number) => `${Math.round(x * 1000) / 10}%`;
  const typeBtn = (on: boolean): CSSProperties => ({ ...secondaryButton, padding: '3px 7px', fontSize: 11, color: on ? COLORS.amber : COLORS.textMuted, borderColor: on ? COLORS.amberDim : COLORS.border });
  const counts: Record<SegKey, number> = { ST: 0, GN: 0, CW: 0, NONE: 0 };
  items.forEach((it) => { const a = assigns.get(it.campaign); if (a) counts[a.segment]++; });

  return (
    <div style={{ ...panel, marginBottom: 20, fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary, lineHeight: 1.65 }}>
      <label style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer' }}>
        <input type="checkbox" aria-label="Evaluate by segments" checked={cfg.enabled} onChange={(e) => upd({ enabled: e.target.checked })} />
        <span style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: COLORS.textPrimary }}>Segment mode</span>
        <span>Judge Strategic (ST), Generic (GN) and Brand (CW) campaigns against their own KPI, by campaign name and type.</span>
      </label>

      {cfg.enabled && (
        <div style={{ marginTop: 16, display: 'grid', gap: 22 }}>
          <div>
            <div style={{ ...labelStyle, marginBottom: 6 }}>1 · Rules — the first rule that matches the campaign name (and type) wins</div>
            <div style={{ display: 'grid', gap: 6 }}>
              {cfg.rules.length === 0 && <div style={{ color: COLORS.textMuted }}>No rules — every campaign goes to the default segment.</div>}
              {cfg.rules.map((r, i) => {
                const prob = ruleProblem(r);
                return (
                  <div key={r.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ color: COLORS.textMuted, width: 18 }}>{i + 1}.</span>
                    <span>name</span>
                    <select aria-label={`Rule ${i + 1} match`} value={r.op} onChange={(e) => updRule(i, { op: e.target.value as MatchOp })} style={sel}>
                      <option value="contains">contains</option>
                      <option value="startsWith">starts with</option>
                      <option value="endsWith">ends with</option>
                      <option value="regex">matches regex</option>
                    </select>
                    <input aria-label={`Rule ${i + 1} text`} value={r.value} onChange={(e) => updRule(i, { value: e.target.value })} style={{ ...inputStyle, width: 260 }} />
                    <span>→</span>
                    <select aria-label={`Rule ${i + 1} segment`} value={r.segment} onChange={(e) => updRule(i, { segment: e.target.value as SegReal })} style={{ ...sel, color: SEG_COLOR[r.segment] }}>
                      {SEG_KEYS.map((k) => <option key={k} value={k}>{SEG_LABEL[k]}</option>)}
                    </select>
                    <span style={{ color: COLORS.textMuted }}>only for</span>
                    {CAMP_TYPES.map((ct) => (
                      <button key={ct} type="button" aria-label={`Rule ${i + 1} type ${TYPE_LABEL[ct]}`} onClick={() => updRule(i, { types: toggleType(r.types, ct) })} style={typeBtn(r.types === null || r.types.includes(ct))}>{TYPE_LABEL[ct]}</button>
                    ))}
                    <button type="button" aria-label={`Move rule ${i + 1} up`} onClick={() => moveRule(i, -1)} style={{ ...secondaryButton, padding: '3px 8px' }}>↑</button>
                    <button type="button" aria-label={`Move rule ${i + 1} down`} onClick={() => moveRule(i, 1)} style={{ ...secondaryButton, padding: '3px 8px' }}>↓</button>
                    <button type="button" aria-label={`Remove rule ${i + 1}`} onClick={() => upd({ rules: cfg.rules.filter((_, k) => k !== i) })} style={{ ...secondaryButton, padding: '3px 8px' }}>✕</button>
                    {prob && <span style={{ color: COLORS.coral }}>{prob}</span>}
                  </div>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
              <button type="button" style={secondaryButton} onClick={() => upd({ rules: [...cfg.rules, { id: 'r' + Date.now().toString(36), segment: 'GN', op: 'contains', value: '', types: null }] })}>Add rule</button>
              <label>No rule matches → <select aria-label="Default segment" value={cfg.defaultSegment} onChange={(e) => upd({ defaultSegment: e.target.value as SegKey })} style={sel}>
                {(['GN', 'ST', 'CW', 'NONE'] as SegKey[]).map((k) => <option key={k} value={k}>{SEG_LABEL[k]}</option>)}
              </select></label>
              <label>Name fits a segment but the type is not allowed → <select aria-label="Mismatch policy" value={cfg.mismatch} onChange={(e) => upd({ mismatch: e.target.value as 'GN' | 'NONE' })} style={sel}>
                <option value="GN">use Generic (GN), flag it</option>
                <option value="NONE">leave unassigned, flag it</option>
              </select></label>
            </div>
            <div style={{ color: COLORS.textMuted, marginTop: 6 }}>Matching ignores case. Regex example: <span style={{ color: COLORS.textSecondary }}>{'\\b(brand|cw)\\b'}</span> matches the words "brand" or "CW" anywhere in the name.</div>
          </div>

          <div>
            <div style={{ ...labelStyle, marginBottom: 6 }}>2 · Campaign types each segment accepts</div>
            <div style={{ display: 'grid', gap: 6 }}>
              {SEG_KEYS.map((k) => (
                <div key={k} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ width: 120, color: SEG_COLOR[k] }}>{SEG_LABEL[k]}</span>
                  {CAMP_TYPES.map((ct) => {
                    const on = cfg.allowed[k].includes(ct);
                    return (
                      <button key={ct} type="button" aria-label={`${k} accepts ${TYPE_LABEL[ct]}`} style={typeBtn(on)}
                        onClick={() => upd({ allowed: { ...cfg.allowed, [k]: on ? cfg.allowed[k].filter((x) => x !== ct) : [...cfg.allowed[k], ct] } })}>
                        {TYPE_LABEL[ct]}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div>
            <div style={{ ...labelStyle, marginBottom: 6 }}>3 · KPI per segment (empty = global target {pctStr(globalTarget)} / ROAS {(1 / globalTarget).toFixed(2)})</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
              <div style={{ ...panel, padding: 12, borderColor: COLORS.border }}>
                <div style={{ color: SEG_COLOR.GN, marginBottom: 6 }}>{SEG_LABEL.GN}</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select aria-label="GN KPI" value={cfg.kpi.GN.metric} onChange={(e) => upd({ kpi: { ...cfg.kpi, GN: { metric: e.target.value as 'PNO' | 'ROAS', value: null } } })} style={sel}>
                    <option value="PNO">PNO ≤ (%)</option>
                    <option value="ROAS">ROAS ≥</option>
                  </select>
                  <NumField label="GN KPI value" value={cfg.kpi.GN.value} scale={cfg.kpi.GN.metric === 'PNO' ? 100 : 1} placeholder="global" onChange={(v) => upd({ kpi: { ...cfg.kpi, GN: { ...cfg.kpi.GN, value: v } } })} />
                </div>
              </div>
              <div style={{ ...panel, padding: 12, borderColor: COLORS.border }}>
                <div style={{ color: SEG_COLOR.CW, marginBottom: 6 }}>{SEG_LABEL.CW}</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                  <span>Primary</span>
                  <select aria-label="CW KPI" value={cfg.kpi.CW.metric} onChange={(e) => upd({ kpi: { ...cfg.kpi, CW: { ...cfg.kpi.CW, metric: e.target.value as 'PNO' | 'ROAS' | 'CPA', value: null } } })} style={sel}>
                    <option value="PNO">PNO ≤ (%)</option>
                    <option value="ROAS">ROAS ≥</option>
                    <option value="CPA">CPA ≤ (cost per purchase)</option>
                  </select>
                  <NumField label="CW KPI value" value={cfg.kpi.CW.value} scale={cfg.kpi.CW.metric === 'PNO' ? 100 : 1} placeholder={cfg.kpi.CW.metric === 'CPA' ? 'required' : 'global'} onChange={(v) => upd({ kpi: { ...cfg.kpi, CW: { ...cfg.kpi.CW, value: v } } })} />
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span>Guardrails</span>
                  {cfg.kpi.CW.metric !== 'PNO' && <><span>PNO ≤ %</span><NumField label="CW guardrail PNO" width={64} value={cfg.kpi.CW.pnoMax} scale={100} placeholder="off" onChange={(v) => upd({ kpi: { ...cfg.kpi, CW: { ...cfg.kpi.CW, pnoMax: v } } })} /></>}
                  {cfg.kpi.CW.metric !== 'CPA' && <><span>CPA ≤</span><NumField label="CW guardrail CPA" width={64} value={cfg.kpi.CW.cpaMax} placeholder="off" onChange={(v) => upd({ kpi: { ...cfg.kpi, CW: { ...cfg.kpi.CW, cpaMax: v } } })} /></>}
                </div>
                <div style={{ color: COLORS.textMuted, marginTop: 6 }}>The primary KPI decides the verdicts; a guardrail only raises its own warning.{cfg.kpi.CW.metric === 'CPA' ? ' CPA is converted to a PNO target through each campaign\'s order value.' : ''}</div>
              </div>
              <div style={{ ...panel, padding: 12, borderColor: COLORS.border }}>
                <div style={{ color: SEG_COLOR.ST, marginBottom: 6 }}>{SEG_LABEL.ST}</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                  <span>Search impression share ≥ %</span>
                  <NumField label="ST impression share goal" width={64} value={cfg.kpi.ST.isTarget} scale={100} onChange={(v) => upd({ kpi: { ...cfg.kpi, ST: { ...cfg.kpi.ST, isTarget: v !== null && v <= 1 ? v : cfg.kpi.ST.isTarget } } })} />
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span>Guardrail PNO ≤ %</span>
                  <NumField label="ST guardrail PNO" width={64} value={cfg.kpi.ST.pnoMax} scale={100} placeholder={`auto ${Math.round(Math.min(1, globalTarget * ST_PNO_GUARD_FACTOR) * 100)}`} onChange={(v) => upd({ kpi: { ...cfg.kpi, ST: { ...cfg.kpi.ST, pnoMax: v } } })} />
                </div>
                <div style={{ color: COLORS.textMuted, marginTop: 6 }}>Impression share is the goal; PNO is only a stop-loss. Auto = {ST_PNO_GUARD_FACTOR}× the global target.</div>
              </div>
            </div>
          </div>

          <div>
            <div style={{ ...labelStyle, marginBottom: 6 }}>
              4 · Assignment — ST {counts.ST} · GN {counts.GN} · CW {counts.CW} · unassigned {counts.NONE}
            </div>
            {items.length === 0 ? (
              <div style={{ color: COLORS.textMuted }}>Load the performance file (file 2) to see which campaign lands in which segment.</div>
            ) : (
              <div style={{ overflowX: 'auto', maxHeight: 360, overflowY: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
                  <thead>
                    <tr>
                      <th style={{ ...th, textAlign: 'left' }}>Campaign</th>
                      <th style={{ ...th, textAlign: 'left' }}>Type</th>
                      <th style={{ ...th, textAlign: 'left' }}>Segment</th>
                      <th style={{ ...th, textAlign: 'left' }}>Set manually</th>
                      <th style={{ ...th, textAlign: 'left' }}>Why</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it) => {
                      const a = assigns.get(it.campaign);
                      if (!a) return null;
                      const why = a.source === 'override' ? 'manual' : a.source === 'rule' ? `rule ${cfg.rules.findIndex((r) => r.id === a.ruleId) + 1}` : a.source === 'default' ? 'default' : a.source === 'mismatch' ? 'type mismatch' : 'type not allowed';
                      return (
                        <tr key={it.campaign}>
                          <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal', color: COLORS.textPrimary }}>{shortName(it.campaign)}</td>
                          <td style={{ ...td, textAlign: 'left' }}>{TYPE_LABEL[a.type]}</td>
                          <td style={{ ...td, textAlign: 'left', color: SEG_COLOR[a.segment] }}>{SEG_LABEL[a.segment]}</td>
                          <td style={{ ...td, textAlign: 'left' }}>
                            <select aria-label={`Segment of ${shortName(it.campaign)}`} value={cfg.overrides[it.campaign] ?? 'auto'} style={sel}
                              onChange={(e) => {
                                const o = { ...cfg.overrides };
                                if (e.target.value === 'auto') delete o[it.campaign]; else o[it.campaign] = e.target.value as SegKey;
                                upd({ overrides: o });
                              }}>
                              <option value="auto">auto</option>
                              {(['ST', 'GN', 'CW', 'NONE'] as SegKey[]).map((k) => <option key={k} value={k}>{SEG_LABEL[k]}</option>)}
                            </select>
                          </td>
                          <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal', color: a.note ? COLORS.amber : COLORS.textMuted }}>{a.note ?? why}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 14 }}>
        <button type="button" style={secondaryButton} onClick={() => downloadText('history-auditor-segments.json', JSON.stringify(cfg, null, 2), 'application/json')}>Export segment setup (JSON)</button>
        <button type="button" style={secondaryButton} onClick={() => importRef.current?.click()}>Import segment setup</button>
        <button type="button" style={secondaryButton} onClick={() => { setCfg({ ...defaultSegmentConfig(), enabled: cfg.enabled }); setMsg('Defaults restored.'); }}>Reset to defaults</button>
        <input
          ref={importRef}
          type="file"
          accept=".json,application/json"
          aria-label="Import segment setup file"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            f.text().then((txt) => {
              try {
                setCfg(normalizeSegmentConfig(JSON.parse(txt)));
                setMsg(`Imported ${f.name}.`);
              } catch {
                setMsg(`${f.name}: not a valid segment setup file.`);
              }
            }).catch(() => setMsg(`${f.name}: could not be read.`));
          }}
        />
        <span style={{ color: COLORS.textMuted }}>The setup is remembered in this browser; export it to keep one file per client.</span>
        {msg && <span style={{ color: COLORS.teal }}>{msg}</span>}
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// Segment scorecard block
// ----------------------------------------------------------------------------

function statusChip(s: 'ok' | 'miss' | 'na' | null): ReactNode {
  if (s === null) return null;
  if (s === 'ok') return <Chip color={COLORS.green}>on target</Chip>;
  if (s === 'miss') return <Chip color={COLORS.coral}>off target</Chip>;
  return <Chip color={COLORS.textMuted}>n/a</Chip>;
}

function SegmentScorecard({ A }: { A: Analysis }) {
  if (!A.segEnabled || A.segments.length === 0) return null;
  return (
    <div style={{ overflowX: 'auto' }}>
      <div style={{ ...labelStyle, marginBottom: 8 }}>By segment, last {A.params.windowDays} days</div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: 'left' }}>Segment</th>
            <th style={th}>Campaigns</th>
            <th style={th}>Cost</th>
            <th style={th}>Sales</th>
            <th style={th}>PNO</th>
            <th style={th}>ROAS</th>
            <th style={{ ...th, textAlign: 'left' }}>KPI</th>
            <th style={{ ...th, textAlign: 'left' }}>Actual</th>
            <th style={th}>Status</th>
            <th style={{ ...th, textAlign: 'left' }}>Guardrail</th>
          </tr>
        </thead>
        <tbody>
          {A.segments.map((s) => (
            <tr key={s.key}>
              <td style={{ ...td, textAlign: 'left', color: SEG_COLOR[s.key] }}>{s.label}</td>
              <td style={td}>{s.n}{s.flagged ? ` (${s.flagged} flagged)` : ''}</td>
              <td style={td}>{fmtInt(s.cost)}</td>
              <td style={td}>{fmtInt(s.value)}</td>
              <td style={td}>{fmtPno(s.pno, 1)}</td>
              <td style={td}>{fmtRoas(s.roas)}</td>
              <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal' }}>{s.kpiText}</td>
              <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal', color: COLORS.textPrimary }}>{s.actualText}</td>
              <td style={td}>{statusChip(s.status)}</td>
              <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal' }}>{s.guardText ? <>{s.guardText} {statusChip(s.guardStatus)}</> : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ ...labelStyle, margin: '18px 0 8px' }}>Segment × campaign type</div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: 'left' }}>Segment</th>
            <th style={{ ...th, textAlign: 'left' }}>Type</th>
            <th style={th}>Campaigns</th>
            <th style={th}>Cost</th>
            <th style={th}>Sales</th>
            <th style={th}>PNO</th>
            <th style={th}>Impr. share</th>
          </tr>
        </thead>
        <tbody>
          {A.segments.flatMap((s) => s.byType.map((t) => (
            <tr key={s.key + t.type}>
              <td style={{ ...td, textAlign: 'left', color: SEG_COLOR[s.key] }}>{s.label}</td>
              <td style={{ ...td, textAlign: 'left' }}>{TYPE_LABEL[t.type]}</td>
              <td style={td}>{t.n}</td>
              <td style={td}>{fmtInt(t.cost)}</td>
              <td style={td}>{fmtInt(t.value)}</td>
              <td style={td}>{fmtPno(t.pno, 1)}</td>
              <td style={td}>{t.isW !== null ? Math.round(t.isW * 100) + '%' : '—'}</td>
            </tr>
          )))}
        </tbody>
      </table>
      <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: COLORS.textMuted, marginTop: 8, lineHeight: 1.7 }}>
        Impression share is not reported for Performance Max. Value-poor campaigns are left out of cost / sales / PNO. Segment impression share is weighted by impressions.
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// Action plan
// ----------------------------------------------------------------------------

const STATUS_COLOR: Record<StatusKey, string> = {
  early: COLORS.blue,
  ontrack: COLORS.green,
  watch: COLORS.amber,
  worse: COLORS.amber,
  stoploss: COLORS.coral
};

function FindingCard({ f, note, decision, onDecide }: { f: Finding; note?: string | null; decision?: Decision | null; onDecide?: (d: { status: DecisionStatus; note?: string } | null) => void }) {
  const meta = TIER_META[f.tier];
  const decidable = !!onDecide && (f.tier === 'now' || f.tier === 'week' || f.tier === 'wait') && ACTION_KINDS.includes(classifyKind(f));
  const segChip = f.segment && f.segment !== 'NONE' ? <Chip color={SEG_COLOR[f.segment]}>{f.segment}</Chip> : null;
  return (
    <div style={{ ...panel, borderLeft: `3px solid ${meta.color}`, fontFamily: FONT_MONO, fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.65 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap', marginBottom: 8 }}>
        <span style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: COLORS.textPrimary }}>{f.title}</span>
        {segChip}
        {confChip(f.confidence)}
        {f.impact >= 500 && f.tier !== 'wait' && <Chip color={COLORS.textSecondary} dim={COLORS.border}>≈ {fmtInt(f.impact)} CZK</Chip>}
      </div>
      {f.status && (
        <div style={{ marginBottom: 10 }}>
          <Chip color={STATUS_COLOR[f.status.key]}>{f.status.label}</Chip>
        </div>
      )}
      {note && (
        <div aria-label="Follow-up note" style={{ marginBottom: 10, padding: '6px 10px', borderLeft: `2px solid ${COLORS.blue}`, color: COLORS.blue, fontSize: 12 }}>{note}</div>
      )}
      <div style={{ marginBottom: 10 }}>{f.plain}</div>
      {f.numbers.length > 0 && (
        <ul style={{ margin: '0 0 10px 18px', padding: 0, color: COLORS.textMuted, fontSize: 12 }}>
          {f.numbers.map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      )}
      <div style={{ padding: '10px 12px', backgroundColor: COLORS.bgPanelRaised, borderRadius: 3, color: COLORS.textPrimary, marginBottom: f.rule ? 8 : 0 }}>
        <span style={{ ...labelStyle, color: meta.color, marginRight: 8 }}>Do this</span>
        {f.doThis}
      </div>
      {f.rule && (
        <div style={{ fontSize: 12 }}>
          <span style={{ ...labelStyle, marginRight: 8 }}>Decision rule</span>
          {f.rule}
        </div>
      )}
      {decidable && <DecisionBar decision={decision ?? null} onSet={onDecide!} />}
    </div>
  );
}

function ActionPlan({ A, target, ctx }: { A: Analysis; target: number; ctx: JournalCtx }) {
  const [tierFilter, setTierFilter] = useState<Tier | 'all'>('all');
  const [segFilter, setSegFilter] = useState<SegKey | 'all'>('all');
  const shown = useMemo(() => (segFilter === 'all' ? A.findings : A.findings.filter((f) => f.segment === segFilter)), [A.findings, segFilter]);
  const counts = useMemo(() => {
    const m = new Map<Tier, number>();
    shown.forEach((f) => m.set(f.tier, (m.get(f.tier) ?? 0) + 1));
    return m;
  }, [shown]);
  const acc = A.account;
  const be = 1 / target;
  const tiers = TIER_ORDER.filter((tr) => (counts.get(tr) ?? 0) > 0 && (tierFilter === 'all' || tierFilter === tr));
  const poor = A.campaigns.filter((v) => v.valuePoor).map((v) => shortName(v.campaign));

  return (
    <div>
      <div style={{ ...panel, marginBottom: 20, fontFamily: FONT_MONO, fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.7 }}>
        <div style={{ ...labelStyle, marginBottom: 6 }}>Account, last {A.params.windowDays} days ({A.windowStart} → {A.matureEnd}; the newest {A.params.lag} days are excluded because conversions are still arriving)</div>
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'baseline' }}>
          <div>
            <div style={labelStyle}>PNO</div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, color: pnoColor(acc.pno, target) }}>{fmtPno(acc.pno, 1)}</div>
          </div>
          <div>
            <div style={labelStyle}>ROAS</div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, color: pnoColor(acc.pno, target) }}>{fmtRoas(acc.roas)}</div>
          </div>
          <div>
            <div style={labelStyle}>Target</div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, color: COLORS.textPrimary }}>{A.segEnabled ? 'per segment' : `≤ ${Math.round(target * 100)}% / ${be.toFixed(2)}`}</div>
          </div>
          <div>
            <div style={labelStyle}>{acc.excess > 0 ? 'Over target' : 'Under target'}</div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, color: acc.excess > 0 ? COLORS.coral : COLORS.green }}>{fmtInt(Math.abs(acc.excess))} CZK</div>
          </div>
        </div>
        <div style={{ marginTop: 8, fontSize: 12 }}>
          Spend {fmtInt(acc.cost)} CZK · sales {fmtInt(acc.value)} CZK
          {acc.worst && acc.exWorstPno !== null ? ` · without ${shortName(acc.worst.campaign)} (PNO ${fmtPno(acc.worst.pno)}, ROAS ${fmtRoas(acc.worst.roas)}) the account is at PNO ${fmtPno(acc.exWorstPno, 1)}` : ''}
          {poor.length ? ` · excluded from PNO because their conversions carry no real value: ${poor.join(', ')}` : ''}
        </div>
      </div>

      {ctx.fu ? (
        <div style={{ ...panel, marginBottom: 20, borderColor: COLORS.blueDim, fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary, lineHeight: 1.7 }}>
          <span style={{ ...labelStyle, color: COLORS.blue, marginRight: 10 }}>Follow-up</span>
          Compared with the plan of {ctx.fu.base.dataEnd}: {STATUS_ORDER.filter((k) => ctx.fu!.counts[k] > 0).map((k) => `${FU_LABEL[k].toLowerCase()} ${ctx.fu!.counts[k]}`).join(' · ') || 'no actionable items then'}.
          {' '}Items below carry a note when they are new, carried over or revised.
          <button type="button" style={{ ...secondaryButton, marginLeft: 12, padding: '4px 10px' }} onClick={ctx.openFollow}>Open follow-up</button>
        </div>
      ) : (
        <div style={{ marginBottom: 16, fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textMuted }}>
          Tip: mark each action as "I did it" / "Skip" / "Later" — the plan is then saved to the journal, and the next export is judged against it.
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
        <button type="button" onClick={() => setTierFilter('all')} style={{ ...secondaryButton, color: tierFilter === 'all' ? COLORS.amber : COLORS.textSecondary, borderColor: tierFilter === 'all' ? COLORS.amberDim : COLORS.border }}>
          All ({shown.length})
        </button>
        {TIER_ORDER.filter((tr) => (counts.get(tr) ?? 0) > 0).map((tr) => (
          <button key={tr} type="button" onClick={() => setTierFilter(tr)} style={{ ...secondaryButton, color: tierFilter === tr ? TIER_META[tr].color : COLORS.textSecondary, borderColor: tierFilter === tr ? TIER_META[tr].dim : COLORS.border }}>
            {TIER_META[tr].label} ({counts.get(tr)})
          </button>
        ))}
        {A.segEnabled && (['all', 'ST', 'GN', 'CW', 'NONE'] as const).filter((k) => k === 'all' || A.segments.some((s) => s.key === k)).map((k) => (
          <button key={k} type="button" aria-label={`Segment filter ${k}`} onClick={() => setSegFilter(k)} style={{ ...secondaryButton, color: segFilter === k ? (k === 'all' ? COLORS.amber : SEG_COLOR[k]) : COLORS.textSecondary, borderColor: segFilter === k ? COLORS.amberDim : COLORS.border }}>
            {k === 'all' ? 'All segments' : k === 'NONE' ? 'Unassigned' : k}
          </button>
        ))}
        <button type="button" style={{ ...secondaryButton, marginLeft: 'auto' }} onClick={() => downloadText(`history-auditor-plan-${A.maxDay}.csv`, findingsToCsv(A.findings), 'text/csv')}>
          Export action plan (CSV)
        </button>
      </div>

      {tiers.length === 0 && (
        <div style={{ ...panel, fontFamily: FONT_MONO, fontSize: 13, color: COLORS.textSecondary }}>
          No action items. Nothing in this data breaks the target with enough evidence.
        </div>
      )}

      {tiers.map((tr) => (
        <section key={tr} style={{ marginBottom: 28 }}>
          <div style={{ marginBottom: 10 }}>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: 24, color: TIER_META[tr].color }}>{TIER_META[tr].label}</span>
            <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textMuted, marginLeft: 12 }}>{TIER_META[tr].sub}</span>
          </div>
          <div style={{ display: 'grid', gap: 12 }}>
            {shown.filter((f) => f.tier === tr).map((f) => <FindingCard key={f.id} f={f} note={ctx.notes.get(f.id) ?? null} decision={ctx.decisionFor(f)} onDecide={(d) => ctx.decide(f, d)} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

// ----------------------------------------------------------------------------
// Scorecard
// ----------------------------------------------------------------------------

function Scorecard({ A, target }: { A: Analysis; target: number }) {
  const sg = A.segEnabled;
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <SegmentScorecard A={A} />
      <div style={{ overflowX: 'auto' }}>
        <div style={{ ...labelStyle, marginBottom: 8 }}>Campaigns, last {A.params.windowDays} days ({A.windowStart} → {A.matureEnd})</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: 'left' }}>Campaign</th>
              {sg && <th style={{ ...th, textAlign: 'left' }}>Segment</th>}
              {sg && <th style={{ ...th, textAlign: 'left' }}>Type</th>}
              <th style={th}>Cost</th>
              <th style={th}>Sales</th>
              <th style={th}>PNO</th>
              <th style={th}>ROAS</th>
              {sg && <th style={th}>Target PNO</th>}
              {sg && <th style={th}>Impr. share</th>}
              <th style={th}>vs target</th>
              <th style={th}>Budget</th>
              <th style={th}>Util.</th>
              <th style={th}>Lost IS rank</th>
              <th style={th}>Lost IS budget</th>
              <th style={th}>Bidding</th>
            </tr>
          </thead>
          <tbody>
            {A.campaigns.map((v) => (
              <tr key={v.campaign}>
                <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal', color: COLORS.textPrimary }}>
                  {shortName(v.campaign)}
                  {v.state && v.state !== 'Enabled' && <span style={{ marginLeft: 8 }}><Chip color={COLORS.textMuted} dim={COLORS.border}>{v.state}</Chip></span>}
                  {v.valuePoor && <span style={{ marginLeft: 8 }}><Chip color={COLORS.amber}>value-poor</Chip></span>}
                </td>
                {sg && <td style={{ ...td, textAlign: 'left', color: SEG_COLOR[v.segment] }}>{v.segment === 'NONE' ? 'Unassigned' : v.segment}{v.segAssign && v.segAssign.note ? ' ⚠' : ''}</td>}
                {sg && <td style={{ ...td, textAlign: 'left' }}>{TYPE_LABEL[v.cType]}</td>}
                <td style={td}>{fmtInt(v.win.cost)}</td>
                <td style={td}>{fmtInt(v.win.value)}</td>
                <td style={{ ...td, color: v.valuePoor ? COLORS.textMuted : pnoColor(v.win.pno, v.target) }}>{fmtPno(v.win.pno, 1)}</td>
                <td style={{ ...td, color: v.valuePoor ? COLORS.textMuted : pnoColor(v.win.pno, v.target) }}>{fmtRoas(v.win.roas)}</td>
                {sg && <td style={td}>{fmtPno(v.target, 1)}</td>}
                {sg && <td style={td}>{v.isW !== null ? Math.round(v.isW * 100) + '%' : '—'}</td>}
                <td style={{ ...td, color: v.excess > 0 && !v.valuePoor ? COLORS.coral : COLORS.green }}>
                  {v.valuePoor ? '—' : (v.excess > 0 ? '+' : '−') + fmtInt(Math.abs(v.excess))}
                </td>
                <td style={td}>{v.budgetNow !== null ? fmtInt(v.budgetNow) : '—'}</td>
                <td style={td}>{pctOrDash(v.win.util)}</td>
                <td style={td}>{pctOrDash(v.win.lostRank)}</td>
                <td style={td}>{pctOrDash(v.win.lostBudget)}</td>
                <td style={td}>{v.troasNow !== null ? 'tROAS ' + Math.round(v.troasNow * 100) + '%' : v.bidType ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: COLORS.textMuted, marginTop: 8, lineHeight: 1.7 }}>
          "vs target" = cost − {sg ? "each campaign's own target PNO" : `${Math.round(target * 100)}%`} × sales: the CZK spent above (+) or below (−) what the target allows. Util. = cost ÷ (budget × days); above 100% means the campaign overspends its daily budget on some days.
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <div style={{ ...labelStyle, marginBottom: 8 }}>Account by week (7-day blocks counted back from {A.maxDay}; value-poor campaigns excluded)</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: 'left' }}>Week</th>
              <th style={th}>Cost</th>
              <th style={th}>Sales</th>
              <th style={th}>PNO</th>
              <th style={th}>ROAS</th>
            </tr>
          </thead>
          <tbody>
            {A.weekly.map((w) => (
              <tr key={w.start} style={{ opacity: w.immature ? 0.7 : 1 }}>
                <td style={{ ...td, textAlign: 'left' }}>{w.start} → {w.end}{w.immature ? ' *' : ''}</td>
                <td style={td}>{fmtInt(w.cost)}</td>
                <td style={td}>{fmtInt(w.value)}</td>
                <td style={{ ...td, color: pnoColor(w.pno, target) }}>{fmtPno(w.pno, 1)}</td>
                <td style={{ ...td, color: pnoColor(w.pno, target) }}>{fmtRoas(w.roas)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: COLORS.textMuted, marginTop: 8 }}>* contains days whose conversions are not final yet.</div>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// Regimes & change impact
// ----------------------------------------------------------------------------

function CampaignChart({ view, matureEnd, target }: { view: CampaignView; matureEnd: string; target: number }) {
  const W = 960;
  const H = 260;
  const padL = 56;
  const padR = 12;
  const padT = 14;
  const padB = 28;
  const days = view.daily;
  if (days.length < 2) return null;
  const allowed = days.map((d) => target * d.value);
  const yMax = Math.max(1, ...days.map((d) => d.cost), ...allowed);
  const x = (i: number) => padL + (i / (days.length - 1)) * (W - padL - padR);
  const y = (v: number) => padT + (1 - v / yMax) * (H - padT - padB);
  const line = (vals: number[]) => vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const idxOf = (day: string) => {
    const i = days.findIndex((d) => d.date >= day);
    return i < 0 ? days.length - 1 : i;
  };
  const lagIdx = days.findIndex((d) => d.date > matureEnd);
  const tickIdx = [0, Math.floor(days.length / 4), Math.floor(days.length / 2), Math.floor((3 * days.length) / 4), days.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Daily cost versus the cost the target allows">
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={padL} x2={W - padR} y1={y(yMax * f)} y2={y(yMax * f)} stroke={COLORS.border} strokeWidth={1} />
          <text x={padL - 6} y={y(yMax * f) + 4} fill={COLORS.textMuted} fontSize={10} textAnchor="end" fontFamily={FONT_MONO}>{fmtInt(yMax * f)}</text>
        </g>
      ))}
      {lagIdx >= 0 && <rect x={x(lagIdx)} y={padT} width={W - padR - x(lagIdx)} height={H - padT - padB} fill={COLORS.bgPanelRaised} opacity={0.8} />}
      {view.clusters.map((c, i) => (
        <g key={i}>
          <line x1={x(idxOf(c.start))} x2={x(idxOf(c.start))} y1={padT} y2={H - padB} stroke={COLORS.coral} strokeDasharray="3 3" strokeWidth={1} />
          <text x={x(idxOf(c.start)) + 3} y={padT + 9} fill={COLORS.coral} fontSize={9} fontFamily={FONT_MONO}>{c.start.slice(5)}</text>
        </g>
      ))}
      <path d={line(allowed)} fill="none" stroke={COLORS.teal} strokeWidth={1.5} />
      <path d={line(days.map((d) => d.cost))} fill="none" stroke={COLORS.amber} strokeWidth={1.5} />
      {tickIdx.map((i) => (
        <text key={i} x={x(i)} y={H - 8} fill={COLORS.textMuted} fontSize={10} textAnchor="middle" fontFamily={FONT_MONO}>{days[i].date.slice(5)}</text>
      ))}
    </svg>
  );
}

const VERDICT_META: Record<Verdict, { label: string; color: string }> = {
  revert: { label: 'hurt — roll back', color: COLORS.coral },
  positive: { label: 'helped', color: COLORS.green },
  neutral: { label: 'no clear effect', color: COLORS.textSecondary },
  hold: { label: 'too early', color: COLORS.blue }
};

function RegimesView({ A }: { A: Analysis }) {
  const [sel, setSel] = useState<string>(A.campaigns[0]?.campaign ?? '');
  const view = A.campaigns.find((v) => v.campaign === sel) ?? A.campaigns[0];
  if (!view) return null;
  const target = view.target;
  const trTo = new Map<string, Transition>();
  view.transitions.forEach((tr) => trTo.set(tr.to.id, tr));
  return (
    <div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
        <select
          value={view.campaign}
          onChange={(e) => setSel(e.target.value)}
          style={{ fontFamily: FONT_MONO, fontSize: 12, padding: '8px 10px', backgroundColor: COLORS.bgPanel, color: COLORS.textPrimary, border: `1px solid ${COLORS.border}`, borderRadius: 3 }}
        >
          {A.campaigns.map((v) => <option key={v.campaign} value={v.campaign}>{shortName(v.campaign)}</option>)}
        </select>
        <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textMuted }}>
          <span style={{ color: COLORS.amber }}>━</span> daily cost · <span style={{ color: COLORS.teal }}>━</span> cost allowed by the {Math.round(target * 100)}% target · <span style={{ color: COLORS.coral }}>┆</span> change cluster · shaded = not final
        </span>
      </div>

      <div style={{ ...panel, marginBottom: 20 }}>
        <CampaignChart view={view} matureEnd={A.matureEnd} target={target} />
      </div>

      <div style={{ overflowX: 'auto', marginBottom: 24 }}>
        <div style={{ ...labelStyle, marginBottom: 8 }}>Stable periods between changes (change days and the newest {A.params.lag} days are excluded)</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: 'left' }}>Period</th>
              <th style={th}>Days</th>
              <th style={{ ...th, textAlign: 'left' }}>Set-up change that started it</th>
              <th style={th}>Budget</th>
              <th style={th}>PNO [80% range]</th>
              <th style={th}>ROAS</th>
              <th style={th}>Util.</th>
              <th style={th}>Effect of the change</th>
            </tr>
          </thead>
          <tbody>
            {view.regimes.map((r) => {
              const tr = trTo.get(r.id);
              const vm = tr ? VERDICT_META[tr.verdict] : null;
              return (
                <tr key={r.id} style={{ opacity: r.evaluable ? 1 : 0.55 }}>
                  <td style={{ ...td, textAlign: 'left' }}>{r.start} → {r.end}</td>
                  <td style={td}>{r.stats.n}</td>
                  <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal', minWidth: 220 }}>{r.changes.length ? r.changes.slice(0, 3).join(' · ') : 'Baseline'}</td>
                  <td style={td}>{r.stats.budget !== null ? fmtInt(r.stats.budget) : '—'}</td>
                  <td style={{ ...td, color: r.evaluable ? pnoColor(r.stats.pno, target) : COLORS.textMuted }}>{r.stats.n > 0 ? fmtPno(r.stats.pno) + fmtPnoRange(r.stats) : '—'}</td>
                  <td style={td}>{r.stats.n > 0 ? fmtRoas(r.stats.roas) : '—'}</td>
                  <td style={td}>{pctOrDash(r.stats.util)}</td>
                  <td style={td}>{vm && tr ? <Chip color={vm.color}>{vm.label}{tr.confidence ? ` · ${tr.confidence}` : ''}</Chip> : r.evaluable ? '—' : 'too short'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {view.transitions.length > 0 && (
        <div>
          <div style={{ ...labelStyle, marginBottom: 8 }}>Change impact — what each change did</div>
          <div style={{ display: 'grid', gap: 10 }}>
            {[...view.transitions].reverse().map((tr, i) => {
              const vm = VERDICT_META[tr.verdict];
              return (
                <div key={i} style={{ ...panel, padding: 12, borderLeft: `3px solid ${vm.color}`, fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary, lineHeight: 1.6 }}>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}>
                    <span style={{ color: COLORS.textPrimary }}>{tr.clusterStart}</span>
                    <Chip color={vm.color}>{vm.label}</Chip>
                    {confChip(tr.confidence)}
                    {tr.stillActive && tr.verdict === 'revert' && <Chip color={COLORS.coral}>still in effect</Chip>}
                  </div>
                  <div style={{ color: COLORS.textPrimary }}>{tr.changes.join(' · ')}</div>
                  <div>{tr.reason}</div>
                  {tr.drivers && tr.drivers.valid && <div style={{ marginTop: 4, color: COLORS.textMuted }}>Why: {tr.drivers.why}</div>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}


// ----------------------------------------------------------------------------
// Drivers — why did PNO / value move?
// ----------------------------------------------------------------------------

function DriverBar({ value, max, color }: { value: number; max: number; color: string }) {
  const w = max > 0 ? Math.min(50, (Math.abs(value) / max) * 50) : 0;
  return (
    <div style={{ position: 'relative', height: 14, minWidth: 200, backgroundColor: COLORS.bgPanelRaised, borderRadius: 2 }}>
      <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, backgroundColor: COLORS.borderLight }} />
      <div style={{ position: 'absolute', top: 2, bottom: 2, left: value >= 0 ? '50%' : `${50 - w}%`, width: `${w}%`, backgroundColor: color, borderRadius: 1 }} />
    </div>
  );
}

function DriversView({ A }: { A: Analysis }) {
  const [sel, setSel] = useState<string>(A.campaigns[0]?.campaign ?? '');
  const [cmp, setCmp] = useState<string>('window');
  const view = A.campaigns.find((v) => v.campaign === sel) ?? A.campaigns[0];
  const mature = useMemo(() => (view ? view.daily.filter((d) => d.date <= A.matureEnd) : []), [view, A.matureEnd]);
  const first = mature[0]?.date ?? '';
  const last = mature[mature.length - 1]?.date ?? '';
  const [aFrom, setAFrom] = useState('');
  const [aTo, setATo] = useState('');
  const [bFrom, setBFrom] = useState('');
  const [bTo, setBTo] = useState('');

  const custom = useMemo<Drivers | null>(() => {
    if (cmp !== 'custom' || !view) return null;
    const a = mature.filter((d) => d.date >= aFrom && d.date <= aTo);
    const b = mature.filter((d) => d.date >= bFrom && d.date <= bTo);
    return computeDrivers(a, b, A.haveActions);
  }, [cmp, view, mature, aFrom, aTo, bFrom, bTo, A.haveActions]);

  if (!view) return null;
  const options: { key: string; label: string; d: Drivers | null }[] = [
    { key: 'window', label: `Last ${A.params.windowDays} days vs the ${A.params.windowDays} days before`, d: view.drivers },
    ...view.transitions.slice().reverse().map((tr, i) => ({
      key: `t${view.transitions.length - 1 - i}`,
      label: `${tr.clusterStart} · ${tr.changes.slice(0, 2).join(' · ')}${tr.changes.length > 2 ? ' …' : ''}`,
      d: tr.drivers ?? null
    })),
    { key: 'custom', label: 'Custom periods…', d: null }
  ];
  const chosen = options.find((o) => o.key === cmp) ?? options[0];
  const d: Drivers | null = cmp === 'custom' ? custom : chosen.d;
  const selStyle: CSSProperties = { fontFamily: FONT_MONO, fontSize: 12, padding: '8px 10px', backgroundColor: COLORS.bgPanel, color: COLORS.textPrimary, border: `1px solid ${COLORS.border}`, borderRadius: 3 };
  const dateStyle: CSSProperties = { ...selStyle, padding: '6px 8px' };

  const setCustomDefaults = () => {
    if (!first || !last) return;
    const half = Math.max(4, Math.floor(mature.length / 2));
    const mid = mature[Math.max(0, mature.length - half - 1)]?.date ?? first;
    const midNext = mature[Math.max(0, mature.length - half)]?.date ?? last;
    setAFrom(first); setATo(mid); setBFrom(midNext); setBTo(last);
  };

  const maxContrib = d && d.valid ? Math.max(...d.factors.map((f) => Math.abs(f.contrib)), Math.abs(d.dValue), 1) : 1;
  const maxLog = d && d.valid ? Math.max(...d.pnoParts.map((p) => Math.abs(p.log)), 0.01) : 1;
  const bx = d?.before;
  const ax = d?.after;
  const rows: { label: string; b: string; a: string; chg: string }[] = [];
  if (d && d.valid && bx && ax) {
    const add = (label: string, x0: number | null, x1: number | null, f: (x: number) => string, withChg = true) => {
      if (x0 === null || x1 === null) return;
      rows.push({ label, b: f(x0), a: f(x1), chg: withChg ? fmtChg(x0, x1) : '' });
    };
    const pp = (x: number) => (x * 100).toFixed(0) + '%';
    add('Cost / day', bx.cost, ax.cost, fmtInt);
    add('Conversion value / day', bx.value, ax.value, fmtInt);
    add(d.basis === 'purchases' ? 'Purchases / day' : 'Conversions / day', bx.orders, ax.orders, (x) => x.toFixed(2));
    add('PNO', bx.pno, ax.pno, fmtPno, false);
    add('ROAS', 1 / bx.pno, 1 / ax.pno, fmtRoas, false);
    add('Impressions / day', bx.impr, ax.impr, fmtInt);
    add('Eligible impressions / day', bx.elig, ax.elig, fmtInt);
    add('Impression share', bx.is, ax.is, pp, false);
    add('Lost IS · rank', bx.lostRank, ax.lostRank, pp, false);
    add('Lost IS · budget', bx.lostBudget, ax.lostBudget, pp, false);
    add('CTR', bx.ctr, ax.ctr, fmtRate);
    add('Cost per click', bx.cpc, ax.cpc, (x) => x.toFixed(2));
    add(d.basis === 'purchases' ? 'Purchase conversion rate' : 'Conversion rate', bx.cvr, ax.cvr, fmtRate);
    add('Order value', bx.aov, ax.aov, fmtInt);
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
        <select aria-label="Campaign" value={view.campaign} onChange={(e) => { setSel(e.target.value); setCmp('window'); }} style={selStyle}>
          {A.campaigns.map((v) => <option key={v.campaign} value={v.campaign}>{shortName(v.campaign)}</option>)}
        </select>
        <select
          aria-label="Comparison"
          value={cmp}
          onChange={(e) => { setCmp(e.target.value); if (e.target.value === 'custom' && !aFrom) setCustomDefaults(); }}
          style={{ ...selStyle, maxWidth: 560 }}
        >
          {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </div>

      {cmp === 'custom' && (
        <div style={{ ...panel, marginBottom: 14, display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
          <span>Before <input type="date" value={aFrom} min={first} max={last} onChange={(e) => setAFrom(e.target.value)} style={dateStyle} /> → <input type="date" value={aTo} min={first} max={last} onChange={(e) => setATo(e.target.value)} style={dateStyle} /></span>
          <span>After <input type="date" value={bFrom} min={first} max={last} onChange={(e) => setBFrom(e.target.value)} style={dateStyle} /> → <input type="date" value={bTo} min={first} max={last} onChange={(e) => setBTo(e.target.value)} style={dateStyle} /></span>
          <span style={{ color: COLORS.textMuted }}>Only final days ({first} → {last}) are used.</span>
        </div>
      )}

      {!A.haveActions && (
        <div style={{ ...panel, borderColor: COLORS.amberDim, color: COLORS.amber, fontFamily: FONT_MONO, fontSize: 12, marginBottom: 14, lineHeight: 1.7 }}>
          File 4 (Conversion action × Day) is not loaded. The split below uses ALL conversions, including micro-conversions (store visits, directions, calls), and can be badly misleading — in some campaigns 70–80 % of conversions are not purchases. Load file 4 for a reliable split.
        </div>
      )}

      {view.valuePoor && (
        <div style={{ ...panel, fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
          This campaign records almost no conversion value (value-poor), so a value-based split is not meaningful.
        </div>
      )}

      {!view.valuePoor && (!d || !d.valid) && (
        <div style={{ ...panel, fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
          {d ? d.reason : cmp === 'custom' ? 'Pick two periods.' : 'Not enough final days for this comparison (each period needs at least 4).'}
        </div>
      )}

      {d && d.valid && bx && ax && !view.valuePoor && (
        <div style={{ display: 'grid', gap: 20 }}>
          <div style={{ ...panel, fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary, lineHeight: 1.7 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
              <span style={{ ...labelStyle }}>Why</span>
              {d.diagnosis && <Chip color={COLORS.amber}>{d.diagnosis.label.split(':')[0]}</Chip>}
              {d.thin && <Chip color={COLORS.textMuted}>few orders — indicative</Chip>}
              <Chip color={COLORS.textMuted}>{d.basis === 'purchases' ? 'purchases only' : 'all conversions'}</Chip>
              <Chip color={COLORS.textMuted}>{d.layer === 'is' ? 'with impression share' : 'no impression share → reach'}</Chip>
            </div>
            <div style={{ color: COLORS.textPrimary }}>{d.why}</div>
            <div style={{ color: COLORS.textMuted, marginTop: 6 }}>
              Periods: {bx.n} days before → {ax.n} days after. The split is accounting (where the change came from), not proof of what caused it.
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 20, alignItems: 'start' }}>
            <div style={panel}>
              <div style={{ ...labelStyle, marginBottom: 4 }}>Conversion value per day — what moved it</div>
              <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: COLORS.textMuted, marginBottom: 10 }}>
                value = {d.layer === 'is' ? 'eligible impressions × impression share' : 'impressions'} × CTR × conversion rate × order value
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
                <tbody>
                  {d.factors.map((f) => (
                    <tr key={f.key}>
                      <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal' }}>{f.label}</td>
                      <td style={td}><DriverBar value={f.contrib} max={maxContrib} color={f.contrib >= 0 ? COLORS.teal : COLORS.coral} /></td>
                      <td style={{ ...td, color: f.contrib >= 0 ? COLORS.teal : COLORS.coral }}>{f.contrib >= 0 ? '+' : '−'}{fmtInt(Math.abs(f.contrib))}</td>
                    </tr>
                  ))}
                  <tr>
                    <td style={{ ...td, textAlign: 'left', color: COLORS.textPrimary }}>Total change</td>
                    <td style={td}><DriverBar value={d.dValue} max={maxContrib} color={d.dValue >= 0 ? COLORS.green : COLORS.coral} /></td>
                    <td style={{ ...td, color: COLORS.textPrimary }}>{d.dValue >= 0 ? '+' : '−'}{fmtInt(Math.abs(d.dValue))}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div style={panel}>
              <div style={{ ...labelStyle, marginBottom: 4 }}>PNO {fmtPno(bx.pno)} → {fmtPno(ax.pno)} · ROAS {fmtRoas(1 / bx.pno)} → {fmtRoas(1 / ax.pno)}</div>
              <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: COLORS.textMuted, marginBottom: 10 }}>
                PNO = cost per click ÷ (conversion rate × order value). Bars to the right made PNO worse, to the left better (target {Math.round(view.target * 1000) / 10}%).
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
                <tbody>
                  {d.pnoParts.map((p) => {
                    const total = sumOf(d.pnoParts.map((x) => Math.abs(x.log)));
                    return (
                      <tr key={p.key}>
                        <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal' }}>{p.label}</td>
                        <td style={td}><DriverBar value={p.log} max={maxLog} color={p.log >= 0 ? COLORS.coral : COLORS.teal} /></td>
                        <td style={td}>{p.key === 'cvr' ? fmtRate(p.before) + ' → ' + fmtRate(p.after) : p.key === 'cpc' ? p.before.toFixed(2) + ' → ' + p.after.toFixed(2) : fmtInt(p.before) + ' → ' + fmtInt(p.after)}</td>
                        <td style={td}>{total > 0 ? Math.round((Math.abs(p.log) / total) * 100) + '%' : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div style={{ ...panel, overflowX: 'auto' }}>
            <div style={{ ...labelStyle, marginBottom: 8 }}>Before / after (per day, final days only)</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
              <thead>
                <tr><th style={{ ...th, textAlign: 'left' }}>Metric</th><th style={th}>Before</th><th style={th}>After</th><th style={th}>Change</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label}>
                    <td style={{ ...td, textAlign: 'left' }}>{r.label}</td>
                    <td style={td}>{r.b}</td>
                    <td style={{ ...td, color: COLORS.textPrimary }}>{r.a}</td>
                    <td style={td}>{r.chg}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}


// ----------------------------------------------------------------------------
// Patterns — shifts, account events, detectors, response curves
// ----------------------------------------------------------------------------

const CONTROL_META: Record<ControlVerdict, { label: string; color: string }> = {
  campaign: { label: 'this campaign only', color: COLORS.coral },
  market: { label: 'moved with the others', color: COLORS.blue },
  inconclusive: { label: 'not clearly different', color: COLORS.textSecondary },
  none: { label: 'no comparison possible', color: COLORS.textMuted }
};

function fmtShiftNum(key: SeriesKey, x: number): string {
  return key === 'cpc' ? x.toFixed(2) : fmtInt(x);
}

function ResponseChart({ view }: { view: CampaignView }) {
  const c = view.curve;
  if (!c) return null;
  const W = 640;
  const H = 300;
  const padL = 64;
  const padR = 16;
  const padT = 14;
  const padB = 36;
  const xMax = Math.max(...c.points.map((p) => p.cost), c.optimalCost ?? 0) * 1.15;
  const yMax = Math.max(...c.points.map((p) => p.value), c.currentCost / view.target) * 1.15;
  const x = (v: number) => padL + (v / xMax) * (W - padL - padR);
  const y = (v: number) => padT + (1 - v / yMax) * (H - padT - padB);
  const minC = Math.min(...c.points.map((p) => p.cost)) * 0.7;
  const curve: string[] = [];
  for (let i = 0; i <= 50; i++) {
    const cost = minC + ((xMax - minC) * i) / 50;
    const val = Math.exp(c.a) * Math.pow(cost, c.b);
    if (val <= yMax) curve.push(`${curve.length === 0 ? 'M' : 'L'}${x(cost).toFixed(1)},${y(val).toFixed(1)}`);
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 720, height: 'auto', display: 'block' }} role="img" aria-label="Sales per day against cost per day across stable periods">
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={padL} x2={W - padR} y1={y(yMax * f)} y2={y(yMax * f)} stroke={COLORS.border} strokeWidth={1} />
          <text x={padL - 6} y={y(yMax * f) + 4} fill={COLORS.textMuted} fontSize={10} textAnchor="end" fontFamily={FONT_MONO}>{fmtInt(yMax * f)}</text>
          <text x={x(xMax * f)} y={H - 18} fill={COLORS.textMuted} fontSize={10} textAnchor="middle" fontFamily={FONT_MONO}>{fmtInt(xMax * f)}</text>
        </g>
      ))}
      <line x1={x(0)} y1={y(0)} x2={x(xMax)} y2={y(Math.min(yMax, xMax / view.target))} stroke={COLORS.teal} strokeWidth={1.2} strokeDasharray="4 3" />
      <text x={W - padR - 4} y={padT + 12} fill={COLORS.teal} fontSize={10} textAnchor="end" fontFamily={FONT_MONO}>on target (PNO {Math.round(view.target * 100)}%) = on or above this line</text>
      {c.optimalCost !== null && c.optimalCost < xMax && (
        <g>
          <line x1={x(c.optimalCost)} x2={x(c.optimalCost)} y1={padT} y2={H - padB} stroke={COLORS.amber} strokeDasharray="3 3" strokeWidth={1} />
          <text x={x(c.optimalCost) + 4} y={padT + 26} fill={COLORS.amber} fontSize={10} fontFamily={FONT_MONO}>fitted optimum {fmtInt(c.optimalCost)}</text>
        </g>
      )}
      <path d={curve.join(' ')} fill="none" stroke={COLORS.amber} strokeWidth={1.8} />
      {c.points.map((p, i) => (
        <circle key={i} cx={x(p.cost)} cy={y(p.value)} r={p.current ? 6 : 4 + Math.min(3, p.days / 10)} fill={p.current ? COLORS.coral : COLORS.bgPanelRaised} stroke={p.current ? COLORS.coral : COLORS.textSecondary} strokeWidth={1.5}>
          <title>{`${p.label}: cost ${fmtInt(p.cost)}/day, sales ${fmtInt(p.value)}/day (${p.days} days)`}</title>
        </circle>
      ))}
      <text x={(padL + W - padR) / 2} y={H - 2} fill={COLORS.textMuted} fontSize={10} textAnchor="middle" fontFamily={FONT_MONO}>cost per day →</text>
      <text x={12} y={(padT + H - padB) / 2} fill={COLORS.textMuted} fontSize={10} textAnchor="middle" fontFamily={FONT_MONO} transform={`rotate(-90 12 ${(padT + H - padB) / 2})`}>sales per day</text>
    </svg>
  );
}

function PatternsView({ A }: { A: Analysis }) {
  const P = A.patterns;
  const [onlyUnexplained, setOnlyUnexplained] = useState(false);
  const [sel, setSel] = useState<string>(A.campaigns.find((v) => v.curve)?.campaign ?? A.campaigns[0]?.campaign ?? '');
  const view = A.campaigns.find((v) => v.campaign === sel) ?? A.campaigns[0];
  const segOf = new Map(A.campaigns.map((v) => [v.campaign, v.segment] as [string, SegKey]));
  const shifts = P.shifts.filter((s) => !onlyUnexplained || s.explainedBy === null);
  const selStyle: CSSProperties = { fontFamily: FONT_MONO, fontSize: 12, padding: '8px 10px', backgroundColor: COLORS.bgPanel, color: COLORS.textPrimary, border: `1px solid ${COLORS.border}`, borderRadius: 3 };
  const mono: CSSProperties = { fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary, lineHeight: 1.65 };
  const c = view?.curve ?? null;

  return (
    <div style={{ display: 'grid', gap: 28 }}>
      <div style={{ ...panel, ...mono }}>
        <div style={{ ...labelStyle, marginBottom: 6 }}>How shifts are found</div>
        A shift is a day where a campaign's clicks, click price or sales moved to a new level and stayed there — much more than that series' normal day-to-day noise
        (squared z ≥ {SCAN_LAMBDA}, i.e. ≥ 10× the noise; sales are tested on weekly totals). Each shift is joined to the change history and compared with campaigns that were left alone.
        Steady, high-volume campaigns show smaller shifts; low-volume or lumpy ones (a few orders a week) only show very large ones. This is observational — "this campaign only" means
        comparable campaigns did not move, not that the cause is known.
      </div>

      <section>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: COLORS.textPrimary, marginBottom: 10 }}>Account-level events</div>
        {P.market.length === 0 ? (
          <div style={{ ...panel, ...mono }}>No clear shift in the account total (all value-bearing campaigns summed).</div>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {P.market.map((m) => (
              <div key={m.day + m.direction} style={{ ...panel, ...mono, borderLeft: `3px solid ${m.wide ? COLORS.blue : COLORS.border}` }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
                  <span style={{ color: COLORS.textPrimary }}>{m.day}</span>
                  <Chip color={m.direction === 'down' ? COLORS.coral : COLORS.green}>{m.direction === 'down' ? 'down' : 'up'}</Chip>
                  <Chip color={m.wide ? COLORS.blue : COLORS.textSecondary}>{m.wide ? `wide: ${m.campaigns.length} of ${m.total} campaigns` : `concentrated: ${m.campaigns.length} of ${m.total}`}</Chip>
                  {m.series.map((x) => <Chip key={x.key} color={COLORS.textSecondary} dim={COLORS.border}>{x.label} {fmtShiftNum(x.key, x.before)} → {fmtShiftNum(x.key, x.after)} ({fmtRatio(x.ratio)})</Chip>)}
                </div>
                <div>{m.text}</div>
                {m.campaigns.length > 0 && <div style={{ color: COLORS.textMuted, marginTop: 4 }}>{m.campaigns.map(shortName).join(' · ')}</div>}
              </div>
            ))}
          </div>
        )}
      </section>

      {P.flags.length > 0 && (
        <section>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: COLORS.textPrimary, marginBottom: 10 }}>Detectors</div>
          <div style={{ display: 'grid', gap: 10 }}>
            {P.flags.map((f) => (
              <div key={f.id} style={{ ...panel, ...mono, borderLeft: `3px solid ${f.tier === 'now' ? COLORS.coral : COLORS.border}` }}>
                <div style={{ color: COLORS.textPrimary, marginBottom: 4 }}>{f.title}</div>
                <div>{f.plain}</div>
                {f.numbers.length > 0 && <ul style={{ margin: '6px 0 0 18px', padding: 0, color: COLORS.textMuted }}>{f.numbers.map((n, i) => <li key={i}>{n}</li>)}</ul>}
                <div style={{ marginTop: 6, color: COLORS.textPrimary }}>{f.doThis}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <div style={{ display: 'flex', gap: 14, alignItems: 'baseline', flexWrap: 'wrap', marginBottom: 10 }}>
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: COLORS.textPrimary }}>Shifts in single campaigns ({shifts.length})</span>
          <label style={{ ...mono, cursor: 'pointer' }}>
            <input type="checkbox" aria-label="Only shifts with no logged change" checked={onlyUnexplained} onChange={(e) => setOnlyUnexplained(e.target.checked)} /> only shifts with no logged change
          </label>
        </div>
        {shifts.length === 0 ? (
          <div style={{ ...panel, ...mono }}>{onlyUnexplained ? 'Every detected shift follows a change that is in the change history.' : 'No campaign shows a clear shift in clicks, click price or sales.'}</div>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {shifts.map((s) => {
              const cm = CONTROL_META[s.controlVerdict];
              const sg = segOf.get(s.campaign);
              return (
                <div key={s.campaign + s.day} style={{ ...panel, ...mono, borderLeft: `3px solid ${s.explainedBy ? COLORS.border : COLORS.amber}` }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
                    <span style={{ color: COLORS.textPrimary }}>{s.day}</span>
                    <span style={{ color: COLORS.textPrimary }}>{shortName(s.campaign)}</span>
                    {A.segEnabled && sg && sg !== 'NONE' && <Chip color={SEG_COLOR[sg]}>{sg}</Chip>}
                    <Chip color={s.direction === 'down' ? COLORS.coral : s.direction === 'up' ? COLORS.green : COLORS.textSecondary}>{s.name}</Chip>
                    {s.ongoing && <Chip color={COLORS.textSecondary} dim={COLORS.border}>still at the new level</Chip>}
                  </div>
                  <div style={{ marginBottom: 4 }}>
                    {s.series.map((x) => `${x.label}: ${fmtShiftNum(x.key, x.before)} → ${fmtShiftNum(x.key, x.after)} (${fmtRatio(x.ratio)}, ${x.z.toFixed(0)}× normal noise)`).join(' · ')}
                    {' · '}sales {fmtInt(s.valueBefore)} → {fmtInt(s.valueAfter)} per day (14-day windows)
                  </div>
                  <div style={{ color: s.explainedBy ? COLORS.textSecondary : COLORS.amber }}>{s.ledgerText}</div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                    <Chip color={cm.color}>{cm.label}</Chip>
                    <span>{s.controlText}</span>
                  </div>
                  {s.drivers && <div style={{ color: COLORS.textMuted, marginTop: 4 }}>Why: {s.drivers.why}</div>}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: COLORS.textPrimary, marginBottom: 10 }}>Response curve — what extra spend returned</div>
        <div style={{ ...mono, marginBottom: 10, maxWidth: 860 }}>
          Each dot is one stable period of the campaign (cost and sales per day). The line is a fitted power curve: sales = a × cost^b. If b is well below 1, the next CZK of spend returns less than the average CZK.
          Periods also differ in season and set-up, so treat it as indicative; a curve with a low R² is not usable.
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
          <select aria-label="Curve campaign" value={view?.campaign ?? ''} onChange={(e) => setSel(e.target.value)} style={selStyle}>
            {A.campaigns.map((v) => <option key={v.campaign} value={v.campaign}>{shortName(v.campaign)}{v.curve ? '' : ' — no curve'}</option>)}
          </select>
        </div>
        {!c && (
          <div style={{ ...panel, ...mono }}>
            Not enough variety to fit a curve: it needs at least 4 stable periods of 5+ days with a spend spread of at least ×1.3, and value-bearing conversions.
          </div>
        )}
        {c && view && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 20, alignItems: 'start' }}>
            <div style={panel}><ResponseChart view={view} /></div>
            <div style={{ ...panel, ...mono }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                {confChip(c.confidence)}
                <Chip color={COLORS.textSecondary} dim={COLORS.border}>{c.n} periods · R² {c.r2.toFixed(2)} · spend range ×{c.spread.toFixed(1)}</Chip>
              </div>
              <div style={{ color: COLORS.textPrimary, marginBottom: 6 }}>Elasticity b = {c.b.toFixed(2)}. {c.note}</div>
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <tbody>
                  <tr><td style={{ ...td, textAlign: 'left' }}>Current period</td><td style={td}>{fmtInt(c.currentCost)} cost · {fmtInt(c.currentValue)} sales per day</td></tr>
                  <tr><td style={{ ...td, textAlign: 'left' }}>Marginal ROAS now</td><td style={{ ...td, color: c.mroas >= c.breakEven ? COLORS.green : COLORS.coral }}>{c.mroas.toFixed(2)} (average {(c.currentValue / c.currentCost).toFixed(2)})</td></tr>
                  <tr><td style={{ ...td, textAlign: 'left' }}>Break-even ROAS</td><td style={td}>{c.breakEven.toFixed(2)} (PNO {Math.round(view.target * 1000) / 10}%)</td></tr>
                  <tr><td style={{ ...td, textAlign: 'left' }}>Spend where marginal = break-even</td><td style={td}>{c.optimalCost !== null ? fmtInt(c.optimalCost) + ' per day' : 'not reached in range'}</td></tr>
                </tbody>
              </table>
              <div style={{ marginTop: 8, color: COLORS.textMuted }}>
                {c.points.map((p) => `${p.label}: ${fmtInt(p.cost)} → ${fmtInt(p.value)}${p.current ? ' (latest)' : ''}`).join(' · ')}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

// ----------------------------------------------------------------------------
// Change ledger
// ----------------------------------------------------------------------------

function LedgerView({ A }: { A: Analysis }) {
  const [camp, setCamp] = useState<string>('all');
  const [showMinor, setShowMinor] = useState(true);
  const names = useMemo(() => Array.from(new Set(A.dayChanges.map((d) => d.campaign))).sort(), [A.dayChanges]);
  const rows = useMemo(
    () => A.dayChanges.filter((d) => (camp === 'all' || d.campaign === camp) && (showMinor || d.material)).slice().sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.campaign < b.campaign ? -1 : 1)),
    [A.dayChanges, camp, showMinor]
  );
  return (
    <div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
        <select
          value={camp}
          onChange={(e) => setCamp(e.target.value)}
          style={{ fontFamily: FONT_MONO, fontSize: 12, padding: '8px 10px', backgroundColor: COLORS.bgPanel, color: COLORS.textPrimary, border: `1px solid ${COLORS.border}`, borderRadius: 3 }}
        >
          <option value="all">All campaigns</option>
          {names.map((n) => <option key={n} value={n}>{shortName(n)}</option>)}
        </select>
        <label style={{ fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary, display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={showMinor} onChange={(e) => setShowMinor(e.target.checked)} />
          include minor changes (below the materiality thresholds)
        </label>
        <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textMuted }}>{rows.length} campaign-day(s)</span>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: 'left' }}>Date</th>
              <th style={{ ...th, textAlign: 'left' }}>Campaign</th>
              <th style={{ ...th, textAlign: 'left' }}>Changes</th>
              <th style={{ ...th, textAlign: 'left' }}>User</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d, i) => (
              <tr key={i} style={{ opacity: d.material ? 1 : 0.6, verticalAlign: 'top' }}>
                <td style={{ ...td, textAlign: 'left' }}>{d.day}</td>
                <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal', color: COLORS.textPrimary }}>{shortName(d.campaign)}</td>
                <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal' }}>
                  {d.summaries.map((s, j) => <div key={j}>{s}</div>)}
                  {d.minor.map((s, j) => <div key={'m' + j} style={{ color: COLORS.textMuted }}>minor: {s}</div>)}
                </td>
                <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal' }}>{d.users.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// Page
// ----------------------------------------------------------------------------

type TabKey = 'plan' | 'followup' | 'score' | 'regimes' | 'drivers' | 'patterns' | 'ledger';

function suggestedRange(): string {
  const to = new Date();
  to.setDate(to.getDate() - 1);
  const from = new Date(to);
  from.setDate(from.getDate() - 89);
  const f = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return `${f(from)} – ${f(to)} (90 days, ending yesterday)`;
}

const HELP_LINKS: { label: string; href: string }[] = [
  { label: 'Report Editor', href: 'https://support.google.com/google-ads/answer/7489070' },
  { label: 'Change history', href: 'https://support.google.com/google-ads/answer/19888' },
  { label: 'Download, save & schedule reports', href: 'https://support.google.com/google-ads/answer/2404176' }
];

function toInfo<T>(name: string, p: Parsed<T>, campaigns?: number): LoadedInfo {
  return { name, rows: p.rows.length, minDay: p.minDay, maxDay: p.maxDay, skipped: p.skipped, notes: p.notes, campaigns };
}

export default function HistoryAuditorPage() {
  const [perf, setPerf] = useState<Parsed<PerfRow> | null>(null);
  const [actions, setActions] = useState<Parsed<ConvActionRow> | null>(null);
  const [camps, setCamps] = useState<Parsed<CampaignInfo> | null>(null);
  const [ledger, setLedger] = useState<Parsed<LedgerEntry> | null>(null);
  const [names, setNames] = useState<Partial<Record<FileKind, string>>>({});
  const [rejected, setRejected] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [open, setOpen] = useState<Partial<Record<FileKind, boolean>>>({});
  const [tab, setTab] = useState<TabKey>('plan');
  const [targetPct, setTargetPct] = useState('30');
  const [lag, setLag] = useState('3');
  const [windowDays, setWindowDays] = useState('28');
  const [seg, setSegState] = useState<SegmentConfig>(() => defaultSegmentConfig());
  const inputRef = useRef<HTMLInputElement>(null);
  const [range, setRange] = useState('the last 90 days, ending yesterday');
  useEffect(() => {
    setRange(suggestedRange());
    try {
      const raw = window.localStorage.getItem(SEG_STORAGE_KEY);
      if (raw) setSegState(normalizeSegmentConfig(JSON.parse(raw)));
    } catch {
      /* storage unavailable — defaults */
    }
  }, []);
  const setSeg = useCallback((c: SegmentConfig) => {
    setSegState(c);
    try {
      window.localStorage.setItem(SEG_STORAGE_KEY, JSON.stringify(c));
    } catch {
      /* ignore */
    }
  }, []);

  const ingest = useCallback(async (files: File[]) => {
    const rej: string[] = [];
    for (const f of files) {
      try {
        const text = decodeBuffer(await f.arrayBuffer());
        const t = sniffTable(text);
        if (!t) {
          rej.push(`${f.name}: not recognised. Expected one of the four Google Ads exports listed below (check that the header row is present and the interface language is English).`);
          continue;
        }
        if (t.kind === 'perf') setPerf(parsePerf(t));
        else if (t.kind === 'convAction') setActions(parseConvActions(t));
        else if (t.kind === 'campaigns') setCamps(parseCampaigns(t));
        else setLedger(parseLedger(t));
        setNames((prev) => ({ ...prev, [t.kind]: f.name }));
      } catch (e) {
        rej.push(`${f.name}: could not be read (${e instanceof Error ? e.message : 'unknown error'}).`);
      }
    }
    setRejected(rej);
  }, []);

  const reset = useCallback(() => {
    setPerf(null); setActions(null); setCamps(null); setLedger(null); setNames({}); setRejected([]);
  }, []);

  const params = useMemo<Params>(() => {
    const tp = Number(targetPct);
    const lg = Number(lag);
    const wd = Number(windowDays);
    return {
      target: Number.isFinite(tp) && tp >= 5 && tp <= 100 ? tp / 100 : DEFAULT_TARGET_PNO,
      lag: Number.isFinite(lg) && lg >= 0 && lg <= 10 ? Math.round(lg) : DEFAULT_LAG_DAYS,
      windowDays: Number.isFinite(wd) && wd >= 7 && wd <= 90 ? Math.round(wd) : DEFAULT_WINDOW_DAYS,
      seg: seg.enabled ? seg : null
    };
  }, [targetPct, lag, windowDays, seg]);

  const segItems = useMemo(() => {
    const m = new Map<string, string | null>();
    (perf?.rows ?? []).forEach((r) => { if (!m.has(r.campaign) || m.get(r.campaign) === null) m.set(r.campaign, r.type ?? null); });
    (camps?.rows ?? []).forEach((c) => { if (m.has(c.campaign) && m.get(c.campaign) === null) m.set(c.campaign, c.type ?? null); });
    return Array.from(m.entries()).map(([campaign, type]) => ({ campaign, type })).sort((a, b) => (a.campaign < b.campaign ? -1 : 1));
  }, [perf, camps]);
  const segAssigns = useMemo(() => assignSegments(segItems, seg), [segItems, seg]);

  const result = useMemo<{ A: Analysis | null; error: string | null }>(() => {
    if (!perf || perf.rows.length === 0 || !ledger || ledger.rows.length === 0) return { A: null, error: null };
    try {
      const A = analyze(
        {
          perf: perf.rows,
          actions: actions && actions.rows.length ? actions.rows : null,
          campaigns: camps && camps.rows.length ? camps.rows : null,
          ledger: ledger.rows
        },
        params
      );
      return { A, error: null };
    } catch (e) {
      return { A: null, error: e instanceof Error ? e.message : 'Analysis failed' };
    }
  }, [perf, actions, camps, ledger, params]);

  // ---- journal (saved plans, decisions, follow-up) -------------------------------------------------------------
  const [journals, setJournals] = useState<Journal[]>([]);
  const [jPick, setJPick] = useState<number | null>(null);
  const [storageOk, setStorageOk] = useState(true);
  const [jNotice, setJNotice] = useState<string | null>(null);
  const jLoaded = useRef(false);
  useEffect(() => {
    setJournals(loadJournals());
    jLoaded.current = true;
  }, []);
  const commitJournals = useCallback((list: Journal[]) => {
    setJournals(list);
    setStorageOk(storeJournals(list));
  }, []);

  const A = result.A;
  const target = params.target;
  const jIdx = useMemo(() => {
    if (jPick !== null && jPick < journals.length) return jPick;
    return A ? matchJournal(journals, A) : -1;
  }, [jPick, journals, A]);
  const J = jIdx >= 0 ? journals[jIdx] : null;
  const fu = useMemo(() => (A && J ? followUp(A, J) : null), [A, J]);
  const notes = useMemo(() => (A ? followNotes(A, fu) : new Map<string, string>()), [A, fu]);
  const savedNow = !!(A && J && J.snapshots.some((s) => s.id === A.maxDay));

  const withJournal = useCallback((fn: (j: Journal) => Journal) => {
    if (!A) return;
    let list = journals.slice();
    let i = jIdx;
    if (i < 0) {
      list = list.concat([emptyJournal(`Journal · ${A.campaigns.length} campaigns · ${localDay()}`, A)]);
      i = list.length - 1;
    }
    list[i] = fn(list[i]);
    commitJournals(list);
    setJPick(i);
  }, [A, journals, jIdx, commitJournals]);

  const saveCurrent = useCallback(() => {
    if (!A) return;
    withJournal((j) => saveSnapshotInto(j, A, localDay(), followUp(A, j)));
    setJNotice(null);
  }, [A, withJournal]);

  const decide = useCallback((f: Finding, d: { status: DecisionStatus; note?: string } | null) => {
    if (!A) return;
    withJournal((j0) => {
      const j = j0.snapshots.some((s) => s.id === A.maxDay) ? j0 : saveSnapshotInto(j0, A, localDay(), followUp(A, j0));
      return setDecision(j, A.maxDay, itemKey(f), d ? { status: d.status, date: localDay(), note: d.note } : null);
    });
  }, [A, withJournal]);

  const decideBase = useCallback((snapId: string, key: string, d: { status: DecisionStatus; note?: string } | null) => {
    if (!J || !A) return;
    withJournal((j) => setDecision(j, snapId, key, d ? { status: d.status, date: localDay(), note: d.note } : null));
  }, [J, A, withJournal]);

  const renameJournal = useCallback((label: string) => {
    if (jIdx < 0) return;
    const list = journals.slice();
    list[jIdx] = { ...list[jIdx], label };
    commitJournals(list);
  }, [journals, jIdx, commitJournals]);

  const forgetJournal = useCallback(() => {
    if (jIdx < 0) return;
    commitJournals(journals.filter((_, i) => i !== jIdx));
    setJPick(null);
    setJNotice('Journal removed from this browser. A downloaded copy is not affected.');
  }, [journals, jIdx, commitJournals]);

  const importJournal = useCallback(async (file: File) => {
    try {
      const raw: unknown = JSON.parse(await file.text());
      const j = normalizeJournal(raw);
      if (typeof j === 'string') {
        setJNotice(`${file.name}: ${j}`);
        return;
      }
      let list = journals.slice();
      const same = list.findIndex((x) => x.label === j.label || jaccard(x.campaignNames, j.campaignNames) >= JOURNAL_MATCH_MIN);
      let at: number;
      if (same >= 0) {
        list[same] = mergeJournals(list[same], j);
        at = same;
        setJNotice(`Merged ${file.name} into "${list[same].label}" (${j.snapshots.length} plan(s), ${j.lessons.length} lesson(s)).`);
      } else {
        list = list.concat([j]);
        at = list.length - 1;
        setJNotice(`Imported "${j.label}" (${j.snapshots.length} plan(s), ${j.lessons.length} lesson(s)).`);
      }
      commitJournals(list);
      setJPick(at);
    } catch (e) {
      setJNotice(`${file.name}: could not be read (${e instanceof Error ? e.message : 'unknown error'}).`);
    }
  }, [journals, commitJournals]);

  const jctx: JournalCtx = {
    notes,
    decisionFor: (f) => (J && A ? J.decisions[decisionKey(A.maxDay, itemKey(f))] ?? null : null),
    decide,
    fu,
    hasJournal: !!J,
    openFollow: () => setTab('followup')
  };

  const infoFor = (k: FileKind): LoadedInfo | null => {
    const nm = names[k] ?? k;
    if (k === 'perf') return perf ? toInfo(nm, perf, new Set(perf.rows.map((r) => r.campaign)).size) : null;
    if (k === 'convAction') return actions ? toInfo(nm, actions) : null;
    if (k === 'campaigns') return camps ? toInfo(nm, camps) : null;
    return ledger ? toInfo(nm, ledger) : null;
  };

  const requiredMissing = (['ledger', 'perf', 'campaigns'] as FileKind[]).filter((k) => {
    const i = infoFor(k);
    return i === null || i.rows === 0;
  });
  const anyLoaded = perf || actions || camps || ledger;
  const tabs: { key: TabKey; label: string }[] = [
    { key: 'plan', label: 'Action plan' },
    { key: 'followup', label: 'Follow-up' },
    { key: 'score', label: 'Scorecard' },
    { key: 'regimes', label: 'Periods & change impact' },
    { key: 'drivers', label: 'Drivers (why)' },
    { key: 'patterns', label: 'Patterns & curves' },
    { key: 'ledger', label: 'Change ledger' }
  ];

  const isOpen = (k: FileKind): boolean => open[k] ?? !A;
  const exportsBlock = (
    <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 14, marginBottom: 32, alignItems: 'start' }}>
          {EXPORT_SPECS.map((s) => (
            <FileCard
              key={s.kind}
              spec={s}
              info={infoFor(s.kind)}
              open={isOpen(s.kind)}
              onToggle={() => setOpen((prev) => ({ ...prev, [s.kind]: !isOpen(s.kind) }))}
              range={range}
            />
          ))}
        </div>

        <div style={{ ...panel, marginBottom: 32, fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary, lineHeight: 1.7 }}>
          <div style={{ ...labelStyle, marginBottom: 6 }}>Applies to every export</div>
          <ul style={{ margin: '0 0 0 18px', padding: 0 }}>
            <li>Google Ads interface language: English (the change history is parsed from English wording).</li>
            <li>Files 1, 2 and 4 cover the same date range — today that is <span style={{ color: COLORS.amber }}>{range}</span>. A longer range gives more periods to compare.</li>
            <li>No campaign, status or type filters. A filtered export silently drops campaigns.</li>
            <li>Always download CSV (in tables it is called "Excel CSV"). XLSX, PDF and Google Sheets are not read.</li>
            <li>Order of work: export the 4 files (about 5 minutes) → drop them all at once → read the Action plan. File names do not matter, the tool recognises files by their header row.</li>
            <li>Currency and number formats are detected automatically; figures stay in the account's own currency.</li>
          </ul>
        </div>
    </>
  );

  return (
    <div style={{ minHeight: '100vh', backgroundColor: COLORS.bg, color: COLORS.textPrimary, padding: '48px 32px' }}>
      <div style={{ maxWidth: 1280, margin: '0 auto' }}>
        <header style={{ marginBottom: 32 }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: COLORS.amber, letterSpacing: '0.08em', marginBottom: 6 }}>
            E-COMBAR · HISTORY AUDITOR
          </div>
          <h1 style={{ fontFamily: FONT_DISPLAY, fontSize: 38, fontWeight: 500, margin: 0, color: COLORS.textPrimary }}>
            What changed, what it did, what to do next
          </h1>
          <p style={{ fontFamily: FONT_MONO, fontSize: 14, color: COLORS.textSecondary, marginTop: 10, maxWidth: 760, lineHeight: 1.6 }}>
            Joins the Google Ads change history with daily performance and turns it into a prioritised action plan: roll back,
            pause, scale, hands off until a date, reuse, don't repeat. Everything runs in the browser — files are not uploaded anywhere.
          </p>
        </header>

        <div style={{ ...panel, marginBottom: 20, display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-end', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary }}>
          <label>
            <div style={{ ...labelStyle, marginBottom: 4 }}>{seg.enabled ? 'Global target PNO (%)' : 'Target PNO (%)'}</div>
            <input value={targetPct} onChange={(e) => setTargetPct(e.target.value)} inputMode="decimal" style={inputStyle} />
          </label>
          <label>
            <div style={{ ...labelStyle, marginBottom: 4 }}>Ignore newest days</div>
            <input value={lag} onChange={(e) => setLag(e.target.value)} inputMode="numeric" style={inputStyle} />
          </label>
          <label>
            <div style={{ ...labelStyle, marginBottom: 4 }}>Scorecard window (days)</div>
            <input value={windowDays} onChange={(e) => setWindowDays(e.target.value)} inputMode="numeric" style={inputStyle} />
          </label>
          <div style={{ lineHeight: 1.6 }}>
            PNO {Math.round(params.target * 1000) / 10}% ⇔ ROAS {(1 / params.target).toFixed(2)} ⇔ target ROAS {Math.round(100 / params.target)}%.
            <br />
            PNO = cost ÷ conversion value. Both PNO and ROAS are shown everywhere.
          </div>
        </div>

        <JournalBar
          journals={journals}
          idx={jIdx}
          A={A}
          overlap={A && J ? jaccard(J.campaignNames, A.campaigns.map((c) => c.campaign)) : null}
          storageOk={storageOk}
          saved={savedNow}
          notice={jNotice}
          onPick={(i) => setJPick(i)}
          onSave={saveCurrent}
          onRename={renameJournal}
          onImport={(f) => void importJournal(f)}
          onForget={forgetJournal}
        />

        <SegmentPanel cfg={seg} setCfg={setSeg} items={segItems} assigns={segAssigns} globalTarget={params.target} />

        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); void ingest(Array.from(e.dataTransfer.files)); }}
          onClick={() => inputRef.current?.click()}
          style={{
            border: `1px dashed ${dragging ? COLORS.amber : COLORS.borderLight}`,
            borderRadius: 4,
            padding: anyLoaded ? '20px 24px' : '44px 32px',
            textAlign: 'center',
            cursor: 'pointer',
            backgroundColor: dragging ? COLORS.bgPanelRaised : COLORS.bgPanel,
            marginBottom: 16
          }}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".csv,.tsv,.txt,text/csv"
            style={{ display: 'none' }}
            onChange={(e) => {
              const fl = e.target.files ? Array.from(e.target.files) : [];
              if (fl.length) void ingest(fl);
              e.target.value = '';
            }}
          />
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: anyLoaded ? 18 : 22, color: COLORS.textPrimary, marginBottom: 6 }}>
            Drop all Google Ads exports here
          </div>
          <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.7 }}>
            Three steps: export the files as described below, drop them all here at once, read the Action plan.
            <br />
            Each file is recognised by its columns. Files 1–3 are required, file 4 is required for the Drivers tab. Or click to browse.
          </div>
        </div>

        {anyLoaded && (
          <div style={{ marginBottom: 16 }}>
            <button type="button" style={secondaryButton} onClick={reset}>Clear all files</button>
          </div>
        )}

        {rejected.map((r, i) => (
          <div key={i} style={{ ...panel, borderColor: COLORS.coralDim, color: COLORS.coral, fontFamily: FONT_MONO, fontSize: 12, marginBottom: 10 }}>{r}</div>
        ))}

        {result.error && (
          <div style={{ ...panel, borderColor: COLORS.coralDim, color: COLORS.coral, fontFamily: FONT_MONO, fontSize: 12, marginBottom: 16 }}>
            Analysis failed: {result.error}
          </div>
        )}

        {anyLoaded && requiredMissing.length > 0 && (
          <div style={{ ...panel, borderColor: COLORS.amberDim, color: COLORS.amber, fontFamily: FONT_MONO, fontSize: 12, marginBottom: 16 }}>
            Still missing: {requiredMissing.map((k) => KIND_LABEL[k]).join(' · ')}.
          </div>
        )}

        {anyLoaded && requiredMissing.length === 0 && !actions && (
          <div style={{ ...panel, borderColor: COLORS.amberDim, color: COLORS.amber, fontFamily: FONT_MONO, fontSize: 12, marginBottom: 16 }}>
            File 4 ({KIND_LABEL.convAction}) is missing — the Action plan works, but the Drivers tab would split on all conversions incl. micro-conversions. Add it for a reliable split.
          </div>
        )}

        {!A && exportsBlock}

        {A && (
          <>
            {A.warnings.length > 0 && (
              <div style={{ ...panel, borderColor: COLORS.amberDim, marginBottom: 20, fontFamily: FONT_MONO, fontSize: 12, color: COLORS.amber, lineHeight: 1.7 }}>
                <div style={{ ...labelStyle, color: COLORS.amber, marginBottom: 4 }}>Data checks</div>
                {A.warnings.map((w, i) => <div key={i}>· {w}</div>)}
              </div>
            )}

            <div style={{ display: 'flex', gap: 0, borderBottom: `1px solid ${COLORS.border}`, marginBottom: 24, flexWrap: 'wrap' }}>
              {tabs.map((tb) => (
                <button
                  key={tb.key}
                  type="button"
                  onClick={() => setTab(tb.key)}
                  style={{
                    fontFamily: FONT_MONO, fontSize: 13, padding: '10px 18px', background: 'none', border: 'none',
                    borderBottom: `2px solid ${tab === tb.key ? COLORS.amber : 'transparent'}`,
                    color: tab === tb.key ? COLORS.amber : COLORS.textSecondary, cursor: 'pointer'
                  }}
                >
                  {tb.label}
                </button>
              ))}
              <div style={{ marginLeft: 'auto', alignSelf: 'center', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textMuted }}>
                data {A.minDay} → {A.maxDay}
              </div>
            </div>

            {tab === 'plan' && <ActionPlan A={A} target={target} ctx={jctx} />}
            {tab === 'followup' && <FollowUpView A={A} J={J} fu={fu} saved={savedNow} onSave={saveCurrent} onDecideBase={decideBase} />}
            {tab === 'score' && <Scorecard A={A} target={target} />}
            {tab === 'regimes' && <RegimesView A={A} />}
            {tab === 'drivers' && <DriversView A={A} />}
            {tab === 'patterns' && <PatternsView A={A} />}
            {tab === 'ledger' && <LedgerView A={A} />}

            <div style={{ marginTop: 32, fontFamily: FONT_MONO, fontSize: 11, color: COLORS.textMuted, lineHeight: 1.7, maxWidth: 820 }}>
              How to read it: a "period" is a stretch of days between two change clusters; the days of the change and the newest {A.params.lag} days
              are left out. PNO ranges are 80% bootstrap intervals over days. The effect of a change is the marginal ROAS (extra sales ÷ extra spend)
              against the break-even {(1 / target).toFixed(2)}. Short periods (&lt; 5 days) cap the confidence at low or medium. This is observational evidence —
              seasonality, promotions and stock are not in the data.
            </div>

            <div style={{ marginTop: 40, marginBottom: 14, fontFamily: FONT_DISPLAY, fontSize: 24, color: COLORS.textPrimary }}>
              Loaded files &amp; export instructions
            </div>
            {exportsBlock}
          </>
        )}

        <div style={{ marginTop: 24, fontFamily: FONT_MONO, fontSize: 11, color: COLORS.textMuted, lineHeight: 1.7 }}>
          Google Ads Help:{' '}
          {HELP_LINKS.map((l, i) => (
            <span key={l.href}>
              {i > 0 ? ' · ' : ''}
              <a href={l.href} target="_blank" rel="noreferrer" style={{ color: COLORS.textSecondary }}>{l.label}</a>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

const inputStyle: CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 13,
  width: 90,
  padding: '8px 10px',
  backgroundColor: COLORS.bgPanelRaised,
  color: COLORS.textPrimary,
  border: `1px solid ${COLORS.border}`,
  borderRadius: 3
};

// ============================================================================
// UI · journal (saved plans), decisions, follow-up
// ============================================================================

const JOURNALS_KEY = 'ecombar.history-auditor.journals.v1';

function localDay(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function loadJournals(): Journal[] {
  try {
    const raw = window.localStorage.getItem(JOURNALS_KEY);
    if (!raw) return [];
    const arr: unknown = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const out: Journal[] = [];
    for (const x of arr) {
      const j = normalizeJournal(x);
      if (typeof j !== 'string') out.push(j);
    }
    return out;
  } catch {
    return [];
  }
}

function storeJournals(list: Journal[]): boolean {
  try {
    window.localStorage.setItem(JOURNALS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

function journalFileName(j: Journal): string {
  const slug = j.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'journal';
  return `history-auditor-journal-${slug}.json`;
}

interface JournalCtx {
  notes: Map<string, string>;
  decisionFor: (f: Finding) => Decision | null;
  decide: (f: Finding, d: { status: DecisionStatus; note?: string } | null) => void;
  fu: FollowUp | null;
  hasJournal: boolean;
  openFollow: () => void;
}

const FU_LABEL: Record<FuStatus, string> = {
  helped: 'Helped', hurt: 'Hurt', noeffect: 'No clear effect', early: 'Too early to judge', doneUnverified: 'Done — not verified',
  respected: 'Hands-off kept', broken: 'Hands-off broken', notdone: 'Not done', resolved: 'Resolved on its own', skipped: 'Skipped', missing: 'Not comparable'
};

function fuColor(s: FuStatus): string {
  switch (s) {
    case 'helped': case 'respected': case 'resolved': return COLORS.green;
    case 'hurt': case 'broken': case 'notdone': return COLORS.coral;
    case 'early': case 'doneUnverified': return COLORS.amber;
    default: return COLORS.textSecondary;
  }
}

function DecisionBar({ decision, onSet }: { decision: Decision | null; onSet: (d: { status: DecisionStatus; note?: string } | null) => void }) {
  const [note, setNote] = useState(decision?.note ?? '');
  useEffect(() => setNote(decision?.note ?? ''), [decision?.note, decision?.status]);
  const opts: { k: DecisionStatus; label: string }[] = [
    { k: 'done', label: 'I did it' },
    { k: 'skip', label: 'Skip' },
    { k: 'later', label: 'Later' }
  ];
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 10, fontSize: 12 }}>
      <span style={labelStyle}>Your call</span>
      {opts.map((o) => {
        const on = decision?.status === o.k;
        return (
          <button
            key={o.k}
            type="button"
            aria-label={`Decision ${o.k}`}
            aria-pressed={on}
            onClick={() => onSet(on ? null : { status: o.k, note: note || undefined })}
            style={{ ...secondaryButton, padding: '4px 10px', color: on ? COLORS.amber : COLORS.textSecondary, borderColor: on ? COLORS.amberDim : COLORS.border }}
          >
            {o.label}
          </button>
        );
      })}
      {decision && (
        <>
          <input
            value={note}
            placeholder="note (optional)"
            aria-label="Decision note"
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => { if ((decision.note ?? '') !== note) onSet({ status: decision.status, note: note || undefined }); }}
            style={{ ...inputStyle, width: 220, padding: '4px 8px', fontSize: 12 }}
          />
          <span style={{ color: COLORS.textMuted }}>marked {decision.date}</span>
        </>
      )}
    </div>
  );
}

function JournalBar({ journals, idx, A, overlap, storageOk, saved, notice, onPick, onSave, onRename, onImport, onForget }: {
  journals: Journal[];
  idx: number;
  A: Analysis | null;
  overlap: number | null;
  storageOk: boolean;
  saved: boolean;
  notice: string | null;
  onPick: (i: number) => void;
  onSave: () => void;
  onRename: (s: string) => void;
  onImport: (f: File) => void;
  onForget: () => void;
}) {
  const J = idx >= 0 ? journals[idx] : null;
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmForget, setConfirmForget] = useState(false);
  const last = J && J.snapshots.length ? J.snapshots[J.snapshots.length - 1] : null;
  return (
    <div style={{ ...panel, marginBottom: 16, fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textSecondary, lineHeight: 1.7 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={labelStyle}>Journal</span>
        {journals.length > 1 && (
          <select aria-label="Choose journal" value={idx} onChange={(e) => onPick(Number(e.target.value))} style={{ ...inputStyle, width: 'auto' }}>
            {A && <option value={-1}>— none —</option>}
            {journals.map((j, i) => <option key={i} value={i}>{j.label}</option>)}
          </select>
        )}
        {J ? (
          <input aria-label="Journal name" value={J.label} onChange={(e) => onRename(e.target.value)} style={{ ...inputStyle, width: 240 }} />
        ) : (
          <span>{journals.length ? 'No journal matches the loaded campaigns.' : 'No journal yet.'}</span>
        )}
        {J && <span>{J.snapshots.length} saved plan(s){last ? `, latest on data to ${last.dataEnd}` : ''} · {J.lessons.length} lesson(s)</span>}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {A && <button type="button" style={{ ...secondaryButton, color: COLORS.amber, borderColor: COLORS.amberDim }} onClick={onSave}>{saved ? 'Replace saved plan (same data)' : 'Save this plan to the journal'}</button>}
          {J && <button type="button" style={secondaryButton} onClick={() => downloadText(journalFileName(J), JSON.stringify(J, null, 1), 'application/json')}>Download journal (JSON)</button>}
          <button type="button" style={secondaryButton} onClick={() => fileRef.current?.click()}>Import journal</button>
          {J && (confirmForget
            ? <button type="button" style={{ ...secondaryButton, color: COLORS.coral, borderColor: COLORS.coralDim }} onClick={() => { setConfirmForget(false); onForget(); }}>Really forget this journal?</button>
            : <button type="button" style={secondaryButton} onClick={() => setConfirmForget(true)}>Forget journal</button>)}
        </span>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          aria-label="Import journal file"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files && e.target.files[0];
            if (f) onImport(f);
            e.target.value = '';
          }}
        />
      </div>
      <div style={{ marginTop: 6, color: COLORS.textMuted }}>
        The journal remembers saved plans, what you did with them and the lessons learned, so the next export can be compared with them. It is kept in this browser
        {storageOk ? '' : ' (browser storage is unavailable here — download the file after every session)'} and in the file you download; nothing is sent anywhere.
      </div>
      {overlap !== null && overlap < JOURNAL_MATCH_MIN && J && (
        <div style={{ marginTop: 6, color: COLORS.amber }}>Only {Math.round(overlap * 100)}% of the campaign names match this journal — check that it belongs to the same account.</div>
      )}
      {notice && <div style={{ marginTop: 6, color: COLORS.amber }}>{notice}</div>}
    </div>
  );
}

function FollowItemCard({ r, snapId, onDecide }: { r: FollowItem; snapId: string; onDecide: (snapId: string, key: string, d: { status: DecisionStatus; note?: string } | null) => void }) {
  const col = fuColor(r.status);
  const cn = r.item.campaign ? shortName(r.item.campaign) : 'Account';
  const what = r.item.title.replace(/^[^:]+: /, '');
  return (
    <div style={{ ...panel, borderLeft: `3px solid ${col}`, fontFamily: FONT_MONO, fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.65 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap', marginBottom: 6 }}>
        <Chip color={col}>{FU_LABEL[r.status]}</Chip>
        <span style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: COLORS.textPrimary }}>{cn}</span>
        <span style={{ color: COLORS.textMuted, fontSize: 12 }}>plan said ({TIER_META[r.item.tier].label.toLowerCase()}): {what}</span>
      </div>
      <div style={{ color: COLORS.textPrimary, marginBottom: 6 }}>{r.headline}</div>
      {r.detail.length > 0 && (
        <ul style={{ margin: '0 0 6px 18px', padding: 0, color: COLORS.textMuted, fontSize: 12 }}>
          {r.detail.map((d, i) => <li key={i}>{d}</li>)}
        </ul>
      )}
      {r.executed.length > 0 && (
        <div style={{ fontSize: 12, color: COLORS.textMuted }}>
          Logged: {r.executed.map((e) => `${e.start} ${e.text}`).join(' | ')}
        </div>
      )}
      <div style={{ fontSize: 12, color: COLORS.textMuted, marginTop: 4 }}>Plan advice was: {r.item.doThis}</div>
      <DecisionBar decision={r.decision} onSet={(d) => onDecide(snapId, r.key, d)} />
    </div>
  );
}

function FollowUpView({ A, J, fu, saved, onSave, onDecideBase }: {
  A: Analysis;
  J: Journal | null;
  fu: FollowUp | null;
  saved: boolean;
  onSave: () => void;
  onDecideBase: (snapId: string, key: string, d: { status: DecisionStatus; note?: string } | null) => void;
}) {
  const box: CSSProperties = { ...panel, marginBottom: 20, fontFamily: FONT_MONO, fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.7 };
  if (!J || J.snapshots.length === 0 || !fu) {
    const only = J && J.snapshots.length > 0;
    return (
      <div>
        <div style={box}>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: COLORS.textPrimary, marginBottom: 8 }}>
            {only ? `Plan saved (data to ${J!.snapshots[J!.snapshots.length - 1].dataEnd}) — nothing to compare yet` : 'Follow-up works from a saved plan'}
          </div>
          <ol style={{ margin: '0 0 0 18px', padding: 0 }}>
            <li>Save this plan to the journal (button above). Mark what you did with each item in the Action plan: "I did it" / "Skip" / "Later".</li>
            <li>Make the changes in Google Ads. Download the journal file if you want a copy outside this browser.</li>
            <li>A week or two later: export the same four files again, drop them here (the journal is picked up automatically or imported from the file) and open this tab.</li>
          </ol>
          <div style={{ marginTop: 8 }}>
            The tool then checks, per item, whether the change was made (from the change history), what it did, what not doing it cost, and carries the lessons forward.
            Results that are not yet readable are labelled "too early" rather than judged.
          </div>
          {!saved && <div style={{ marginTop: 10 }}><button type="button" style={{ ...secondaryButton, color: COLORS.amber, borderColor: COLORS.amberDim }} onClick={onSave}>Save this plan to the journal</button></div>}
        </div>
        {J && J.lessons.length > 0 && <LessonsList J={J} A={A} />}
      </div>
    );
  }
  const S = fu.base;
  const order: FuStatus[] = STATUS_ORDER;
  const chips = order.filter((s) => fu.counts[s] > 0);
  const aNow = fu.account;
  return (
    <div>
      <div style={box}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: COLORS.textPrimary, marginBottom: 6 }}>Follow-up on the plan of {S.dataEnd}</div>
        <div>
          Plan saved {S.createdAt} on data up to {S.dataEnd}. The new data runs to {A.maxDay}: {fu.newDays} new day(s), {fu.matureNew} of them mature (conversions final enough to read).
        </div>
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'baseline', marginTop: 10 }}>
          <div>
            <div style={labelStyle}>Account PNO / ROAS then</div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22 }}>{fmtPno(aNow.pnoThen, 1)} / {fmtRoas(aNow.roasThen)}</div>
          </div>
          <div>
            <div style={labelStyle}>now (last {A.params.windowDays} mature days)</div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: aNow.pnoThen !== null && aNow.pnoNow > aNow.pnoThen * 1.05 ? COLORS.coral : aNow.pnoThen !== null && aNow.pnoNow < aNow.pnoThen * 0.95 ? COLORS.green : COLORS.textPrimary }}>{fmtPno(aNow.pnoNow, 1)} / {fmtRoas(aNow.roasNow)}</div>
          </div>
          {fu.waitCostTotal > 0 && (
            <div>
              <div style={labelStyle}>Spent above target on items not acted on</div>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: COLORS.coral }}>{fmtInt(fu.waitCostTotal)} CZK</div>
            </div>
          )}
        </div>
        <div style={{ fontSize: 12, color: COLORS.textMuted, marginTop: 6 }}>
          The window moves with the data, so the two account figures cover different days — this is context, not the effect of your changes.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {chips.map((s) => <Chip key={s} color={fuColor(s)}>{FU_LABEL[s]} · {fu.counts[s]}</Chip>)}
        </div>
      </div>

      {fu.tooEarly && (
        <div style={{ ...box, borderColor: COLORS.amberDim, color: COLORS.amber }}>
          Fewer than 3 mature days since the plan. Treat every result below as provisional; come back when the conversions have settled.
        </div>
      )}
      {fu.caveats.filter((c) => !c.startsWith('Only')).map((c, i) => (
        <div key={i} style={{ ...box, borderColor: COLORS.amberDim, color: COLORS.amber }}>{c}</div>
      ))}

      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: COLORS.textPrimary, marginBottom: 10 }}>Item by item</div>
      <div style={{ display: 'grid', gap: 12, marginBottom: 28 }}>
        {fu.items.length === 0 && <div style={box}>The saved plan had no actionable items.</div>}
        {fu.items.map((r) => <FollowItemCard key={r.key} r={r} snapId={S.id} onDecide={onDecideBase} />)}
      </div>

      {fu.unplanned.length > 0 && (
        <div style={box}>
          <div style={{ ...labelStyle, marginBottom: 6 }}>Changes since the plan that were not part of it</div>
          {fu.unplanned.slice(0, 30).map((u, i) => <div key={i}>· {u.start} · {shortName(u.campaign)} · {u.text}</div>)}
          <div style={{ marginTop: 6, fontSize: 12, color: COLORS.textMuted }}>They overlap with the results above — the more changes on one campaign, the less any single one can be credited.</div>
        </div>
      )}

      {fu.informational.length > 0 && (
        <div style={box}>
          <div style={{ ...labelStyle, marginBottom: 6 }}>Notes and lessons from that plan (no action to follow up)</div>
          {fu.informational.slice(0, 40).map((it, i) => <div key={i}>· {TIER_META[it.tier].label} · {it.title}</div>)}
        </div>
      )}

      {J && <LessonsList J={J} A={A} />}

      <div style={box}>
        <div style={{ ...labelStyle, marginBottom: 6 }}>Saved plans in this journal</div>
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12 }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: 'left' }}>Data to</th>
              <th style={{ ...th, textAlign: 'left' }}>Saved</th>
              <th style={th}>Items</th>
              <th style={th}>PNO</th>
              <th style={th}>ROAS</th>
              <th style={th}>Decisions</th>
            </tr>
          </thead>
          <tbody>
            {J ? J.snapshots.slice().reverse().map((s) => (
              <tr key={s.id}>
                <td style={{ ...td, textAlign: 'left' }}>{s.dataEnd}</td>
                <td style={{ ...td, textAlign: 'left' }}>{s.createdAt}</td>
                <td style={td}>{s.items.length}</td>
                <td style={td}>{fmtPno(s.account.pno, 1)}</td>
                <td style={td}>{fmtRoas(s.account.roas)}</td>
                <td style={td}>{Object.keys(J.decisions).filter((k) => k.startsWith(s.id + '::')).length}</td>
              </tr>
            )) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LessonsList({ J, A }: { J: Journal; A: Analysis }) {
  if (!J.lessons.length) return null;
  return (
    <div style={{ ...panel, marginBottom: 20, fontFamily: FONT_MONO, fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.7 }}>
      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: COLORS.textPrimary, marginBottom: 8 }}>Lessons archive</div>
      <div style={{ fontSize: 12, color: COLORS.textMuted, marginBottom: 8 }}>
        Kept in the journal after the 90-day export window has moved on. Reuse = a change that worked, don't repeat = a change that did not.
      </div>
      <div style={{ display: 'grid', gap: 6 }}>
        {J.lessons.map((l) => (
          <div key={l.key} style={{ borderLeft: `3px solid ${l.kind === 'reuse' ? COLORS.green : COLORS.coral}`, paddingLeft: 10 }}>
            <Chip color={l.kind === 'reuse' ? COLORS.green : COLORS.coral}>{l.kind === 'reuse' ? 'Reuse' : "Don't repeat"}</Chip>{' '}
            <span style={{ color: COLORS.textMuted, fontSize: 12 }}>{l.since}{l.since < A.minDay ? ' · older than the loaded data' : ''}{l.source === 'followup' ? ' · from follow-up' : ''}</span>
            <div>{l.text}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
