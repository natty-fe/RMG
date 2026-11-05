import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Minus, Plus, Search, PackageX, PackagePlus, PackageCheck, CircleCheck, Pencil, Trash2, AlertTriangle, ClipboardList, Send, Check, RefreshCw } from 'lucide-react'
import { Button } from '../../components/ui'
import { useLang } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { usedBy, fullAt, stockLevel } from '../../lib/stock'
import { PageHeader } from '../../components/StaffChrome'
import { getSession } from '../../lib/session'
import { backendOn, setSupply, submitStockReport, fetchStockReports, resolveStockReport } from '../../lib/odoo'
import { PurchasingPanel, SupplyFields } from './Purchasing'
import KitchenModeSwitch from '../../components/KitchenModeSwitch'

const field = 'clay-inset h-12 w-full rounded-2xl border-0 px-4 outline-none focus:ring-4 focus:ring-primary/15'

// Manager's form for a new or existing ingredient
function IngredientForm({ editing, onDone }) {
  const { t } = useLang()
  const { saveIngredient } = useStore()
  const [en, setEn] = useState(editing?.name.en ?? '')
  const [am, setAm] = useState(editing?.name.am ?? '')
  const [low, setLow] = useState(editing?.low ?? '')
  const [full, setFull] = useState(editing ? fullAt(editing) : '')
  const [start, setStart] = useState('')
  const [error, setError] = useState('')

  // Who supplies it and what a portion costs (with the backend)
  const [supply, setSupplyState] = useState({ supplier: editing?.supplier ?? null, cost: editing?.cost ?? null })
  const { refreshCatalogue } = useStore()

  const submit = async (e) => {
    e.preventDefault()
    if (!en.trim()) return setError(t('inv_err_name'))
    const lowAt = Math.max(0, Number(low) || 0)
    const fullMark = Math.max(0, Number(full) || 0)
    if (fullMark <= lowAt) return setError(t('inv_err_full'))
    const id = editing?.id ?? `${en.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'}-${Date.now().toString(36).slice(-4)}`
    const saved = await saveIngredient({ id, name: { en: en.trim(), am: am.trim() || en.trim() }, low: lowAt, full: fullMark }, Number(start) || 0)
    if (saved?.error) return setError(saved.error)
    if (backendOn && (supply.supplier !== (editing?.supplier ?? null) || supply.cost !== (editing?.cost ?? null))) {
      try {
        await setSupply(id, supply.supplier, supply.cost)
        refreshCatalogue()
      } catch (err) {
        return setError(err.message)
      }
    }
    onDone()
  }

  return (
    <motion.form
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      onSubmit={submit}
      noValidate
      className="clay grid gap-3 p-5 sm:grid-cols-2"
    >
      <h2 className="font-bold sm:col-span-2">{editing ? `${t('edit')} · ${editing.name.en}` : t('inv_add')}</h2>
      <label className="block">
        <span className="text-sm font-bold">{t('menu_name_en')}</span>
        <input value={en} onChange={(e) => (setEn(e.target.value), setError(''))} className={`${field} mt-1.5`} aria-invalid={Boolean(error)} />
      </label>
      <label className="block">
        <span className="text-sm font-bold">{t('menu_name_am')}</span>
        <input value={am} onChange={(e) => setAm(e.target.value)} lang="am" className={`${field} mt-1.5`} />
      </label>
      {!editing && (
        <label className="block">
          <span className="text-sm font-bold">{t('inv_start')}</span>
          <input type="number" inputMode="numeric" min={0} value={start} onChange={(e) => setStart(e.target.value)} className={`${field} tabular mt-1.5`} />
        </label>
      )}
      <label className="block">
        <span className="text-sm font-bold">{t('inv_low_at')}</span>
        <input type="number" inputMode="numeric" min={0} value={low} onChange={(e) => (setLow(e.target.value), setError(''))} className={`${field} tabular mt-1.5`} />
      </label>
      <label className="block">
        <span className="text-sm font-bold">{t('inv_full_at')}</span>
        <input type="number" inputMode="numeric" min={1} value={full} onChange={(e) => (setFull(e.target.value), setError(''))} className={`${field} tabular mt-1.5`} />
      </label>
      <SupplyFields supplier={supply.supplier} cost={supply.cost} onChange={setSupplyState} />
      {error && (
        <p role="alert" className="text-sm font-semibold text-primary sm:col-span-2">
          {error}
        </p>
      )}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="button" variant="secondary" className="flex-1" onClick={onDone}>
          {t('qr_cancel')}
        </Button>
        <Button type="submit" className="flex-1">
          {editing ? t('item_save') : t('inv_add')}
        </Button>
      </div>
    </motion.form>
  )
}

// The counted amount, typed straight in after a stock check. It is saved when the field is left or
// Enter is pressed, so clearing it to retype doesn't mark the ingredient as out in the meantime.
function CountField({ value, onCount, label }) {
  const [text, setText] = useState(null) // null while not being edited
  const commit = () => {
    if (text !== null && text.trim() !== '' && Math.floor(Number(text)) !== value) onCount(Math.max(0, Math.floor(Number(text) || 0)))
    setText(null)
  }
  return (
    <input
      type="number"
      inputMode="numeric"
      min={0}
      value={text ?? value}
      onFocus={(e) => (setText(String(value)), e.target.select())}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') (setText(null), e.currentTarget.blur())
      }}
      aria-label={label}
      className="tabular h-11 w-16 rounded-xl bg-transparent text-center text-lg font-bold outline-none [appearance:textfield] focus:ring-2 focus:ring-primary/20 [&::-webkit-inner-spin-button]:appearance-none"
    />
  )
}

// How each stock level looks: badge, bar and side stripe
const levels = {
  out: { icon: PackageX, badge: 'bg-primary text-white', bar: 'bg-primary', num: 'text-primary' },
  low: { icon: AlertTriangle, badge: 'bg-warning-soft text-warning', bar: 'bg-warning', num: 'text-warning' },
  ok: { icon: CircleCheck, badge: 'bg-info-soft text-info', bar: 'bg-info', num: 'text-foreground' },
  full: { icon: PackageCheck, badge: 'bg-success-soft text-success', bar: 'bg-success', num: 'text-success' },
}
const order = { out: 0, low: 1, ok: 2, full: 3 }

function LevelBadge({ level }) {
  const { t } = useLang()
  const { icon: Icon, badge } = levels[level]
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${badge}`}>
      <Icon size={15} aria-hidden="true" /> {t(`inv_${level}`)}
    </span>
  )
}

const reportKinds = [
  ['low', 'Low stock'], ['missing', 'Missing'], ['damaged', 'Damaged'], ['other', 'Other issue'],
]

function KitchenInventory({ stock, ingredients, pick, pendingOrders }) {
  const { t } = useLang()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('attention')
  const [reporting, setReporting] = useState(null)
  const [kind, setKind] = useState('low')
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const getLevel = (i) => stockLevel(stock, i)
  const counts = ingredients.reduce((a, i) => ({ ...a, [getLevel(i)]: a[getLevel(i)] + 1 }), { out: 0, low: 0, ok: 0, full: 0 })
  const rows = ingredients.filter((i) => {
    const match = !query || Object.values(i.name).some((v) => v.toLowerCase().includes(query.toLowerCase()))
    return match && (filter === 'all' || (filter === 'attention' ? ['out', 'low'].includes(getLevel(i)) : getLevel(i) === filter))
  }).sort((a, b) => ({ out: 0, low: 1, ok: 2, full: 3 })[getLevel(a)] - ({ out: 0, low: 1, ok: 2, full: 3 })[getLevel(b)])
  const submit = async (e) => {
    e.preventDefault()
    if (!backendOn) return setError(t('inv_report_backend'))
    setBusy(true); setError(''); setMessage('')
    try {
      await submitStockReport({ ingredient: reporting.id, kind, counted: Number(counted || stock[reporting.id] || 0), note })
      setMessage(t('inv_report_sent')); setReporting(null); setNote(''); setCounted('')
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-7 border-b border-border pb-6">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-muted-foreground">{t('role_kitchen')} / {t('inv_stock')}</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div><h1 className="text-3xl font-bold tracking-tight">{t('inv_kitchen_title')}</h1><p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t('inv_kitchen_desc')}</p></div>
          <p className="rounded-lg border border-border bg-card px-4 py-2 text-sm"><b>{ingredients.length}</b> {t('inv_items_tracked')}</p>
        </div>
      </header>
      <KitchenModeSwitch active="stock" pending={pendingOrders} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {['out', 'low', 'ok', 'full'].map((key) => <button key={key} onClick={() => setFilter(key)} className={`rounded-xl border bg-card p-4 text-left transition-colors hover:border-foreground/30 ${filter === key ? 'border-foreground ring-1 ring-foreground/10' : 'border-border'}`}><span className="block text-sm text-muted-foreground">{t(`inv_${key}`)}</span><span className="mt-1 block text-3xl font-semibold tabular-nums">{counts[key]}</span></button>)}
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        {['attention', 'all'].map((key) => <button key={key} onClick={() => setFilter(key)} className={`min-h-10 rounded-lg border px-4 text-sm font-semibold ${filter === key ? 'border-foreground bg-foreground text-white' : 'border-border bg-card'}`}>{t(key === 'all' ? 'inv_all_items' : 'inv_attention')}</button>)}
        <label className="relative min-w-56 flex-1"><span className="sr-only">{t('inv_search')}</span><Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('inv_search')} className="h-10 w-full rounded-lg border border-border bg-card pl-10 pr-3 text-sm outline-none focus:border-foreground" /></label>
      </div>
      {message && <p role="status" className="mt-4 rounded-lg border border-success/30 bg-success-soft px-4 py-3 text-sm font-semibold text-success">{message}</p>}
      {error && <p role="alert" className="mt-4 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-sm font-semibold text-primary">{error}</p>}
      {rows.length ? <ul className="mt-4 grid gap-3 md:grid-cols-2">{rows.map((i) => {
        const n = stock[i.id] ?? 0, full = fullAt(i), lv = getLevel(i)
        return <li key={i.id} className="rounded-xl border border-border bg-card p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">{pick(i.name)}</h2><p className="mt-1 text-sm text-muted-foreground"><strong className="text-2xl font-semibold tabular-nums text-foreground">{n}</strong> / {full} {t('inv_portions')} {t('inv_left')}</p></div><LevelBadge level={lv}/></div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted"><div className={`h-full ${levels[lv].bar}`} style={{ width: `${Math.min(100, n / full * 100)}%` }}/></div>
          <p className="mt-2 text-xs text-muted-foreground">{t('inv_low_at')} {i.low} · {t('inv_full_at')} {full}</p>
          <button onClick={() => { setReporting(i); setKind(lv === 'out' ? 'missing' : 'low'); setCounted(String(n)); setError('') }} className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-semibold hover:bg-muted"><ClipboardList size={16}/>{t('inv_report_issue')}</button>
        </li>
      })}</ul> : <p className="mt-5 rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">{t('inv_none')}</p>}
      <p className="mt-5 text-xs text-muted-foreground">{t('inv_auto_deduct_note')}</p>
      {reporting && <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && setReporting(null)}><form onSubmit={submit} className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-xl sm:p-6"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{t('inv_report_issue')}</p><h2 className="mt-1 text-xl font-semibold">{pick(reporting.name)}</h2></div><button type="button" onClick={() => setReporting(null)} className="rounded-md px-2 py-1 text-muted-foreground hover:bg-muted" aria-label={t('qr_cancel')}>×</button></div>
        <label className="mt-5 block text-sm font-semibold">{t('inv_report_type')}<select value={kind} onChange={(e) => setKind(e.target.value)} className="mt-1.5 h-11 w-full rounded-lg border border-border bg-background px-3">{reportKinds.map(([v,label]) => <option key={v} value={v}>{t(`inv_report_${v}`) || label}</option>)}</select></label>
        <label className="mt-4 block text-sm font-semibold">{t('inv_count_seen')}<input type="number" min="0" step="any" value={counted} onChange={(e) => setCounted(e.target.value)} className="mt-1.5 h-11 w-full rounded-lg border border-border bg-background px-3 tabular-nums"/></label>
        <label className="mt-4 block text-sm font-semibold">{t('inv_report_note')}<textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} className="mt-1.5 w-full resize-y rounded-lg border border-border bg-background p-3 font-normal"/></label>
        {error && <p role="alert" className="mt-3 text-sm text-primary">{error}</p>}<div className="mt-5 flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setReporting(null)}>{t('qr_cancel')}</Button><Button type="submit" disabled={busy}><Send size={15}/>{busy ? t('working') : t('inv_send_report')}</Button></div>
      </form></div>}
    </div>
  )
}

function StockReportInbox() {
  const { t } = useLang()
  const [reports, setReports] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null)
  const load = () => fetchStockReports().then((r) => setReports(r.reports ?? []), (e) => setError(e.message))
  useEffect(() => { if (backendOn) load() }, [])
  if (!backendOn) return null
  return <section className="mb-6 rounded-xl border border-border bg-card p-4 sm:p-5"><div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold">{t('inv_reports_title')}</h2><p className="text-sm text-muted-foreground">{t('inv_reports_desc')}</p></div><button onClick={load} className="grid h-9 w-9 place-items-center rounded-lg border border-border hover:bg-muted" aria-label={t('refresh')}><RefreshCw size={16}/></button></div>
    {error && <p role="alert" className="mt-3 text-sm text-primary">{error}</p>}{reports.length ? <ul className="mt-4 divide-y divide-border">{reports.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="font-semibold">{r.name} <span className="ml-2 rounded-md bg-warning-soft px-2 py-1 text-xs font-semibold text-warning">{t(`inv_report_${r.kind}`)}</span></p><p className="mt-1 text-sm text-muted-foreground">{t('inv_count_seen')}: {r.counted} · {r.reportedBy}{r.note ? ` · ${r.note}` : ''}</p></div><Button size="sm" variant="secondary" disabled={busy === r.id} onClick={async () => { setBusy(r.id); try { const a = await resolveStockReport(r.id); setReports(a.reports ?? []) } catch (e) { setError(e.message) } finally { setBusy(null) } }}><Check size={15}/>{t('inv_resolve_report')}</Button></li>)}</ul> : <p className="mt-4 rounded-lg bg-muted p-4 text-sm text-muted-foreground">{t('inv_no_reports')}</p>}
  </section>
}

// How full the shelf is, with a tick where "low" starts
function StockBar({ n, low, full, level }) {
  const pct = (x) => `${Math.min(100, (x / full) * 100)}%`
  return (
    <div className="relative mt-2 h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
      <div className={`h-full rounded-full transition-all duration-300 ${levels[level].bar}`} style={{ width: pct(n) }} />
      <span className="absolute inset-y-0 w-0.5 bg-foreground/40" style={{ left: pct(low) }} />
    </div>
  )
}

export default function Inventory() {
  const { t, pick } = useLang()
  const { stock, setStock, ingredients, menu, deleteIngredient, tickets } = useStore()
  const isManager = getSession().roles.includes('manager')
  const [q, setQ] = useState('')
  const [show, setShow] = useState('all') // 'all', 'need' (out or low) or one level
  const [form, setForm] = useState(null) // 'new' or an ingredient being edited
  const [confirm, setConfirm] = useState(null)
  const [blocked, setBlocked] = useState({}) // id -> dishes still using it
  const listTop = useRef(null)

  const level = (i) => stockLevel(stock, i)
  const counts = ingredients.reduce((acc, i) => ({ ...acc, [level(i)]: acc[level(i)] + 1 }), { out: 0, low: 0, ok: 0, full: 0 })
  const need = counts.out + counts.low
  const matches = (i) => (show === 'all' ? true : show === 'need' ? ['out', 'low'].includes(level(i)) : level(i) === show)
  const list = ingredients
    .filter((i) => matches(i) && (!q.trim() || Object.values(i.name).some((n) => n.toLowerCase().includes(q.trim().toLowerCase()))))
    // Worst first, then the emptiest shelf within a level
    .sort((a, b) => order[level(a)] - order[level(b)] || (stock[a.id] ?? 0) / fullAt(a) - (stock[b.id] ?? 0) / fullAt(b))

  // Status summaries filter the list; selecting the active status returns to all items.
  const pickLevel = (id) => {
    setShow((cur) => (cur === id ? 'all' : id))
  }

  const filters = [
    ['all', ingredients.length],
    ['need', need],
    ['out', counts.out],
    ['low', counts.low],
    ['ok', counts.ok],
    ['full', counts.full],
  ]

  if (!isManager) return <KitchenInventory stock={stock} ingredients={ingredients} pick={pick} pendingOrders={tickets.filter((ticket) => ticket.status === 'pending').length} />

  return (
    <div className="inventory-dashboard mx-auto max-w-6xl">
      <PageHeader
        title={t('f_inventory_t')}
        desc={t('inv_sub')}
      >
        {isManager && !form && <Button onClick={() => setForm('new')}><Plus size={17} aria-hidden="true" /> {t('inv_add')}</Button>}
      </PageHeader>

      <section className="inventory-summary grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t('inv_stock')}>
        {[
          { id: 'out', icon: PackageX, value: counts.out },
          { id: 'low', icon: AlertTriangle, value: counts.low },
          { id: 'ok', icon: CircleCheck, value: counts.ok },
          { id: 'full', icon: PackageCheck, value: counts.full },
        ].map(({ id, icon: Icon, value }) => (
          <button
            key={id}
            type="button"
            onClick={() => pickLevel(id)}
            aria-pressed={show === id}
            className={`inventory-summary-card group flex min-h-24 items-center gap-3 rounded-xl border bg-card p-4 text-left transition hover:-translate-y-0.5 ${
              show === id ? 'border-primary ring-2 ring-primary/15' : 'border-border'
            }`}
          >
            <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${levels[id].badge}`}>
              <Icon size={20} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-muted-foreground">{t(`inv_${id}`)}</span>
              <span className={`tabular block text-2xl font-bold leading-tight ${levels[id].num}`}>{value}</span>
            </span>
          </button>
        ))}
      </section>

      {need > 0 && show !== 'need' && (
        <div role="status" className="inventory-alert mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-warning/25 bg-warning-soft p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white/70 text-warning"><AlertTriangle size={20} aria-hidden="true" /></span>
          <p className="min-w-0 flex-1 font-bold text-warning">
            <span className="tabular">{need}</span> {t(need === 1 ? 'inv_alert_one' : 'inv_alert')}{' '}
            <span className="font-semibold">({counts.out} {t('inv_out')} · {counts.low} {t('inv_low')})</span>
          </p>
          <Button size="sm" variant="secondary" onClick={() => setShow('need')}>{t('inv_need')}</Button>
        </div>
      )}

      <AnimatePresence>
        {form && (
          <div className="mt-5">
            <IngredientForm key={form === 'new' ? 'new' : form.id} editing={form === 'new' ? null : form} onDone={() => setForm(null)} />
          </div>
        )}
      </AnimatePresence>

      <StockReportInbox />

      <section className="inventory-controls mt-6 rounded-xl border border-border bg-card p-3 sm:p-4" aria-label={t('inv_stock')}>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative block min-w-56 flex-1">
          <span className="sr-only">{t('inv_search')}</span>
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('inv_search')} className={`${field} pl-11`} />
          </label>
          <p className="px-1 text-sm text-muted-foreground">{list.length} / {ingredients.length} {t('inv_items_tracked')}</p>
        </div>

        <div ref={listTop} role="group" aria-label={t('inv_stock')} className="mt-3 flex scroll-mt-6 gap-2 overflow-x-auto pb-1">
          {filters.map(([id, n]) => (
          <button
            key={id}
            type="button"
            onClick={() => setShow(id)}
            aria-pressed={show === id}
            className={`inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-semibold transition-colors duration-200 ${
              show === id ? 'bg-foreground text-white' : 'clay-sm clay-press text-foreground'
            }`}
          >
            {levels[id] && <span className={`h-2.5 w-2.5 rounded-full ${levels[id].bar}`} aria-hidden="true" />}
            {t(`inv_${id}`)}
            <span className={`tabular rounded-md px-1.5 py-0.5 text-xs ${show === id ? 'bg-white/20' : 'bg-muted'}`}>{n}</span>
          </button>
          ))}
        </div>
      </section>

      {list.length === 0 && <p className="clay mt-5 p-8 text-center font-semibold text-muted-foreground">{t('inv_none')}</p>}

      <ul className="inventory-list mt-4 grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        {list.map((i) => {
          const n = stock[i.id] ?? 0
          const full = fullAt(i)
          const lv = level(i)
          const users = usedBy(menu, i.id)
          return (
            <motion.li layout key={i.id} className="inventory-item clay relative overflow-hidden rounded-xl p-4 pl-6 sm:p-5 sm:pl-7">
              <span className={`absolute inset-y-0 left-0 w-1.5 ${levels[lv].bar}`} aria-hidden="true" />
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-lg font-bold">{pick(i.name)}</p>
                <LevelBadge level={lv} />
              </div>

              <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
                <span className={`tabular font-display text-3xl font-bold leading-none ${levels[lv].num}`}>{n}</span>
                <span className="font-semibold text-muted-foreground">
                  / {full} {t('inv_portions')} {t('inv_left')}
                </span>
              </p>
              <StockBar n={n} low={i.low} full={full} level={lv} />
              <p className="mt-1.5 flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                <span>
                  {t('inv_low_at')} <b className="tabular text-foreground">{i.low}</b>
                </span>
                <span>
                  {t('inv_full_at')} <b className="tabular text-foreground">{full}</b>
                </span>
                {n < full && (
                  <span>
                    <b className="tabular text-foreground">{full - n}</b> {t('inv_to_full')}
                  </span>
                )}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">{users.length ? `${t('inv_used_in')}: ${users.map(pick).join(', ')}` : t('inv_unused')}</p>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <span className="inventory-count-control clay-sm inline-flex items-center rounded-xl">
                  <button
                    onClick={() => setStock(i.id, n - 1)}
                    disabled={n === 0}
                    aria-label={`− ${pick(i.name)}`}
                    className="clay-press grid h-11 w-11 cursor-pointer place-items-center rounded-xl disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Minus size={16} />
                  </button>
                  {/* Type the counted amount straight in after a stock check */}
                  <CountField value={n} onCount={(v) => setStock(i.id, v)} label={`${t('inv_count')} · ${pick(i.name)}`} />
                  <button onClick={() => setStock(i.id, n + 1)} aria-label={`+ ${pick(i.name)}`} className="clay-press grid h-11 w-11 cursor-pointer place-items-center rounded-xl">
                    <Plus size={16} />
                  </button>
                </span>
                {n < full && (
                  <button onClick={() => setStock(i.id, full)} className="clay-btn flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-success px-3 text-sm font-bold text-white">
                    <PackagePlus size={16} aria-hidden="true" /> {t('inv_restock')}
                  </button>
                )}
                {n > 0 && (
                  <button onClick={() => setStock(i.id, 0)} className="clay-sm clay-press flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-primary">
                    <PackageX size={16} aria-hidden="true" /> {t('inv_mark_out')}
                  </button>
                )}
                {isManager && (
                  <span className="ml-auto flex gap-2">
                    <button onClick={() => setForm(i)} aria-label={`${t('edit')} ${pick(i.name)}`} className="clay-sm clay-press grid h-11 w-11 cursor-pointer place-items-center rounded-xl text-muted-foreground">
                      <Pencil size={16} />
                    </button>
                    <button
                      onClick={() => setConfirm(i.id)}
                      aria-label={`${t('remove')} ${pick(i.name)}`}
                      className="clay-sm clay-press grid h-11 w-11 cursor-pointer place-items-center rounded-xl text-muted-foreground"
                    >
                      <Trash2 size={16} />
                    </button>
                  </span>
                )}
              </div>
              {confirm === i.id && (
                <div className="mt-3 rounded-xl bg-muted p-3">
                  {blocked[i.id] ? (
                    <p className="flex gap-2 text-sm font-semibold text-primary" role="alert">
                      <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {t('inv_in_use')} {blocked[i.id].map(pick).join(', ')}
                    </p>
                  ) : (
                    <p className="text-sm font-semibold">{t('inv_remove_q')}</p>
                  )}
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="secondary" className="flex-1" onClick={() => (setConfirm(null), setBlocked((b) => ({ ...b, [i.id]: null })))}>
                      {t('qr_cancel')}
                    </Button>
                    {!blocked[i.id] && (
                      <Button
                        size="sm"
                        className="flex-1"
                        onClick={async () => {
                          const users = await deleteIngredient(i.id)
                          if (users.length) setBlocked((b) => ({ ...b, [i.id]: users }))
                          else setConfirm(null)
                        }}
                      >
                        <Trash2 size={15} aria-hidden="true" /> {t('remove')}
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </motion.li>
          )
        })}
      </ul>

      {/* Ordering from suppliers and recording goods that arrive (backend only) */}
      <PurchasingPanel />
    </div>
  )
}
