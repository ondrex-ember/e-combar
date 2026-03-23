'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'

// ═══════════════════════════════════════════════════════════
// TOOLS CONFIG
// ═══════════════════════════════════════════════════════════
const TOOLS = [
  {
    id: 'barometr',
    name: 'Barometr Shot',
    subtitle: 'E-shop Sentiment Audit',
    description: 'Public leaderboard scoring e-shops on customer sentiment. Who\'s pouring quality, who\'s watering it down.',
    icon: '\u{1F321}\uFE0F',
    color: '#f59e0b',
    accent: '#fbbf24',
    tag: 'SIGNATURE',
    strength: 'Strong',
    href: '/barometr',
  },
  {
    id: 'ads-analyzer',
    name: 'Copy Negroni',
    subtitle: 'Ad Copy Analyzer',
    description: 'Upload your ad-level export. Classifies copy by Tone, Brand Presence, and surfaces top-performing assets across 12 languages.',
    icon: '\u270D\uFE0F',
    color: '#8b5cf6',
    accent: '#a78bfa',
    tag: 'BESTSELLER',
    strength: 'Bold',
    href: '/ads-analyzer',
  },
  {
    id: 'feed-analyzer',
    name: 'Feed Martini',
    subtitle: 'Shopping Feed Auditor',
    description: 'Drop your Google Shopping XML feed. Instant quality score, missing attributes, title optimization, and disapproval risk detection.',
    icon: '\u{1F6CD}\uFE0F',
    color: '#10b981',
    accent: '#34d399',
    tag: 'CLASSIC',
    strength: 'Dry',
    href: '/feed-analyzer',
  },
  {
    id: 'display-analyzer',
    name: 'Display Old Fashioned',
    subtitle: 'Display Ads Analyzer',
    description: 'Viewability scoring, banner size performance, audience breakdown, device splits \u2014 awareness campaigns dissected to the last impression.',
    icon: '\u{1F5BC}\uFE0F',
    color: '#ec4899',
    accent: '#f472b6',
    tag: 'SMOOTH',
    strength: 'Neat',
    href: '/display-analyzer',
  },
  {
    id: 'demography-analyzer',
    name: 'Demo Daiquiri',
    subtitle: 'Demography Analyzer',
    description: 'Multi-dimensional breakdown: age, gender, device, day-of-week, city-level performance. Three CSV uploads, one dashboard.',
    icon: '\u{1F465}',
    color: '#06b6d4',
    accent: '#22d3ee',
    tag: 'FRESH',
    strength: 'Light',
    href: '/demography-analyzer',
  },
  {
    id: 'yoy-analyzer',
    name: 'YoY Whiskey Sour',
    subtitle: 'Deep YoY Performance Audit',
    description: 'Day-by-day campaign diagnostics. Finds exactly why you\'re losing money \u2014 collapsing CVR, auction inflation, shrinking baskets. No excuses.',
    icon: '\u{1F4C9}',
    color: '#ef4444',
    accent: '#f87171',
    tag: 'HOUSE SPECIAL',
    strength: 'Double',
    href: '/yoy-analyzer',
  },
]

// ═══════════════════════════════════════════════════════════
// FLOATING ITEMS — PPC terms + Bar drinks
// ═══════════════════════════════════════════════════════════
interface FloatingItem {
  label: string
  type: 'metric' | 'drink'
  color: string
  glow: string
  size: 'sm' | 'md' | 'lg'
}

const FLOATING_ITEMS: FloatingItem[] = [
  // PPC / Performance terms
  { label: 'ROAS', type: 'metric', color: '#10b981', glow: '#10b98140', size: 'lg' },
  { label: 'CPA', type: 'metric', color: '#8b5cf6', glow: '#8b5cf640', size: 'md' },
  { label: 'PPC', type: 'metric', color: '#f59e0b', glow: '#f59e0b40', size: 'lg' },
  { label: 'SEA', type: 'metric', color: '#06b6d4', glow: '#06b6d440', size: 'md' },
  { label: 'SEO', type: 'metric', color: '#22d3ee', glow: '#22d3ee40', size: 'sm' },
  { label: 'LTV', type: 'metric', color: '#a78bfa', glow: '#a78bfa40', size: 'sm' },
  { label: 'AOV', type: 'metric', color: '#34d399', glow: '#34d39940', size: 'md' },
  { label: 'PNO', type: 'metric', color: '#fb923c', glow: '#fb923c40', size: 'sm' },
  { label: 'TOFU', type: 'metric', color: '#818cf8', glow: '#818cf840', size: 'sm' },
  { label: 'BOFU', type: 'metric', color: '#f472b6', glow: '#f472b640', size: 'sm' },
  { label: 'CTR', type: 'metric', color: '#fbbf24', glow: '#fbbf2440', size: 'md' },
  { label: 'Content', type: 'metric', color: '#94a3b8', glow: '#94a3b840', size: 'sm' },
  { label: 'Analytics', type: 'metric', color: '#60a5fa', glow: '#60a5fa40', size: 'sm' },
  // Bar drinks
  { label: '\u{1F37A}', type: 'drink', color: '#f59e0b', glow: '#f59e0b30', size: 'lg' },
  { label: '\u{1F377}', type: 'drink', color: '#be123c', glow: '#be123c30', size: 'md' },
  { label: '\u{1F378}', type: 'drink', color: '#06b6d4', glow: '#06b6d430', size: 'md' },
  { label: '\u{1F943}', type: 'drink', color: '#d97706', glow: '#d9770630', size: 'sm' },
  { label: '\u{1F379}', type: 'drink', color: '#ec4899', glow: '#ec489930', size: 'sm' },
]

// Deterministic pseudo-random positions seeded by index (golden ratio scatter)
function seededPosition(i: number) {
  const golden = 0.618033988749895
  const x = ((i * golden * 100) % 80) + 10
  const y = ((i * golden * 137.5) % 70) + 10
  return { x, y }
}

// ═══════════════════════════════════════════════════════════
// FLOATING ELEMENT
// ═══════════════════════════════════════════════════════════
function FloatingElement({ item, index }: { item: FloatingItem; index: number }) {
  const [visible, setVisible] = useState(false)
  const pos = useMemo(() => seededPosition(index), [index])

  const duration = 8 + (index % 7) * 2.5
  const entranceDelay = index * 0.3
  const animPhase = (index % 5) * 1.8

  const sizeMap = { sm: '0.7rem', md: '0.85rem', lg: '1rem' }
  const paddingMap = { sm: '4px 8px', md: '6px 12px', lg: '8px 16px' }

  useEffect(() => {
    const t = setTimeout(() => setVisible(true), entranceDelay * 1000)
    return () => clearTimeout(t)
  }, [entranceDelay])

  const isDrink = item.type === 'drink'

  return (
    <div
      style={{
        position: 'absolute',
        left: `${pos.x}%`,
        top: `${pos.y}%`,
        opacity: visible ? 1 : 0,
        transform: visible ? 'scale(1)' : 'scale(0.3)',
        transition: `opacity 0.8s ease ${entranceDelay}s, transform 0.8s cubic-bezier(0.34, 1.56, 0.64, 1) ${entranceDelay}s`,
        animation: visible ? `itemFloat${index % 5} ${duration}s ease-in-out ${animPhase}s infinite` : 'none',
        pointerEvents: 'none',
        zIndex: isDrink ? 1 : 2,
      }}
    >
      {isDrink ? (
        <span
          style={{
            fontSize: item.size === 'lg' ? '2.2rem' : item.size === 'md' ? '1.7rem' : '1.3rem',
            filter: `drop-shadow(0 0 8px ${item.glow})`,
            opacity: 0.55,
            display: 'block',
          }}
        >
          {item.label}
        </span>
      ) : (
        <span
          style={{
            display: 'inline-block',
            fontSize: sizeMap[item.size],
            padding: paddingMap[item.size],
            fontWeight: 800,
            fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace',
            letterSpacing: '0.05em',
            color: item.color,
            background: `${item.color}0a`,
            border: `1px solid ${item.color}30`,
            borderRadius: '9999px',
            boxShadow: `0 0 12px ${item.glow}, inset 0 0 6px ${item.color}08`,
            whiteSpace: 'nowrap',
          }}
        >
          {item.label}
        </span>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════
// TOOL CARD
// ═══════════════════════════════════════════════════════════
function ToolCard({ tool, index, isHovered, onHover, onLeave }: {
  tool: typeof TOOLS[number]
  index: number
  isHovered: boolean
  onHover: () => void
  onLeave: () => void
}) {
  const [entered, setEntered] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setEntered(true), 100 + index * 120)
    return () => clearTimeout(timer)
  }, [index])

  return (
    <Link
      href={tool.href}
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
      className="block group relative"
      style={{
        opacity: entered ? 1 : 0,
        transform: entered ? 'translateY(0) scale(1)' : 'translateY(30px) scale(0.95)',
        transition: `all 0.6s cubic-bezier(0.16, 1, 0.3, 1) ${index * 0.08}s`,
        textDecoration: 'none',
      }}
    >
      <div
        className="relative overflow-hidden rounded-2xl p-6 cursor-pointer"
        style={{
          background: isHovered
            ? `linear-gradient(145deg, ${tool.color}18, ${tool.color}08, #0c0a0f)`
            : 'linear-gradient(145deg, #18151f, #110f18)',
          border: `1px solid ${isHovered ? tool.color + '55' : '#2a2535'}`,
          transition: 'all 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
          boxShadow: isHovered
            ? `0 8px 40px ${tool.color}15, inset 0 1px 0 ${tool.color}20`
            : '0 2px 10px #00000030',
        }}
      >
        <div
          style={{
            position: 'absolute', top: '-40px', right: '-40px', width: '120px', height: '120px',
            borderRadius: '50%',
            background: `radial-gradient(circle, ${tool.color}${isHovered ? '20' : '08'}, transparent 70%)`,
            transition: 'all 0.5s ease', pointerEvents: 'none',
          }}
        />

        <div className="flex items-center justify-between mb-4">
          <span
            className="text-xs font-bold tracking-widest px-3 py-1 rounded-full"
            style={{
              background: `${tool.color}15`, color: tool.accent,
              border: `1px solid ${tool.color}30`, letterSpacing: '0.15em',
            }}
          >
            {tool.tag}
          </span>
          <span className="text-xs font-medium tracking-wide" style={{ color: '#6b6280' }}>
            {tool.strength}
          </span>
        </div>

        <div className="flex items-start gap-4 mb-3">
          <div
            className="text-3xl flex-shrink-0 mt-0.5"
            style={{ filter: isHovered ? 'saturate(1.3)' : 'saturate(0.8)', transition: 'filter 0.3s ease' }}
          >
            {tool.icon}
          </div>
          <div className="min-w-0">
            <h3
              className="text-lg font-bold leading-tight mb-0.5"
              style={{ color: isHovered ? tool.accent : '#e8e4f0', transition: 'color 0.3s ease' }}
            >
              {tool.name}
            </h3>
            <p className="text-xs font-semibold tracking-wide" style={{ color: tool.color, opacity: 0.7 }}>
              {tool.subtitle}
            </p>
          </div>
        </div>

        <p className="text-sm leading-relaxed" style={{ color: '#9890a8', lineHeight: '1.65' }}>
          {tool.description}
        </p>

        <div
          className="mt-5 pt-4 flex items-center justify-between"
          style={{ borderTop: `1px solid ${isHovered ? tool.color + '20' : '#1f1b2a'}` }}
        >
          <span
            className="text-xs font-bold tracking-wider"
            style={{
              color: isHovered ? tool.accent : '#4a4458', transition: 'color 0.3s ease',
              letterSpacing: '0.12em',
            }}
          >
            OPEN TOOL &rarr;
          </span>
          <div
            className="w-2 h-2 rounded-full"
            style={{
              background: isHovered ? tool.color : '#2a2535',
              boxShadow: isHovered ? `0 0 8px ${tool.color}60` : 'none',
              transition: 'all 0.3s ease',
            }}
          />
        </div>
      </div>
    </Link>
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
    const tick = () => {
      const now = new Date()
      setTime(now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }))
    }
    tick()
    const iv = setInterval(tick, 30000)
    return () => clearInterval(iv)
  }, [])

  // 5 unique float trajectories — different drift paths and rotations
  const floatKeyframes = useMemo(() => {
    const paths = [
      { dx1: 8,  dy1: -15, dx2: -6,  dy2: 8,  r1: 2,   r2: -3  },
      { dx1: 12, dy1: -20, dx2: -10, dy2: 12, r1: -3,  r2: 4   },
      { dx1: 6,  dy1: -10, dx2: -12, dy2: 6,  r1: 4,   r2: -2  },
      { dx1: 14, dy1: -25, dx2: -4,  dy2: 14, r1: -2,  r2: 5   },
      { dx1: 10, dy1: -18, dx2: -8,  dy2: 10, r1: 3,   r2: -4  },
    ]
    return paths.map((p, i) => `
      @keyframes itemFloat${i} {
        0%, 100% { transform: translate(0, 0) rotate(0deg); }
        25% { transform: translate(${p.dx1}px, ${p.dy1}px) rotate(${p.r1}deg); }
        50% { transform: translate(${p.dx2}px, ${p.dy1 + p.dy2}px) rotate(${p.r2}deg); }
        75% { transform: translate(${p.dx1 + p.dx2}px, ${p.dy2}px) rotate(${p.r1}deg); }
      }
    `).join('\n')
  }, [])

  return (
    <div
      className="min-h-screen relative overflow-hidden"
      style={{ background: 'radial-gradient(ellipse at 20% 0%, #1a1025 0%, #0c0a10 50%, #080610 100%)' }}
    >
      {/* Keyframes */}
      <style>{`
        @keyframes barSlide { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        @keyframes pulse { 0%, 100% { opacity: 0.6; } 50% { opacity: 1; } }
        ${floatKeyframes}
      `}</style>

      {/* Grain */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: 'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 256 256\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.9\' numOctaves=\'4\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\' opacity=\'0.03\'/%3E%3C/svg%3E")',
          opacity: 0.5,
        }}
      />

      {/* ═══════ HEADER ═══════ */}
      <header className="relative z-10 max-w-6xl mx-auto px-6 pt-10 pb-4">
        <div className="flex items-center justify-between mb-10">
          <div style={{
            opacity: mounted ? 1 : 0,
            transform: mounted ? 'translateX(0)' : 'translateX(-20px)',
            transition: 'all 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.2s',
          }}>
            <div className="flex items-center gap-3 mb-1">
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center font-black text-sm"
                style={{ background: 'linear-gradient(135deg, #f59e0b, #ef4444)', color: '#0c0a10' }}
              >
                E
              </div>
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
                background: '#10b981', boxShadow: '0 0 6px #10b98160',
                animation: 'pulse 2s ease-in-out infinite',
              }} />
              <span className="text-xs font-semibold tracking-wider" style={{ color: '#10b981', letterSpacing: '0.1em' }}>
                BAR OPEN
              </span>
            </div>
          </div>
        </div>

        {/* ═══════ HERO — 2 col desktop, stacked mobile ═══════ */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:gap-8">

          {/* LEFT — tagline + description */}
          <div
            className="flex-shrink-0 lg:max-w-lg"
            style={{
              opacity: mounted ? 1 : 0,
              transform: mounted ? 'translateY(0)' : 'translateY(20px)',
              transition: 'all 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.4s',
            }}
          >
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

          {/* RIGHT — floating cloud of PPC terms + drinks */}
          <div
            className="relative flex-1 mt-10 lg:mt-0"
            style={{
              minHeight: '280px',
              opacity: mounted ? 1 : 0,
              transition: 'opacity 1.2s ease 0.6s',
            }}
          >
            {/* Ambient radial glow */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ background: 'radial-gradient(ellipse at 50% 50%, #f59e0b06 0%, transparent 60%)' }}
            />
            {FLOATING_ITEMS.map((item, i) => (
              <FloatingElement key={`float-${i}`} item={item} index={i} />
            ))}
          </div>
        </div>

        {/* Bar line */}
        <div
          className="mt-8 h-px"
          style={{
            background: 'linear-gradient(90deg, #f59e0b40, #8b5cf620, transparent)',
            transformOrigin: 'left',
            animation: mounted ? 'barSlide 1.2s cubic-bezier(0.16, 1, 0.3, 1) 0.6s both' : 'none',
          }}
        />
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
            <ToolCard
              key={tool.id}
              tool={tool}
              index={i}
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
            <Link href="/barometr" className="text-xs font-medium hover:underline" style={{ color: '#5a5270' }}>Barometr</Link>
            <Link href="/admin" className="text-xs font-medium hover:underline" style={{ color: '#5a5270' }}>Admin</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
