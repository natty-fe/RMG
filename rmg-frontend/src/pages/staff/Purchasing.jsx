import { useEffect, useState } from 'react'
import { Truck, PackagePlus, Plus, Check, X, Ban, Users, ShoppingCart, ClipboardList, AlertTriangle, Pencil } from 'lucide-react'
import { Button, Skeleton } from '../../components/ui'
import { useLang, formatETB } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { getSession } from '../../lib/session'
import { backendOn, getPurchasing, saveSupplier, archiveSupplier, createPurchase, confirmPurchase, cancelPurchase, receivePurchase } from '../../lib/odoo'

// Purchasing inputs sit beside muted inventory rows, so give them a clear white
// surface and defined edge instead of the same gray inset treatment as the row.
const field = 'h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-foreground shadow-sm outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/15'
const num = `${field} tabular w-24 text-right`
const stateChip = {
  draft: 'bg-muted text-muted-foreground',
  ordered: 'bg-info-soft text-info',
  partial: 'bg-warning-soft text-warning',
  received: 'bg-success-soft text-success',
  cancelled: 'bg-muted text-muted-foreground line-through',
}

// One supplier's suggested order: amounts and prices can be changed before ordering
function Suggestion({ group, supplier, onDone, act }) {
  const { t, pick, lang } = useLang()
  const [lines, setLines] = useState(group.lines)
  const set = (i, k, v) => setLines((ls) => ls.map((l, n) => (n === i ? { ...l, [k]: v } : l)))
  const wanted = lines.filter((l) => Number(l.qty) > 0)
  const total = wanted.reduce((s, l) => s + Number(l.qty) * Number(l.price || 0), 0)
  const order = (confirm) => act(() => createPurchase(group.supplier, wanted.map((l) => ({ ingredient: l.ingredient, qty: Number(l.qty), price: Number(l.price || 0) })), confirm), onDone)

  return (
    <li className="rounded-xl border border-border p-3">
      <p className="font-semibold">{supplier ? supplier.name : t('po_no_supplier')}</p>
      {!supplier && <p className="text-sm text-muted-foreground">{t('po_no_supplier_d')}</p>}
      <div className="mt-2 overflow-x-auto rounded-lg">
      <table className="w-full min-w-[520px] text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th className="py-1 font-semibold">{t('po_ingredient')}</th>
            <th className="py-1 text-right font-semibold">{t('po_on_hand')}</th>
            <th className="py-1 text-right font-semibold">{t('po_qty')}</th>
            <th className="py-1 text-right font-semibold">{t('po_price')}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.ingredient} className="border-t border-border/60">
              <td className="py-1.5">{pick(l.name)}</td>
              <td className="tabular py-1.5 text-right text-muted-foreground">
                {l.onHand}
                {l.coming > 0 && ` +${l.coming}`}
              </td>
              <td className="py-1.5 text-right">
                <input type="number" min={0} value={l.qty} onChange={(e) => set(i, 'qty', e.target.value)} aria-label={`${t('po_qty')} · ${pick(l.name)}`} className={num} />
              </td>
              <td className="py-1.5 text-right">
                <input type="number" min={0} step="0.01" value={l.price} onChange={(e) => set(i, 'price', e.target.value)} aria-label={`${t('po_price')} · ${pick(l.name)}`} className={num} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {supplier && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="tabular mr-auto text-sm font-bold">{formatETB(total, lang)}</span>
          <Button size="sm" variant="secondary" disabled={!wanted.length} onClick={() => order(false)}>
            {t('po_draft')}
          </Button>
          <Button size="sm" disabled={!wanted.length} onClick={() => order(true)}>
            <ShoppingCart size={15} aria-hidden="true" /> {t('po_order_now')}
          </Button>
        </div>
      )}
    </li>
  )
}

// Recording goods that arrived: line by line, and whether more is coming
function ReceiveForm({ order, onDone, onCancel, act }) {
  const { t, pick } = useLang()
  const [got, setGot] = useState(() => Object.fromEntries(order.lines.map((l) => [l.ingredient, Math.max(l.qty - l.received, 0)])))
  const [final, setFinal] = useState(false)
  return (
    <form
      className="mt-3 space-y-2 rounded-xl bg-muted p-3"
      onSubmit={(e) => {
        e.preventDefault()
        act(() => receivePurchase(order.id, Object.entries(got).map(([ingredient, qty]) => ({ ingredient, qty: Number(qty) || 0 })), final), onDone)
      }}
    >
      <p className="text-sm font-semibold">{t('po_what_arrived')}</p>
      {order.lines.map((l) => (
        <label key={l.ingredient} className="flex items-center gap-2 text-sm">
          <span className="flex-1">
            {pick(l.name)} <span className="text-muted-foreground">({t('po_still_due')} {Math.max(l.qty - l.received, 0)})</span>
          </span>
          <input type="number" min={0} value={got[l.ingredient]} onChange={(e) => setGot({ ...got, [l.ingredient]: e.target.value })} className={num} />
        </label>
      ))}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={final} onChange={(e) => setFinal(e.target.checked)} className="h-5 w-5" />
        {t('po_final')}
      </label>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" type="button" onClick={onCancel}>
          {t('qr_cancel')}
        </Button>
        <Button size="sm" type="submit" variant="success">
          <PackagePlus size={15} aria-hidden="true" /> {t('po_receive_save')}
        </Button>
      </div>
    </form>
  )
}

function SupplierForm({ supplier, onDone, onCancel, act }) {
  const { t } = useLang()
  const [form, setForm] = useState(supplier ?? { name: '', phone: '', tin: '', note: '' })
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  return (
    <form
      className="space-y-2 rounded-xl bg-muted p-3"
      onSubmit={(e) => {
        e.preventDefault()
        act(() => saveSupplier(form), onDone)
      }}
    >
      <input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder={t('po_sup_name')} aria-label={t('po_sup_name')} className={`${field} w-full`} />
      <div className="grid gap-2 sm:grid-cols-2">
        <input value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder={t('po_sup_phone')} aria-label={t('po_sup_phone')} inputMode="tel" className={`${field} w-full`} />
        <input value={form.tin} onChange={(e) => set('tin', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder={t('rc_tin')} aria-label={t('rc_tin')} inputMode="numeric" className={`${field} tabular w-full`} />
      </div>
      <input value={form.note} onChange={(e) => set('note', e.target.value)} placeholder={t('po_sup_note')} aria-label={t('po_sup_note')} className={`${field} w-full`} />
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" type="button" onClick={onCancel}>
          {t('qr_cancel')}
        </Button>
        <Button size="sm" type="submit" disabled={!form.name.trim()}>
          <Check size={15} aria-hidden="true" /> {t('item_save')}
        </Button>
      </div>
    </form>
  )
}

// Managers order ingredients and keep suppliers; the kitchen records what arrives
export function PurchasingPanel() {
  const { t, lang } = useLang()
  const { refreshCatalogue } = useStore()
  const isManager = getSession()?.roles.includes('manager')
  const [data, setData] = useState(null)
  const [tab, setTab] = useState(isManager ? 'suggest' : 'orders')
  const [error, setError] = useState('')
  const [receiving, setReceiving] = useState(null)
  const [editing, setEditing] = useState(null) // supplier being edited, or 'new'
  const [round, setRound] = useState(0) // bumps after each change, so suggestion forms start fresh

  useEffect(() => {
    if (!backendOn) return
    getPurchasing().then((d) => setData(d.purchasing), (e) => setError(e.message))
  }, [])
  if (!backendOn) return <p className="clay p-4 text-sm text-muted-foreground">{t('po_demo')}</p>

  // Runs one call; its answer is the new purchasing state (and stock, which the store re-reads)
  const act = async (fn, after) => {
    setError('')
    try {
      const answer = await fn()
      setData(answer.purchasing)
      setRound((n) => n + 1)
      refreshCatalogue()
      after?.()
    } catch (e) {
      setError(e.message)
    }
  }
  const suppliers = data?.suppliers ?? []
  const byId = (id) => suppliers.find((s) => s.id === id)
  const open = (data?.orders ?? []).filter((o) => ['ordered', 'partial'].includes(o.state)).length
  const tabs = [
    ...(isManager ? [['suggest', t('po_tab_suggest'), ClipboardList, data?.suggestions.reduce((n, g) => n + g.lines.length, 0)]] : []),
    ['orders', t('po_tab_orders'), Truck, open],
    ...(isManager ? [['suppliers', t('po_tab_suppliers'), Users, null]] : []),
  ]

  return (
    <section className="clay mt-6 p-4 sm:p-5" aria-label={t('po_title')}>
      <h2 className="font-bold">{t('po_title')}</h2>
      <div role="tablist" className="mt-2 flex gap-1 border-b border-border">
        {tabs.map(([id, label, Icon, badge]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`-mb-px flex min-h-11 cursor-pointer items-center gap-2 border-b-2 px-3 text-sm font-semibold ${tab === id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
          >
            <Icon size={15} aria-hidden="true" /> {label}
            {badge > 0 && <span className={`tabular rounded-full px-2 py-0.5 text-xs font-bold ${tab === id ? 'bg-white text-[#173f35]' : 'bg-muted text-foreground'}`}>{badge}</span>}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-3 flex items-center gap-2 text-sm font-semibold text-primary">
          <AlertTriangle size={15} aria-hidden="true" /> {error}
        </p>
      )}
      {!data && !error && <div role="status" aria-label={t('tax_loading')} className="mt-4 space-y-3">{[0, 1, 2].map((item) => <div key={item} className="rounded-xl border border-border p-3"><Skeleton className="h-4 w-1/3" /><Skeleton className="mt-3 h-3 w-full" /><Skeleton className="mt-2 h-3 w-4/5" /></div>)}</div>}

      {data && tab === 'suggest' && (
        <ul className="mt-3 space-y-3">
          {data.suggestions.length === 0 && <li className="text-sm text-muted-foreground">{t('po_nothing_low')}</li>}
          {data.suggestions.map((g) => (
            <Suggestion key={`${g.supplier}-${round}`} group={g} supplier={byId(g.supplier)} act={act} onDone={() => setTab('orders')} />
          ))}
        </ul>
      )}

      {data && tab === 'orders' && (
        <ul className="mt-3 divide-y divide-border">
          {data.orders.length === 0 && <li className="py-3 text-sm text-muted-foreground">{t('po_no_orders')}</li>}
          {data.orders.map((o) => (
            <li key={o.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold">{o.id}</span>
                <span className="text-sm">{o.supplier.name}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${stateChip[o.state]}`}>{t(`po_state_${o.state}`)}</span>
                <span className="tabular ml-auto text-sm font-semibold">{formatETB(o.total, lang)}</span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {o.lines.map((l) => `${l.name[lang] ?? l.name.en} ${l.received ? `${l.received}/` : ''}${l.qty}`).join(' · ')}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {isManager && o.state === 'draft' && (
                  <Button size="sm" onClick={() => act(() => confirmPurchase(o.id))}>
                    <ShoppingCart size={15} aria-hidden="true" /> {t('po_confirm')}
                  </Button>
                )}
                {o.expecting && ['ordered', 'partial'].includes(o.state) && receiving !== o.id && (
                  <Button size="sm" variant="success" onClick={() => setReceiving(o.id)}>
                    <PackagePlus size={15} aria-hidden="true" /> {t('po_receive')}
                  </Button>
                )}
                {isManager && ['draft', 'ordered'].includes(o.state) && !o.lines.some((l) => l.received) && (
                  <Button size="sm" variant="ghost" onClick={() => act(() => cancelPurchase(o.id))}>
                    <Ban size={15} aria-hidden="true" /> {t('po_cancel')}
                  </Button>
                )}
              </div>
              {receiving === o.id && <ReceiveForm order={o} act={act} onDone={() => setReceiving(null)} onCancel={() => setReceiving(null)} />}
            </li>
          ))}
        </ul>
      )}

      {data && tab === 'suppliers' && (
        <div className="mt-3 space-y-3">
          {editing === 'new' ? (
            <SupplierForm act={act} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />
          ) : (
            <Button size="sm" variant="secondary" onClick={() => setEditing('new')}>
              <Plus size={15} aria-hidden="true" /> {t('po_sup_add')}
            </Button>
          )}
          <ul className="divide-y divide-border">
            {suppliers.length === 0 && <li className="py-3 text-sm text-muted-foreground">{t('po_no_suppliers')}</li>}
            {suppliers.map((s) =>
              editing?.id === s.id ? (
                <li key={s.id} className="py-2">
                  <SupplierForm supplier={s} act={act} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />
                </li>
              ) : (
                <li key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{s.name}</span>
                    <span className="block text-muted-foreground">{[s.phone, s.tin && `${t('rc_tin')} ${s.tin}`, s.note].filter(Boolean).join(' · ')}</span>
                  </span>
                  <button onClick={() => setEditing(s)} aria-label={`${t('edit')} ${s.name}`} className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl text-muted-foreground hover:bg-muted">
                    <Pencil size={15} />
                  </button>
                  <button onClick={() => act(() => archiveSupplier(s.id))} aria-label={`${t('remove')} ${s.name}`} className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl text-muted-foreground hover:bg-muted">
                    <X size={15} />
                  </button>
                </li>
              ),
            )}
          </ul>
        </div>
      )}
    </section>
  )
}

// In the ingredient form: who supplies it and what a portion costs (backend only)
export function SupplyFields({ supplier, cost, onChange }) {
  const { t } = useLang()
  const [suppliers, setSuppliers] = useState([])
  useEffect(() => {
    if (backendOn) getPurchasing().then((d) => setSuppliers(d.purchasing.suppliers), () => setSuppliers([]))
  }, [])
  if (!backendOn) return null
  return (
    <>
      <label className="block">
        <span className="text-sm font-bold">{t('po_supplier')}</span>
        <select value={supplier ?? ''} onChange={(e) => onChange({ supplier: e.target.value || null, cost })} className={`${field} mt-1.5 h-12 cursor-pointer`}>
          <option value="">—</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-sm font-bold">{t('po_cost')}</span>
        <input type="number" min={0} step="0.01" value={cost ?? ''} onChange={(e) => onChange({ supplier, cost: e.target.value === '' ? null : Number(e.target.value) })} className={`${field} tabular mt-1.5 h-12`} />
      </label>
    </>
  )
}
