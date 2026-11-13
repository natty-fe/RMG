import { Fragment, useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Minus, Plus, Search, PackageX, PackagePlus, Pencil, Trash2, AlertTriangle, ClipboardList, Send, Check, RefreshCw, MoreHorizontal, X, Coffee, Carrot, Beef, Milk, Package } from 'lucide-react'
import { Button } from '../../components/ui'
import { useLang } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { usedBy, fullAt, stockLevel, ingredientKinds, kindOf, stockFor } from '../../lib/stock'
import { PageHeader } from '../../components/StaffChrome'
import { getSession } from '../../lib/session'
import { backendOn, setSupply, submitStockReport, fetchStockReports, resolveStockReport } from '../../lib/odoo'
import { PurchasingPanel, SupplyFields } from './Purchasing'
import KitchenModeSwitch from '../../components/KitchenModeSwitch'

const field = 'h-11 w-full rounded-[0.75rem] border border-border bg-white px-3 text-sm outline-none focus:ring-4 focus:ring-[#173f35]/15'

// Manager's form for a new or existing ingredient
function IngredientForm({ editing, onDone }) {
  const { t } = useLang()
  const { saveIngredient } = useStore()
  const [en, setEn] = useState(editing?.name.en ?? '')
  const [am, setAm] = useState(editing?.name.am ?? '')
  const [low, setLow] = useState(editing?.low ?? '')
  const [full, setFull] = useState(editing ? fullAt(editing) : '')
  const [start, setStart] = useState('')
  const [kind, setKind] = useState(editing ? kindOf(editing) : 'other')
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
    const saved = await saveIngredient({ id, name: { en: en.trim(), am: am.trim() || en.trim() }, low: lowAt, full: fullMark, kind }, Number(start) || 0)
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
      className="grid gap-3 rounded-[1rem] bg-white p-5 sm:grid-cols-2"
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
      <label className="block">
        <span className="text-sm font-bold">{t('inv_kind')}</span>
        <select value={kind} onChange={(e) => setKind(e.target.value)} className={`${field} mt-1.5`}>
          {ingredientKinds.map((k) => (
            <option key={k} value={k}>
              {t(`kind_${k}`)}
            </option>
          ))}
        </select>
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
      className="tabular h-10 w-14 bg-transparent text-center text-lg font-bold outline-none [appearance:textfield] focus:ring-2 focus:ring-primary/20 [&::-webkit-inner-spin-button]:appearance-none"
    />
  )
}

// How each stock level looks: its pill, its bar and its number in the header strip
const levels = {
  out: { pill: 'bg-rose-50 text-rose-700', bar: 'bg-rose-500', tone: 'text-rose-600' },
  low: { pill: 'bg-amber-50 text-amber-700', bar: 'bg-amber-500', tone: 'text-amber-600' },
  ok: { pill: 'bg-sky-50 text-sky-700', bar: 'bg-sky-500', tone: 'text-sky-600' },
  full: { pill: 'bg-emerald-50 text-emerald-700', bar: 'bg-emerald-500', tone: 'text-emerald-600' },
}
const order = { out: 0, low: 1, ok: 2, full: 3 }
const kindIcon = { drinks: Coffee, produce: Carrot, meat: Beef, dairy: Milk, other: Package }
const filterIds = ['need', 'all', 'out', 'low', 'ok', 'full']

const reportKinds = ['low', 'missing', 'damaged', 'other']

// Filter tabs (with how many each holds) and the search box; they stay in view while the list scrolls
function StockToolbar({ show, setShow, counts, query, setQuery, kind, setKind, kindCounts }) {
  const { t } = useLang()
  const kinds = ingredientKinds.filter((k) => kindCounts[k])
  return (
    <div className="board-toolbar sticky top-0 z-20 -mx-1 space-y-2 bg-[#f4f5f7] px-1 pb-3 pt-2 sm:top-[7.5rem]">
    <div className="flex flex-col gap-2">
      <label className="relative flex w-full items-center rounded-[0.875rem] border border-border bg-white">
        <span className="sr-only">{t('inv_search')}</span>
        <Search size={18} className="pointer-events-none absolute left-4 text-muted-foreground" aria-hidden="true" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('inv_search')} className="h-12 w-full rounded-[0.875rem] border-0 bg-transparent pl-11 pr-4 text-sm outline-none focus:ring-4 focus:ring-[#173f35]/15" />
      </label>
      <div role="tablist" aria-label={t('inv_stock')} className="flex min-w-0 gap-1 overflow-x-auto rounded-[0.875rem] border border-border bg-white p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {filterIds.map((id) => (
          <button
            key={id}
            role="tab"
            aria-selected={show === id}
            onClick={() => setShow(id)}
            className={`board-tab relative flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[0.625rem] px-2.5 text-sm ${show === id ? 'font-semibold text-[#173f35]' : 'text-foreground hover:bg-muted'}`}
          >
            {show === id && <motion.span layoutId="stock-tab" className="absolute inset-0 rounded-[0.625rem] bg-[#e6f0eb]" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
            {levels[id] && <span className={`relative h-2 w-2 rounded-full ${levels[id].bar}`} aria-hidden="true" />}
            <span className="relative">{t(id === 'all' ? 'board_all' : `inv_${id}`)}</span>
            <span className={`tabular relative grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-xs font-semibold ${counts[id] ? 'bg-[#173f35] text-white' : 'bg-muted text-muted-foreground'}`}>{counts[id]}</span>
          </button>
        ))}
      </div>
    </div>
    {/* One kind at a time: drinks, vegetables, meat, dairy or the rest */}
    {kinds.length > 1 && (
      <div role="group" aria-label={t('inv_kind')} className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {['all', ...kinds].map((k) => {
          const Icon = kindIcon[k]
          const on = kind === k
          return (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm transition-colors ${on ? 'border-[#173f35] bg-[#173f35] font-semibold text-white' : 'border-border bg-white text-foreground hover:bg-muted'}`}
            >
              {Icon && <Icon size={16} aria-hidden="true" />}
              {t(k === 'all' ? 'inv_all_kinds' : `kind_${k}`)}
              <span className={`tabular text-xs ${on ? 'text-white/80' : 'text-muted-foreground'}`}>{k === 'all' ? kindCounts.all : kindCounts[k]}</span>
            </button>
          )
        })}
      </div>
    )}
    </div>
  )
}

// The less common actions on a row, out of the way behind "⋯"
function RowMenu({ label, items }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  useEffect(() => {
    if (!open) return
    const away = (e) => !root.current?.contains(e.target) && setOpen(false)
    const esc = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => (document.removeEventListener('pointerdown', away), document.removeEventListener('keydown', esc))
  }, [open])
  return (
    <div ref={root} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={label} className="grid h-10 w-10 cursor-pointer place-items-center rounded-[0.625rem] text-muted-foreground hover:bg-muted hover:text-foreground">
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-44 rounded-[0.75rem] border border-border bg-white p-1">
          {items.map(({ id, icon: Icon, text, run, danger }) => (
            <button key={id} role="menuitem" type="button" onClick={() => (setOpen(false), run())} className={`flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[0.5rem] px-3 text-left text-sm hover:bg-muted ${danger ? 'text-rose-700' : 'text-foreground'}`}>
              <Icon size={16} aria-hidden="true" /> {text}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// One ingredient: its name and what uses it, how it stands, how full the shelf is, and what can be done
function StockRow({ item, n, full, level, users, actions }) {
  const { t, pick } = useLang()
  return (
    <li className="grid gap-x-5 gap-y-3 px-5 py-4 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-foreground">{pick(item.name)}</span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${levels[level].pill}`}>{t(`inv_${level}`)}</span>
        </p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{users.length ? `${t('inv_used_in')}: ${users.map(pick).join(', ')}` : t('inv_unused')}</p>
      </div>
      <div className="min-w-0">
        <p className="flex items-baseline justify-between gap-2 text-sm">
          <span>
            <b className={`tabular text-lg ${levels[level].tone}`}>{n}</b> <span className="text-muted-foreground">/ {full} {t('inv_left')}</span>
          </span>
          <span className="text-xs text-muted-foreground">
            {t('inv_low_at')} {item.low}
          </span>
        </p>
        <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div className={`h-full rounded-full transition-all duration-300 ${levels[level].bar}`} style={{ width: `${Math.min(100, (n / full) * 100)}%` }} />
          <span className="absolute inset-y-0 w-0.5 bg-foreground/30" style={{ left: `${Math.min(100, (item.low / full) * 100)}%` }} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>
    </li>
  )
}

// The kitchen sees the stock and reports problems to the manager; counts are the manager's
function KitchenStock({ stock, ingredients, menu, pendingOrders, roles }) {
  const { t, pick } = useLang()
  const [query, setQuery] = useState('')
  const [show, setShow] = useState('need')
  const [shelf, setShelf] = useState('all')
  // A barista sees what drinks are made from; kitchen staff what the food is made from
  const bar = roles.includes('barista')
  const cook = roles.includes('kitchen')
  const mine = ingredients.filter((i) => {
    const who = stockFor(menu, i)
    return (bar && who.bar) || (cook && who.kitchen)
  })
  const [reporting, setReporting] = useState(null)
  const [kind, setKind] = useState('low')
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const { counts, kindCounts, list, level } = useStockList(stock, mine, show, query, shelf)

  const submit = async (e) => {
    e.preventDefault()
    if (!backendOn) return setError(t('inv_report_backend'))
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await submitStockReport({ ingredient: reporting.id, kind, counted: Number(counted || stock[reporting.id] || 0), note })
      setMessage(t('inv_report_sent'))
      setReporting(null)
      setNote('')
      setCounted('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={t(bar && !cook ? 'inv_bar_title' : 'inv_kitchen_title')} desc={t(bar && !cook ? 'inv_bar_desc' : 'inv_kitchen_desc')} stats={stripStats(counts, t, setShow)} />
      <KitchenModeSwitch active="stock" pending={pendingOrders} />
      <StockToolbar show={show} setShow={setShow} counts={counts} query={query} setQuery={setQuery} kind={shelf} setKind={setShelf} kindCounts={kindCounts} />
      {message && <p role="status" className="mb-3 rounded-[0.75rem] bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">{message}</p>}
      {error && !reporting && <p role="alert" className="mb-3 rounded-[0.75rem] bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p>}
      <StockList list={list}>
        {(i) => (
          <StockRow
            key={i.id}
            item={i}
            n={stock[i.id] ?? 0}
            full={fullAt(i)}
            level={level(i)}
            users={usedBy(menu, i.id)}
            actions={
              <button
                type="button"
                onClick={() => (setReporting(i), setKind(level(i) === 'out' ? 'missing' : 'low'), setCounted(String(stock[i.id] ?? 0)), setError(''))}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-[0.625rem] border border-border bg-white px-3 text-sm font-medium hover:bg-muted"
              >
                <ClipboardList size={16} aria-hidden="true" /> {t('inv_report_issue')}
              </button>
            }
          />
        )}
      </StockList>
      <p className="mt-4 text-xs text-muted-foreground">{t('inv_auto_deduct_note')}</p>
      {reporting && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && setReporting(null)}>
          <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="stock-report-title" className="w-full max-w-md rounded-[1rem] bg-white p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">{t('inv_report_issue')}</p>
                <h2 id="stock-report-title" className="mt-0.5 text-xl font-semibold">{pick(reporting.name)}</h2>
              </div>
              <button type="button" onClick={() => setReporting(null)} aria-label={t('qr_cancel')} className="grid h-10 w-10 place-items-center rounded-[0.625rem] text-muted-foreground hover:bg-muted">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <label className="mt-5 block text-sm font-medium">
              {t('inv_report_type')}
              <select value={kind} onChange={(e) => setKind(e.target.value)} className={`${field} mt-1.5`}>
                {reportKinds.map((v) => <option key={v} value={v}>{t(`inv_report_${v}`)}</option>)}
              </select>
            </label>
            <label className="mt-4 block text-sm font-medium">
              {t('inv_count_seen')}
              <input type="number" min="0" step="any" value={counted} onChange={(e) => setCounted(e.target.value)} className={`${field} tabular mt-1.5`} />
            </label>
            <label className="mt-4 block text-sm font-medium">
              {t('inv_report_note')}
              <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} className="mt-1.5 w-full resize-y rounded-[0.75rem] border border-border bg-white p-3 text-sm outline-none focus:ring-4 focus:ring-[#173f35]/15" />
            </label>
            {error && <p role="alert" className="mt-3 text-sm font-semibold text-rose-700">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setReporting(null)}>{t('qr_cancel')}</Button>
              <Button type="submit" disabled={busy}><Send size={15} aria-hidden="true" /> {busy ? t('working') : t('inv_send_report')}</Button>
            </div>
          </form>
        </div>
      )}
    </>
  )
}

function StockReportInbox() {
  const { t } = useLang()
  const [reports, setReports] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null)
  const load = () => fetchStockReports().then((r) => setReports(r.reports ?? []), (e) => setError(e.message))
  useEffect(() => {
    if (backendOn) load()
  }, [])
  if (!backendOn) return null
  return (
    <section className="mb-4 rounded-[1rem] bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">{t('inv_reports_title')}</h2>
          <p className="text-sm text-muted-foreground">{t('inv_reports_desc')}</p>
        </div>
        <button onClick={load} className="grid h-10 w-10 place-items-center rounded-[0.625rem] border border-border hover:bg-muted" aria-label={t('refresh')}>
          <RefreshCw size={16} aria-hidden="true" />
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      {reports.length ? (
        <ul className="mt-4 divide-y divide-border">
          {reports.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {r.name} <span className="ml-2 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">{t(`inv_report_${r.kind}`)}</span>
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t('inv_count_seen')}: {r.counted} · {r.reportedBy}
                  {r.note ? ` · ${r.note}` : ''}
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy === r.id}
                onClick={async () => {
                  setBusy(r.id)
                  try {
                    const a = await resolveStockReport(r.id)
                    setReports(a.reports ?? [])
                  } catch (e) {
                    setError(e.message)
                  } finally {
                    setBusy(null)
                  }
                }}
              >
                <Check size={15} aria-hidden="true" /> {t('inv_resolve_report')}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 rounded-[0.75rem] bg-muted p-4 text-sm text-muted-foreground">{t('inv_no_reports')}</p>
      )}
    </section>
  )
}

// Counts per level, and the list for the chosen filter and search: worst first, then the emptiest shelf
function useStockList(stock, ingredients, show, query, kind) {
  const level = (i) => stockLevel(stock, i)
  const ofKind = kind === 'all' ? ingredients : ingredients.filter((i) => kindOf(i) === kind)
  const byLevel = ofKind.reduce((acc, i) => ({ ...acc, [level(i)]: acc[level(i)] + 1 }), { out: 0, low: 0, ok: 0, full: 0 })
  const counts = { ...byLevel, need: byLevel.out + byLevel.low, all: ofKind.length }
  const kindCounts = ingredients.reduce((acc, i) => ({ ...acc, [kindOf(i)]: (acc[kindOf(i)] ?? 0) + 1 }), { all: ingredients.length })
  const q = query.trim().toLowerCase()
  const list = ofKind
    .filter((i) => (show === 'all' || (show === 'need' ? ['out', 'low'].includes(level(i)) : level(i) === show)) && (!q || Object.values(i.name).some((n) => n.toLowerCase().includes(q))))
    .sort((a, b) => order[level(a)] - order[level(b)] || (stock[a.id] ?? 0) / fullAt(a) - (stock[b.id] ?? 0) / fullAt(b))
  return { counts, kindCounts, list, level }
}

// The header strip: what needs restocking stands out, then each level
const stripStats = (counts, t, setShow) => {
  const go = (level) => {
    setShow(level)
    requestAnimationFrame(() => document.getElementById('inventory-stock-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  return [
    { label: t('inv_need'), value: counts.need, icon: AlertTriangle, onClick: () => go('need') },
    ...['out', 'low', 'ok', 'full'].map((id) => ({ label: t(`inv_${id}`), value: counts[id], tone: levels[id].tone, icon: { out: PackageX, low: AlertTriangle, ok: Package, full: PackagePlus }[id], onClick: () => go(id) })),
  ]
}

function StockList({ list, children }) {
  const { t } = useLang()
  if (!list.length) return <div id="inventory-stock-list" className="scroll-mt-6"><p className="rounded-[1rem] border border-dashed border-border bg-white p-10 text-center text-sm font-medium text-muted-foreground">{t('inv_none')}</p></div>
  const groups = ingredientKinds.map((k) => [k, list.filter((i) => kindOf(i) === k)]).filter(([, items]) => items.length)
  return (
    <div id="inventory-stock-list" className="scroll-mt-6 space-y-4">
      {groups.map(([k, items]) => {
        const Icon = kindIcon[k]
        return (
          <section key={k} aria-labelledby={`kind-${k}`} className="rounded-[1rem] bg-white">
            <h2 id={`kind-${k}`} className="flex items-center gap-2 border-b border-border px-5 py-3 text-sm font-semibold text-foreground">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#e6f0eb] text-[#173f35]">
                <Icon size={15} aria-hidden="true" />
              </span>
              {t(`kind_${k}`)}
              <span className="tabular font-normal text-muted-foreground">{items.length}</span>
            </h2>
            <ul className="divide-y divide-border">{items.map(children)}</ul>
          </section>
        )
      })}
    </div>
  )
}

export default function Inventory() {
  const { t, pick } = useLang()
  const { stock, setStock, ingredients, menu, deleteIngredient, tickets } = useStore()
  const { roles } = getSession()
  const isManager = roles.includes('manager')
  const [query, setQuery] = useState('')
  const [show, setShow] = useState('need')
  const [kind, setKind] = useState('all')
  const [form, setForm] = useState(null) // 'new' or an ingredient being edited
  const [confirm, setConfirm] = useState(null)
  const [blocked, setBlocked] = useState({}) // id -> dishes still using it
  const { counts, kindCounts, list, level } = useStockList(stock, ingredients, show, query, kind)

  if (!isManager) return <KitchenStock stock={stock} ingredients={ingredients} menu={menu} roles={roles} pendingOrders={tickets.filter((ticket) => ticket.status === 'pending').length} />

  return (
    <>
      <PageHeader title={t('f_inventory_t')} desc={t('inv_sub')} stats={stripStats(counts, t, setShow)}>
        {!form && (
          <button type="button" onClick={() => setForm('new')} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[0.75rem] bg-gradient-to-r from-[#173f35] to-[#2c6b55] px-4 text-sm font-semibold text-white hover:brightness-110">
            <Plus size={17} aria-hidden="true" /> {t('inv_add')}
          </button>
        )}
      </PageHeader>

      <AnimatePresence>
        {form && (
          <div className="mb-4">
            <IngredientForm key={form === 'new' ? 'new' : form.id} editing={form === 'new' ? null : form} onDone={() => setForm(null)} />
          </div>
        )}
      </AnimatePresence>

      <StockReportInbox />
      <StockToolbar show={show} setShow={setShow} counts={counts} query={query} setQuery={setQuery} kind={kind} setKind={setKind} kindCounts={kindCounts} />

      <StockList list={list}>
        {(i) => {
          const n = stock[i.id] ?? 0
          const full = fullAt(i)
          return (
            <Fragment key={i.id}>
              <StockRow
                item={i}
                n={n}
                full={full}
                level={level(i)}
                users={usedBy(menu, i.id)}
                actions={
                  <>
                    <span className="inline-flex items-center rounded-[0.75rem] border border-border">
                      <button onClick={() => setStock(i.id, n - 1)} disabled={n === 0} aria-label={`− ${pick(i.name)}`} className="grid h-10 w-10 cursor-pointer place-items-center rounded-l-[0.75rem] hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40">
                        <Minus size={16} aria-hidden="true" />
                      </button>
                      {/* Type the counted amount straight in after a stock check */}
                      <CountField value={n} onCount={(v) => setStock(i.id, v)} label={`${t('inv_count')} · ${pick(i.name)}`} />
                      <button onClick={() => setStock(i.id, n + 1)} aria-label={`+ ${pick(i.name)}`} className="grid h-10 w-10 cursor-pointer place-items-center rounded-r-[0.75rem] hover:bg-muted">
                        <Plus size={16} aria-hidden="true" />
                      </button>
                    </span>
                    <button
                      onClick={() => setStock(i.id, full)}
                      disabled={n >= full}
                      className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-[0.625rem] bg-[#e6f0eb] px-3 text-sm font-semibold text-[#173f35] hover:bg-[#d8e8df] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <PackagePlus size={16} aria-hidden="true" /> {t('inv_restock')}
                    </button>
                    <RowMenu
                      label={`${t('board_details')} · ${pick(i.name)}`}
                      items={[
                        n > 0 && { id: 'out', icon: PackageX, text: t('inv_mark_out'), run: () => setStock(i.id, 0) },
                        { id: 'edit', icon: Pencil, text: t('edit'), run: () => setForm(i) },
                        { id: 'remove', icon: Trash2, text: t('remove'), run: () => setConfirm(i.id), danger: true },
                      ].filter(Boolean)}
                    />
                  </>
                }
              />
              {confirm === i.id && (
                <li className="bg-rose-50/60 px-5 py-3">
                  {blocked[i.id] ? (
                    <p className="flex gap-2 text-sm font-semibold text-rose-700" role="alert">
                      <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {t('inv_in_use')} {blocked[i.id].map(pick).join(', ')}
                    </p>
                  ) : (
                    <p className="text-sm font-semibold">{t('inv_remove_q')}</p>
                  )}
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => (setConfirm(null), setBlocked((b) => ({ ...b, [i.id]: null })))}>
                      {t('qr_cancel')}
                    </Button>
                    {!blocked[i.id] && (
                      <Button
                        size="sm"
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
                </li>
              )}
            </Fragment>
          )
        }}
      </StockList>

      {/* Ordering from suppliers and recording goods that arrive (backend only) */}
      <PurchasingPanel />
    </>
  )
}
