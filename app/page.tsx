'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'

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
        {/* Glow orb */}
        <div
          style={{
            position: 'absolute',
            top: '-40px',
            right: '-40px',
            width: '120px',
            height: '120px',
            borderRadius: '50%',
            background: `radial-gradient(circle, ${tool.color}${isHovered ? '20' : '08'}, transparent 70%)`,
            transition: 'all 0.5s ease',
            pointerEvents: 'none',
          }}
        />

        {/* Tag badge */}
        <div className="flex items-center justify-between mb-4">
          <span
            className="text-xs font-bold tracking-widest px-3 py-1 rounded-full"
            style={{
              background: `${tool.color}15`,
              color: tool.accent,
              border: `1px solid ${tool.color}30`,
              letterSpacing: '0.15em',
            }}
          >
            {tool.tag}
          </span>
          <span className="text-xs font-medium tracking-wide" style={{ color: '#6b6280' }}>
            {tool.strength}
          </span>
        </div>

        {/* Icon + Name */}
        <div className="flex items-start gap-4 mb-3">
          <div
            className="text-3xl flex-shrink-0 mt-0.5"
            style={{
              filter: isHovered ? 'saturate(1.3)' : 'saturate(0.8)',
              transition: 'filter 0.3s ease',
            }}
          >
            {tool.icon}
          </div>
          <div className="min-w-0">
            <h3
              className="text-lg font-bold leading-tight mb-0.5"
              style={{
                color: isHovered ? tool.accent : '#e8e4f0',
                transition: 'color 0.3s ease',
              }}
            >
              {tool.name}
            </h3>
            <p className="text-xs font-semibold tracking-wide" style={{ color: tool.color, opacity: 0.7 }}>
              {tool.subtitle}
            </p>
          </div>
        </div>

        {/* Description */}
        <p className="text-sm leading-relaxed" style={{ color: '#9890a8', lineHeight: '1.65' }}>
          {tool.description}
        </p>

        {/* Bottom bar */}
        <div
          className="mt-5 pt-4 flex items-center justify-between"
          style={{ borderTop: `1px solid ${isHovered ? tool.color + '20' : '#1f1b2a'}` }}
        >
          <span
            className="text-xs font-bold tracking-wider"
            style={{
              color: isHovered ? tool.accent : '#4a4458',
              transition: 'color 0.3s ease',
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

  return (
    <div
      className="min-h-screen relative overflow-hidden"
      style={{ background: 'radial-gradient(ellipse at 20% 0%, #1a1025 0%, #0c0a10 50%, #080610 100%)' }}
    >
      <style>{`
        @keyframes floatUp {
          0%, 100% { transform: translateY(0) scale(1); opacity: 0.15; }
          50% { transform: translateY(-60px) scale(1.5); opacity: 0.35; }
        }
        @keyframes barSlide {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 0.6; }
          50% { opacity: 1; }
        }
      `}</style>

      {/* Ambient particles */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {Array.from({ length: 20 }).map((_, i) => (
          <div
            key={i}
            style={{
              position: 'absolute',
              width: '2px',
              height: '2px',
              borderRadius: '50%',
              background: TOOLS[i % TOOLS.length].color,
              opacity: 0.3,
              left: `${(i * 17 + 5) % 100}%`,
              top: `${(i * 23 + 10) % 100}%`,
              animation: `floatUp ${6 + (i % 5) * 1.6}s ease-in-out ${i * 0.4}s infinite`,
              pointerEvents: 'none',
            }}
          />
        ))}
      </div>

      {/* Grain overlay */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: 'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 256 256\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.9\' numOctaves=\'4\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\' opacity=\'0.03\'/%3E%3C/svg%3E")',
          opacity: 0.5,
        }}
      />

      {/* HEADER */}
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
            <p
              className="text-xs tracking-widest font-medium ml-12"
              style={{ color: '#5a5270', letterSpacing: '0.2em' }}
            >
              PERFORMANCE TOOLS ON TAP
            </p>
          </div>

          <div className="text-right" style={{ opacity: mounted ? 1 : 0, transition: 'opacity 0.6s ease 0.5s' }}>
            <div className="text-xs font-mono tracking-wider mb-1" style={{ color: '#4a4260' }}>
              {time}
            </div>
            <div className="flex items-center gap-2 justify-end">
              <div
                className="w-1.5 h-1.5 rounded-full"
                style={{
                  background: '#10b981',
                  boxShadow: '0 0 6px #10b98160',
                  animation: 'pulse 2s ease-in-out infinite',
                }}
              />
              <span className="text-xs font-semibold tracking-wider" style={{ color: '#10b981', letterSpacing: '0.1em' }}>
                BAR OPEN
              </span>
            </div>
          </div>
        </div>

        {/* Hero */}
        <div style={{
          opacity: mounted ? 1 : 0,
          transform: mounted ? 'translateY(0)' : 'translateY(20px)',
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

        <div
          className="mt-8 h-px"
          style={{
            background: 'linear-gradient(90deg, #f59e0b40, #8b5cf620, transparent)',
            transformOrigin: 'left',
            animation: mounted ? 'barSlide 1.2s cubic-bezier(0.16, 1, 0.3, 1) 0.6s both' : 'none',
          }}
        />
      </header>

      {/* MENU GRID */}
      <main className="relative z-10 max-w-6xl mx-auto px-6 py-10">
        <div className="flex items-center gap-4 mb-8" style={{ opacity: mounted ? 1 : 0, transition: 'opacity 0.6s ease 0.8s' }}>
          <span className="text-xs font-bold tracking-widest" style={{ color: '#4a4260', letterSpacing: '0.2em' }}>
            THE MENU
          </span>
          <div className="flex-1 h-px" style={{ background: '#1f1b2a' }} />
          <span className="text-xs font-medium" style={{ color: '#3a3450' }}>
            {TOOLS.length} tools
          </span>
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

      {/* FOOTER */}
      <footer className="relative z-10 max-w-6xl mx-auto px-6 pb-10 pt-6">
        <div className="h-px mb-6" style={{ background: 'linear-gradient(90deg, transparent, #2a253540, transparent)' }} />
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-xs" style={{ color: '#3a3450' }}>
            E-comBar &mdash; Built for paid performance specialists who don&apos;t have time for bullshit dashboards.
          </p>
          <div className="flex items-center gap-6">
            <Link href="/barometr" className="text-xs font-medium hover:underline" style={{ color: '#5a5270' }}>
              Barometr
            </Link>
            <Link href="/admin" className="text-xs font-medium hover:underline" style={{ color: '#5a5270' }}>
              Admin
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
