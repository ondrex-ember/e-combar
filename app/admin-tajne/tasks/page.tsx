'use client'

import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

// ─── Types ────────────────────────────────────────────────────────────────────
type Status = 'draft' | 'active' | 'inactive' | 'completed'

interface Project {
  id: string
  name: string
  description: string | null
  goals: string | null
  principles: string | null
  url: string | null
  start_date: string | null
  due_date: string | null
  status: Status
  tags: string[]
  created_at: string
  updated_at: string
}

interface Task {
  id: string
  project_id: string
  name: string
  done: boolean
  priority: 1 | 2 | 3
  due_date: string | null
  sort_order: number
}

interface Milestone {
  id: string
  project_id: string
  name: string
  done: boolean
  date: string | null
}

interface Note {
  id: string
  project_id: string
  type: 'general' | 'llm'
  content: string
}

interface TaskCounts { total: number; done: number }

// ─── Color tokens ─────────────────────────────────────────────────────────────
const C = {
  a50:'#FAEEDA', a100:'#FAC775', a400:'#BA7517', a600:'#854F0B', a800:'#412402',
  g50:'#F1EFE8',  g100:'#D3D1C7', g400:'#888780', g600:'#5F5E5A', g900:'#2C2C2A',
  t50:'#E1F5EE',  t400:'#1D9E75', t800:'#04342C',
  c50:'#FAECE7',  c400:'#D85A30', c800:'#4A1B0C',
  gr50:'#EAF3DE', gr400:'#639922', gr800:'#173404',
  p50:'#EEEDFE',  p400:'#7F77DD', p800:'#26215C',
  b50:'#E6F1FB',  b400:'#378ADD', b800:'#042C53',
} as const

const STATUS_COLORS: Record<Status, { bg: string; color: string }> = {
  draft:     { bg: C.p50,  color: C.p800 },
  active:    { bg: C.t50,  color: C.t800 },
  inactive:  { bg: C.g50,  color: C.g600 },
  completed: { bg: C.gr50, color: C.gr800 },
}

const PRIORITY_COLORS: Record<number, string> = { 1: C.c400, 2: C.a400, 3: C.g400 }

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmtDate(d: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' })
}

function isOverdue(due: string | null, status: Status) {
  if (!due || status === 'completed') return false
  return new Date(due) < new Date()
}

function taskProgress(tasks: Task[]) {
  if (!tasks.length) return 0
  return Math.round((tasks.filter(t => t.done).length / tasks.length) * 100)
}

function useIsMobile() {
  const [mobile, setMobile] = useState(false)
  useEffect(() => {
    const check = () => setMobile(window.innerWidth < 768)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])
  return mobile
}

// ─── CSV helpers ──────────────────────────────────────────────────────────────
function exportCSV(projects: Project[]) {
  const headers = ['name','description','goals','principles','url','start_date','due_date','status','tags']
  const rows = projects.map(p => [
    p.name, p.description ?? '', p.goals ?? '', p.principles ?? '',
    p.url ?? '', p.start_date ?? '', p.due_date ?? '',
    p.status, (p.tags ?? []).join('|'),
  ].map(v => `"${String(v).replace(/"/g,'""')}"`).join(','))
  const csv = [headers.join(','), ...rows].join('\n')
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = `ecombar-projects-${Date.now()}.csv`; a.click()
  URL.revokeObjectURL(url)
}

function parseCSV(text: string): Partial<Project>[] {
  const lines = text.trim().split('\n')
  if (lines.length < 2) return []
  const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g,''))
  return lines.slice(1).map(line => {
    const vals = line.match(/(".*?"|[^,]+|(?<=,)(?=,)|(?<=,)$|^(?=,))/g) ?? []
    const obj: Record<string, string> = {}
    headers.forEach((h, i) => { obj[h] = (vals[i] ?? '').replace(/^"|"$/g,'').replace(/""/g,'"') })
    return {
      name:        obj.name        || 'Untitled',
      description: obj.description || null,
      goals:       obj.goals       || null,
      principles:  obj.principles  || null,
      url:         obj.url         || null,
      start_date:  obj.start_date  || null,
      due_date:    obj.due_date    || null,
      status:      (['draft','active','inactive','completed'].includes(obj.status) ? obj.status : 'draft') as Status,
      tags:        obj.tags ? obj.tags.split('|').filter(Boolean) : [],
    }
  })
}

// ─── Shared UI atoms ──────────────────────────────────────────────────────────
function Pill({ status }: { status: Status }) {
  const { bg, color } = STATUS_COLORS[status]
  return (
    <span style={{
      fontFamily: 'var(--font-mono, monospace)', fontSize: 9, textTransform: 'uppercase',
      letterSpacing: '0.08em', padding: '3px 9px', borderRadius: 20,
      background: bg, color, fontWeight: 500, whiteSpace: 'nowrap',
    }}>{status}</span>
  )
}

function Tag({ label }: { label: string }) {
  return (
    <span style={{
      fontFamily: 'var(--font-mono, monospace)', fontSize: 9, padding: '2px 7px',
      borderRadius: 3, background: C.a50, color: C.a600, letterSpacing: '0.05em',
    }}>{label}</span>
  )
}

function MonoLabel({ children }: { children: React.ReactNode }) {
  return (
    <span style={{
      fontFamily: 'var(--font-mono, monospace)', fontSize: 10,
      textTransform: 'uppercase', letterSpacing: '0.09em',
      color: '#64748b', fontWeight: 500,
    }}>{children}</span>
  )
}

function PanelCard({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ background: '#1e293b', border: '0.5px solid #1e293b', borderRadius: 12, padding: '1rem', ...style }}>
      {children}
    </div>
  )
}

function PanelHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.875rem', borderBottom: '0.5px solid #334155', paddingBottom: '0.75rem' }}>
      <MonoLabel>{title}</MonoLabel>
      {action}
    </div>
  )
}

function SmallBtn({ onClick, children, color, danger }: { onClick: () => void; children: React.ReactNode; color?: string; danger?: boolean }) {
  return (
    <button onClick={onClick} style={{
      fontFamily: 'var(--font-mono, monospace)', fontSize: 10,
      background: 'none',
      border: `0.5px solid ${danger ? '#7f1d1d' : '#334155'}`,
      borderRadius: 8, padding: '3px 10px', cursor: 'pointer',
      color: danger ? C.c400 : (color ?? '#94a3b8'),
    }}>{children}</button>
  )
}

// ─── SHARED PROJECT FORM (used by New + Edit modals) ─────────────────────────
function ProjectForm({
  form, setForm, tagInput, setTagInput,
  inputStyle, labelStyle,
}: {
  form: Partial<Project>
  setForm: React.Dispatch<React.SetStateAction<Partial<Project>>>
  tagInput: string
  setTagInput: (v: string) => void
  inputStyle: React.CSSProperties
  labelStyle: React.CSSProperties
}) {
  const f = (k: keyof Project) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm(prev => ({ ...prev, [k]: e.target.value }))

  const addTag = () => {
    const t = tagInput.trim().toLowerCase().replace(/\s+/g,'-')
    if (t && !(form.tags ?? []).includes(t)) setForm(prev => ({ ...prev, tags: [...(prev.tags ?? []), t.startsWith('#') ? t : '#'+t] }))
    setTagInput('')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div><label style={labelStyle}>name *</label><input style={inputStyle} placeholder="Project name" value={form.name ?? ''} onChange={f('name')} /></div>
      <div><label style={labelStyle}>description</label><textarea style={{ ...inputStyle, resize: 'vertical', minHeight: 60 }} placeholder="Brief description" value={form.description ?? ''} onChange={f('description')} /></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div><label style={labelStyle}>start date</label><input type="date" style={inputStyle} value={form.start_date ?? ''} onChange={f('start_date')} /></div>
        <div><label style={labelStyle}>due date</label><input type="date" style={inputStyle} value={form.due_date ?? ''} onChange={f('due_date')} /></div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div>
          <label style={labelStyle}>status</label>
          <select style={{ ...inputStyle, cursor: 'pointer', background: '#0f172a' }} value={form.status} onChange={f('status')}>
            <option value="draft">draft</option>
            <option value="active">active</option>
            <option value="inactive">inactive</option>
            <option value="completed">completed</option>
          </select>
        </div>
        <div><label style={labelStyle}>url</label><input style={inputStyle} placeholder="https://..." value={form.url ?? ''} onChange={f('url')} /></div>
      </div>
      <div><label style={labelStyle}>goals</label><textarea style={{ ...inputStyle, resize: 'vertical', minHeight: 60 }} placeholder="Key objectives (one per line)" value={form.goals ?? ''} onChange={f('goals')} /></div>
      <div><label style={labelStyle}>principles</label><textarea style={{ ...inputStyle, resize: 'vertical', minHeight: 50 }} placeholder="Guiding principles / constraints" value={form.principles ?? ''} onChange={f('principles')} /></div>
      <div>
        <label style={labelStyle}>tags</label>
        <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
          <input style={{ ...inputStyle, flex: 1 }} placeholder="#tag" value={tagInput} onChange={e => setTagInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && addTag()} />
          <button onClick={addTag} style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, background: C.a400, color: C.a50, border: 'none', borderRadius: 8, padding: '0 14px', cursor: 'pointer' }}>add</button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {(form.tags ?? []).map(t => (
            <span key={t} style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, padding: '2px 8px', borderRadius: 3, background: C.a50, color: C.a600, cursor: 'pointer' }}
              onClick={() => setForm(prev => ({ ...prev, tags: prev.tags?.filter(x => x !== t) }))}>
              {t} ✕
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── NEW PROJECT MODAL ────────────────────────────────────────────────────────
function NewProjectModal({ onClose, onSave }: { onClose: () => void; onSave: (p: Partial<Project>) => Promise<void> }) {
  const [form, setForm] = useState<Partial<Project>>({ status: 'draft', tags: [] })
  const [tagInput, setTagInput] = useState('')
  const [saving, setSaving] = useState(false)

  const inputStyle: React.CSSProperties = { width: '100%', fontFamily: 'var(--font-mono, monospace)', fontSize: 12, border: '1px solid #334155', borderRadius: 8, padding: '7px 10px', background: '#0f172a', color: '#e2e8f0', outline: 'none' }
  const labelStyle: React.CSSProperties = { fontFamily: 'var(--font-mono, monospace)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', display: 'block', marginBottom: 4 }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 12, padding: '1.5rem', width: '100%', maxWidth: 520, maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
          <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#94a3b8' }}>new project</span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', fontSize: 16 }}>✕</button>
        </div>
        <ProjectForm form={form} setForm={setForm} tagInput={tagInput} setTagInput={setTagInput} inputStyle={inputStyle} labelStyle={labelStyle} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid #334155' }}>
          <button onClick={onClose} style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, background: 'none', border: '1px solid #334155', borderRadius: 8, padding: '7px 16px', cursor: 'pointer', color: '#94a3b8' }}>cancel</button>
          <button onClick={async () => { if (!form.name) return; setSaving(true); await onSave(form); setSaving(false) }} disabled={!form.name || saving}
            style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, background: C.a400, color: C.a50, border: 'none', borderRadius: 8, padding: '7px 20px', cursor: 'pointer', opacity: (!form.name || saving) ? 0.5 : 1 }}>
            {saving ? 'saving...' : 'create project'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── EDIT PROJECT MODAL ───────────────────────────────────────────────────────
function EditProjectModal({ project, onClose, onSave }: { project: Project; onClose: () => void; onSave: (p: Partial<Project>) => Promise<void> }) {
  const [form, setForm] = useState<Partial<Project>>({
    name:        project.name,
    description: project.description,
    goals:       project.goals,
    principles:  project.principles,
    url:         project.url,
    start_date:  project.start_date,
    due_date:    project.due_date,
    status:      project.status,
    tags:        [...(project.tags ?? [])],
  })
  const [tagInput, setTagInput] = useState('')
  const [saving, setSaving] = useState(false)

  const inputStyle: React.CSSProperties = { width: '100%', fontFamily: 'var(--font-mono, monospace)', fontSize: 12, border: '1px solid #334155', borderRadius: 8, padding: '7px 10px', background: '#0f172a', color: '#e2e8f0', outline: 'none' }
  const labelStyle: React.CSSProperties = { fontFamily: 'var(--font-mono, monospace)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', display: 'block', marginBottom: 4 }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div style={{ background: '#1e293b', border: '1px solid #475569', borderRadius: 12, padding: '1.5rem', width: '100%', maxWidth: 520, maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
          <div>
            <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#94a3b8' }}>edit project</span>
            <div style={{ fontFamily: 'Georgia, serif', fontSize: 13, color: '#64748b', marginTop: 2 }}>{project.name}</div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', fontSize: 16 }}>✕</button>
        </div>
        <ProjectForm form={form} setForm={setForm} tagInput={tagInput} setTagInput={setTagInput} inputStyle={inputStyle} labelStyle={labelStyle} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid #334155' }}>
          <button onClick={onClose} style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, background: 'none', border: '1px solid #334155', borderRadius: 8, padding: '7px 16px', cursor: 'pointer', color: '#94a3b8' }}>cancel</button>
          <button onClick={async () => { if (!form.name) return; setSaving(true); await onSave(form); setSaving(false) }} disabled={!form.name || saving}
            style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, background: C.a400, color: C.a50, border: 'none', borderRadius: 8, padding: '7px 20px', cursor: 'pointer', opacity: (!form.name || saving) ? 0.5 : 1 }}>
            {saving ? 'saving...' : 'save changes'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── PROJECT PICKER ───────────────────────────────────────────────────────────
function ProjectPicker({
  projects, loading, taskCounts, onSelect, onNew, onImport, onExport,
}: {
  projects: Project[]
  loading: boolean
  taskCounts: Record<string, TaskCounts>
  onSelect: (p: Project) => void
  onNew: () => void
  onImport: (e: React.ChangeEvent<HTMLInputElement>) => void
  onExport: () => void
}) {
  const [filter, setFilter] = useState<Status | 'all'>('all')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'updated'|'name'|'due'|'status'>('updated')
  const isMobile = useIsMobile()

  const filtered = projects
    .filter(p => filter === 'all' || p.status === filter)
    .filter(p => !search || p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.tags.some(t => t.includes(search.toLowerCase())))
    .sort((a, b) => {
      if (sort === 'name')   return a.name.localeCompare(b.name)
      if (sort === 'due')    return (!a.due_date ? 1 : !b.due_date ? -1 : new Date(a.due_date).getTime() - new Date(b.due_date).getTime())
      if (sort === 'status') return a.status.localeCompare(b.status)
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    })

  const stats = {
    total:     projects.length,
    active:    projects.filter(p => p.status === 'active').length,
    overdue:   projects.filter(p => isOverdue(p.due_date, p.status)).length,
    completed: projects.filter(p => p.status === 'completed').length,
  }

  const chipStyle = (active: boolean): React.CSSProperties => ({
    fontFamily: 'var(--font-mono, monospace)', fontSize: 11,
    padding: '4px 12px', borderRadius: 20, cursor: 'pointer', border: 'none',
    background: active ? C.g900 : 'transparent',
    color: active ? C.g50 : '#94a3b8',
    outline: active ? 'none' : '0.5px solid #334155',
  })

  return (
    <div style={{ padding: isMobile ? '1rem 0.75rem' : '1.5rem 1rem' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.75rem', marginBottom: '1.25rem', borderBottom: '0.5px solid #1e293b', paddingBottom: '0.875rem', flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontFamily: 'Georgia, serif', fontSize: 20, fontWeight: 700, color: '#e2e8f0' }}>
            E-com<span style={{ color: C.a400 }}>Bar</span>
          </div>
          <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Operations / Tasks
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          {!isMobile && (
            <>
              <input placeholder="search projects..." value={search} onChange={e => setSearch(e.target.value)}
                style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, border: '0.5px solid #334155', borderRadius: 8, padding: '5px 10px', background: 'transparent', color: '#e2e8f0', width: 180 }} />
              <select value={sort} onChange={e => setSort(e.target.value as typeof sort)}
                style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, border: '0.5px solid #334155', borderRadius: 8, padding: '5px 8px', background: '#0f172a', color: '#94a3b8', cursor: 'pointer' }}>
                <option value="updated">last updated</option>
                <option value="name">name</option>
                <option value="due">due date</option>
                <option value="status">status</option>
              </select>
              <label style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, border: '0.5px solid #334155', borderRadius: 8, padding: '5px 12px', cursor: 'pointer', color: '#94a3b8' }}>
                import csv<input type="file" accept=".csv" onChange={onImport} style={{ display: 'none' }} />
              </label>
              <button onClick={onExport} style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, border: '0.5px solid #334155', borderRadius: 8, padding: '5px 12px', cursor: 'pointer', background: 'transparent', color: '#94a3b8' }}>export csv</button>
            </>
          )}
          <button onClick={onNew} style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, background: C.a400, color: C.a50, border: 'none', padding: '6px 16px', borderRadius: 8, cursor: 'pointer', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            + {isMobile ? 'new' : 'new project'}
          </button>
        </div>
      </div>

      {/* Mobile search row */}
      {isMobile && (
        <div style={{ marginBottom: '1rem' }}>
          <input placeholder="search projects..." value={search} onChange={e => setSearch(e.target.value)}
            style={{ width: '100%', fontFamily: 'var(--font-mono, monospace)', fontSize: 12, border: '0.5px solid #334155', borderRadius: 8, padding: '7px 10px', background: 'transparent', color: '#e2e8f0', outline: 'none' }} />
        </div>
      )}

      {/* Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 8, marginBottom: '1.25rem' }}>
        {([
          { label: 'projects',  val: stats.total,     color: '#e2e8f0' },
          { label: 'active',    val: stats.active,    color: C.t400 },
          { label: 'overdue',   val: stats.overdue,   color: C.c400 },
          { label: 'completed', val: stats.completed, color: C.a400 },
        ] as const).map(s => (
          <div key={s.label} style={{ background: '#0f172a', borderRadius: 8, padding: isMobile ? '8px 10px' : '10px 14px' }}>
            <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: isMobile ? 9 : 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', marginBottom: 3 }}>{s.label}</div>
            <div style={{ fontSize: isMobile ? 18 : 22, fontWeight: 500, color: s.color, lineHeight: 1 }}>{s.val}</div>
          </div>
        ))}
      </div>

      {/* Filter chips */}
      <div style={{ display: 'flex', gap: 6, marginBottom: '1.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', marginRight: 4 }}>status</span>
        {(['all','active','draft','inactive','completed'] as const).map(f => (
          <button key={f} style={chipStyle(filter === f)} onClick={() => setFilter(f)}>{f}</button>
        ))}
      </div>

      {/* Grid */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem', fontFamily: 'var(--font-mono, monospace)', fontSize: 12, color: '#64748b' }}>loading projects...</div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '3rem', fontFamily: 'var(--font-mono, monospace)', fontSize: 12, color: '#64748b' }}>no projects found</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
          {filtered.map(p => {
            const overdue = isOverdue(p.due_date, p.status)
            const tc = taskCounts[p.id]
            const pct = tc && tc.total > 0 ? Math.round((tc.done / tc.total) * 100) : null
            const progColor = pct === null ? C.g400 : pct < 30 ? C.c400 : pct < 70 ? C.a400 : C.t400
            return (
              <div key={p.id} onClick={() => onSelect(p)} style={{
                background: '#1e293b', border: '0.5px solid #1e293b',
                borderRadius: 12, padding: '1rem 1.1rem',
                cursor: 'pointer', transition: 'border-color 0.15s',
              }}
                onMouseEnter={e => (e.currentTarget.style.borderColor = '#475569')}
                onMouseLeave={e => (e.currentTarget.style.borderColor = '#1e293b')}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                  <div style={{ fontSize: 14, fontWeight: 500, color: '#e2e8f0', lineHeight: 1.3, maxWidth: 200 }}>{p.name}</div>
                  <Pill status={p.status} />
                </div>
                {p.description && (
                  <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.5, marginBottom: 10, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.description}</div>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
                  {(p.tags ?? []).map(t => <Tag key={t} label={t} />)}
                </div>
                {tc && tc.total > 0 && (
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                      <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 9, color: '#64748b' }}>{tc.done}/{tc.total} tasks</span>
                      <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 9, color: '#64748b' }}>{pct}%</span>
                    </div>
                    <div style={{ height: 3, background: '#0f172a', borderRadius: 2, overflow: 'hidden' }}>
                      <div style={{ height: '100%', borderRadius: 2, background: progColor, width: `${pct}%`, transition: 'width 0.4s' }} />
                    </div>
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '0.5px solid #0f172a', paddingTop: 8, marginTop: 4 }}>
                  <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, color: '#64748b' }}>{fmtDate(p.updated_at)}</span>
                  {p.due_date && (
                    <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, color: overdue ? C.c400 : '#64748b' }}>
                      due {fmtDate(p.due_date)}{overdue ? ' ⚠' : ''}
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── PROJECT DETAIL ───────────────────────────────────────────────────────────
function ProjectDetail({
  project: initProject, onBack, onProjectUpdate, onDelete, allProjects,
}: {
  project: Project
  onBack: () => void
  onProjectUpdate: (p: Project) => void
  onDelete: (id: string) => void
  allProjects: Project[]
}) {
  const isMobile = useIsMobile()

  const [project, setProject]           = useState<Project>(initProject)
  const [tasks, setTasks]               = useState<Task[]>([])
  const [milestones, setMilestones]     = useState<Milestone[]>([])
  const [generalNote, setGeneralNote]   = useState<Note | null>(null)
  const [llmNote, setLlmNote]           = useState<Note | null>(null)
  const [taskFilter, setTaskFilter]     = useState<'all'|'open'|'done'|'p1'>('all')
  const [taskView, setTaskView]         = useState<'list'|'kanban'>('list')
  const [newTaskName, setNewTaskName]   = useState('')
  const [newTaskP, setNewTaskP]         = useState<1|2|3>(2)
  const [newTaskDue, setNewTaskDue]     = useState('')
  const [showNewTask, setShowNewTask]   = useState(false)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)
  const [editTaskData, setEditTaskData] = useState<{ name: string; priority: 1|2|3; due_date: string }>({ name: '', priority: 2, due_date: '' })
  const [editingField, setEditingField] = useState<'description'|'goals'|'principles'|null>(null)
  const [editFieldVal, setEditFieldVal] = useState('')
  const [editingName, setEditingName]   = useState(false)
  const [tempName, setTempName]         = useState(project.name)
  const [confetti, setConfetti]         = useState(false)
  const [saving, setSaving]             = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  // Milestone form
  const [showMilestoneForm, setShowMilestoneForm] = useState(false)
  const [newMilestoneName, setNewMilestoneName]   = useState('')
  const [newMilestoneDate, setNewMilestoneDate]   = useState('')

  useEffect(() => {
    const load = async () => {
      const [{ data: t }, { data: m }, { data: n }] = await Promise.all([
        supabase.from('project_tasks').select('*').eq('project_id', project.id).order('sort_order'),
        supabase.from('project_milestones').select('*').eq('project_id', project.id).order('date'),
        supabase.from('project_notes').select('*').eq('project_id', project.id),
      ])
      setTasks((t ?? []) as Task[])
      setMilestones((m ?? []) as Milestone[])
      const notes = (n ?? []) as Note[]
      setGeneralNote(notes.find(x => x.type === 'general') ?? null)
      setLlmNote(notes.find(x => x.type === 'llm') ?? null)
    }
    load()
  }, [project.id])

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'n' || e.key === 'N') { setShowNewTask(v => !v) }
      if (e.key === 'k' || e.key === 'K') { setTaskView(v => v === 'list' ? 'kanban' : 'list') }
      if (e.key === 'e' || e.key === 'E') { setShowEditModal(true) }
      if (e.key === 'Escape') { setShowNewTask(false); setEditingTaskId(null); setShowMilestoneForm(false); setEditingField(null); setShowEditModal(false) }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const upsertNote = useCallback(async (type: 'general'|'llm', content: string) => {
    const existing = type === 'general' ? generalNote : llmNote
    if (existing) {
      await supabase.from('project_notes').update({ content }).eq('id', existing.id)
    } else {
      const { data } = await supabase.from('project_notes').insert({ project_id: project.id, type, content }).select().single()
      if (data) { type === 'general' ? setGeneralNote(data as Note) : setLlmNote(data as Note) }
    }
  }, [generalNote, llmNote, project.id])

  const updateStatus = async (status: Status) => {
    const { data } = await supabase.from('projects').update({ status }).eq('id', project.id).select().single()
    if (data) { setProject(data as Project); onProjectUpdate(data as Project) }
    if (status === 'completed') setConfetti(true)
  }

  const completeProject = async () => {
    if (project.status === 'completed') return
    await updateStatus('completed')
  }

  const deleteProject = async () => {
    if (!confirm(`Delete project "${project.name}"? This will also delete all its tasks, milestones and notes.`)) return
    await supabase.from('project_tasks').delete().eq('project_id', project.id)
    await supabase.from('project_milestones').delete().eq('project_id', project.id)
    await supabase.from('project_notes').delete().eq('project_id', project.id)
    await supabase.from('projects').delete().eq('id', project.id)
    onDelete(project.id)
    onBack()
  }

  const saveEditProject = async (form: Partial<Project>) => {
    const { data } = await supabase.from('projects').update({
      name:        form.name,
      description: form.description ?? null,
      goals:       form.goals ?? null,
      principles:  form.principles ?? null,
      url:         form.url ?? null,
      start_date:  form.start_date ?? null,
      due_date:    form.due_date ?? null,
      status:      form.status,
      tags:        form.tags ?? [],
    }).eq('id', project.id).select().single()
    if (data) { setProject(data as Project); onProjectUpdate(data as Project) }
    setShowEditModal(false)
  }

  const addTask = async () => {
    if (!newTaskName.trim()) return
    const { data } = await supabase.from('project_tasks').insert({
      project_id: project.id, name: newTaskName.trim(), priority: newTaskP,
      due_date: newTaskDue || null, sort_order: tasks.length,
    }).select().single()
    if (data) setTasks(prev => [...prev, data as Task])
    setNewTaskName(''); setNewTaskDue(''); setShowNewTask(false)
  }

  const startEditTask = (t: Task) => {
    setEditingTaskId(t.id)
    setEditTaskData({ name: t.name, priority: t.priority, due_date: t.due_date ?? '' })
  }

  const saveTaskEdit = async (id: string) => {
    const payload = { name: editTaskData.name.trim() || (tasks.find(t => t.id === id)?.name ?? ''), priority: editTaskData.priority, due_date: editTaskData.due_date || null }
    await supabase.from('project_tasks').update(payload).eq('id', id)
    setTasks(prev => prev.map(t => t.id === id ? { ...t, ...payload } : t))
    setEditingTaskId(null)
  }

  const saveProjectField = async (field: 'description'|'goals'|'principles') => {
    const { data } = await supabase.from('projects').update({ [field]: editFieldVal }).eq('id', project.id).select().single()
    if (data) { setProject(data as Project); onProjectUpdate(data as Project) }
    setEditingField(null)
  }

  const toggleTask = async (t: Task) => {
    await supabase.from('project_tasks').update({ done: !t.done }).eq('id', t.id)
    setTasks(prev => prev.map(x => x.id === t.id ? { ...x, done: !x.done } : x))
  }

  const deleteTask = async (id: string) => {
    await supabase.from('project_tasks').delete().eq('id', id)
    setTasks(prev => prev.filter(t => t.id !== id))
  }

  const toggleMilestone = async (m: Milestone) => {
    await supabase.from('project_milestones').update({ done: !m.done }).eq('id', m.id)
    setMilestones(prev => prev.map(x => x.id === m.id ? { ...x, done: !x.done } : x))
  }

  const deleteMilestone = async (id: string) => {
    await supabase.from('project_milestones').delete().eq('id', id)
    setMilestones(prev => prev.filter(m => m.id !== id))
  }

  const saveMilestone = async () => {
    if (!newMilestoneName.trim()) return
    const { data } = await supabase.from('project_milestones').insert({
      project_id: project.id, name: newMilestoneName.trim(), date: newMilestoneDate || null,
    }).select().single()
    if (data) setMilestones(prev => [...prev, data as Milestone])
    setNewMilestoneName(''); setNewMilestoneDate(''); setShowMilestoneForm(false)
  }

  const saveProjectName = async () => {
    if (!tempName.trim()) return
    setSaving(true)
    const { data } = await supabase.from('projects').update({ name: tempName.trim() }).eq('id', project.id).select().single()
    if (data) { setProject(data as Project); onProjectUpdate(data as Project) }
    setEditingName(false); setSaving(false)
  }

  const filteredTasks = tasks
    .filter(t => {
      if (taskFilter === 'open') return !t.done
      if (taskFilter === 'done') return t.done
      if (taskFilter === 'p1')   return t.priority === 1
      return true
    })
    .sort((a, b) => Number(a.done) - Number(b.done) || a.priority - b.priority)

  const pct = taskProgress(tasks)
  const progColor = pct < 30 ? C.c400 : pct < 70 ? C.a400 : C.t400

  const inputStyle: React.CSSProperties = { fontFamily: 'var(--font-mono, monospace)', fontSize: 11, border: '0.5px solid #334155', borderRadius: 8, padding: '6px 9px', background: '#0f172a', color: '#e2e8f0', outline: 'none', resize: 'vertical' as const }

  const kanbanCols = [
    { id: 'p1',   label: 'P1 — Critical', color: C.c400, tasks: tasks.filter(t => !t.done && t.priority === 1) },
    { id: 'p2',   label: 'P2 — Normal',   color: C.a400, tasks: tasks.filter(t => !t.done && t.priority === 2) },
    { id: 'p3',   label: 'P3 — Low',      color: C.g400, tasks: tasks.filter(t => !t.done && t.priority === 3) },
    { id: 'done', label: 'Done',          color: C.t400, tasks: tasks.filter(t => t.done) },
  ]

  return (
    <div style={{ padding: isMobile ? '0.75rem' : '1.25rem 1rem' }}>
      {/* Topbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '1rem', borderBottom: '0.5px solid #1e293b', paddingBottom: '0.875rem', flexWrap: 'wrap' }}>
        <button onClick={onBack} style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, color: '#64748b', background: 'none', border: 'none', cursor: 'pointer', letterSpacing: '0.05em', flexShrink: 0 }}>← all</button>
        <span style={{ color: '#334155' }}>/</span>

        {editingName ? (
          <input autoFocus value={tempName} onChange={e => setTempName(e.target.value)}
            onBlur={saveProjectName}
            onKeyDown={e => { if (e.key === 'Enter') saveProjectName(); if (e.key === 'Escape') setEditingName(false) }}
            style={{ fontFamily: 'Georgia, serif', fontSize: isMobile ? 14 : 17, fontWeight: 700, border: 'none', borderBottom: '1.5px solid '+C.a400, background: 'transparent', color: '#e2e8f0', outline: 'none', minWidth: 120, flex: 1 }} />
        ) : (
          <span style={{ fontFamily: 'Georgia, serif', fontSize: isMobile ? 14 : 17, fontWeight: 700, color: '#e2e8f0', cursor: 'text', flex: isMobile ? 1 : 'none', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            onDoubleClick={() => { setTempName(project.name); setEditingName(true) }} title="double-click to rename">
            {project.name}
          </span>
        )}

        <Pill status={project.status} />

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 5, alignItems: 'center', flexShrink: 0 }}>
          <SmallBtn onClick={() => setShowEditModal(true)}>✎ edit</SmallBtn>
          {!isMobile && <SmallBtn onClick={deleteProject} danger>✕ delete</SmallBtn>}
          {!isMobile && (
            <select value={project.status} onChange={e => updateStatus(e.target.value as Status)}
              style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, border: '0.5px solid #334155', borderRadius: 8, padding: '4px 8px', background: '#0f172a', color: '#94a3b8', cursor: 'pointer' }}>
              <option value="draft">draft</option>
              <option value="active">active</option>
              <option value="inactive">inactive</option>
              <option value="completed">completed</option>
            </select>
          )}
          <button onClick={completeProject} disabled={project.status === 'completed'} style={{
            fontFamily: 'var(--font-mono, monospace)', fontSize: isMobile ? 11 : 13, letterSpacing: '0.07em', textTransform: 'uppercase',
            background: project.status === 'completed' ? C.g400 : C.gr400,
            color: C.gr50, border: 'none', padding: isMobile ? '8px 14px' : '10px 26px', borderRadius: 8,
            cursor: project.status === 'completed' ? 'default' : 'pointer',
            fontWeight: 500, transition: 'background 0.15s', whiteSpace: 'nowrap',
          }}>
            {project.status === 'completed' ? '✓ done' : isMobile ? '✓ complete' : '✓ mark complete'}
          </button>
        </div>
      </div>

      {/* Mobile: status + delete row */}
      {isMobile && (
        <div style={{ display: 'flex', gap: 8, marginBottom: '0.875rem', alignItems: 'center' }}>
          <select value={project.status} onChange={e => updateStatus(e.target.value as Status)}
            style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, border: '0.5px solid #334155', borderRadius: 8, padding: '6px 8px', background: '#0f172a', color: '#94a3b8', cursor: 'pointer', flex: 1 }}>
            <option value="draft">draft</option>
            <option value="active">active</option>
            <option value="inactive">inactive</option>
            <option value="completed">completed</option>
          </select>
          <SmallBtn onClick={deleteProject} danger>✕ delete</SmallBtn>
        </div>
      )}

      {/* Meta row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px 16px', marginBottom: '0.75rem', alignItems: 'center' }}>
        {project.start_date && <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, color: '#64748b' }}>started <span style={{ color: '#94a3b8' }}>{fmtDate(project.start_date)}</span></span>}
        {project.due_date && <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, color: '#64748b' }}>due <span style={{ color: isOverdue(project.due_date, project.status) ? C.c400 : '#94a3b8' }}>{fmtDate(project.due_date)}</span></span>}
        {project.url && <a href={project.url} target="_blank" rel="noopener noreferrer" style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, color: C.b400 }}>{project.url}</a>}
        {(project.tags ?? []).map(t => <Tag key={t} label={t} />)}
        {!isMobile && <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 9, color: '#334155', marginLeft: 8 }}>N new · K kanban · E edit · Esc close</span>}
      </div>

      {/* Description */}
      {(project.description || editingField === 'description') ? (
        editingField === 'description' ? (
          <div style={{ marginBottom: '1rem' }}>
            <textarea autoFocus value={editFieldVal} onChange={e => setEditFieldVal(e.target.value)}
              onBlur={() => saveProjectField('description')}
              onKeyDown={e => e.key === 'Escape' && setEditingField(null)}
              style={{ width: '100%', fontSize: 13, color: '#e2e8f0', lineHeight: 1.6, padding: '10px 14px', background: '#0f172a', borderRadius: 8, border: '1px solid '+C.a400, outline: 'none', resize: 'vertical', minHeight: 60, fontFamily: 'inherit' }} />
          </div>
        ) : (
          <div onClick={() => { setEditingField('description'); setEditFieldVal(project.description ?? '') }}
            title="click to edit"
            style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.6, marginBottom: '1rem', padding: '10px 14px', background: '#0f172a', borderRadius: 8, cursor: 'text' }}>
            {project.description}
          </div>
        )
      ) : (
        <div onClick={() => { setEditingField('description'); setEditFieldVal('') }}
          style={{ fontSize: 12, color: '#334155', marginBottom: '1rem', padding: '8px 14px', borderRadius: 8, border: '1px dashed #1e293b', cursor: 'text' }}>
          + add description
        </div>
      )}

      {/* Responsive two-col layout */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0,1fr) 300px', gap: 12 }}>

        {/* Left column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

          {/* Tasks panel */}
          <PanelCard>
            <PanelHeader title="tasks" action={
              <div style={{ display: 'flex', gap: 5 }}>
                <SmallBtn onClick={() => setTaskView(v => v === 'list' ? 'kanban' : 'list')}>
                  {taskView === 'list' ? '⊞ kanban' : '☰ list'}
                </SmallBtn>
                <SmallBtn onClick={() => setShowNewTask(v => !v)}>+ add</SmallBtn>
              </div>
            } />

            {taskView === 'list' && (
              <>
                <div style={{ display: 'flex', gap: 4, marginBottom: 10 }}>
                  {(['all','open','done','p1'] as const).map(f => (
                    <button key={f} onClick={() => setTaskFilter(f)} style={{
                      fontFamily: 'var(--font-mono, monospace)', fontSize: 9, padding: '2px 8px',
                      borderRadius: 20, border: '0.5px solid #334155',
                      background: taskFilter === f ? C.g900 : 'none',
                      color: taskFilter === f ? C.g50 : '#64748b',
                      cursor: 'pointer',
                    }}>{f}</button>
                  ))}
                </div>
                <div>
                  {filteredTasks.map(t => (
                    editingTaskId === t.id ? (
                      <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 0', borderBottom: '0.5px solid #1e293b', flexWrap: 'wrap' }}>
                        <input autoFocus value={editTaskData.name}
                          onChange={e => setEditTaskData(prev => ({ ...prev, name: e.target.value }))}
                          onKeyDown={e => { if (e.key === 'Enter') saveTaskEdit(t.id); if (e.key === 'Escape') setEditingTaskId(null) }}
                          style={{ flex: 1, minWidth: 100, fontFamily: 'var(--font-mono, monospace)', fontSize: 11, border: '0.5px solid '+C.a400, borderRadius: 6, padding: '4px 8px', background: '#0f172a', color: '#e2e8f0', outline: 'none' }}
                        />
                        <select value={editTaskData.priority} onChange={e => setEditTaskData(prev => ({ ...prev, priority: Number(e.target.value) as 1|2|3 }))}
                          style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, border: '0.5px solid #334155', borderRadius: 6, padding: '4px 6px', background: '#0f172a', color: '#94a3b8', cursor: 'pointer' }}>
                          <option value={1}>P1</option><option value={2}>P2</option><option value={3}>P3</option>
                        </select>
                        {!isMobile && <input type="date" value={editTaskData.due_date}
                          onChange={e => setEditTaskData(prev => ({ ...prev, due_date: e.target.value }))}
                          style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, border: '0.5px solid #334155', borderRadius: 6, padding: '4px 6px', background: '#0f172a', color: '#94a3b8', outline: 'none' }}
                        />}
                        <button onClick={() => saveTaskEdit(t.id)} style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, background: C.a400, color: C.a50, border: 'none', borderRadius: 6, padding: '4px 10px', cursor: 'pointer' }}>save</button>
                        <button onClick={() => setEditingTaskId(null)} style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, background: 'none', border: '0.5px solid #334155', borderRadius: 6, padding: '4px 8px', cursor: 'pointer', color: '#64748b' }}>✕</button>
                      </div>
                    ) : (
                      <div key={t.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '7px 0', borderBottom: '0.5px solid #1e293b' }}
                        onMouseEnter={e => { const el = e.currentTarget.querySelector<HTMLElement>('.task-actions'); if (el) el.style.opacity = '1' }}
                        onMouseLeave={e => { const el = e.currentTarget.querySelector<HTMLElement>('.task-actions'); if (el) el.style.opacity = '0' }}
                      >
                        <div onClick={() => toggleTask(t)} style={{
                          width: 15, height: 15, borderRadius: 3, flexShrink: 0, marginTop: 1, cursor: 'pointer',
                          border: t.done ? 'none' : '0.5px solid #334155',
                          background: t.done ? C.t400 : 'none',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          {t.done && <span style={{ color: 'white', fontSize: 9, lineHeight: 1 }}>✓</span>}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 12, color: t.done ? '#64748b' : '#e2e8f0', textDecoration: t.done ? 'line-through' : 'none', lineHeight: 1.4 }}>{t.name}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                            <div style={{ width: 5, height: 5, borderRadius: '50%', background: PRIORITY_COLORS[t.priority], flexShrink: 0 }} />
                            <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 9, color: '#64748b' }}>P{t.priority}</span>
                            {t.due_date && <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 9, color: (!t.done && isOverdue(t.due_date, 'active')) ? C.c400 : '#64748b' }}>{fmtDate(t.due_date)}{(!t.done && isOverdue(t.due_date, 'active')) ? ' ⚠' : ''}</span>}
                          </div>
                        </div>
                        <div className="task-actions" style={{ display: 'flex', gap: 3, opacity: isMobile ? 1 : 0, transition: 'opacity .1s' }}>
                          <button onClick={() => startEditTask(t)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', fontSize: 10, padding: '2px 5px', borderRadius: 3 }}>✎</button>
                          <button onClick={() => deleteTask(t.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', fontSize: 11, padding: '2px 4px', borderRadius: 3 }}>✕</button>
                        </div>
                      </div>
                    )
                  ))}
                  {tasks.length === 0 && <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, color: '#64748b', padding: '1rem 0', textAlign: 'center' }}>{isMobile ? 'no tasks yet — tap + add' : 'no tasks yet — press N to add'}</div>}
                </div>
              </>
            )}

            {taskView === 'kanban' && (
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, minmax(0,1fr))', gap: 8 }}>
                {kanbanCols.map(col => (
                  <div key={col.id}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 8 }}>
                      <div style={{ width: 6, height: 6, borderRadius: '50%', background: col.color, flexShrink: 0 }} />
                      <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 9, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{isMobile ? col.label.split(' ')[0] : col.label}</span>
                      <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 9, color: '#334155', marginLeft: 'auto' }}>{col.tasks.length}</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {col.tasks.map(t => (
                        <div key={t.id} style={{ background: '#0f172a', borderRadius: 6, padding: '7px 8px', border: '0.5px solid #1e293b' }}>
                          <div style={{ fontSize: 11, color: col.id === 'done' ? '#64748b' : '#e2e8f0', lineHeight: 1.4, textDecoration: col.id === 'done' ? 'line-through' : 'none', marginBottom: 4 }}>{t.name}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <div style={{ width: 5, height: 5, borderRadius: '50%', background: PRIORITY_COLORS[t.priority] }} />
                            {t.due_date && !isMobile && <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 8, color: isOverdue(t.due_date, 'active') && !t.done ? C.c400 : '#475569' }}>{fmtDate(t.due_date)}</span>}
                            <button onClick={() => toggleTask(t)} style={{ marginLeft: 'auto', fontFamily: 'var(--font-mono, monospace)', fontSize: 8, background: 'none', border: '0.5px solid #334155', borderRadius: 4, padding: '1px 5px', cursor: 'pointer', color: '#64748b' }}>
                              {col.id === 'done' ? '↩' : '✓'}
                            </button>
                          </div>
                        </div>
                      ))}
                      {col.tasks.length === 0 && <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 9, color: '#1e3a5f', textAlign: 'center', padding: '8px 0', border: '1px dashed #1e293b', borderRadius: 6 }}>empty</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {showNewTask && (
              <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                <input style={{ ...inputStyle, flex: 1, minWidth: 120 }} placeholder="task name... (Enter to save)" value={newTaskName}
                  onChange={e => setNewTaskName(e.target.value)} onKeyDown={e => e.key === 'Enter' && addTask()} autoFocus />
                <select value={newTaskP} onChange={e => setNewTaskP(Number(e.target.value) as 1|2|3)}
                  style={{ ...inputStyle, cursor: 'pointer', width: 60, background: '#0f172a' }}>
                  <option value={1}>P1</option><option value={2}>P2</option><option value={3}>P3</option>
                </select>
                {!isMobile && <input type="date" value={newTaskDue} onChange={e => setNewTaskDue(e.target.value)} style={{ ...inputStyle, width: 140 }} />}
                <button onClick={addTask} style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, background: C.a400, color: C.a50, border: 'none', borderRadius: 8, padding: '0 14px', cursor: 'pointer' }}>add</button>
              </div>
            )}
          </PanelCard>

          {/* Goals + LLM notes */}
          <PanelCard>
            <PanelHeader title="goals & principles" action={
              <SmallBtn onClick={() => { setEditingField('goals'); setEditFieldVal(project.goals ?? '') }}>✎ edit</SmallBtn>
            } />
            {editingField === 'goals' ? (
              <div style={{ marginBottom: 12 }}>
                <label style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', display: 'block', marginBottom: 4 }}>goals (one per line)</label>
                <textarea autoFocus value={editFieldVal} onChange={e => setEditFieldVal(e.target.value)}
                  onBlur={() => saveProjectField('goals')}
                  onKeyDown={e => e.key === 'Escape' && setEditingField(null)}
                  style={{ ...inputStyle, width: '100%', minHeight: 80 }} />
                <label style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', display: 'block', margin: '8px 0 4px' }}>principles</label>
                <textarea value={project.principles ?? ''} onChange={async e => {
                  const v = e.target.value
                  await supabase.from('projects').update({ principles: v }).eq('id', project.id)
                  setProject(prev => ({ ...prev, principles: v }))
                }} style={{ ...inputStyle, width: '100%', minHeight: 60 }} />
              </div>
            ) : (
              <>
                {project.goals ? (
                  <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.7, marginBottom: 12 }}>
                    {project.goals.split('\n').filter(Boolean).map((l, i) => (
                      <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'baseline', marginBottom: 4 }}>
                        <span style={{ color: '#334155', flexShrink: 0 }}>—</span>{l}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: '#334155', marginBottom: 12 }}>no goals set — click ✎ edit to add</div>
                )}
                {project.principles && (
                  <div style={{ fontSize: 12, color: '#64748b', lineHeight: 1.6, marginBottom: 12, borderTop: '0.5px solid #1e293b', paddingTop: 8 }}>
                    {project.principles.split('\n').filter(Boolean).map((l, i) => (
                      <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'baseline', marginBottom: 3 }}>
                        <span style={{ color: '#1e293b', flexShrink: 0 }}>·</span>{l}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
            <label style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', display: 'block', marginBottom: 5 }}>llm notes / ai context</label>
            <textarea
              style={{ ...inputStyle, width: '100%', minHeight: 80 }}
              placeholder="Paste AI insights, research, campaign context..."
              defaultValue={llmNote?.content ?? ''}
              onBlur={e => upsertNote('llm', e.target.value)}
            />
          </PanelCard>
        </div>

        {/* Right column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

          {/* Progress */}
          <PanelCard>
            <PanelHeader title="progress" />
            <div style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, color: '#64748b' }}>tasks</span>
                <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, color: '#94a3b8', fontWeight: 500 }}>{pct}%</span>
              </div>
              <div style={{ height: 5, background: '#0f172a', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ height: '100%', borderRadius: 3, background: progColor, width: `${pct}%`, transition: 'width 0.4s' }} />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div style={{ background: '#0f172a', borderRadius: 8, padding: '10px' }}>
                <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', marginBottom: 3 }}>open</div>
                <div style={{ fontSize: 20, fontWeight: 500, color: '#e2e8f0', lineHeight: 1 }}>{tasks.filter(t => !t.done).length}</div>
              </div>
              <div style={{ background: '#0f172a', borderRadius: 8, padding: '10px' }}>
                <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', marginBottom: 3 }}>done</div>
                <div style={{ fontSize: 20, fontWeight: 500, color: C.t400, lineHeight: 1 }}>{tasks.filter(t => t.done).length}</div>
              </div>
            </div>
          </PanelCard>

          {/* Milestones */}
          <PanelCard>
            <PanelHeader title="milestones" action={<SmallBtn onClick={() => setShowMilestoneForm(v => !v)}>+ add</SmallBtn>} />
            {milestones.length === 0 && !showMilestoneForm && (
              <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, color: '#64748b', textAlign: 'center', padding: '0.5rem 0' }}>no milestones</div>
            )}
            {milestones.map(m => (
              <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '0.5px solid #1e293b' }}
                onMouseEnter={e => { const el = e.currentTarget.querySelector<HTMLElement>('.m-del'); if (el) el.style.opacity = '1' }}
                onMouseLeave={e => { const el = e.currentTarget.querySelector<HTMLElement>('.m-del'); if (el) el.style.opacity = '0' }}
              >
                <div onClick={() => toggleMilestone(m)} style={{ width: 10, height: 10, background: m.done ? C.gr400 : C.a400, transform: 'rotate(45deg)', borderRadius: 1, flexShrink: 0, cursor: 'pointer' }} />
                <span style={{ fontSize: 12, color: m.done ? '#64748b' : '#e2e8f0', textDecoration: m.done ? 'line-through' : 'none', flex: 1 }}>{m.name}</span>
                <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 9, color: '#64748b' }}>{fmtDate(m.date)}</span>
                <button className="m-del" onClick={() => deleteMilestone(m.id)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', fontSize: 10, padding: '1px 3px', opacity: isMobile ? 1 : 0, transition: 'opacity .1s', borderRadius: 3 }}>✕</button>
              </div>
            ))}
            {showMilestoneForm && (
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 0', borderTop: '0.5px solid #334155' }}>
                <input autoFocus placeholder="Milestone name" value={newMilestoneName}
                  onChange={e => setNewMilestoneName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') saveMilestone(); if (e.key === 'Escape') setShowMilestoneForm(false) }}
                  style={{ ...inputStyle, width: '100%', fontSize: 12 }} />
                <input type="date" value={newMilestoneDate} onChange={e => setNewMilestoneDate(e.target.value)}
                  style={{ ...inputStyle, width: '100%', fontSize: 12 }} />
                <div style={{ display: 'flex', gap: 5 }}>
                  <button onClick={saveMilestone} style={{ flex: 1, fontFamily: 'var(--font-mono, monospace)', fontSize: 10, background: C.a400, color: C.a50, border: 'none', borderRadius: 6, padding: '5px 0', cursor: 'pointer' }}>save</button>
                  <button onClick={() => setShowMilestoneForm(false)} style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 10, background: 'none', border: '0.5px solid #334155', borderRadius: 6, padding: '5px 10px', cursor: 'pointer', color: '#64748b' }}>✕</button>
                </div>
              </div>
            )}
          </PanelCard>

          {/* Project notes */}
          <PanelCard>
            <PanelHeader title="project notes" />
            <textarea
              style={{ ...inputStyle, width: '100%', minHeight: 100 }}
              placeholder="Decisions, blockers, links, client comms..."
              defaultValue={generalNote?.content ?? ''}
              onBlur={e => upsertNote('general', e.target.value)}
            />
          </PanelCard>

          {/* Bindings */}
          {(() => {
            const myTags = project.tags ?? []
            const related = allProjects.filter(p => p.id !== project.id && (p.tags ?? []).some(t => myTags.includes(t)))
            if (!myTags.length && !related.length) return null
            return (
              <PanelCard>
                <PanelHeader title="related projects" />
                {related.length === 0 ? (
                  <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, color: '#334155', textAlign: 'center', padding: '0.5rem 0' }}>no projects share these tags yet</div>
                ) : related.map(p => {
                  const sharedTags = (p.tags ?? []).filter(t => myTags.includes(t))
                  const { bg, color } = STATUS_COLORS[p.status]
                  return (
                    <div key={p.id} style={{ padding: '7px 0', borderBottom: '0.5px solid #1e293b' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <span style={{ fontSize: 12, color: '#e2e8f0', flex: 1, lineHeight: 1.3 }}>{p.name}</span>
                        <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 9, textTransform: 'uppercase', padding: '2px 7px', borderRadius: 20, background: bg, color, whiteSpace: 'nowrap' }}>{p.status}</span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                        {sharedTags.map(t => (
                          <span key={t} style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 9, padding: '1px 6px', borderRadius: 3, background: C.a400, color: C.a50, letterSpacing: '0.04em' }}>{t}</span>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </PanelCard>
            )
          })()}
        </div>
      </div>

      {confetti && <ConfettiBurst onDone={() => setConfetti(false)} />}

      {showEditModal && (
        <EditProjectModal
          project={project}
          onClose={() => setShowEditModal(false)}
          onSave={saveEditProject}
        />
      )}
    </div>
  )
}

// ─── CONFETTI ─────────────────────────────────────────────────────────────────
function ConfettiBurst({ onDone }: { onDone: () => void }) {
  const colors = [C.t400, C.a400, C.c400, C.p400, C.gr400, C.b400]
  const pieces = Array.from({ length: 60 }, (_, i) => ({
    id: i,
    left: Math.random() * 100,
    delay: Math.random() * 0.8,
    dur: 1.5 + Math.random() * 1.5,
    color: colors[Math.floor(Math.random() * colors.length)],
    size: 5 + Math.random() * 6,
    pill: Math.random() > 0.5,
  }))
  useEffect(() => { const t = setTimeout(onDone, 4000); return () => clearTimeout(t) }, [onDone])
  return (
    <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 9999 }}>
      <style>{`@keyframes cffall{0%{opacity:1;transform:translateY(-10px) rotate(0deg)}100%{opacity:0;transform:translateY(100vh) rotate(720deg)}}`}</style>
      {pieces.map(p => (
        <div key={p.id} style={{
          position: 'absolute', left: `${p.left}%`, top: 0,
          width: p.size, height: p.size, background: p.color,
          borderRadius: p.pill ? '50%' : 1,
          animation: `cffall ${p.dur}s ${p.delay}s ease-in forwards`,
        }} />
      ))}
    </div>
  )
}

// ─── ROOT PAGE ────────────────────────────────────────────────────────────────
export default function TasksPage() {
  const [view, setView]         = useState<'picker'|'detail'>('picker')
  const [projects, setProjects] = useState<Project[]>([])
  const [selected, setSelected] = useState<Project | null>(null)
  const [loading, setLoading]   = useState(true)
  const [showNew, setShowNew]   = useState(false)
  const [taskCounts, setTaskCounts] = useState<Record<string, TaskCounts>>({})

  useEffect(() => {
    const load = async () => {
      const [{ data: pData }, { data: tData }] = await Promise.all([
        supabase.from('projects').select('*').order('updated_at', { ascending: false }),
        supabase.from('project_tasks').select('project_id, done'),
      ])
      setProjects((pData ?? []) as Project[])
      const counts: Record<string, TaskCounts> = {}
      for (const t of (tData ?? []) as { project_id: string; done: boolean }[]) {
        if (!counts[t.project_id]) counts[t.project_id] = { total: 0, done: 0 }
        counts[t.project_id].total++
        if (t.done) counts[t.project_id].done++
      }
      setTaskCounts(counts)
      setLoading(false)
    }
    load()
  }, [])

  const handleSelect = (p: Project) => { setSelected(p); setView('detail') }
  const handleBack   = () => { setView('picker'); setSelected(null) }

  const handleProjectUpdate = (p: Project) => {
    setProjects(prev => prev.map(x => x.id === p.id ? p : x))
    setSelected(p)
  }

  const handleDelete = (id: string) => {
    setProjects(prev => prev.filter(p => p.id !== id))
    setTaskCounts(prev => { const n = { ...prev }; delete n[id]; return n })
  }

  const handleNewProject = async (form: Partial<Project>) => {
    const { data } = await supabase.from('projects').insert(form).select().single()
    if (data) {
      setProjects(prev => [data as Project, ...prev])
      setSelected(data as Project)
      setView('detail')
    }
    setShowNew(false)
  }

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    const rows = parseCSV(text)
    if (!rows.length) return
    const { data } = await supabase.from('projects').insert(rows).select()
    if (data) setProjects(prev => [...(data as Project[]), ...prev])
    e.target.value = ''
  }

  return (
    <div style={{ minHeight: '100vh', background: '#0f172a' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto', minHeight: '100vh', background: '#0f172a' }}>
        {view === 'picker' && (
          <ProjectPicker
            projects={projects}
            loading={loading}
            taskCounts={taskCounts}
            onSelect={handleSelect}
            onNew={() => setShowNew(true)}
            onImport={handleImport}
            onExport={() => exportCSV(projects)}
          />
        )}
        {view === 'detail' && selected && (
          <ProjectDetail
            project={selected}
            onBack={handleBack}
            onProjectUpdate={handleProjectUpdate}
            onDelete={handleDelete}
            allProjects={projects}
          />
        )}
        {showNew && <NewProjectModal onClose={() => setShowNew(false)} onSave={handleNewProject} />}
      </div>
    </div>
  )
}
