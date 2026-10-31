import { useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Minus, Plus, Search, PackageX, PackagePlus, PackageCheck, CircleCheck, Pencil, Trash2, AlertTriangle } from 'lucide-react'
import { Button } from '../../components/ui'
import { useLang } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { usedBy, fullAt, stockLevel } from '../../lib/stock'
import { PageHeader } from '../../components/StaffChrome'
import { getSession } from '../../lib/session'
import { backendOn, setSupply } from '../../lib/odoo'
import { PurchasingPanel, SupplyFields } from './Purchasing'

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
  const { stock, setStock, ingredients, menu, deleteIngredient } = useStore()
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

  // Header tiles filter the list; tapping the active one shows everything again
  const pickLevel = (id) => {
    setShow((cur) => (cur === id ? 'all' : id))
    listTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const filters = [
    ['all', ingredients.length],
    ['need', need],
    ['out', counts.out],
    ['low', counts.low],
    ['ok', counts.ok],
    ['full', counts.full],
  ]

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={t('f_inventory_t')}
        desc={t('inv_sub')}
        stats={[
          { id: 'out', label: t('inv_out'), value: counts.out, alert: counts.out > 0 },
          { id: 'low', label: t('inv_low'), value: counts.low },
          { id: 'ok', label: t('inv_ok'), value: counts.ok },
          { id: 'full', label: t('inv_full'), value: counts.full },
        ].map((s) => ({ ...s, active: show === s.id, onClick: () => pickLevel(s.id) }))}
      />

      {need > 0 && show !== 'need' && (
        <div role="status" className="clay-sm flex flex-wrap items-center gap-3 bg-warning-soft p-4">
          <AlertTriangle size={20} className="shrink-0 text-warning" aria-hidden="true" />
          <p className="min-w-0 flex-1 font-bold text-warning">
            <span className="tabular">{need}</span> {t(need === 1 ? 'inv_alert_one' : 'inv_alert')}{' '}
            <span className="font-semibold">
              ({counts.out} {t('inv_out')} · {counts.low} {t('inv_low')})
            </span>
          </p>
          <Button size="sm" variant="secondary" onClick={() => setShow('need')}>
            {t('inv_need')}
          </Button>
        </div>
      )}

      <AnimatePresence>
        {form && (
          <div className="mt-5">
            <IngredientForm key={form === 'new' ? 'new' : form.id} editing={form === 'new' ? null : form} onDone={() => setForm(null)} />
          </div>
        )}
      </AnimatePresence>

      <div className="mt-5 flex flex-wrap gap-3">
        <label className="relative block min-w-56 flex-1">
          <span className="sr-only">{t('inv_search')}</span>
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('inv_search')} className={`${field} pl-11`} />
        </label>
        {isManager && !form && (
          <Button onClick={() => setForm('new')}>
            <Plus size={17} aria-hidden="true" /> {t('inv_add')}
          </Button>
        )}
      </div>

      <div ref={listTop} role="group" aria-label={t('inv_stock')} className="mt-4 flex scroll-mt-6 flex-wrap gap-2">
        {filters.map(([id, n]) => (
          <button
            key={id}
            onClick={() => setShow(id)}
            aria-pressed={show === id}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-bold transition-colors duration-200 ${
              show === id ? 'bg-foreground text-white' : 'clay-sm clay-press text-foreground'
            }`}
          >
            {levels[id] && <span className={`h-2.5 w-2.5 rounded-full ${levels[id].bar}`} aria-hidden="true" />}
            {t(`inv_${id}`)}
            <span className={`tabular rounded-full px-2 py-0.5 text-xs ${show === id ? 'bg-white/20' : 'bg-muted'}`}>{n}</span>
          </button>
        ))}
      </div>

      {list.length === 0 && <p className="clay mt-5 p-6 text-center font-semibold text-muted-foreground">{t('inv_none')}</p>}

      <ul className="mt-5 space-y-3">
        {list.map((i) => {
          const n = stock[i.id] ?? 0
          const full = fullAt(i)
          const lv = level(i)
          const users = usedBy(menu, i.id)
          return (
            <motion.li layout key={i.id} className="clay relative overflow-hidden p-4 pl-6">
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

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <span className="clay-sm inline-flex items-center rounded-2xl">
                  <button
                    onClick={() => setStock(i.id, n - 1)}
                    disabled={n === 0}
                    aria-label={`− ${pick(i.name)}`}
                    className="clay-press grid h-11 w-11 cursor-pointer place-items-center rounded-2xl disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Minus size={16} />
                  </button>
                  {/* Type the counted amount straight in after a stock check */}
                  <CountField value={n} onCount={(v) => setStock(i.id, v)} label={`${t('inv_count')} · ${pick(i.name)}`} />
                  <button onClick={() => setStock(i.id, n + 1)} aria-label={`+ ${pick(i.name)}`} className="clay-press grid h-11 w-11 cursor-pointer place-items-center rounded-2xl">
                    <Plus size={16} />
                  </button>
                </span>
                {n < full && (
                  <button onClick={() => setStock(i.id, full)} className="clay-btn flex min-h-11 cursor-pointer items-center gap-1.5 rounded-2xl bg-success px-3 text-sm font-bold text-white">
                    <PackagePlus size={16} aria-hidden="true" /> {t('inv_restock')}
                  </button>
                )}
                {n > 0 && (
                  <button onClick={() => setStock(i.id, 0)} className="clay-sm clay-press flex min-h-11 cursor-pointer items-center gap-1.5 rounded-2xl px-3 text-sm font-bold text-primary">
                    <PackageX size={16} aria-hidden="true" /> {t('inv_mark_out')}
                  </button>
                )}
                {isManager && (
                  <span className="ml-auto flex gap-2">
                    <button onClick={() => setForm(i)} aria-label={`${t('edit')} ${pick(i.name)}`} className="clay-sm clay-press grid h-11 w-11 cursor-pointer place-items-center rounded-2xl text-muted-foreground">
                      <Pencil size={16} />
                    </button>
                    <button
                      onClick={() => setConfirm(i.id)}
                      aria-label={`${t('remove')} ${pick(i.name)}`}
                      className="clay-sm clay-press grid h-11 w-11 cursor-pointer place-items-center rounded-2xl text-muted-foreground"
                    >
                      <Trash2 size={16} />
                    </button>
                  </span>
                )}
              </div>
              {confirm === i.id && (
                <div className="mt-3 rounded-2xl bg-muted p-3">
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
