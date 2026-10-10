'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'

// ═══════════════════════════════════════════════════════════
// TOOLS CONFIG
// ═══════════════════════════════════════════════════════════
const TOOLS = [
  {
    id: 'barometr', name: 'Barometr Shot', subtitle: 'E-shop Sentiment Audit',
    description: 'Public leaderboard scoring e-shops on customer sentiment. Who\'s pouring quality, who\'s watering it down.',
    icon: '\u{1F321}\uFE0F', color: '#f59e0b', accent: '#fbbf24', tag: 'SIGNATURE', strength: 'Strong', href: '/barometr',
  },
  {
    id: 'ads-analyzer', name: 'Copy Negroni', subtitle: 'Ad Copy Analyzer',
    description: 'Upload your ad-level export. Classifies copy by Tone, Brand Presence, and surfaces top-performing assets across 12 languages.',
    icon: '\u270D\uFE0F', color: '#8b5cf6', accent: '#a78bfa', tag: 'BESTSELLER', strength: 'Bold', href: '/ads-analyzer',
  },
  {
    id: 'feed-analyzer', name: 'Feed Martini', subtitle: 'Shopping Feed Auditor',
    description: 'Drop your Google Shopping XML feed. Instant quality score, missing attributes, title optimization, and disapproval risk detection.',
    icon: '\u{1F6CD}\uFE0F', color: '#10b981', accent: '#34d399', tag: 'CLASSIC', strength: 'Dry', href: '/feed-analyzer',
  },
  {
    id: 'display-analyzer', name: 'Display Old Fashioned', subtitle: 'Display Ads Analyzer',
    description: 'Viewability scoring, banner size performance, audience breakdown, device splits \u2014 awareness campaigns dissected to the last impression.',
    icon: '\u{1F5BC}\uFE0F', color: '#ec4899', accent: '#f472b6', tag: 'SMOOTH', strength: 'Neat', href: '/display-analyzer',
  },
  {
    id: 'demography-analyzer', name: 'Demo Daiquiri', subtitle: 'Demography Analyzer',
    description: 'Multi-dimensional breakdown: age, gender, device, day-of-week, city-level performance. Three CSV uploads, one dashboard.',
    icon: '\u{1F465}', color: '#06b6d4', accent: '#22d3ee', tag: 'FRESH', strength: 'Light', href: '/demography-analyzer',
  },
  {
    id: 'yoy-analyzer', name: 'YoY Whiskey Sour', subtitle: 'Deep YoY Performance Audit',
    description: 'Day-by-day campaign diagnostics. Finds exactly why you\'re losing money \u2014 collapsing CVR, auction inflation, shrinking baskets. No excuses.',
    icon: '\u{1F4C9}', color: '#ef4444', accent: '#f87171', tag: 'HOUSE SPECIAL', strength: 'Double', href: '/yoy-analyzer',
  },
  {
    id: 'seasonality-planner', name: 'Season Spritz', subtitle: 'Seasonality Planner',
    description: 'Map holidays, school breaks, and e-commerce moments against your Google Ads performance. Spot the peaks before they pour.',
    icon: '\u{1F4C5}', color: '#84cc16', accent: '#bef264', tag: 'SEASONAL', strength: 'Sparkling', href: '/seasonality-planner',
  },
  {
    id: 'creative-planner', name: 'Calendar Cosmopolitan', subtitle: 'Calendar & Creative Planning',
    description: 'Your marketing watchdog for the whole team. Timeline, monthly calendar, workflow Kanban and platform matrix — never miss a holiday, deadline or unfinished creative.',
    icon: '\u{1F5D3}\uFE0F', color: '#d946ef', accent: '#f0abfc', tag: 'PLANNER', strength: 'Chilled', href: 'https://planner.e-combar.com/',
  },
  {
    id: 'performance-dashboard', name: 'Dashboard Daiquiri', subtitle: 'PPC & GA4 Performance Dashboard',
    description: 'Combine Google Ads, Meta Ads, and GA4 CSV exports in one performance view. Track cost, revenue, PNO/COS, ROAS, and CR with a breakdown by campaign type.',
    icon: '\u{1F4CA}', color: '#3b82f6', accent: '#60a5fa', tag: 'PERFORMANCE', strength: 'Shaken', href: '/performance-dashboard',
  },
]

// ═══════════════════════════════════════════════════════════
// BAR SCENE — zones + guests
// ═══════════════════════════════════════════════════════════
type Zone = 'bar' | 'entry' | 'behind' | 'dancefloor' | 'smoking' | 'vip' | 'toilette' | 'dj' | 'terrace'

interface Guest {
  label: string
  zone: Zone
  color: string
  size: 'xs' | 'sm' | 'md' | 'lg'
  isSmoker?: boolean
  coupleWith?: number // index of partner
  isDrink?: boolean
}

const GUESTS: Guest[] = [
  // ═══ AT THE BAR (ordering drinks, core metrics) ═══
  { label: 'ROAS', zone: 'bar', color: '#10b981', size: 'lg' },
  { label: 'CPA', zone: 'bar', color: '#8b5cf6', size: 'md' },
  { label: 'PPC', zone: 'bar', color: '#f59e0b', size: 'lg' },
  { label: 'CTR', zone: 'bar', color: '#fbbf24', size: 'md' },
  { label: 'AOV', zone: 'bar', color: '#34d399', size: 'md' },
  { label: 'CPC', zone: 'bar', color: '#f472b6', size: 'sm' },
  { label: 'CPM', zone: 'bar', color: '#fb923c', size: 'sm' },
  { label: 'CVR', zone: 'bar', color: '#a78bfa', size: 'md' },
  { label: 'ROI', zone: 'bar', color: '#22d3ee', size: 'lg' },
  { label: '\u{1F37A}', zone: 'bar', color: '#f59e0b', size: 'md', isDrink: true },
  { label: '\u{1F378}', zone: 'bar', color: '#06b6d4', size: 'sm', isDrink: true },
  { label: '\u{1F943}', zone: 'bar', color: '#d97706', size: 'sm', isDrink: true },

  // ═══ ENTERING THE BAR (newcomers, arriving trends) ═══
  { label: 'AI', zone: 'entry', color: '#818cf8', size: 'lg' },
  { label: 'GPT', zone: 'entry', color: '#c084fc', size: 'md' },
  { label: 'LLM', zone: 'entry', color: '#a78bfa', size: 'sm' },
  { label: 'RAG', zone: 'entry', color: '#e879f9', size: 'sm' },
  { label: 'PMAX', zone: 'entry', color: '#4ade80', size: 'md' },
  { label: 'ASC', zone: 'entry', color: '#60a5fa', size: 'sm' },
  { label: 'DPA', zone: 'entry', color: '#fb923c', size: 'sm' },
  { label: 'RSA', zone: 'entry', color: '#fbbf24', size: 'xs' },
  { label: 'GA4', zone: 'entry', color: '#f97316', size: 'md' },
  { label: 'GTM', zone: 'entry', color: '#38bdf8', size: 'sm' },

  // ═══ BEHIND THE BAR (infrastructure, serving everyone) ═══
  { label: 'API', zone: 'behind', color: '#94a3b8', size: 'md' },
  { label: 'SDK', zone: 'behind', color: '#64748b', size: 'sm' },
  { label: 'CMS', zone: 'behind', color: '#78716c', size: 'sm' },
  { label: 'CDN', zone: 'behind', color: '#a8a29e', size: 'xs' },
  { label: 'ERP', zone: 'behind', color: '#6b7280', size: 'md' },
  { label: 'PIM', zone: 'behind', color: '#9ca3af', size: 'sm' },
  { label: 'CRM', zone: 'behind', color: '#d1d5db', size: 'md' },
  { label: 'SQL', zone: 'behind', color: '#cbd5e1', size: 'xs' },
  { label: 'XML', zone: 'behind', color: '#71717a', size: 'xs' },
  { label: 'CSV', zone: 'behind', color: '#a1a1aa', size: 'xs' },
  { label: '\u{1F377}', zone: 'behind', color: '#be123c', size: 'sm', isDrink: true },

  // ═══ DANCEFLOOR (social, engagement, creative) ═══
  { label: 'UGC', zone: 'dancefloor', color: '#f472b6', size: 'md' },
  { label: 'CTA', zone: 'dancefloor', color: '#fb923c', size: 'lg' },
  { label: 'USP', zone: 'dancefloor', color: '#facc15', size: 'md' },
  { label: 'SOV', zone: 'dancefloor', color: '#a3e635', size: 'sm' },
  { label: 'NPS', zone: 'dancefloor', color: '#2dd4bf', size: 'sm' },
  { label: 'ER', zone: 'dancefloor', color: '#f43f5e', size: 'sm' },
  { label: 'BR', zone: 'dancefloor', color: '#e11d48', size: 'xs' },
  { label: 'OR', zone: 'dancefloor', color: '#4ade80', size: 'xs' },
  { label: 'ABM', zone: 'dancefloor', color: '#c084fc', size: 'sm' },
  { label: 'PLG', zone: 'dancefloor', color: '#34d399', size: 'xs' },
  { label: '\u{1F379}', zone: 'dancefloor', color: '#ec4899', size: 'md', isDrink: true },
  { label: '\u{1F942}', zone: 'dancefloor', color: '#fbbf24', size: 'sm', isDrink: true },

  // ═══ SMOKING AREA (the rebels, the old-school, performance pressure) ═══
  // Solo smokers
  { label: 'PNO', zone: 'smoking', color: '#fb923c', size: 'md', isSmoker: true },
  { label: 'ACOS', zone: 'smoking', color: '#ef4444', size: 'md', isSmoker: true },
  { label: 'TACoS', zone: 'smoking', color: '#f97316', size: 'sm', isSmoker: true },
  { label: 'MER', zone: 'smoking', color: '#fbbf24', size: 'sm', isSmoker: true },
  // Couple 1 — the funnel lovers
  { label: 'TOFU', zone: 'smoking', color: '#818cf8', size: 'sm', isSmoker: true, coupleWith: 49 },
  { label: 'BOFU', zone: 'smoking', color: '#f472b6', size: 'sm', isSmoker: true, coupleWith: 48 },
  // Couple 2 — lifetime value romance
  { label: 'LTV', zone: 'smoking', color: '#a78bfa', size: 'md', isSmoker: true, coupleWith: 51 },
  { label: 'CAC', zone: 'smoking', color: '#f43f5e', size: 'md', isSmoker: true, coupleWith: 50 },
  // Couple 3 — the bid strategy duo
  { label: 'tCPA', zone: 'smoking', color: '#22d3ee', size: 'sm', isSmoker: true, coupleWith: 53 },
  { label: 'tROAS', zone: 'smoking', color: '#4ade80', size: 'sm', isSmoker: true, coupleWith: 52 },

  // ═══ VIP LOUNGE (the big money metrics) ═══
  { label: 'GMV', zone: 'vip', color: '#fbbf24', size: 'lg' },
  { label: 'MRR', zone: 'vip', color: '#a78bfa', size: 'lg' },
  { label: 'ARR', zone: 'vip', color: '#818cf8', size: 'md' },
  { label: 'CLV', zone: 'vip', color: '#34d399', size: 'md' },
  { label: 'NDR', zone: 'vip', color: '#22d3ee', size: 'sm' },
  { label: 'ACV', zone: 'vip', color: '#f59e0b', size: 'sm' },
  { label: 'TAM', zone: 'vip', color: '#e879f9', size: 'sm' },
  { label: 'ICP', zone: 'vip', color: '#fb923c', size: 'xs' },
  { label: '\u{1F37E}', zone: 'vip', color: '#fbbf24', size: 'lg', isDrink: true },

  // ═══ DJ BOOTH (the automation & tech stack) ═══
  { label: 'DSP', zone: 'dj', color: '#60a5fa', size: 'md' },
  { label: 'SSP', zone: 'dj', color: '#38bdf8', size: 'sm' },
  { label: 'DMP', zone: 'dj', color: '#818cf8', size: 'sm' },
  { label: 'CDP', zone: 'dj', color: '#c084fc', size: 'md' },
  { label: 'UTM', zone: 'dj', color: '#94a3b8', size: 'xs' },
  { label: 'PWA', zone: 'dj', color: '#2dd4bf', size: 'xs' },
  { label: 'SaaS', zone: 'dj', color: '#a78bfa', size: 'sm' },

  // ═══ TERRACE (chill, organic, long-term plays) ═══
  { label: 'SEO', zone: 'terrace', color: '#22d3ee', size: 'md' },
  { label: 'SEA', zone: 'terrace', color: '#06b6d4', size: 'md' },
  { label: 'DA', zone: 'terrace', color: '#94a3b8', size: 'sm' },
  { label: 'DR', zone: 'terrace', color: '#64748b', size: 'sm' },
  { label: 'SERP', zone: 'terrace', color: '#38bdf8', size: 'sm' },
  { label: 'CRO', zone: 'terrace', color: '#4ade80', size: 'md' },
  { label: 'UX', zone: 'terrace', color: '#f472b6', size: 'sm' },
  { label: 'CX', zone: 'terrace', color: '#fb923c', size: 'sm' },
  { label: 'D2C', zone: 'terrace', color: '#a3e635', size: 'xs' },
  { label: 'B2C', zone: 'terrace', color: '#2dd4bf', size: 'xs' },
  { label: 'B2B', zone: 'terrace', color: '#60a5fa', size: 'xs' },

  // ═══ TOILETTE (deprecated, legacy, "feeling sick") ═══
  { label: 'UA', zone: 'toilette', color: '#6b7280', size: 'sm' },
  { label: 'ETAs', zone: 'toilette', color: '#4b5563', size: 'sm' },
  { label: 'BMM', zone: 'toilette', color: '#374151', size: 'xs' },
  { label: 'IDFA', zone: 'toilette', color: '#52525b', size: 'xs' },
  { label: 'cookies', zone: 'toilette', color: '#71717a', size: 'sm' },
  { label: '3PCD', zone: 'toilette', color: '#3f3f46', size: 'xs' },

  // ═══ extra drinks scattered around ═══
  { label: '\u{1F37A}', zone: 'terrace', color: '#f59e0b', size: 'sm', isDrink: true },
  { label: '\u{1F377}', zone: 'vip', color: '#be123c', size: 'sm', isDrink: true },
  { label: '\u{1F37B}', zone: 'dancefloor', color: '#f59e0b', size: 'md', isDrink: true },
  { label: '\u{1F378}', zone: 'smoking', color: '#06b6d4', size: 'sm', isDrink: true },
  { label: '\u{1FAD7}', zone: 'terrace', color: '#4ade80', size: 'xs', isDrink: true },

  // ═══ More bar guests (the late arrivals wave) ═══
  { label: 'KPI', zone: 'bar', color: '#ef4444', size: 'md' },
  { label: 'OKR', zone: 'vip', color: '#e879f9', size: 'sm' },
  { label: 'MQL', zone: 'entry', color: '#34d399', size: 'xs' },
  { label: 'PQL', zone: 'entry', color: '#22d3ee', size: 'xs' },
  { label: 'ARPU', zone: 'vip', color: '#fbbf24', size: 'sm' },
  { label: 'RPV', zone: 'bar', color: '#a78bfa', size: 'xs' },
  { label: 'POAS', zone: 'bar', color: '#4ade80', size: 'sm' },
  { label: 'SKU', zone: 'behind', color: '#78716c', size: 'xs' },
  { label: 'FBA', zone: 'behind', color: '#f97316', size: 'xs' },
  { label: 'BSR', zone: 'dancefloor', color: '#facc15', size: 'xs' },
  { label: 'MAP', zone: 'behind', color: '#9ca3af', size: 'xs' },
  { label: 'RFM', zone: 'dj', color: '#f472b6', size: 'xs' },
  { label: 'MOFU', zone: 'smoking', color: '#c084fc', size: 'xs', isSmoker: true },
  { label: 'DAU', zone: 'dj', color: '#60a5fa', size: 'xs' },
  { label: 'WMS', zone: 'behind', color: '#71717a', size: 'xs' },
  { label: 'GDPR', zone: 'toilette', color: '#4b5563', size: 'sm' },
  { label: 'PMF', zone: 'entry', color: '#a3e635', size: 'sm' },
  { label: 'MVP', zone: 'entry', color: '#fbbf24', size: 'xs' },
  { label: 'QS', zone: 'bar', color: '#38bdf8', size: 'xs' },
  { label: 'ECPC', zone: 'bar', color: '#f472b6', size: 'xs' },
  { label: 'VTR', zone: 'dancefloor', color: '#22d3ee', size: 'xs' },
  { label: 'CPL', zone: 'dancefloor', color: '#fb923c', size: 'xs' },
  { label: 'IS', zone: 'bar', color: '#94a3b8', size: 'xs' },
]

// ═══════════════════════════════════════════════════════════
// ZONE BOUNDING BOXES (% of container) — the bar floor plan
// ═══════════════════════════════════════════════════════════
const ZONE_BOUNDS: Record<Zone, { x: [number, number]; y: [number, number] }> = {
  behind:     { x: [2,  35], y: [2,  14] },
  bar:        { x: [5,  70], y: [16, 36] },
  entry:      { x: [72, 98], y: [2,  30] },
  dancefloor: { x: [30, 68], y: [40, 62] },
  dj:         { x: [2,  28], y: [38, 56] },
  smoking:    { x: [70, 98], y: [34, 62] },
  vip:        { x: [2,  30], y: [60, 82] },
  terrace:    { x: [32, 68], y: [66, 88] },
  toilette:   { x: [72, 98], y: [68, 88] },
}

// Scatter within zone using golden ratio
function posInZone(zone: Zone, localIndex: number): { x: number; y: number } {
  const b = ZONE_BOUNDS[zone]
  const g = 0.618033988749895
  const px = ((localIndex * g * 100) % 100) / 100
  const py = ((localIndex * g * 137.508) % 100) / 100
  return {
    x: b.x[0] + px * (b.x[1] - b.x[0]),
    y: b.y[0] + py * (b.y[1] - b.y[0]),
  }
}

// ═══════════════════════════════════════════════════════════
// SMOKE PARTICLE
// ═══════════════════════════════════════════════════════════
function SmokeParticle({ delay, x }: { delay: number; x: number }) {
  return (
    <div style={{
      position: 'absolute',
      left: `${x}px`,
      bottom: '100%',
      width: '3px',
      height: '3px',
      borderRadius: '50%',
      background: '#94a3b860',
      animation: `smokeRise ${2.5 + delay * 0.5}s ease-out ${delay}s infinite`,
      pointerEvents: 'none',
    }} />
  )
}

// ═══════════════════════════════════════════════════════════
// GUEST COMPONENT
// ═══════════════════════════════════════════════════════════
function BarGuest({ guest, globalIndex, localIndex, isCouple }: {
  guest: Guest; globalIndex: number; localIndex: number; isCouple: boolean
}) {
  const [visible, setVisible] = useState(false)
  const pos = useMemo(() => posInZone(guest.zone, localIndex), [guest.zone, localIndex])

  // Stagger: people arrive over ~12 seconds, in waves by zone
  const zoneOrder: Record<Zone, number> = {
    behind: 0, bar: 1, entry: 2, dj: 3, dancefloor: 4, smoking: 5, vip: 6, terrace: 7, toilette: 8,
  }
  const entranceDelay = zoneOrder[guest.zone] * 0.8 + localIndex * 0.15

  const driftIndex = globalIndex % 6
  const driftDuration = 10 + (globalIndex % 8) * 2
  const driftPhase = (globalIndex % 5) * 1.5

  useEffect(() => {
    const t = setTimeout(() => setVisible(true), entranceDelay * 1000)
    return () => clearTimeout(t)
  }, [entranceDelay])

  const sizeMap = { xs: '0.6rem', sm: '0.7rem', md: '0.82rem', lg: '0.95rem' }
  const padMap = { xs: '2px 5px', sm: '3px 7px', md: '5px 10px', lg: '6px 13px' }
  const isDrink = guest.isDrink

  // Couple offset: slight shift so they stand next to each other
  const coupleOffset = isCouple ? (guest.coupleWith !== undefined && guest.coupleWith > globalIndex ? -12 : 12) : 0

  return (
    <div
      style={{
        position: 'absolute',
        left: `calc(${pos.x}% + ${coupleOffset}px)`,
        top: `${pos.y}%`,
        opacity: visible ? 1 : 0,
        transform: visible ? 'scale(1) translateY(0)' : 'scale(0.2) translateY(15px)',
        transition: `opacity 0.5s ease ${entranceDelay}s, transform 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) ${entranceDelay}s`,
        animation: visible ? `drift${driftIndex} ${driftDuration}s ease-in-out ${driftPhase}s infinite` : 'none',
        pointerEvents: 'none',
        zIndex: isDrink ? 1 : guest.size === 'lg' ? 4 : guest.size === 'md' ? 3 : 2,
      }}
    >
      {/* Smoke particles for smokers */}
      {guest.isSmoker && visible && (
        <div style={{ position: 'relative' }}>
          <SmokeParticle delay={0} x={0} />
          <SmokeParticle delay={0.6} x={4} />
          <SmokeParticle delay={1.2} x={-2} />
          <SmokeParticle delay={1.8} x={6} />
          <SmokeParticle delay={0.3} x={2} />
        </div>
      )}

      {isDrink ? (
        <span style={{
          fontSize: guest.size === 'lg' ? '1.6rem' : guest.size === 'md' ? '1.2rem' : '0.9rem',
          filter: `drop-shadow(0 0 6px ${guest.color}40)`,
          opacity: 0.5,
          display: 'block',
        }}>
          {guest.label}
        </span>
      ) : (
        <span style={{
          display: 'inline-block',
          fontSize: sizeMap[guest.size],
          padding: padMap[guest.size],
          fontWeight: 800,
          fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace',
          letterSpacing: '0.04em',
          color: guest.color,
          background: `${guest.color}08`,
          border: `1px solid ${guest.color}25`,
          borderRadius: '9999px',
          boxShadow: `0 0 10px ${guest.color}20`,
          whiteSpace: 'nowrap',
          ...(guest.zone === 'toilette' ? { opacity: 0.4, filter: 'blur(0.3px)' } : {}),
        }}>
          {guest.label}
        </span>
      )}

      {/* Couple heart indicator */}
      {isCouple && guest.coupleWith !== undefined && guest.coupleWith < globalIndex && (
        <span style={{
          position: 'absolute',
          top: '-10px',
          left: '50%',
          transform: 'translateX(-50%)',
          fontSize: '0.5rem',
          opacity: 0.6,
          animation: `heartbeat 2s ease-in-out ${globalIndex * 0.3}s infinite`,
          pointerEvents: 'none',
        }}>
          {'\u2764\uFE0F'}
        </span>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════
// ZONE LABEL
// ═══════════════════════════════════════════════════════════
function ZoneLabel({ zone, label, icon, mounted }: { zone: Zone; label: string; icon: string; mounted: boolean }) {
  const b = ZONE_BOUNDS[zone]
  const x = b.x[0]
  const y = b.y[0] - 3.5

  const zoneOrder: Record<Zone, number> = {
    behind: 0, bar: 1, entry: 2, dj: 3, dancefloor: 4, smoking: 5, vip: 6, terrace: 7, toilette: 8,
  }
  const delay = zoneOrder[zone] * 0.6 + 0.5

  return (
    <div style={{
      position: 'absolute',
      left: `${x}%`,
      top: `${y}%`,
      opacity: mounted ? 0.35 : 0,
      transition: `opacity 0.8s ease ${delay}s`,
      pointerEvents: 'none',
      zIndex: 5,
    }}>
      <span style={{
        fontSize: '0.55rem',
        fontWeight: 700,
        letterSpacing: '0.15em',
        color: '#6b6280',
        textTransform: 'uppercase',
        fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace',
      }}>
        {icon} {label}
      </span>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════
// TOOL CARD
// ═══════════════════════════════════════════════════════════
function ToolCard({ tool, index, isHovered, onHover, onLeave }: {
  tool: typeof TOOLS[number]; index: number; isHovered: boolean; onHover: () => void; onLeave: () => void
}) {
  const [entered, setEntered] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setEntered(true), 100 + index * 120)
    return () => clearTimeout(timer)
  }, [index])

  const Wrapper = (tool.href.startsWith('http') ? 'a' : Link) as any

  return (
    <Wrapper href={tool.href} {...(tool.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})} onMouseEnter={onHover} onMouseLeave={onLeave} className="block group relative"
      style={{
        opacity: entered ? 1 : 0,
        transform: entered ? 'translateY(0) scale(1)' : 'translateY(30px) scale(0.95)',
        transition: `all 0.6s cubic-bezier(0.16, 1, 0.3, 1) ${index * 0.08}s`,
        textDecoration: 'none',
      }}
    >
      <div className="relative overflow-hidden rounded-2xl p-6 cursor-pointer" style={{
        background: isHovered ? `linear-gradient(145deg, ${tool.color}18, ${tool.color}08, #0c0a0f)` : 'linear-gradient(145deg, #18151f, #110f18)',
        border: `1px solid ${isHovered ? tool.color + '55' : '#2a2535'}`,
        transition: 'all 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
        boxShadow: isHovered ? `0 8px 40px ${tool.color}15, inset 0 1px 0 ${tool.color}20` : '0 2px 10px #00000030',
      }}>
        <div style={{
          position: 'absolute', top: '-40px', right: '-40px', width: '120px', height: '120px', borderRadius: '50%',
          background: `radial-gradient(circle, ${tool.color}${isHovered ? '20' : '08'}, transparent 70%)`,
          transition: 'all 0.5s ease', pointerEvents: 'none',
        }} />
        <div className="flex items-center justify-between mb-4">
          <span className="text-xs font-bold tracking-widest px-3 py-1 rounded-full" style={{
            background: `${tool.color}15`, color: tool.accent, border: `1px solid ${tool.color}30`, letterSpacing: '0.15em',
          }}>{tool.tag}</span>
          <span className="text-xs font-medium tracking-wide" style={{ color: '#6b6280' }}>{tool.strength}</span>
        </div>
        <div className="flex items-start gap-4 mb-3">
          <div className="text-3xl flex-shrink-0 mt-0.5" style={{
            filter: isHovered ? 'saturate(1.3)' : 'saturate(0.8)', transition: 'filter 0.3s ease',
          }}>{tool.icon}</div>
          <div className="min-w-0">
            <h3 className="text-lg font-bold leading-tight mb-0.5" style={{
              color: isHovered ? tool.accent : '#e8e4f0', transition: 'color 0.3s ease',
            }}>{tool.name}</h3>
            <p className="text-xs font-semibold tracking-wide" style={{ color: tool.color, opacity: 0.7 }}>{tool.subtitle}</p>
          </div>
        </div>
        <p className="text-sm leading-relaxed" style={{ color: '#9890a8', lineHeight: '1.65' }}>{tool.description}</p>
        <div className="mt-5 pt-4 flex items-center justify-between" style={{ borderTop: `1px solid ${isHovered ? tool.color + '20' : '#1f1b2a'}` }}>
          <span className="text-xs font-bold tracking-wider" style={{
            color: isHovered ? tool.accent : '#4a4458', transition: 'color 0.3s ease', letterSpacing: '0.12em',
          }}>OPEN TOOL &rarr;</span>
          <div className="w-2 h-2 rounded-full" style={{
            background: isHovered ? tool.color : '#2a2535',
            boxShadow: isHovered ? `0 0 8px ${tool.color}60` : 'none', transition: 'all 0.3s ease',
          }} />
        </div>
      </div>
    </Wrapper>
  )
}

// ═══════════════════════════════════════════════════════════
// PAGE
// ═══════════════════════════════════════════════════════════
export default function EcomBarMenu() {
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [time, setTime] = useState('')
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    const tick = () => setTime(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }))
    tick()
    const iv = setInterval(tick, 30000)
    return () => clearInterval(iv)
  }, [])

  // Pre-compute local indices per zone
  const guestsWithLocal = useMemo(() => {
    const counters: Record<Zone, number> = { bar: 0, entry: 0, behind: 0, dancefloor: 0, smoking: 0, vip: 0, toilette: 0, dj: 0, terrace: 0 }
    return GUESTS.map((g, i) => {
      const li = counters[g.zone]
      counters[g.zone]++
      return { guest: g, globalIndex: i, localIndex: li, isCouple: g.coupleWith !== undefined }
    })
  }, [])

  // 6 drift keyframes
  const driftKeyframes = useMemo(() => {
    const paths = [
      { dx: [5, -3, 7, 0],    dy: [-8, -14, -4, 0],  r: [1, -2, 2, 0] },
      { dx: [-6, 4, -8, 0],   dy: [-10, -18, -6, 0], r: [-2, 3, -1, 0] },
      { dx: [8, -5, 3, 0],    dy: [-6, -12, -3, 0],  r: [2, -1, 3, 0] },
      { dx: [-4, 7, -6, 0],   dy: [-12, -20, -8, 0], r: [-1, 2, -3, 0] },
      { dx: [6, -8, 5, 0],    dy: [-5, -10, -2, 0],  r: [3, -2, 1, 0] },
      { dx: [-7, 3, -4, 0],   dy: [-9, -16, -5, 0],  r: [-3, 1, -2, 0] },
    ]
    return paths.map((p, i) => `
      @keyframes drift${i} {
        0%, 100% { transform: translate(0, 0) rotate(0deg); }
        25% { transform: translate(${p.dx[0]}px, ${p.dy[0]}px) rotate(${p.r[0]}deg); }
        50% { transform: translate(${p.dx[1]}px, ${p.dy[1]}px) rotate(${p.r[1]}deg); }
        75% { transform: translate(${p.dx[2]}px, ${p.dy[2]}px) rotate(${p.r[2]}deg); }
      }
    `).join('\n')
  }, [])

  return (
    <div className="min-h-screen relative overflow-hidden"
      style={{ background: 'radial-gradient(ellipse at 20% 0%, #1a1025 0%, #0c0a10 50%, #080610 100%)' }}
    >
      <style>{`
        @keyframes barSlide { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        @keyframes pulse { 0%, 100% { opacity: 0.6; } 50% { opacity: 1; } }
        @keyframes smokeRise {
          0% { transform: translateY(0) scale(1); opacity: 0.5; }
          50% { transform: translateY(-18px) translateX(3px) scale(1.8); opacity: 0.3; }
          100% { transform: translateY(-36px) translateX(-2px) scale(2.5); opacity: 0; }
        }
        @keyframes heartbeat {
          0%, 100% { transform: translateX(-50%) scale(1); }
          50% { transform: translateX(-50%) scale(1.3); }
        }
        ${driftKeyframes}
      `}</style>

      {/* Grain */}
      <div className="absolute inset-0 pointer-events-none" style={{
        backgroundImage: 'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 256 256\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.9\' numOctaves=\'4\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\' opacity=\'0.03\'/%3E%3C/svg%3E")',
        opacity: 0.5,
      }} />

      {/* ═══════ HEADER ═══════ */}
      <header className="relative z-10 max-w-6xl mx-auto px-6 pt-10 pb-4">
        <div className="flex items-center justify-between mb-10">
          <div style={{
            opacity: mounted ? 1 : 0, transform: mounted ? 'translateX(0)' : 'translateX(-20px)',
            transition: 'all 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.2s',
          }}>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-9 h-9 rounded-lg flex items-center justify-center font-black text-sm"
                style={{ background: 'linear-gradient(135deg, #f59e0b, #ef4444)', color: '#0c0a10' }}>E</div>
              <h1 className="text-2xl font-black tracking-tight" style={{ color: '#f0ecf6' }}>
                E-com<span style={{ color: '#f59e0b' }}>Bar</span>
              </h1>
            </div>
            <p className="text-xs tracking-widest font-medium ml-12" style={{ color: '#5a5270', letterSpacing: '0.2em' }}>
              PERFORMANCE TOOLS ON TAP
            </p>
          </div>
          <div className="text-right" style={{ opacity: mounted ? 1 : 0, transition: 'opacity 0.6s ease 0.5s' }}>
            <div className="text-xs font-mono tracking-wider mb-1" style={{ color: '#4a4260' }}>{time}</div>
            <div className="flex items-center gap-2 justify-end">
              <div className="w-1.5 h-1.5 rounded-full" style={{
                background: '#10b981', boxShadow: '0 0 6px #10b98160', animation: 'pulse 2s ease-in-out infinite',
              }} />
              <span className="text-xs font-semibold tracking-wider" style={{ color: '#10b981', letterSpacing: '0.1em' }}>BAR OPEN</span>
            </div>
          </div>
        </div>

        {/* ═══════ HERO — 2 col ═══════ */}
        <div className="flex flex-col lg:flex-row lg:items-start lg:gap-6">

          {/* LEFT — copy */}
          <div className="flex-shrink-0 lg:max-w-md" style={{
            opacity: mounted ? 1 : 0, transform: mounted ? 'translateY(0)' : 'translateY(20px)',
            transition: 'all 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.4s',
          }}>
            <h2 className="text-4xl md:text-5xl font-black leading-tight mb-3" style={{ color: '#f0ecf6' }}>
              Pick your poison.<br />
              <span style={{ color: '#f59e0b', textShadow: '0 0 7px #f59e0b44, 0 0 20px #f59e0b22' }}>
                Pay with performance.
              </span>
            </h2>
            <p className="text-base max-w-xl leading-relaxed" style={{ color: '#7a7290' }}>
              Every tool runs client-side. Upload your exports, get instant diagnostics. No login, no API keys, no data leaves your browser.
            </p>
          </div>

          {/* RIGHT — THE BAR SCENE */}
          <div className="relative flex-1 mt-10 lg:mt-0" style={{
            minHeight: '380px', opacity: mounted ? 1 : 0, transition: 'opacity 1s ease 0.4s',
          }}>
            {/* Ambient glow */}
            <div className="absolute inset-0 pointer-events-none" style={{
              background: 'radial-gradient(ellipse at 40% 35%, #f59e0b05 0%, transparent 50%), radial-gradient(ellipse at 75% 55%, #8b5cf605 0%, transparent 40%)',
            }} />

            {/* Zone labels */}
            <ZoneLabel zone="behind" label="Behind the bar" icon="\u{1F3ED}" mounted={mounted} />
            <ZoneLabel zone="bar" label="At the bar" icon="\u{1FAB5}" mounted={mounted} />
            <ZoneLabel zone="entry" label="Entry" icon="\u{1F6AA}" mounted={mounted} />
            <ZoneLabel zone="dancefloor" label="Dancefloor" icon="\u{1F57A}" mounted={mounted} />
            <ZoneLabel zone="dj" label="DJ booth" icon="\u{1F3B6}" mounted={mounted} />
            <ZoneLabel zone="smoking" label="Smoking area" icon="\u{1F6AC}" mounted={mounted} />
            <ZoneLabel zone="vip" label="VIP lounge" icon="\u{2B50}" mounted={mounted} />
            <ZoneLabel zone="terrace" label="Terrace" icon="\u{1F33F}" mounted={mounted} />
            <ZoneLabel zone="toilette" label="Toilette" icon="\u{1F6BD}" mounted={mounted} />

            {/* Bar counter line */}
            <div style={{
              position: 'absolute', left: '5%', right: '30%', top: '37%', height: '1px',
              background: 'linear-gradient(90deg, transparent, #f59e0b20, #f59e0b15, transparent)',
              opacity: mounted ? 1 : 0, transition: 'opacity 1s ease 1s',
            }} />

            {/* All guests */}
            {guestsWithLocal.map(({ guest, globalIndex, localIndex, isCouple }) => (
              <BarGuest
                key={`g-${globalIndex}`}
                guest={guest}
                globalIndex={globalIndex}
                localIndex={localIndex}
                isCouple={isCouple}
              />
            ))}
          </div>
        </div>

        {/* Bar line divider */}
        <div className="mt-8 h-px" style={{
          background: 'linear-gradient(90deg, #f59e0b40, #8b5cf620, transparent)',
          transformOrigin: 'left',
          animation: mounted ? 'barSlide 1.2s cubic-bezier(0.16, 1, 0.3, 1) 0.6s both' : 'none',
        }} />
      </header>

      {/* ═══════ MENU GRID ═══════ */}
      <main className="relative z-10 max-w-6xl mx-auto px-6 py-10">
        <div className="flex items-center gap-4 mb-8" style={{ opacity: mounted ? 1 : 0, transition: 'opacity 0.6s ease 0.8s' }}>
          <span className="text-xs font-bold tracking-widest" style={{ color: '#4a4260', letterSpacing: '0.2em' }}>THE MENU</span>
          <div className="flex-1 h-px" style={{ background: '#1f1b2a' }} />
          <span className="text-xs font-medium" style={{ color: '#3a3450' }}>{TOOLS.length} tools</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {TOOLS.map((tool, i) => (
            <ToolCard key={tool.id} tool={tool} index={i}
              isHovered={hoveredId === tool.id}
              onHover={() => setHoveredId(tool.id)}
              onLeave={() => setHoveredId(null)}
            />
          ))}
        </div>
      </main>

      {/* ═══════ FOOTER ═══════ */}
      <footer className="relative z-10 max-w-6xl mx-auto px-6 pb-10 pt-6">
        <div className="h-px mb-6" style={{ background: 'linear-gradient(90deg, transparent, #2a253540, transparent)' }} />
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-xs" style={{ color: '#3a3450' }}>
            E-comBar &mdash; Built for paid performance specialists who don&apos;t have time for bullshit dashboards.
          </p>
          <div className="flex items-center gap-6">
            <Link href="https://ember-pa.cz/en" className="text-xs font-medium hover:underline" style={{ color: '#5a5270' }}>Ember PA</Link>
            <Link href="/barometr" className="text-xs font-medium hover:underline" style={{ color: '#5a5270' }}>Barometr</Link>
            <Link href="/admin" className="text-xs font-medium hover:underline" style={{ color: '#5a5270' }}>Admin</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
