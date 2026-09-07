'use client';

/**
 * Budget Pacer — E-comBar
 * ----------------------------------------------------------------------------
 * Client-side analysis of a Google Ads "Campaign report" CSV export segmented
 * by Day + Hour of day. No API calls, no server round-trip — everything is
 * parsed and computed in the browser from the uploaded file.
 *
 * REQUIRED EXPORT CONFIG (shown to the user in the UI too):
 *   Segments: Day, Hour of day (both, together — one row per campaign/date/hour)
 *   Columns:  Campaign, Budget, Cost, Conversions, Conv. value,
 *             Search impr. share, Search lost IS (budget)
 *   Optional: Campaign status, Clicks, CTR
 *
 * Column matching is language-tolerant (English + Czech header variants),
 * since accounts across the CZ/SK/PL portfolio may export in either.
 *
 * Design decisions carried over from the companion Google Ads Script
 * (BudgetPacer.gs) for consistency between the two tools:
 *   - Recommended budget = currentBudget * (1 + avg. search-lost-IS)
 *   - Est. lost conversions = (avgLostIS / avgSearchIS) * totalConversions
 *   - Est. lost revenue = (totalConvValue / totalConversions) * lostConversions
 * ----------------------------------------------------------------------------
 */

import { useMemo, useRef, useState, useEffect, useCallback, Fragment, type CSSProperties } from 'react';

// ============================================================================
// TYPES
// ============================================================================

interface RawRow {
  campaign: string;
  status: string | null;
  budget: number;
  date: string; // YYYY-MM-DD
  hour: number; // 0-23
  cost: number;
  conversions: number;
  convValue: number;
  searchIS: number | null; // fraction 0-1, null if unparseable / "< 10%"
  searchIsApprox: boolean; // true if the source cell was "< 10%" style
  searchLostIS: number | null;
  searchLostIsApprox: boolean;
  clicks: number | null;
  ctr: number | null;
}

interface ParseIssue {
  type: 'missing-column' | 'skipped-row' | 'info';
  message: string;
}

interface ParseResult {
  rows: RawRow[];
  columnsFound: string[];
  columnsMissing: string[];
  issues: ParseIssue[];
  minDate: string | null;
  maxDate: string | null;
  totalDataRows: number;
  skippedRows: number;
}

interface DayPacing {
  date: string;
  hourly: (number | null)[]; // cumulative cost/budget by hour, length 24
  capped: boolean;
  depletionHour: number | null;
  finalPacing: number;
}

interface CampaignSummary {
  campaign: string;
  status: string | null;
  budget: number;
  days: DayPacing[];
  daysInPeriod: number;
  daysCapped: number;
  avgDepletionHour: number | null;
  avgHourlyCurve: (number | null)[]; // length 24, averaged across days
  totalCost: number;
  totalConversions: number;
  totalConvValue: number;
  budgetUsagePct: number;
  avgSearchIS: number | null;
  avgSearchLostIS: number | null;
  cpa: number | null;
  roas: number | null;
  recommendedBudget: number;
  estLostConversions: number;
  estLostRevenue: number;
}

const PERIODS = [1, 3, 7, 14, 30] as const;
type Period = (typeof PERIODS)[number];

// ============================================================================
// COLOR TOKENS (hardcoded — CSS custom properties don't survive outside the
// design system that generated them, so every value here is a literal hex)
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
  green: '#5a9d6e'
};

const FONT_DISPLAY = "'Playfair Display', Georgia, serif";
const FONT_MONO = "'DM Mono', 'IBM Plex Mono', monospace";

// ============================================================================
// COLUMN MATCHING (English + Czech header variants)
// ============================================================================

type FieldKey =
  | 'campaign'
  | 'status'
  | 'budget'
  | 'cost'
  | 'conversions'
  | 'convValue'
  | 'searchIS'
  | 'searchLostIS'
  | 'date'
  | 'hour'
  | 'clicks'
  | 'ctr';

const FIELD_MATCHERS: Record<FieldKey, string[]> = {
  campaign: ['campaign', 'kampaň', 'kampan'],
  status: ['campaign status', 'stav kampaně', 'stav kampane'],
  budget: ['budget', 'rozpočet', 'rozpocet'],
  cost: ['cost', 'cena', 'náklady', 'naklady'],
  conversions: ['conversions', 'konverze'],
  convValue: ['conv. value', 'conv value', 'conversion value', 'hodnota konv'],
  searchIS: ['search impr. share', 'search impression share', 'podíl zobr', 'podil zobr'],
  searchLostIS: [
    'search lost is (budget)',
    'search lost impr share (budget)',
    'ztrac. podíl zobr. ve vyhl. (rozp',
    'ztracený podíl zobrazení (rozpočet)',
    'ztraceny podil zobrazeni (rozpocet)'
  ],
  date: ['day', 'date', 'datum', 'den'],
  hour: ['hour of day', 'hour of the day', 'hodina dne', 'hodina'],
  clicks: ['clicks', 'kliknutí', 'kliknuti'],
  ctr: ['ctr', 'proklikovost']
};

const REQUIRED_FIELDS: FieldKey[] = ['campaign', 'budget', 'cost', 'date', 'hour'];
const RECOMMENDED_FIELDS: FieldKey[] = ['conversions', 'convValue', 'searchIS', 'searchLostIS'];

function matchColumn(header: string, field: FieldKey): boolean {
  const h = header.toLowerCase().trim();
  return FIELD_MATCHERS[field].some((m) => h.includes(m));
}

function findColumnIndex(headers: string[], field: FieldKey): number {
  return headers.findIndex((h) => matchColumn(h, field));
}

// ============================================================================
// NUMBER / VALUE PARSING
// ============================================================================

/** Parses a Google Ads numeric cell, tolerant of EN (1,234.56) and CZ/SK/PL
 *  (1 234,56) formatting, "--" placeholders, and "%" suffixes. */
function parseLocaleNumber(raw: string | undefined | null): number | null {
  if (raw === undefined || raw === null) return null;
  let s = raw.trim();
  if (s === '' || s === '--' || s === '-' || s === 'N/A') return null;

  const isPercent = s.includes('%');
  s = s.replace(/%/g, '').trim();
  // Strip normal + non-breaking spaces used as EU thousands separators.
  s = s.replace(/[\s\u00a0]/g, '');

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');

  if (hasComma && hasDot) {
    // Whichever separator appears last is the decimal separator.
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma && !hasDot) {
    // Ambiguous: "1,234" (EN thousands) vs "1,23" (CZ decimal). Treat a
    // comma followed by exactly 1-2 digits at the end as decimal.
    if (/,\d{1,2}$/.test(s)) {
      s = s.replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  }

  const n = parseFloat(s);
  if (Number.isNaN(n)) return null;
  return isPercent ? n / 100 : n;
}

/** Returns { value, approx } — approx=true for "< 10%" style low-volume cells. */
function parseShareValue(raw: string | undefined | null): { value: number | null; approx: boolean } {
  if (raw === undefined || raw === null) return { value: null, approx: false };
  const s = raw.trim();
  if (s.startsWith('<')) {
    const n = parseLocaleNumber(s.slice(1));
    return { value: n, approx: true };
  }
  return { value: parseLocaleNumber(s), approx: false };
}

function parseDate(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const s = raw.trim();
  // Already ISO (Google Ads day-segment export format).
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

// ============================================================================
// CSV PARSING
// ============================================================================

/** Minimal RFC-4180-aware line splitter (handles quoted commas). */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      cells.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  cells.push(cur);
  return cells;
}

function parseCsv(text: string): ParseResult {
  const issues: ParseIssue[] = [];
  const lines = text.split(/\r\n|\n|\r/).filter((l) => l.trim() !== '');

  // Locate the header row: the first line whose cells match campaign + hour + cost.
  let headerIdx = -1;
  let headers: string[] = [];
  for (let i = 0; i < Math.min(lines.length, 15); i++) {
    const cells = splitCsvLine(lines[i]).map((c) => c.trim());
    const hasCampaign = cells.some((c) => matchColumn(c, 'campaign'));
    const hasHour = cells.some((c) => matchColumn(c, 'hour'));
    const hasCost = cells.some((c) => matchColumn(c, 'cost'));
    if (hasCampaign && hasHour && hasCost) {
      headerIdx = i;
      headers = cells;
      break;
    }
  }

  if (headerIdx === -1) {
    return {
      rows: [],
      columnsFound: [],
      columnsMissing: REQUIRED_FIELDS,
      issues: [
        {
          type: 'missing-column',
          message:
            "Couldn't find a header row with Campaign, Hour of day and Cost together. Check the export includes both Day and Hour of day segments."
        }
      ],
      minDate: null,
      maxDate: null,
      totalDataRows: 0,
      skippedRows: 0
    };
  }

  const colIndex: Partial<Record<FieldKey, number>> = {};
  (Object.keys(FIELD_MATCHERS) as FieldKey[]).forEach((field) => {
    const idx = findColumnIndex(headers, field);
    if (idx !== -1) colIndex[field] = idx;
  });

  const columnsFound = (Object.keys(colIndex) as FieldKey[]);
  const columnsMissing = [...REQUIRED_FIELDS, ...RECOMMENDED_FIELDS].filter(
    (f) => !columnsFound.includes(f)
  );

  REQUIRED_FIELDS.forEach((f) => {
    if (colIndex[f] === undefined) {
      issues.push({ type: 'missing-column', message: `Required column not found: ${f}` });
    }
  });
  RECOMMENDED_FIELDS.forEach((f) => {
    if (colIndex[f] === undefined) {
      issues.push({ type: 'missing-column', message: `Optional column not found: ${f} (related metrics will show as "—")` });
    }
  });

  const missingRequired = REQUIRED_FIELDS.some((f) => colIndex[f] === undefined);
  if (missingRequired) {
    return {
      rows: [],
      columnsFound: columnsFound as string[],
      columnsMissing,
      issues,
      minDate: null,
      maxDate: null,
      totalDataRows: 0,
      skippedRows: 0
    };
  }

  const rows: RawRow[] = [];
  let skippedRows = 0;
  let minDate: string | null = null;
  let maxDate: string | null = null;

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (/^total:?/i.test(line)) continue; // Google Ads footer summary row

    const cells = splitCsvLine(lines[i]);
    const campaign = cells[colIndex.campaign!]?.trim();
    const date = parseDate(cells[colIndex.date!]);
    const hourRaw = cells[colIndex.hour!]?.trim();
    const hour = hourRaw !== undefined ? parseInt(hourRaw, 10) : NaN;
    const budget = parseLocaleNumber(cells[colIndex.budget!]);
    const cost = parseLocaleNumber(cells[colIndex.cost!]);

    if (!campaign || !date || Number.isNaN(hour) || hour < 0 || hour > 23 || budget === null || cost === null) {
      skippedRows++;
      continue;
    }

    const searchISParsed = colIndex.searchIS !== undefined ? parseShareValue(cells[colIndex.searchIS]) : { value: null, approx: false };
    const searchLostISParsed = colIndex.searchLostIS !== undefined ? parseShareValue(cells[colIndex.searchLostIS]) : { value: null, approx: false };

    rows.push({
      campaign,
      status: colIndex.status !== undefined ? cells[colIndex.status]?.trim() || null : null,
      budget,
      date,
      hour,
      cost,
      conversions: colIndex.conversions !== undefined ? parseLocaleNumber(cells[colIndex.conversions]) ?? 0 : 0,
      convValue: colIndex.convValue !== undefined ? parseLocaleNumber(cells[colIndex.convValue]) ?? 0 : 0,
      searchIS: searchISParsed.value,
      searchIsApprox: searchISParsed.approx,
      searchLostIS: searchLostISParsed.value,
      searchLostIsApprox: searchLostISParsed.approx,
      clicks: colIndex.clicks !== undefined ? parseLocaleNumber(cells[colIndex.clicks]) : null,
      ctr: colIndex.ctr !== undefined ? parseShareValue(cells[colIndex.ctr]).value : null
    });

    if (!minDate || date < minDate) minDate = date;
    if (!maxDate || date > maxDate) maxDate = date;
  }

  if (skippedRows > 0) {
    issues.push({
      type: 'skipped-row',
      message: `${skippedRows} row(s) skipped — unparseable date, hour, budget or cost.`
    });
  }

  return {
    rows,
    columnsFound: columnsFound as string[],
    columnsMissing,
    issues,
    minDate,
    maxDate,
    totalDataRows: rows.length,
    skippedRows
  };
}

// ============================================================================
// AGGREGATION / PACING MATH
// ============================================================================

function datesForPeriod(maxDate: string, days: number): string[] {
  const out: string[] = [];
  const end = new Date(maxDate + 'T00:00:00Z');
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end);
    d.setUTCDate(d.getUTCDate() - i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function computeDayPacing(dateRows: RawRow[], date: string, budget: number): DayPacing {
  const hourCost = new Map<number, number>();
  dateRows.forEach((r) => {
    hourCost.set(r.hour, (hourCost.get(r.hour) ?? 0) + r.cost);
  });

  const hourly: (number | null)[] = [];
  let cum = 0;
  let last: number | null = null;
  for (let h = 0; h <= 23; h++) {
    if (hourCost.has(h)) {
      cum += hourCost.get(h)!;
      last = budget > 0 ? cum / budget : null;
    }
    hourly.push(last);
  }

  const finalPacing = hourly[23] ?? 0;
  const capped = finalPacing !== null && finalPacing >= 1;
  let depletionHour: number | null = null;
  if (capped) {
    for (let h = 0; h <= 23; h++) {
      if (hourly[h] !== null && (hourly[h] as number) >= 1) {
        depletionHour = h;
        break;
      }
    }
  }

  return { date, hourly, capped, depletionHour, finalPacing: finalPacing ?? 0 };
}

function buildCampaignSummary(campaign: string, allRows: RawRow[], periodDates: string[]): CampaignSummary {
  const rowsInPeriod = allRows.filter((r) => periodDates.includes(r.date));
  const status = rowsInPeriod.find((r) => r.status)?.status ?? null;

  // Use the most recent day's budget as the "current" reference budget.
  const sortedByDate = [...rowsInPeriod].sort((a, b) => (a.date < b.date ? 1 : -1));
  const budget = sortedByDate[0]?.budget ?? 0;

  const days: DayPacing[] = periodDates
    .filter((date) => rowsInPeriod.some((r) => r.date === date))
    .map((date) => {
      const dateRows = rowsInPeriod.filter((r) => r.date === date);
      const dayBudget = dateRows[0]?.budget ?? budget;
      return computeDayPacing(dateRows, date, dayBudget);
    });

  const avgHourlyCurve: (number | null)[] = [];
  for (let h = 0; h <= 23; h++) {
    const values = days.map((d) => d.hourly[h]).filter((v): v is number => v !== null);
    avgHourlyCurve.push(values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null);
  }

  const daysCapped = days.filter((d) => d.capped).length;
  const cappedDepletionHours = days.filter((d) => d.capped && d.depletionHour !== null).map((d) => d.depletionHour as number);
  const avgDepletionHour =
    cappedDepletionHours.length > 0 ? cappedDepletionHours.reduce((a, b) => a + b, 0) / cappedDepletionHours.length : null;

  const totalCost = rowsInPeriod.reduce((s, r) => s + r.cost, 0);
  const totalConversions = rowsInPeriod.reduce((s, r) => s + r.conversions, 0);
  const totalConvValue = rowsInPeriod.reduce((s, r) => s + r.convValue, 0);

  const isValues = rowsInPeriod.map((r) => r.searchIS).filter((v): v is number => v !== null);
  const lostIsValues = rowsInPeriod.map((r) => r.searchLostIS).filter((v): v is number => v !== null);
  const avgSearchIS = isValues.length > 0 ? isValues.reduce((a, b) => a + b, 0) / isValues.length : null;
  const avgSearchLostIS = lostIsValues.length > 0 ? lostIsValues.reduce((a, b) => a + b, 0) / lostIsValues.length : null;

  const cpa = totalConversions > 0 ? totalCost / totalConversions : null;
  const roas = totalCost > 0 ? totalConvValue / totalCost : null;

  const recommendedBudget = budget * (1 + (avgSearchLostIS ?? 0));

  let estLostConversions = 0;
  if (avgSearchLostIS !== null && avgSearchIS !== null && avgSearchIS > 0) {
    estLostConversions = (avgSearchLostIS / avgSearchIS) * totalConversions;
  }
  let estLostRevenue = 0;
  if (totalConversions > 0) {
    estLostRevenue = (totalConvValue / totalConversions) * estLostConversions;
  }

  const budgetUsagePct = budget > 0 && days.length > 0 ? totalCost / (budget * days.length) : 0;

  return {
    campaign,
    status,
    budget,
    days,
    daysInPeriod: days.length,
    daysCapped,
    avgDepletionHour,
    avgHourlyCurve,
    totalCost,
    totalConversions,
    totalConvValue,
    budgetUsagePct,
    avgSearchIS,
    avgSearchLostIS,
    cpa,
    roas,
    recommendedBudget,
    estLostConversions,
    estLostRevenue
  };
}

// ============================================================================
// FORMATTING
// ============================================================================

function fmtPct(v: number | null, digits = 1): string {
  if (v === null || Number.isNaN(v)) return '—';
  return (v * 100).toFixed(digits) + '%';
}

function fmtMoney(v: number | null): string {
  if (v === null || Number.isNaN(v)) return '—';
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtNum(v: number | null, digits = 0): string {
  if (v === null || Number.isNaN(v)) return '—';
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function fmtHour(h: number | null): string {
  if (h === null) return '—';
  return `${Math.round(h).toString().padStart(2, '0')}:00`;
}

// ============================================================================
// CHART.JS LOADER (CDN, no npm dependency)
// ============================================================================

let chartJsPromise: Promise<void> | null = null;
function loadChartJs(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if ((window as any).Chart) return Promise.resolve();
  if (chartJsPromise) return chartJsPromise;
  chartJsPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.4/chart.umd.min.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Chart.js'));
    document.head.appendChild(script);
  });
  return chartJsPromise;
}

function DepletionChart({ summary }: { summary: CampaignSummary }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<any>(null);

  useEffect(() => {
    let cancelled = false;
    loadChartJs().then(() => {
      if (cancelled || !canvasRef.current) return;
      const Chart = (window as any).Chart;
      if (chartRef.current) chartRef.current.destroy();

      chartRef.current = new Chart(canvasRef.current, {
        type: 'line',
        data: {
          labels: Array.from({ length: 24 }, (_, h) => `${h}:00`),
          datasets: [
            {
              label: 'Avg. cumulative budget used',
              data: summary.avgHourlyCurve.map((v) => (v === null ? null : v * 100)),
              borderColor: COLORS.amber,
              backgroundColor: COLORS.amber + '22',
              fill: true,
              tension: 0.25,
              spanGaps: true,
              pointRadius: 2
            },
            {
              label: '100% (budget cap)',
              data: Array(24).fill(100),
              borderColor: COLORS.coral,
              borderDash: [4, 4],
              pointRadius: 0,
              fill: false
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: {
              min: 0,
              ticks: { color: COLORS.textSecondary, callback: (v: number) => v + '%' },
              grid: { color: COLORS.border }
            },
            x: {
              ticks: { color: COLORS.textSecondary },
              grid: { color: COLORS.border }
            }
          },
          plugins: {
            legend: { labels: { color: COLORS.textSecondary, font: { family: FONT_MONO, size: 11 } } }
          }
        }
      });
    });
    return () => {
      cancelled = true;
      if (chartRef.current) chartRef.current.destroy();
    };
  }, [summary]);

  return (
    <div style={{ height: 220 }}>
      <canvas ref={canvasRef} />
    </div>
  );
}

// ============================================================================
// UI SUBCOMPONENTS
// ============================================================================

function UploadZone({ onFile, isDragging, setIsDragging }: {
  onFile: (file: File) => void;
  isDragging: boolean;
  setIsDragging: (v: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) onFile(file);
      }}
      onClick={() => inputRef.current?.click()}
      style={{
        border: `1px dashed ${isDragging ? COLORS.amber : COLORS.borderLight}`,
        borderRadius: 4,
        padding: '48px 32px',
        textAlign: 'center',
        cursor: 'pointer',
        backgroundColor: isDragging ? COLORS.bgPanelRaised : COLORS.bgPanel,
        transition: 'border-color 0.15s, background-color 0.15s'
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.target.value = '';
        }}
      />
      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: COLORS.textPrimary, marginBottom: 8 }}>
        Drop your Campaign report CSV here
      </div>
      <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.7, maxWidth: 520, margin: '0 auto' }}>
        Export a <strong style={{ color: COLORS.amber }}>Campaign report</strong> segmented by{' '}
        <strong style={{ color: COLORS.amber }}>Day</strong> and{' '}
        <strong style={{ color: COLORS.amber }}>Hour of day</strong> together (one row per campaign / date / hour).
        <br />
        Required: Campaign, Budget, Cost. Recommended: Conversions, Conv. value, Search impr. share, Search lost IS (budget).
      </div>
      <div style={{ marginTop: 20, fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textMuted }}>
        or click to browse
      </div>
    </div>
  );
}

function ValidationPanel({ result }: { result: ParseResult }) {
  const hasBlockingIssue = result.rows.length === 0;
  return (
    <div style={{
      border: `1px solid ${hasBlockingIssue ? COLORS.coralDim : COLORS.tealDim}`,
      borderRadius: 4,
      padding: 20,
      backgroundColor: COLORS.bgPanel,
      fontFamily: FONT_MONO,
      fontSize: 13
    }}>
      {hasBlockingIssue ? (
        <div style={{ color: COLORS.coral, marginBottom: 12, fontWeight: 600 }}>
          Import failed — no usable rows found.
        </div>
      ) : (
        <div style={{ color: COLORS.teal, marginBottom: 12, fontWeight: 600 }}>
          Imported {result.totalDataRows.toLocaleString()} rows
          {result.minDate && result.maxDate ? ` · ${result.minDate} to ${result.maxDate}` : ''}
        </div>
      )}
      {result.skippedRows > 0 && (
        <div style={{ color: COLORS.textSecondary, marginBottom: 8 }}>
          {result.skippedRows} row(s) skipped (unparseable date/hour/budget/cost).
        </div>
      )}
      {result.issues.filter((i) => i.type === 'missing-column').map((issue, i) => (
        <div key={i} style={{ color: issue.message.startsWith('Required') ? COLORS.coral : COLORS.textSecondary, marginBottom: 4 }}>
          · {issue.message}
        </div>
      ))}
    </div>
  );
}

function PeriodTabs({ available, active, onChange, maxDate, minDate }: {
  available: Record<Period, boolean>;
  active: Period;
  onChange: (p: Period) => void;
  maxDate: string | null;
  minDate: string | null;
}) {
  let coverageDays: number | null = null;
  if (minDate && maxDate) {
    coverageDays = Math.round((new Date(maxDate).getTime() - new Date(minDate).getTime()) / 86400000) + 1;
  }
  return (
    <div style={{ display: 'flex', gap: 4, borderBottom: `1px solid ${COLORS.border}`, marginBottom: 24 }}>
      {PERIODS.map((p) => {
        const enabled = available[p];
        const isActive = active === p;
        return (
          <button
            key={p}
            disabled={!enabled}
            onClick={() => enabled && onChange(p)}
            title={!enabled && coverageDays ? `Upload only covers ${coverageDays} day(s)` : undefined}
            style={{
              fontFamily: FONT_MONO,
              fontSize: 13,
              padding: '10px 18px',
              background: 'none',
              border: 'none',
              borderBottom: `2px solid ${isActive ? COLORS.amber : 'transparent'}`,
              color: !enabled ? COLORS.textMuted : isActive ? COLORS.amber : COLORS.textSecondary,
              cursor: enabled ? 'pointer' : 'not-allowed',
              opacity: enabled ? 1 : 0.5
            }}
          >
            {p} {p === 1 ? 'day' : 'days'}
          </button>
        );
      })}
      {coverageDays !== null && (
        <div style={{
          marginLeft: 'auto', alignSelf: 'center', fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textMuted
        }}>
          upload covers {coverageDays} day(s)
        </div>
      )}
    </div>
  );
}

function SummaryCards({ summaries }: { summaries: CampaignSummary[] }) {
  const cappedCount = summaries.filter((s) => s.daysCapped > 0).length;
  const totalCost = summaries.reduce((s, r) => s + r.totalCost, 0);
  const totalRecommended = summaries.reduce((s, r) => s + r.recommendedBudget, 0);
  const totalCurrentBudget = summaries.reduce((s, r) => s + r.budget, 0);
  const totalLostRevenue = summaries.reduce((s, r) => s + r.estLostRevenue, 0);

  const cards = [
    { label: 'Campaigns capped', value: `${cappedCount} / ${summaries.length}`, accent: COLORS.coral },
    { label: 'Total spend', value: fmtMoney(totalCost), accent: COLORS.textPrimary },
    { label: 'Est. lost revenue', value: fmtMoney(totalLostRevenue), accent: COLORS.coral },
    { label: 'Recommended budget Δ', value: (totalRecommended - totalCurrentBudget >= 0 ? '+' : '') + fmtMoney(totalRecommended - totalCurrentBudget), accent: COLORS.amber }
  ];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 28 }}>
      {cards.map((c, i) => (
        <div key={i} style={{ border: `1px solid ${COLORS.border}`, borderRadius: 4, padding: 18, backgroundColor: COLORS.bgPanel }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
            {c.label}
          </div>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 26, color: c.accent }}>{c.value}</div>
        </div>
      ))}
    </div>
  );
}

function CampaignTable({ summaries, expanded, onToggle }: {
  summaries: CampaignSummary[];
  expanded: string | null;
  onToggle: (campaign: string) => void;
}) {
  const cols: { key: string; label: string; align?: 'right' }[] = [
    { key: 'campaign', label: 'Campaign' },
    { key: 'budget', label: 'Budget', align: 'right' },
    { key: 'cost', label: 'Cost', align: 'right' },
    { key: 'usage', label: 'Budget usage', align: 'right' },
    { key: 'capped', label: 'Days capped', align: 'right' },
    { key: 'depletion', label: 'Avg. depletion', align: 'right' },
    { key: 'conv', label: 'Conversions', align: 'right' },
    { key: 'cpa', label: 'CPA', align: 'right' },
    { key: 'roas', label: 'ROAS', align: 'right' },
    { key: 'is', label: 'Search IS', align: 'right' },
    { key: 'lostis', label: 'Lost IS', align: 'right' },
    { key: 'recBudget', label: 'Recommended budget', align: 'right' },
    { key: 'lostRev', label: 'Est. lost revenue', align: 'right' }
  ];

  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT_MONO, fontSize: 13 }}>
      <thead>
        <tr>
          {cols.map((c) => (
            <th key={c.key} style={{
              textAlign: c.align ?? 'left',
              padding: '10px 12px',
              borderBottom: `1px solid ${COLORS.border}`,
              color: COLORS.textSecondary,
              fontWeight: 500,
              fontSize: 11,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              whiteSpace: 'nowrap'
            }}>
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {summaries.map((s) => {
          const isExpanded = expanded === s.campaign;
          const capped = s.daysCapped > 0;
          return (
            <Fragment key={s.campaign}>
              <tr
                onClick={() => onToggle(s.campaign)}
                style={{ cursor: 'pointer', backgroundColor: isExpanded ? COLORS.bgPanelRaised : 'transparent' }}
              >
                <td style={{ padding: '10px 12px', borderBottom: `1px solid ${COLORS.border}`, color: COLORS.textPrimary, maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {s.campaign}
                </td>
                <td style={tdRight}>{fmtMoney(s.budget)}</td>
                <td style={tdRight}>{fmtMoney(s.totalCost)}</td>
                <td style={{ ...tdRight, color: s.budgetUsagePct >= 1 ? COLORS.coral : s.budgetUsagePct >= 0.8 ? COLORS.amber : COLORS.textPrimary }}>
                  {fmtPct(s.budgetUsagePct)}
                </td>
                <td style={{ ...tdRight, color: capped ? COLORS.coral : COLORS.textPrimary }}>
                  {s.daysCapped} / {s.daysInPeriod}
                </td>
                <td style={tdRight}>{fmtHour(s.avgDepletionHour)}</td>
                <td style={tdRight}>{fmtNum(s.totalConversions, 1)}</td>
                <td style={tdRight}>{s.cpa !== null ? fmtMoney(s.cpa) : '—'}</td>
                <td style={tdRight}>{s.roas !== null ? fmtPct(s.roas, 0) : '—'}</td>
                <td style={tdRight}>{fmtPct(s.avgSearchIS)}</td>
                <td style={{ ...tdRight, color: (s.avgSearchLostIS ?? 0) > 0.1 ? COLORS.coral : COLORS.textPrimary }}>
                  {fmtPct(s.avgSearchLostIS)}
                </td>
                <td style={{ ...tdRight, color: COLORS.amber }}>{fmtMoney(s.recommendedBudget)}</td>
                <td style={{ ...tdRight, color: COLORS.coral }}>{fmtMoney(s.estLostRevenue)}</td>
              </tr>
              {isExpanded && (
                <tr key={s.campaign + '-detail'}>
                  <td colSpan={cols.length} style={{ padding: '16px 12px 24px', borderBottom: `1px solid ${COLORS.border}`, backgroundColor: COLORS.bgPanelRaised }}>
                    <div style={{ color: COLORS.textSecondary, marginBottom: 10, fontSize: 12 }}>
                      Average cumulative budget depletion across {s.daysInPeriod} day(s) in this period.
                    </div>
                    <DepletionChart summary={s} />
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

const tdRight: CSSProperties = {
  padding: '10px 12px',
  textAlign: 'right',
  borderBottom: `1px solid ${COLORS.border}`,
  color: COLORS.textPrimary
};

// ============================================================================
// MAIN PAGE
// ============================================================================

export default function BudgetPacerPage() {
  const [isDragging, setIsDragging] = useState(false);
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [period, setPeriod] = useState<Period>(7);
  const [expandedCampaign, setExpandedCampaign] = useState<string | null>(null);
  const [view, setView] = useState<'capped' | 'underspending'>('capped');
  const [fileName, setFileName] = useState<string | null>(null);

  const handleFile = useCallback((file: File) => {
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const result = parseCsv(text);
      setParseResult(result);
      setExpandedCampaign(null);
    };
    reader.readAsText(file);
  }, []);

  const availablePeriods = useMemo(() => {
    const out: Record<Period, boolean> = { 1: false, 3: false, 7: false, 14: false, 30: false };
    if (!parseResult?.minDate || !parseResult?.maxDate) return out;
    const coverageDays =
      Math.round((new Date(parseResult.maxDate).getTime() - new Date(parseResult.minDate).getTime()) / 86400000) + 1;
    PERIODS.forEach((p) => {
      out[p] = coverageDays >= p;
    });
    return out;
  }, [parseResult]);

  useEffect(() => {
    if (!parseResult) return;
    if (!availablePeriods[period]) {
      const fallback = [...PERIODS].reverse().find((p) => availablePeriods[p]);
      if (fallback) setPeriod(fallback);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parseResult, availablePeriods]);

  const summaries = useMemo(() => {
    if (!parseResult?.rows.length || !parseResult.maxDate) return [];
    const periodDates = datesForPeriod(parseResult.maxDate, period);
    const campaigns = Array.from(new Set(parseResult.rows.map((r) => r.campaign)));
    return campaigns
      .map((c) => buildCampaignSummary(c, parseResult.rows.filter((r) => r.campaign === c), periodDates))
      .filter((s) => s.daysInPeriod > 0);
  }, [parseResult, period]);

  const cappedSummaries = useMemo(
    () => [...summaries.filter((s) => s.daysCapped > 0)].sort((a, b) => b.daysCapped - a.daysCapped || b.budgetUsagePct - a.budgetUsagePct),
    [summaries]
  );
  const underspendingSummaries = useMemo(
    () => [...summaries.filter((s) => s.daysCapped === 0)].sort((a, b) => a.budgetUsagePct - b.budgetUsagePct),
    [summaries]
  );

  const exportCsv = useCallback(() => {
    const header = ['Campaign', 'Status', 'Budget', 'Total Cost', 'Budget Usage %', 'Days Capped', 'Days In Period',
      'Avg Depletion Hour', 'Conversions', 'Conv Value', 'CPA', 'ROAS', 'Avg Search IS', 'Avg Lost IS',
      'Recommended Budget', 'Est Lost Conversions', 'Est Lost Revenue'];
    const rows = summaries.map((s) => [
      s.campaign, s.status ?? '', s.budget, s.totalCost, (s.budgetUsagePct * 100).toFixed(2),
      s.daysCapped, s.daysInPeriod, s.avgDepletionHour ?? '', s.totalConversions.toFixed(2), s.totalConvValue.toFixed(2),
      s.cpa?.toFixed(2) ?? '', s.roas?.toFixed(4) ?? '', s.avgSearchIS?.toFixed(4) ?? '', s.avgSearchLostIS?.toFixed(4) ?? '',
      s.recommendedBudget.toFixed(2), s.estLostConversions.toFixed(2), s.estLostRevenue.toFixed(2)
    ]);
    const csv = [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `budget-pacer-${period}d-${parseResult?.maxDate ?? 'export'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [summaries, period, parseResult]);

  return (
    <div style={{ minHeight: '100vh', backgroundColor: COLORS.bg, color: COLORS.textPrimary, padding: '48px 32px' }}>
      <div style={{ maxWidth: 1280, margin: '0 auto' }}>
        <header style={{ marginBottom: 40 }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: COLORS.amber, letterSpacing: '0.08em', marginBottom: 6 }}>
            E-COMBAR · BUDGET PACER
          </div>
          <h1 style={{ fontFamily: FONT_DISPLAY, fontSize: 38, fontWeight: 500, margin: 0, color: COLORS.textPrimary }}>
            Where the budget runs out, and when
          </h1>
          <p style={{ fontFamily: FONT_MONO, fontSize: 14, color: COLORS.textSecondary, marginTop: 10, maxWidth: 640, lineHeight: 1.6 }}>
            Upload a Day + Hour of day segmented Campaign report. See exactly which campaigns hit their daily cap,
            what hour it happened, and how much budget would have captured the lost impressions.
          </p>
        </header>

        {!parseResult && (
          <UploadZone onFile={handleFile} isDragging={isDragging} setIsDragging={setIsDragging} />
        )}

        {parseResult && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: COLORS.textMuted }}>
                {fileName}
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <button onClick={exportCsv} style={secondaryButton}>Export summary CSV</button>
                <button onClick={() => { setParseResult(null); setFileName(null); }} style={secondaryButton}>
                  Upload another file
                </button>
              </div>
            </div>

            <ValidationPanel result={parseResult} />

            {parseResult.rows.length > 0 && (
              <>
                <div style={{ height: 28 }} />
                <PeriodTabs
                  available={availablePeriods}
                  active={period}
                  onChange={setPeriod}
                  maxDate={parseResult.maxDate}
                  minDate={parseResult.minDate}
                />

                {summaries.length === 0 ? (
                  <div style={{ fontFamily: FONT_MONO, color: COLORS.textMuted, padding: '40px 0' }}>
                    No campaigns have data in this period.
                  </div>
                ) : (
                  <>
                    <SummaryCards summaries={summaries} />

                    <div style={{ display: 'flex', gap: 4, marginBottom: 16 }}>
                      {(['capped', 'underspending'] as const).map((v) => (
                        <button
                          key={v}
                          onClick={() => setView(v)}
                          style={{
                            fontFamily: FONT_MONO,
                            fontSize: 12,
                            padding: '8px 16px',
                            borderRadius: 3,
                            border: `1px solid ${view === v ? COLORS.amber : COLORS.border}`,
                            backgroundColor: view === v ? COLORS.amberDim + '33' : 'transparent',
                            color: view === v ? COLORS.amber : COLORS.textSecondary,
                            cursor: 'pointer'
                          }}
                        >
                          {v === 'capped' ? `Capped by budget (${cappedSummaries.length})` : `Underspending (${underspendingSummaries.length})`}
                        </button>
                      ))}
                    </div>

                    <div style={{ border: `1px solid ${COLORS.border}`, borderRadius: 4, overflow: 'hidden', backgroundColor: COLORS.bgPanel }}>
                      <div style={{ overflowX: 'auto' }}>
                        <CampaignTable
                          summaries={view === 'capped' ? cappedSummaries : underspendingSummaries}
                          expanded={expandedCampaign}
                          onToggle={(c) => setExpandedCampaign(expandedCampaign === c ? null : c)}
                        />
                      </div>
                    </div>

                    <div style={{ marginTop: 24, fontFamily: FONT_MONO, fontSize: 11, color: COLORS.textMuted, lineHeight: 1.7, maxWidth: 720 }}>
                      Recommended budget = current budget × (1 + average lost impression share to budget) over the
                      selected period. Estimated lost conversions/revenue extrapolate from the same lost-IS ratio
                      against actual conversions and conversion value. These are estimates, not guarantees — treat
                      them as a starting point for budget decisions, not a target.
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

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
