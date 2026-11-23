import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X, Plus, RotateCw, Trash2, Ban, Sparkles, CircleCheck, ChevronLeft, ChevronRight, ArrowUpDown, ArrowUp, ArrowDown,
  HandCoins, Smartphone, Pencil, MoveRight, Merge, AlertTriangle,
} from 'lucide-react'
import { Button } from '../../components/ui'
import Avatar from '../../components/Avatar'
import { useLang, formatETB } from '../../lib/i18n'
import { useStore, areaName } from '../../lib/store'
import { waiters } from '../../lib/session'
import { FLOOR_W, GRID, collides, keepInside, fitInside, sided, floorHeight, defaultSize, findSpot, layout, spotOf } from '../../lib/floor'
import { useDialog } from '../../lib/useDialog'

// The five floor states and their colours, shared by tables, the legend, the panel and the list
export const floorStatuses = ['available', 'occupied', 'attention', 'cleaning', 'out']
export const floorStyle = {
  available: { dot: 'bg-emerald-500', soft: 'bg-emerald-50 text-emerald-700', hex: '#10b981', fill: '#ecfdf5', edge: '#34d399' },
  occupied: { dot: 'bg-blue-500', soft: 'bg-blue-50 text-blue-700', hex: '#3b82f6', fill: '#eff6ff', edge: '#60a5fa' },
  attention: { dot: 'bg-red-500', soft: 'bg-red-50 text-red-700', hex: '#ef4444', fill: '#fef2f2', edge: '#f87171' },
  cleaning: { dot: 'bg-yellow-400', soft: 'bg-yellow-50 text-yellow-800', hex: '#facc15', fill: '#fefce8', edge: '#facc15' },
  out: { dot: 'bg-stone-400', soft: 'bg-stone-100 text-stone-600', hex: '#a8a29e', fill: '#f5f5f4', edge: '#a8a29e' },
}
export const shapes = ['round', 'square', 'long', 'booth']

const waiterName = (id) => waiters.find((w) => w.id === id)?.name

// Where each seat marker goes around the table, and how wide the markers are. `deg` turns a
// marker to lie along the table's edge.
function seatLayout(t) {
  const n = t.seats
  const round = t.shape === 'round'
  const sides = round ? [] : sided(t.shape) ? (t.w >= t.h ? ['top', 'bottom'] : ['left', 'right']) : ['top', 'bottom', 'left', 'right']
  const per = Object.fromEntries(sides.map((s) => [s, 0]))
  for (let i = 0; i < n; i++) per[sides[i % sides.length]]++
  const sideLen = (s) => (s === 'top' || s === 'bottom' ? t.w : t.h)
  const span = round ? (Math.PI * t.w) / n : Math.min(...sides.filter((s) => per[s]).map((s) => sideLen(s) / per[s]))
  const size = Math.max(18, Math.min(34, span * 0.6))

  if (round) {
    const r = t.w / 2
    const spots = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2
      return { chair: [r + Math.cos(a) * (r + 12), r + Math.sin(a) * (r + 12)], deg: (a * 180) / Math.PI - 90 }
    })
    return { size, spots }
  }
  const spots = sides.flatMap((s) => {
    const k = per[s]
    return Array.from({ length: k }, (_, i) => {
      const along = ((i + 1) / (k + 1)) * sideLen(s)
      return {
        top: { chair: [along, -12], deg: 0 },
        bottom: { chair: [along, t.h + 12], deg: 0 },
        left: { chair: [-12, along], deg: 90 },
        right: { chair: [t.w + 12, along], deg: 90 },
      }[s]
    })
  })
  return { size, spots }
}

// A booth's benches along its long sides
function Benches({ t }) {
  const across = t.w >= t.h
  const len = (across ? t.w : t.h) - 8
  const style = (first) =>
    across
      ? { left: 4, width: len, height: 14, top: first ? -22 : t.h + 8 }
      : { top: 4, height: len, width: 14, left: first ? -22 : t.w + 8 }
  return [true, false].map((first) => <span key={String(first)} aria-hidden="true" className="absolute rounded-full bg-stone-300" style={style(first)} />)
}

function FloorTable({ t, info, editing, selected, bad, onPointerDown, onResizeDown, onClick, onKeyDown }) {
  const { t: tr, lang } = useLang()
  const { order, status, amount, waiterId, showWaiter, calling, dim, assigning, mine } = info
  const round = t.shape === 'round'
  const radius = round ? '9999px' : t.shape === 'booth' ? '14px' : '18px'
  const { size: seat, spots } = seatLayout(t)
  const look = floorStyle[status]
  // Small tables only have room for the number; the full status is in the button's label and the panel
  const compact = Math.min(t.w, t.h) < 150
  const ring = assigning ? (mine ? 'ring-4 ring-foreground' : '') : bad ? 'ring-4 ring-red-600' : selected ? 'ring-4 ring-blue-600 outline-2 outline-dashed outline-offset-8 outline-blue-600' : ''
  const label = `${tr('menu_table')} ${t.name}, ${assigning ? (waiterName(waiterId) ?? tr('unassigned')) : tr(`fs_${status}`)}`
  // Under the number: who serves it while assigning, else the table's current status
  const caption = assigning
    ? (waiterName(waiterId) ?? tr('unassigned'))
    : order !== 'free' && status !== 'out'
      ? tr(`tstat_${order}`)
      : tr(`fs_${status}`)

  return (
    <div
      className={`absolute transition-[opacity,filter] duration-300 ${dim ? 'opacity-25' : ''} ${status === 'out' && !editing ? 'grayscale' : ''} ${assigning && !mine ? 'opacity-60 grayscale' : ''}`}
      style={{ left: t.x, top: t.y, width: t.w, height: t.h, zIndex: selected ? 5 : 1 }}
    >
      {t.shape === 'booth' ? (
        <Benches t={t} />
      ) : (
        spots.map((s, i) => (
          <span
            key={i}
            aria-hidden="true"
            className="absolute h-2.5 rounded-full bg-stone-300"
            style={{ left: s.chair[0], top: s.chair[1], width: seat, transform: `translate(-50%, -50%) rotate(${s.deg}deg)` }}
          />
        ))
      )}

      <button
        type="button"
        onClick={onClick}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        aria-label={label}
        aria-pressed={editing ? selected : assigning ? mine : undefined}
        // A flat top-down shape in the status colour: fill and edge say how the table is doing
        style={{ borderRadius: radius, background: look.fill, borderColor: look.edge, borderStyle: status === 'out' ? 'dashed' : 'solid' }}
        className={`absolute inset-0 flex flex-col items-center justify-center border-2 text-foreground transition-colors duration-200 focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-blue-600 ${
          editing ? 'cursor-grab touch-none active:cursor-grabbing' : 'cursor-pointer hover:brightness-[0.97]'
        } ${ring}`}
      >
        <span className={`pointer-events-none font-semibold leading-none ${compact ? 'text-lg' : 'text-2xl'}`}>{t.name}</span>
        {!compact && <span className="pointer-events-none mt-1 whitespace-nowrap text-xs font-medium text-muted-foreground">{caption}</span>}
        {!compact && !assigning && amount > 0 && <span className="tabular pointer-events-none mt-0.5 text-xs font-semibold">{formatETB(amount, lang)}</span>}
      </button>

      {!assigning && !editing && status === 'attention' && (
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-2 border-4 border-red-500"
          style={{ borderRadius: round ? '9999px' : '26px' }}
          animate={{ scale: [1, 1.08], opacity: [0.9, 0] }}
          transition={{ duration: 1.4, repeat: Infinity }}
        />
      )}
      {!assigning && !editing && calling && (
        <motion.span
          className="pointer-events-none absolute -left-3 -top-3 z-10 grid h-9 w-9 place-items-center rounded-full bg-primary text-white shadow-lg ring-2 ring-white"
          animate={{ scale: [1, 1.18, 1] }}
          transition={{ duration: 1, repeat: Infinity }}
          aria-hidden="true"
        >
          {calling === 'paid' ? <Smartphone size={16} /> : <HandCoins size={16} />}
        </motion.span>
      )}
      {(showWaiter || assigning) && waiterId && !editing && (
        <span className="pointer-events-none absolute -right-3 -top-3 z-10" aria-hidden="true">
          <Avatar staffId={waiterId} name={waiterName(waiterId)} size={32} />
        </span>
      )}
      {editing && selected && (
        <span
          role="presentation"
          onPointerDown={onResizeDown}
          className="absolute -bottom-4 -right-4 z-10 grid h-9 w-9 cursor-nwse-resize touch-none place-items-center rounded-full bg-white text-foreground shadow-lg ring-2 ring-foreground"
        >
          <span className="h-2.5 w-2.5 rotate-45 border-b-2 border-r-2 border-current" />
        </span>
      )}
    </div>
  )
}

// What the floor itself looks like in each area
const grid = 'radial-gradient(circle, rgb(0 0 0 / 0.09) 1px, transparent 1.5px)'
const floors = {
  hall: { backgroundColor: '#fafaf9', backgroundImage: grid, backgroundSize: '40px 40px' },
  terrace: { backgroundColor: '#f6faf7', backgroundImage: grid, backgroundSize: '40px 40px' },
}

// One area's floor, scaled to the screen. Only this area's tables are drawn.
export function FloorCanvas({ areaId, items, info, editing, selectedId, badId, onSelect, onOpen, onChange, onDragEnd }) {
  const { t } = useLang()
  const box = useRef(null)
  const [scale, setScale] = useState(1)
  // Shrinks to the tables; while editing there is room below them to drag tables further down
  const height = floorHeight(items) + (editing ? 240 : 0)

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => setScale(Math.max(0.55, el.clientWidth / FLOOR_W))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Dragging a table (or its corner) in edit mode. Pointer moves are turned back into floor units.
  const drag = (e, table, mode) => {
    if (!editing || e.button > 0) return
    e.preventDefault()
    e.stopPropagation()
    onSelect(table.id)
    const start = { x: e.clientX, y: e.clientY, spot: spotOf(table) }
    const move = (ev) => {
      const dx = (ev.clientX - start.x) / scale
      const dy = (ev.clientY - start.y) / scale
      if (mode === 'move') return onChange(table.id, { ...start.spot, x: start.spot.x + dx, y: start.spot.y + dy })
      const max = sided(table.shape) ? 960 : 320
      let w = Math.min(max, Math.max(80, start.spot.w + dx))
      let h = Math.min(max, Math.max(80, start.spot.h + dy))
      if (!sided(table.shape)) w = h = Math.max(w, h)
      onChange(table.id, { ...start.spot, w: Math.round(w / GRID) * GRID, h: Math.round(h / GRID) * GRID }, 'resize')
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      onDragEnd?.()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // Arrow keys move the table; with Ctrl (or Cmd) held they resize it
  const keys = (e, table) => {
    if (!editing) return
    const step = e.shiftKey ? GRID * 5 : GRID
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
    if (!d) return
    e.preventDefault()
    onSelect(table.id)
    if (!(e.ctrlKey || e.metaKey)) return onChange(table.id, { ...spotOf(table), x: table.x + d[0], y: table.y + d[1] })
    const grow = d[0] || d[1]
    const w = Math.max(80, table.w + grow)
    const h = sided(table.shape) ? Math.max(80, table.h + (d[1] || 0)) : w
    onChange(table.id, { ...spotOf(table), w: sided(table.shape) ? Math.max(80, table.w + d[0]) : w, h }, 'resize')
  }

  return (
    <div ref={box} className="overflow-x-auto overscroll-x-contain rounded-[1.5rem]">
      <div style={{ width: FLOOR_W * scale, height: height * scale }} className="relative">
        <div
          className="absolute left-0 top-0 origin-top-left overflow-hidden rounded-[1.5rem] border-2 border-border"
          style={{ width: FLOOR_W, height, transform: `scale(${scale})`, ...(floors[areaId] ?? floors.hall) }}
          onPointerDown={() => editing && onSelect(null)}
        >
          {/* A gap in the wall for the door */}
          <span className="absolute -bottom-[2px] left-1/2 h-[2px] w-40 -translate-x-1/2 bg-white" aria-hidden="true" />
          <span className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-md border border-border bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground" aria-hidden="true">
            {t('fp_entrance')}
          </span>
          {items.map((table) => (
            <FloorTable
              key={table.id}
              t={table}
              info={info(table.id)}
              editing={editing}
              selected={editing && selectedId === table.id}
              bad={badId === table.id}
              onClick={() => !editing && onOpen(table.id)}
              onPointerDown={(e) => drag(e, table, 'move')}
              onResizeDown={(e) => drag(e, table, 'resize')}
              onKeyDown={(e) => keys(e, table)}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

// Unsaved layout edits are kept for this browser tab, so leaving the page (or refreshing) doesn't lose them
const DRAFT_KEY = 'gebeta-layout-draft'
export const pendingLayout = () => {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY))
  } catch {
    return null
  }
}

// Edit mode: keeps a draft of moved tables until Save, refusing any spot that overlaps another table
export function useLayoutDraft(areaTables, areaId) {
  const { saveLayout } = useStore()
  const [draft, setDraftState] = useState(() => {
    const kept = pendingLayout()
    return kept?.area === areaId ? kept.spots : null
  })
  const [bad, setBad] = useState(null)
  const base = layout(areaTables)
  const items = base.map((t) => (draft?.[t.id] ? { ...t, ...draft[t.id] } : t))

  const setDraft = (fn) =>
    setDraftState((d) => {
      const next = typeof fn === 'function' ? fn(d) : fn
      if (next) sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ area: areaId, spots: next }))
      else sessionStorage.removeItem(DRAFT_KEY)
      return next
    })

  // Closing the tab would lose the draft, so the browser asks first
  useEffect(() => {
    if (!draft) return
    const warn = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [draft])

  // Moving keeps the size and stays inside the walls; resizing keeps the spot and stops at the wall
  const change = (id, spot, mode = 'move') => {
    const table = items.find((x) => x.id === id)
    const next = mode === 'resize' ? fitInside({ ...table, ...spot }) : keepInside({ ...table, ...spot })
    if (collides(next, items)) return setBad(id)
    setBad(null)
    setDraft((d) => ({ ...d, [id]: spotOf(next) }))
  }
  const rotate = (id) => {
    const table = items.find((x) => x.id === id)
    change(id, { ...spotOf(table), w: table.h, h: table.w }, 'resize')
  }
  // Saves the tables that were moved, plus any never placed before so they don't drift.
  // Untouched tables keep what is saved, so another device's edits to them aren't overwritten.
  const save = () => {
    const changed = items.filter((t) => draft?.[t.id] || areaTables.find((a) => a.id === t.id)?.x == null)
    saveLayout(Object.fromEntries(changed.map((t) => [t.id, spotOf(t)])))
    setDraft(null)
    setBad(null)
  }
  const cancel = () => {
    setDraft(null)
    setBad(null)
  }
  return { items, change, rotate, save, cancel, bad, clearBad: () => setBad(null), dirty: Boolean(draft) }
}

function Modal({ title, onClose, children, wide = false }) {
  const { t } = useLang()
  const ref = useDialog(onClose)
  return (
    <motion.div className="fixed inset-0 z-[60] overflow-y-auto bg-black/40 p-3 sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 24, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className={`mx-auto mt-[6vh] rounded-3xl bg-card p-5 shadow-2xl sm:p-6 ${wide ? 'max-w-xl' : 'max-w-md'}`}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-bold">{title}</h2>
          <button onClick={onClose} aria-label={t('fp_close')} className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-muted">
            <X size={20} />
          </button>
        </div>
        {children}
      </motion.div>
    </motion.div>
  )
}

const field = 'clay-inset h-12 w-full rounded-2xl border-0 px-4 font-semibold outline-none focus:ring-4 focus:ring-primary/15 disabled:opacity-60'

// Little drawing of each shape for the shape picker
function ShapeIcon({ shape }) {
  const top = { round: 'h-7 w-7 rounded-full', square: 'h-7 w-7 rounded-md', long: 'h-6 w-11 rounded-md', booth: 'h-5 w-10 rounded-sm' }[shape]
  return (
    <span className="relative grid h-11 place-items-center" aria-hidden="true">
      {shape === 'booth' && <span className="absolute h-9 w-12 rounded-md border-y-[5px] border-[#2f5d46]" />}
      <span className={`relative bg-[#c08a55] ${top}`} />
    </span>
  )
}

// Add or change a table's number, shape and area; the number is fixed once made
export function TableFormModal({ editing, defaultArea, onClose, onSaved }) {
  const { t, pick } = useLang()
  const { tables, areas, assignments, saveTable, saveLayout } = useStore()
  const [form, setForm] = useState(() => ({
    name: '', area: defaultArea, seats: 4, shape: 'square', ...editing,
    waiterId: Object.keys(assignments).find((id) => assignments[id]?.includes(editing?.id)) ?? '',
  }))
  const [error, setError] = useState('')
  const set = (k, v) => (setForm((f) => ({ ...f, [k]: v })), setError(''))

  const submit = (e) => {
    e.preventDefault()
    const name = String(form.name).trim()
    if (!/^[\w-]{1,6}$/.test(name)) return setError(t('qr_err_number'))
    const id = editing?.id ?? `t${name.toLowerCase()}`
    if (!editing && tables.some((x) => x.id === id || x.name.toLowerCase() === name.toLowerCase())) return setError(t('qr_err_taken'))

    // Give it a free spot on its area's plan, and pin down the tables already there so nothing jumps
    const changedSpot = !editing || editing.area !== form.area || editing.shape !== form.shape || editing.seats !== form.seats
    const others = layout(tables.filter((x) => x.area === form.area && x.id !== id))
    let spot = {}
    if (changedSpot) {
      const size = defaultSize(form.shape, form.seats)
      const keep = editing && editing.area === form.area && editing.x != null ? { ...editing, ...size } : null
      spot = keep && !collides(keepInside(keep), others) ? spotOf(keepInside(keep)) : { ...size, ...findSpot({ ...form, ...size, id }, others) }
      saveLayout(Object.fromEntries(others.map((x) => [x.id, spotOf(x)])))
    }
    saveTable({ id, name, area: form.area, seats: form.seats, shape: form.shape, waiterId: form.waiterId, ...spot })
    onSaved?.(id, form.area)
    onClose()
  }

  return (
    <Modal title={editing ? `${t('fp_edit_table')} · ${editing.name}` : t('fp_add')} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block">
          <span className="text-sm font-bold">{t('fp_number')}</span>
          <input
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            disabled={Boolean(editing)}
            placeholder="T09"
            autoFocus={!editing}
            aria-invalid={Boolean(error)}
            className={`${field} mt-1.5 text-lg`}
          />
          {editing && <span className="mt-1 block text-xs text-muted-foreground">{t('qr_number_fixed')}</span>}
        </label>
        <div>
          <span className="text-sm font-bold">{t('qr_shape')}</span>
          <div role="radiogroup" aria-label={t('qr_shape')} className="mt-1.5 grid grid-cols-4 gap-2">
            {shapes.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={form.shape === s}
                onClick={() => set('shape', s)}
                className={`cursor-pointer rounded-2xl border-2 px-1 pb-2 text-xs font-bold transition-colors ${form.shape === s ? 'border-foreground bg-muted' : 'border-border hover:bg-muted/60'}`}
              >
                <ShapeIcon shape={s} />
                {t(`shape_${s}`)}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="text-sm font-bold">{t('fp_area')}</span>
          <select value={form.area} onChange={(e) => set('area', e.target.value)} className={`${field} mt-1.5 cursor-pointer`}>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {areaName(a, t, pick)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-bold">{t('assign_waiter')}</span>
          <select value={form.waiterId} onChange={(e) => set('waiterId', e.target.value)} className={`${field} mt-1.5 cursor-pointer`}>
            <option value="">{t('assign_unassigned')}</option>
            {waiters.map((waiter) => <option key={waiter.id} value={waiter.id}>{waiter.name}</option>)}
          </select>
        </label>
        {error && (
          <p role="alert" className="text-sm font-semibold text-primary">
            {error}
          </p>
        )}
        <div className="flex gap-2 pt-1">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
            {t('qr_cancel')}
          </Button>
          <Button type="submit" className="flex-1">
            {editing ? t('item_save') : t('fp_create')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

// Add, rename and remove floor areas
export function AreasModal({ onClose }) {
  const { t, pick } = useLang()
  const { areas, tables, saveArea, removeArea } = useStore()
  const [en, setEn] = useState('')
  const [am, setAm] = useState('')
  const [renaming, setRenaming] = useState(null) // { id, en, am }

  const add = (e) => {
    e.preventDefault()
    if (!en.trim()) return
    const id = `${en.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'area'}-${Date.now().toString(36).slice(-3)}`
    saveArea({ id, name: { en: en.trim(), am: am.trim() || en.trim() } })
    setEn('')
    setAm('')
  }

  return (
    <Modal title={t('fp_areas')} onClose={onClose}>
      <p className="text-sm text-muted-foreground">{t('fp_areas_d')}</p>
      <ul className="mt-4 space-y-2">
        {areas.map((a) => {
          const n = tables.filter((x) => x.area === a.id).length
          if (renaming?.id === a.id)
            return (
              <li key={a.id} className="clay-sm space-y-2 p-3">
                <input value={renaming.en} onChange={(e) => setRenaming({ ...renaming, en: e.target.value })} aria-label={t('fp_area_name_en')} className={field} />
                <input value={renaming.am} onChange={(e) => setRenaming({ ...renaming, am: e.target.value })} aria-label={t('fp_area_name_am')} lang="am" className={field} />
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" className="flex-1" onClick={() => setRenaming(null)}>
                    {t('qr_cancel')}
                  </Button>
                  <Button
                    size="sm"
                    className="flex-1"
                    onClick={() => {
                      if (renaming.en.trim()) saveArea({ id: a.id, name: { en: renaming.en.trim(), am: renaming.am.trim() || renaming.en.trim() } })
                      setRenaming(null)
                    }}
                  >
                    {t('item_save')}
                  </Button>
                </div>
              </li>
            )
          return (
            <li key={a.id} className="clay-sm flex items-center gap-2 p-3">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{areaName(a, t, pick)}</span>
                <span className="tabular text-sm text-muted-foreground">
                  {n} {t('fp_tables_n')}
                </span>
              </span>
              <button
                onClick={() => setRenaming({ id: a.id, en: a.name?.en ?? t(`area_${a.id}`), am: a.name?.am ?? '' })}
                aria-label={`${t('edit')} ${areaName(a, t, pick)}`}
                className="grid h-11 w-11 cursor-pointer place-items-center rounded-2xl text-muted-foreground hover:bg-muted"
              >
                <Pencil size={16} />
              </button>
              <button
                onClick={() => removeArea(a.id)}
                disabled={n > 0 || areas.length < 2}
                title={n > 0 ? t('fp_area_keep') : undefined}
                aria-label={`${t('remove')} ${areaName(a, t, pick)}`}
                className="grid h-11 w-11 cursor-pointer place-items-center rounded-2xl text-muted-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-30"
              >
                <Trash2 size={16} />
              </button>
            </li>
          )
        })}
      </ul>
      <form onSubmit={add} className="mt-5 space-y-2 border-t border-border pt-4">
        <h3 className="font-bold">{t('fp_area_new')}</h3>
        <input value={en} onChange={(e) => setEn(e.target.value)} placeholder={t('fp_area_name_en')} aria-label={t('fp_area_name_en')} className={field} />
        <input value={am} onChange={(e) => setAm(e.target.value)} placeholder={t('fp_area_name_am')} aria-label={t('fp_area_name_am')} lang="am" className={field} />
        <Button type="submit" className="w-full" disabled={!en.trim()}>
          <Plus size={17} aria-hidden="true" /> {t('fp_area_add')}
        </Button>
      </form>
    </Modal>
  )
}

// "Add order" for guests who can't order from their phone: the waiter types the number of the table
// they're at (one of their own tables, free or already ordering) and lands on its menu
function AddOrderModal({ tables, onClose, onOpen }) {
  const { t } = useLang()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  // "4", "T4" and "t4" all mean table 4
  const typed = value.trim().replace(/^t(?=\w)/i, '').toLowerCase()
  const go = (e) => {
    e.preventDefault()
    if (!typed) return
    const table = tables.find((x) => String(x.name).toLowerCase() === typed)
    if (!table) return setError(`${t('fp_no_such_table')} ${value.trim()}`)
    if (table.service === 'out') return setError(t('fp_out_banner'))
    onOpen(table.id, true)
    onClose()
  }
  return (
    <Modal title={t('t_add_order')} onClose={onClose}>
      <p className="text-sm text-muted-foreground">{t('fp_type_table_d')}</p>
      <form onSubmit={go} className="mt-4 space-y-3">
        <label className="block">
          <span className="text-sm font-bold">{t('fp_table_number')}</span>
          <input
            value={value}
            onChange={(e) => (setValue(e.target.value), setError(''))}
            inputMode="text"
            autoComplete="off"
            autoFocus
            list="add-order-tables"
            placeholder={tables[0] ? String(tables[0].name) : ''}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'add-order-error' : undefined}
            className={`${field} tabular mt-1.5 text-lg font-bold`}
          />
          <datalist id="add-order-tables">
            {tables.map((x) => (
              <option key={x.id} value={x.name} />
            ))}
          </datalist>
        </label>
        {error && (
          <p id="add-order-error" role="alert" className="flex gap-2 text-sm font-semibold text-primary">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={!typed}>
          {t('fp_go')}
        </Button>
      </form>
    </Modal>
  )
}

// New order, move guests to another table, or merge two tables' orders
export function QuickActionModal({ mode, tables, onClose, onOpen, fromId: forcedFrom }) {
  const { t, pick } = useLang()
  const { areas, floorStatus, tableStatus, isBusy, drafts, moveGuests, mergeTables } = useStore()
  const free = tables.filter((x) => floorStatus(x.id) === 'available' && !isBusy(x.id) && !drafts[x.id]?.length)
  const seated = tables.filter((x) => tableStatus(x.id) !== 'free')
  const list = mode === 'new' ? free : seated
  const [pickedFrom, setFrom] = useState('')
  // Re-checked every render, so a table another device just filled can't stay selected
  const from = forcedFrom && list.some((x) => x.id === forcedFrom)
    ? forcedFrom
    : (list.some((x) => x.id === pickedFrom) ? pickedFrom : (list[0]?.id ?? ''))
  const targets = mode === 'merge' ? seated.filter((x) => x.id !== from) : free.filter((x) => x.id !== from)
  const [to, setTo] = useState('')
  const target = targets.some((x) => x.id === to) ? to : (targets[0]?.id ?? '')
  const [error, setError] = useState('')
  const areaOf = (x) => areaName(areas.find((a) => a.id === x.area), t, pick)
  const option = (x) => (
    <option key={x.id} value={x.id}>
      {t('menu_table')} {x.name} · {areaOf(x)}
    </option>
  )
  const title = { new: t('fp_new_order'), move: t('fp_move'), merge: t('fp_merge') }[mode]

  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (mode === 'new') return (onOpen(from, true), onClose())
    if (busy) return
    setBusy(true)
    const ok = await (mode === 'move' ? moveGuests(from, target) : mergeTables(from, target))
    setBusy(false)
    if (!ok) return setError(t(mode === 'move' ? 'fp_target_taken' : 'fp_busy'))
    onOpen(target)
    onClose()
  }

  if (mode === 'new') return <AddOrderModal tables={tables} onClose={onClose} onOpen={onOpen} />

  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm text-muted-foreground">{t(`fp_${mode}_d`)}</p>
      {list.length === 0 || (mode !== 'new' && targets.length === 0) ? (
        <p className="mt-4 rounded-2xl bg-muted p-4 text-center font-semibold text-muted-foreground">{mode === 'merge' ? t('fp_none_merge') : list.length === 0 && mode !== 'new' ? t('fp_none_seated') : t('fp_no_free')}</p>
      ) : (
        <div className="mt-4 space-y-3">
          {!forcedFrom && <label className="block">
            <span className="text-sm font-bold">{mode === 'new' ? t('fp_pick') : t('fp_from')}</span>
            <select value={from} onChange={(e) => (setFrom(e.target.value), setError(''))} className={`${field} mt-1.5 cursor-pointer`}>
              {list.map(option)}
            </select>
          </label>}
          {mode !== 'new' && (
            <label className="block">
              <span className="text-sm font-bold">{mode === 'merge' ? t('fp_into') : t('fp_to')}</span>
              <select value={target} onChange={(e) => (setTo(e.target.value), setError(''))} className={`${field} mt-1.5 cursor-pointer`}>
                {targets.map(option)}
              </select>
            </label>
          )}
          {error && (
            <p role="alert" className="flex gap-2 text-sm font-semibold text-primary">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {error}
            </p>
          )}
          <Button className="w-full" onClick={go} disabled={busy || !from || (mode !== 'new' && !target)} aria-busy={busy}>
            {mode === 'new' ? t('fp_go') : mode === 'move' ? t('fp_do_move') : t('fp_do_merge')}
          </Button>
        </div>
      )}
    </Modal>
  )
}

// Ring chart of the floor's states with a count per state; tapping one filters the floor and list
function StatusRing({ counts, total, active, onPick }) {
  const { t } = useLang()
  const r = 42
  const c = 2 * Math.PI * r
  let offset = 0
  return (
    <div className="flex items-center gap-4">
      <div className="relative h-28 w-28 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeWidth="11" className="text-muted" />
          {total > 0 &&
            floorStatuses.map((s) => {
              const len = (counts[s] / total) * c
              const seg = <circle key={s} cx="50" cy="50" r={r} fill="none" stroke={floorStyle[s].hex} strokeWidth="11" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset} />
              offset += len
              return seg
            })}
        </svg>
        <span className="absolute inset-0 grid place-items-center text-center">
          <span>
            <span className="tabular block font-display text-3xl font-bold leading-none">{total}</span>
            <span className="text-[11px] font-semibold text-muted-foreground">{t('fp_total')}</span>
          </span>
        </span>
      </div>
      <ul className="min-w-0 flex-1 space-y-0.5">
        {floorStatuses.map((s) => (
          <li key={s}>
            <button
              onClick={() => onPick(active === s ? 'all' : s)}
              aria-pressed={active === s}
              className={`flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-xl px-2 text-left text-sm font-semibold transition-colors ${active === s ? 'bg-foreground text-white' : 'hover:bg-muted'}`}
            >
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${floorStyle[s].dot}`} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{t(`fs_${s}`)}</span>
              <span className="tabular font-bold">{counts[s]}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

const select = 'clay-inset h-11 w-full cursor-pointer rounded-xl border-0 px-3 text-sm font-semibold outline-none focus:ring-4 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-50'

// Right-hand column for managers: live counts, quick actions and filters
// `locked` while the layout is being edited: these would open tables or switch areas mid-edit
export function ManagerPanel({ counts, total, filters, setFilters, areaOptions, onQuick, locked = false }) {
  const { t } = useLang()
  const set = (k, v) => setFilters((f) => ({ ...f, [k]: v }))
  const filtered = filters.status !== 'all' || filters.shape !== 'all'
  return (
    <aside className="space-y-4" aria-label={t('fp_status_title')}>
      <section className="clay p-4">
        <h2 className="mb-3 font-bold">{t('fp_status_title')}</h2>
        <StatusRing counts={counts} total={total} active={filters.status} onPick={(v) => set('status', v)} />
      </section>
      <section className="clay p-4">
        <h2 className="mb-3 font-bold">{t('fp_quick')}</h2>
        <div className="grid gap-2">
          <Button variant="secondary" onClick={() => onQuick('move')} disabled={locked} className="justify-start">
            <MoveRight size={18} aria-hidden="true" /> {t('fp_move')}
          </Button>
          <Button variant="secondary" onClick={() => onQuick('merge')} disabled={locked} className="justify-start">
            <Merge size={18} aria-hidden="true" /> {t('fp_merge')}
          </Button>
        </div>
      </section>
      <section className="clay space-y-2.5 p-4">
        <h2 className="font-bold">{t('fp_filters')}</h2>
        <select aria-label={t('fp_area')} disabled={locked} value={filters.area} onChange={(e) => set('area', e.target.value)} className={select}>
          {areaOptions.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <select aria-label={t('fp_status')} value={filters.status} onChange={(e) => set('status', e.target.value)} className={select}>
          <option value="all">{t('fp_all_status')}</option>
          {floorStatuses.map((s) => (
            <option key={s} value={s}>
              {t(`fs_${s}`)}
            </option>
          ))}
        </select>
        <select aria-label={t('fp_type')} value={filters.shape} onChange={(e) => set('shape', e.target.value)} className={select}>
          <option value="all">{t('fp_all_types')}</option>
          {shapes.map((s) => (
            <option key={s} value={s}>
              {t(`shape_${s}`)}
            </option>
          ))}
        </select>
        {filtered && (
          <button onClick={() => setFilters((f) => ({ ...f, status: 'all', shape: 'all' }))} className="min-h-9 cursor-pointer text-sm font-bold text-primary underline-offset-4 hover:underline">
            {t('fp_reset')}
          </button>
        )}
      </section>
    </aside>
  )
}

const PAGE = 25
const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })

// Every table as rows: sortable, 25 a page, with bulk changes for the ones ticked
// Only managers (`canManage`) get the tick boxes, bulk changes and edit buttons; others just read and open
export function TableList({ rows, info, areaLabel, onOpen, onEdit, canManage = false, onRemoved }) {
  const { t, lang } = useLang()
  const { areas, setTableService, saveTable, removeTable } = useStore()
  const [sort, setSort] = useState({ key: 'name', dir: 1 })
  const [page, setPage] = useState(0)
  const [picked, setPicked] = useState([])
  const [note, setNote] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)

  const value = {
    name: (x) => x.name,
    area: (x) => areaLabel(x.area),
    shape: (x) => x.shape,
    status: (x) => floorStatuses.indexOf(info(x.id).status),
  }
  // Work out each row's sort value once, not on every comparison
  const keyed = rows.map((x) => [value[sort.key](x), x])
  const sorted = keyed
    .sort(([va, a], [vb, b]) => (typeof va === 'number' ? va - vb : natural(va, vb)) * sort.dir || natural(a.name, b.name))
    .map(([, x]) => x)
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE))
  const at = Math.min(page, pages - 1)
  const shown = sorted.slice(at * PAGE, at * PAGE + PAGE)
  const ids = new Set(rows.map((x) => x.id))
  const ticked = picked.filter((id) => ids.has(id))
  const allShown = shown.length > 0 && shown.every((x) => ticked.includes(x.id))

  useEffect(() => setPage(0), [rows.length])

  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const head = (key, label, cls = '') => (
    <th scope="col" className={`px-3 py-2 ${cls}`} aria-sort={sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
      <button onClick={() => setSort((s) => ({ key, dir: s.key === key ? -s.dir : 1 }))} className="inline-flex min-h-9 cursor-pointer items-center gap-1 font-bold hover:text-foreground">
        {label}
        {sort.key === key ? sort.dir > 0 ? <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" /> : <ArrowUpDown size={14} className="opacity-40" aria-hidden="true" />}
      </button>
    </th>
  )

  const bulk = (fn) => {
    fn()
    setNote('')
  }
  const removeTicked = () => {
    const removed = []
    const kept = ticked.filter((id) => {
      const r = removeTable(id)
      if (r) removed.push(r)
      return !r
    })
    setPicked(kept)
    setConfirmRemove(false)
    setNote(kept.length ? t('fp_busy_skip').replace('{n}', kept.length) : '')
    if (removed.length) onRemoved?.(removed)
  }

  return (
    <div className="clay overflow-hidden">
      <AnimatePresence>
        {canManage && ticked.length > 0 && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/70 p-3">
              <span className="mr-1 font-bold">
                <span className="tabular">{ticked.length}</span> {t('fp_selected')}
              </span>
              <select
                aria-label={t('fp_move_to')}
                value=""
                onChange={(e) => e.target.value && bulk(() => ticked.forEach((id) => saveTable({ id, area: e.target.value, x: undefined, y: undefined })))}
                className="clay-sm h-11 cursor-pointer rounded-xl border-0 px-3 text-sm font-bold outline-none"
              >
                <option value="">{t('fp_move_to')}…</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {areaLabel(a.id)}
                  </option>
                ))}
              </select>
              <Button size="sm" variant="secondary" onClick={() => bulk(() => setTableService(ticked, null))}>
                <CircleCheck size={15} aria-hidden="true" /> {t('fp_back')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => bulk(() => setTableService(ticked, 'cleaning'))}>
                <Sparkles size={15} aria-hidden="true" /> {t('fp_mark_cleaning')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => bulk(() => setTableService(ticked, 'out'))}>
                <Ban size={15} aria-hidden="true" /> {t('fp_out')}
              </Button>
              {confirmRemove ? (
                <span className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setConfirmRemove(false)}>
                    {t('qr_cancel')}
                  </Button>
                  <Button size="sm" onClick={removeTicked}>
                    <Trash2 size={15} aria-hidden="true" /> {t('fp_remove')} ({ticked.length})
                  </Button>
                </span>
              ) : (
                <Button size="sm" variant="ghost" className="text-primary" onClick={() => setConfirmRemove(true)}>
                  <Trash2 size={15} aria-hidden="true" /> {t('fp_remove')}
                </Button>
              )}
              <button onClick={() => setPicked([])} className="ml-auto min-h-11 cursor-pointer px-2 text-sm font-bold text-muted-foreground hover:text-foreground">
                {t('qr_cancel')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {note && (
        <p role="status" className="flex gap-2 border-b border-border bg-warning-soft p-3 text-sm font-semibold text-warning">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {note}
        </p>
      )}

      <ul className="divide-y divide-border sm:hidden" aria-label={t('fp_list')}>
        {shown.map((x) => {
          const i = info(x.id)
          return (
            <li key={x.id} className={`p-3 ${ticked.includes(x.id) ? 'bg-muted/60' : ''}`}>
              <div className="flex min-w-0 items-start gap-3">
                {canManage && <input type="checkbox" checked={ticked.includes(x.id)} onChange={() => toggle(x.id)} aria-label={`${t('menu_table')} ${x.name}`} className="mt-1 h-5 w-5 shrink-0 cursor-pointer" />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <button onClick={() => onOpen(x.id)} className="min-h-10 cursor-pointer text-left font-display text-lg font-bold underline-offset-4 hover:underline">{t('menu_table')} {x.name}</button>
                    <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2 py-1 text-xs font-bold ${floorStyle[i.status].soft}`}>
                      <span className={`h-2 w-2 shrink-0 rounded-full ${floorStyle[i.status].dot}`} aria-hidden="true" />
                      <span className="break-words">{t(`fs_${i.status}`)}</span>
                    </span>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">{areaLabel(x.area)} · {t(`shape_${x.shape}`)}</p>
                  <div className="mt-2 flex min-w-0 items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate text-muted-foreground">{waiterName(i.waiterId) ?? t('unassigned')}</span>
                    <span className="shrink-0 tabular font-semibold">{i.amount > 0 ? formatETB(i.amount, lang) : '—'}</span>
                  </div>
                  {i.order !== 'free' && <p className="mt-1 text-xs text-muted-foreground">{t(`tstat_${i.order}`)}</p>}
                </div>
                {canManage && <button onClick={() => onEdit(x)} aria-label={`${t('fp_edit_table')} ${x.name}`} className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-xl text-muted-foreground hover:bg-muted"><Pencil size={15} /></button>}
              </div>
            </li>
          )
        })}
        {rows.length === 0 && <li className="p-6 text-center text-sm font-semibold text-muted-foreground">{t('fp_none')}</li>}
      </ul>

      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              {canManage && (
              <th scope="col" className="w-12 px-3 py-2">
                <input
                  type="checkbox"
                  checked={allShown}
                  onChange={() => setPicked((p) => (allShown ? p.filter((id) => !shown.some((x) => x.id === id)) : [...new Set([...p, ...shown.map((x) => x.id)])]))}
                  aria-label={t('fp_select_all')}
                  className="h-5 w-5 cursor-pointer"
                />
              </th>
              )}
              {head('name', t('menu_table'))}
              {head('area', t('fp_area'))}
              {head('shape', t('fp_type'))}
              {head('status', t('fp_status'))}
              <th scope="col" className="px-3 py-2 font-bold">
                {t('fp_waiter')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-bold">
                {t('fp_bill')}
              </th>
              {canManage && (
                <th scope="col" className="px-3 py-2">
                  <span className="sr-only">{t('edit')}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((x) => {
              const i = info(x.id)
              return (
                <tr key={x.id} className={`border-b border-border/70 last:border-0 ${ticked.includes(x.id) ? 'bg-muted/60' : 'hover:bg-muted/40'}`}>
                  {canManage && (
                    <td className="px-3 py-1.5">
                      <input type="checkbox" checked={ticked.includes(x.id)} onChange={() => toggle(x.id)} aria-label={`${t('menu_table')} ${x.name}`} className="h-5 w-5 cursor-pointer" />
                    </td>
                  )}
                  <td className="px-3 py-1.5">
                    <button onClick={() => onOpen(x.id)} className="min-h-10 cursor-pointer font-display text-lg font-bold underline-offset-4 hover:underline">
                      {x.name}
                    </button>
                  </td>
                  <td className="px-3 py-1.5">{areaLabel(x.area)}</td>
                  <td className="px-3 py-1.5">{t(`shape_${x.shape}`)}</td>
                  <td className="px-3 py-1.5">
                    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${floorStyle[i.status].soft}`}>
                      <span className={`h-2 w-2 rounded-full ${floorStyle[i.status].dot}`} aria-hidden="true" />
                      {t(`fs_${i.status}`)}
                    </span>
                    {i.order !== 'free' && <span className="ml-1.5 text-xs text-muted-foreground">{t(`tstat_${i.order}`)}</span>}
                  </td>
                  <td className="px-3 py-1.5">{waiterName(i.waiterId) ?? <span className="text-muted-foreground">{t('unassigned')}</span>}</td>
                  <td className="tabular px-3 py-1.5 text-right font-semibold">{i.amount > 0 ? formatETB(i.amount, lang) : '—'}</td>
                  {canManage && (
                    <td className="px-3 py-1.5 text-right">
                      <button onClick={() => onEdit(x)} aria-label={`${t('fp_edit_table')} ${x.name}`} className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl text-muted-foreground hover:bg-muted">
                        <Pencil size={15} />
                      </button>
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-8 text-center font-semibold text-muted-foreground">{t('fp_none')}</p>}
      </div>

      {rows.length > PAGE && (
        <nav aria-label={t('fp_page')} className="flex flex-wrap items-center justify-between gap-2 border-t border-border p-3 text-sm">
          <span className="tabular font-semibold text-muted-foreground">
            {at * PAGE + 1}–{Math.min(rows.length, at * PAGE + PAGE)} {t('fp_of')} {rows.length}
          </span>
          <span className="flex items-center gap-1">
            <button onClick={() => setPage(at - 1)} disabled={at === 0} aria-label={t('fp_prev')} className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl hover:bg-muted disabled:cursor-not-allowed disabled:opacity-30">
              <ChevronLeft size={18} />
            </button>
            <span className="tabular px-2 font-bold">
              {at + 1} / {pages}
            </span>
            <button onClick={() => setPage(at + 1)} disabled={at >= pages - 1} aria-label={t('fp_next')} className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl hover:bg-muted disabled:cursor-not-allowed disabled:opacity-30">
              <ChevronRight size={18} />
            </button>
          </span>
        </nav>
      )}
    </div>
  )
}

// Bar over the floor while the manager edits the layout
export function EditBar({ selected, dirty, bad, onRotate, onService, onRemove, onSave, onCancel }) {
  const { t } = useLang()
  const { isBusy } = useStore()
  const [confirm, setConfirm] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    setConfirm(false)
    setError('')
  }, [selected?.id])

  return (
    <div className="sticky top-16 z-20 mb-3 rounded-2xl border border-blue-200 bg-blue-50 p-3 text-foreground">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm font-medium text-muted-foreground">
          {bad ? (
            <span className="flex items-center gap-1.5 font-semibold text-red-700">
              <AlertTriangle size={15} aria-hidden="true" /> {t('fp_overlap')}
            </span>
          ) : selected ? (
            <>
              <b className="text-foreground">
                {t('menu_table')} {selected.name}
              </b>{' '}
              · {t('fp_edit_hint')}
            </>
          ) : (
            t('fp_edit_hint')
          )}
        </p>
        {discard ? (
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-red-700">{t('fp_discard_q')}</span>
            <Button size="sm" variant="secondary" onClick={() => setDiscard(false)}>
              {t('fp_keep_editing')}
            </Button>
            <Button size="sm" onClick={onCancel}>
              {t('fp_discard')}
            </Button>
          </span>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => (dirty ? setDiscard(true) : onCancel())}>
            {dirty ? t('fp_discard') : t('fp_done')}
          </Button>
        )}
        <Button size="sm" variant="success" onClick={onSave} disabled={!dirty}>
          <CircleCheck size={16} aria-hidden="true" /> {t('fp_save')}
        </Button>
      </div>
      {selected && (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-blue-200 pt-2">
          <span className="w-full text-xs font-medium text-muted-foreground">{t('fp_applies_now')}</span>
          {sided(selected.shape) && (
            <button onClick={onRotate} className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-white px-3 text-sm font-bold hover:bg-muted">
              <RotateCw size={15} aria-hidden="true" /> {t('fp_rotate')}
            </button>
          )}
          <button
            onClick={() => onService(selected.service === 'out' ? null : 'out')}
            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-white px-3 text-sm font-bold hover:bg-muted"
          >
            {selected.service === 'out' ? <CircleCheck size={15} aria-hidden="true" /> : <Ban size={15} aria-hidden="true" />}
            {selected.service === 'out' ? t('fp_back') : t('fp_out')}
          </button>
          {confirm ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{t('fp_remove_q').replace('{n}', selected.name)}</span>
              <button onClick={() => setConfirm(false)} className="min-h-10 cursor-pointer rounded-xl border border-border bg-white px-3 text-sm font-bold hover:bg-muted">
                {t('qr_cancel')}
              </button>
              <button
                onClick={() => (onRemove(selected.id) ? setConfirm(false) : setError(t('fp_busy')))}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-red-500 px-3 text-sm font-bold hover:bg-red-600"
              >
                <Trash2 size={15} aria-hidden="true" /> {t('fp_remove')}
              </button>
            </span>
          ) : (
            <button
              onClick={() => (isBusy(selected.id) ? setError(t('fp_busy')) : setConfirm(true))}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-white px-3 text-sm font-bold text-red-700 hover:bg-muted"
            >
              <Trash2 size={15} aria-hidden="true" /> {t('fp_remove')}
            </button>
          )}
          {error && (
            <span role="alert" className="flex items-center gap-1.5 text-sm font-semibold text-red-700">
              <AlertTriangle size={15} aria-hidden="true" /> {error}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
