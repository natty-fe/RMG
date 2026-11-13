import { useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Banknote, Smartphone, Receipt, CircleCheck, Clock, Plus, Minus, UserPlus, Info, Ban, Undo2 } from 'lucide-react'
import { Button } from '../../components/ui'
import { useLang, formatETB } from '../../lib/i18n'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../components/StaffChrome'
import { useStore, toCents, fromCents, billDue, confirmedPaid, pendingPaid, paymentKey } from '../../lib/store'
import { getSession } from '../../lib/session'
import { backendOn } from '../../lib/odoo'
import { BillTaxLines, ReceiptQueue } from './TaxReceipts'
import { ShiftPanel } from './Shift'

// Equal split: spread leftover cents over the first payers so shares always add up to the total
function equalShares(total, n) {
  const base = Math.floor(total / n)
  return Array.from({ length: n }, (_, i) => base + (i < total - base * n ? 1 : 0))
}

function Stepper({ value, onChange, min = 1, label }) {
  return (
    <div className="inline-flex items-center clay-sm" role="group" aria-label={label}>
      <button onClick={() => onChange(Math.max(min, value - 1))} aria-label="−" className="grid h-10 w-10 cursor-pointer place-items-center hover:bg-muted">
        <Minus size={15} />
      </button>
      <span className="tabular w-8 text-center font-bold">{value}</span>
      <button onClick={() => onChange(value + 1)} aria-label="+" className="grid h-10 w-10 cursor-pointer place-items-center hover:bg-muted">
        <Plus size={15} />
      </button>
    </div>
  )
}

export function BillDetail({ bill, onPay, onConfirm }) {
  const { t, pick, lang } = useLang()
  const { settings, voidPayment, unvoidPayment, reversePayment, discountBill, compItem } = useStore()
  const roles = getSession()?.roles ?? []
  const isManager = roles.includes('manager')
  const canTakePayment = roles.includes('cashier') && !roles.some((role) => ['manager', 'owner'].includes(role))
  const [digital, setDigital] = useState(null) // { share, provider, ref } while a transaction number is entered
  const [giving, setGiving] = useState(null) // { kind, value, reason } while a discount is entered
  const [comping, setComping] = useState(null) // { id, reason, undo } while a dish is comped
  const [undoing, setUndoing] = useState(null) // { key, reason } while a payment is being undone
  const [method, setMethod] = useState('full')
  const [people, setPeople] = useState(2)
  const [payers, setPayers] = useState(['1', '2'])
  const [assign, setAssign] = useState({}) // itemId -> payer
  const [custom, setCustom] = useState({}) // payer -> birr string
  const [error, setError] = useState('')
  const [undoError, setUndoError] = useState('')

  const due = billDue(bill)
  const paid = confirmedPaid(bill)
  const pending = pendingPaid(bill)
  const remaining = due - paid
  const settled = remaining === 0
  const payerName = (p) => (p === 'guest' ? t('c_guest') : `${t('c_payer')} ${p}`)

  // Shares describe who owes what. They are not payments.
  const shares = useMemo(() => {
    // One payer covers whatever other payers haven't already paid
    if (method === 'full') return [{ payer: '1', amount: due - bill.payments.filter((p) => p.payer !== '1').reduce((s, p) => s + p.amount, 0) }]
    if (method === 'equal') return equalShares(due, people).map((amount, i) => ({ payer: String(i + 1), amount }))
    if (method === 'items')
      return payers.map((p) => ({ payer: p, amount: bill.items.filter((i) => assign[i.id] === p).reduce((s, i) => s + toCents(i.price), 0) }))
    return payers.map((p) => ({ payer: p, amount: toCents(Number(custom[p]) || 0) }))
  }, [method, people, payers, assign, custom, bill, due])

  const unassigned = method === 'items' ? bill.items.filter((i) => !assign[i.id]) : []
  // Voided payments never happened, so they don't count towards anyone's share
  const paidBy = (payer, status) => bill.payments.filter((p) => p.payer === payer && !['void', 'reversed'].includes(p.status) && (!status || p.status === status)).reduce((s, p) => s + p.amount, 0)

  const pay = (share, kind, ref = null, provider = null) => {
    const outstanding = share.amount - paidBy(share.payer)
    // Never let confirmed plus in-flight payments exceed the amount due
    if (outstanding <= 0) return
    if (outstanding > due - paid - pending) {
      setError(t('c_exceeds'))
      return
    }
    setError('')
    onPay(bill.id, {
      payer: share.payer,
      amount: outstanding,
      method: kind,
      // Cash is confirmed at the till; digital waits for the provider
      status: kind === 'cash' ? 'confirmed' : 'initiated',
      ref,
      provider,
      key: paymentKey(bill, share.payer, kind, outstanding, paidBy(share.payer)),
    })
    setDigital(null)
  }

  const methods = [
    ['full', t('c_split_full')],
    ['items', t('c_split_items')],
    ['equal', t('c_split_equal')],
    ['custom', t('c_split_custom')],
  ]
  const customTotal = method === 'custom' ? shares.reduce((s, x) => s + x.amount, 0) : 0

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      {/* Bill summary */}
      <section className="clay p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm font-semibold text-muted-foreground">{bill.id}</p>
            <h2 className="font-display text-2xl font-bold">{bill.label}</h2>
          </div>
          {settled && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-sm font-bold text-success">
              <CircleCheck size={16} aria-hidden="true" /> {t('c_settled')}
            </span>
          )}
        </div>
        <ul className="mt-4 divide-y divide-border">
          {bill.items.map((i) => (
            <li key={i.id} className="py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0">
                  {pick(i.name)}
                  {i.comped && <span className="ml-2 rounded-full bg-success-soft px-2 py-0.5 text-xs font-bold text-success" title={i.comped}>{t('c_comped')}</span>}
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  <span className="tabular font-semibold">{formatETB(i.price, lang)}</span>
                  {isManager && !i.fixed && (
                    <Button size="sm" variant="ghost" onClick={() => setComping({ id: i.id, reason: '', undo: Boolean(i.comped) })}>
                      {i.comped ? t('c_comp_undo') : t('c_comp')}
                    </Button>
                  )}
                </span>
              </div>
              {Number(i.taxAmount) > 0 && <p className="mt-1 text-xs text-muted-foreground">{t('vat_line')} {Number(i.taxRate) ? `${i.taxRate}% · ` : ''}{formatETB(i.taxAmount, lang)} {i.taxIncluded && <span>({t('vat_included')})</span>}</p>}
              {comping?.id === i.id && (
                <form
                  className="mt-2 flex flex-wrap gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!comping.reason.trim()) return
                    compItem(bill.id, i.id, comping.reason.trim(), comping.undo)
                    setComping(null)
                  }}
                >
                  <input
                    autoFocus
                    value={comping.reason}
                    onChange={(e) => setComping({ ...comping, reason: e.target.value })}
                    placeholder={t('c_discount_reason')}
                    aria-label={t('c_discount_reason')}
                    maxLength={120}
                    className="clay-inset h-11 min-w-40 flex-1 rounded-xl border-0 px-3 text-sm outline-none focus:ring-4 focus:ring-primary/15"
                  />
                  <Button size="sm" variant="secondary" type="button" onClick={() => setComping(null)}>
                    {t('qr_cancel')}
                  </Button>
                  <Button size="sm" type="submit" disabled={!comping.reason.trim()}>
                    {i.comped ? t('c_comp_undo') : t('c_comp')}
                  </Button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {isManager && !bill.closed && (
          <div className="mt-3">
            {giving ? (
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  const value = Number(giving.value)
                  if (!giving.reason.trim() || !(value > 0)) return
                  discountBill(bill.id, giving.kind, value, giving.reason.trim())
                  setGiving(null)
                }}
              >
                <select value={giving.kind} onChange={(e) => setGiving({ ...giving, kind: e.target.value })} aria-label={t('c_discount')} className="h-11 clay-sm rounded-lg px-2 text-sm font-semibold">
                  <option value="percent">%</option>
                  <option value="amount">{t('c_discount_amount')}</option>
                </select>
                <input
                  autoFocus
                  inputMode="decimal"
                  value={giving.value}
                  onChange={(e) => setGiving({ ...giving, value: e.target.value.replace(/[^\d.]/g, '') })}
                  aria-label={t('c_discount')}
                  className="tabular clay-inset h-11 w-20 rounded-xl border-0 px-2 font-semibold outline-none focus:ring-4 focus:ring-primary/15"
                />
                <input
                  value={giving.reason}
                  onChange={(e) => setGiving({ ...giving, reason: e.target.value })}
                  placeholder={t('c_discount_reason')}
                  aria-label={t('c_discount_reason')}
                  maxLength={120}
                  className="clay-inset h-11 min-w-32 flex-1 rounded-xl border-0 px-3 text-sm outline-none focus:ring-4 focus:ring-primary/15"
                />
                <Button size="sm" variant="secondary" type="button" onClick={() => setGiving(null)}>
                  {t('qr_cancel')}
                </Button>
                <Button size="sm" type="submit" disabled={!giving.reason.trim() || !(Number(giving.value) > 0)}>
                  {t('c_discount_apply')}
                </Button>
              </form>
            ) : bill.discount ? (
              <Button size="sm" variant="ghost" onClick={() => discountBill(bill.id, null, 0, t('c_discount_remove'))}>
                {t('c_discount_remove')}
              </Button>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setGiving({ kind: 'percent', value: '', reason: '' })}>
                {t('c_discount')}
              </Button>
            )}
          </div>
        )}
        <dl className="clay-inset mt-4 space-y-2 rounded-2xl p-4">
          <div className="flex justify-between">
            <dt>{t('c_due')}</dt>
            <dd className="tabular font-bold">{formatETB(fromCents(due), lang)}</dd>
          </div>
          <BillTaxLines bill={bill} />
          <div className="flex justify-between text-success">
            <dt>{t('c_paid')}</dt>
            <dd className="tabular font-bold">{formatETB(fromCents(paid), lang)}</dd>
          </div>
          <div className="flex justify-between text-lg">
            <dt className="font-bold">{t('c_remaining')}</dt>
            <dd className="tabular font-extrabold text-primary">{formatETB(fromCents(remaining), lang)}</dd>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-card" role="progressbar" aria-valuenow={due ? Math.round((paid / due) * 100) : 0} aria-valuemin={0} aria-valuemax={100}>
            <motion.div className="h-full origin-left rounded-full bg-success" animate={{ scaleX: due ? paid / due : 0 }} transition={{ duration: 0.4 }} />
          </div>
        </dl>

        <h3 className="mt-6 font-bold">{t('c_payments')}</h3>
        {bill.payments.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t('c_no_payments')}</p>
        ) : (
          <ul className="mt-2 space-y-2">
            <AnimatePresence initial={false}>
              {bill.payments.map((p) => (
                <motion.li key={p.key} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 clay-sm p-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    {p.method === 'cash' ? <Banknote size={18} className="text-success" aria-hidden="true" /> : <Smartphone size={18} className="text-info" aria-hidden="true" />}
                    <span>
                      <span className="font-semibold">{payerName(p.payer)}</span>
                      {p.ref && <span className="block text-xs text-muted-foreground">{p.provider && `${settings.providers.find((x) => x.id === p.provider)?.name ?? p.provider} · `}{p.ref}</span>}
                      {p.queued && <span className="block text-xs font-semibold text-warning">{t('off_waiting')}</span>}
                    </span>
                  </span>
                  <span className="ml-auto flex items-center gap-2">
                    <span className="tabular font-bold">{formatETB(fromCents(p.amount), lang)}</span>
                    {p.status === 'confirmed' ? (
                      <>
                        <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-bold text-success">{t('c_confirmed')}</span>
                        {/* Confirmed by mistake (the money never came): undo it, with a reason */}
                        {canTakePayment && undoing?.key !== p.key && (
                          <Button size="sm" variant="ghost" onClick={() => { setUndoError(''); setUndoing({ key: p.key, reason: '' }) }} title={t('c_undo_hint').replace('{n}', settings.undoMinutes)}>
                            <Undo2 size={14} aria-hidden="true" /> {t('c_undo')}
                          </Button>
                        )}
                      </>
                    ) : p.status === 'reversed' ? (
                      <span title={p.reason} className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground line-through">
                        {t('c_reversed')}
                      </span>
                    ) : p.status === 'void' ? (
                      <>
                        <span title={p.reason} className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground">{t('c_void')}</span>
                        {/* Marked "didn't arrive" by mistake: put it back to waiting */}
                        {canTakePayment && <Button size="sm" variant="ghost" onClick={() => unvoidPayment(bill.id, p.key)}>
                          <Undo2 size={14} aria-hidden="true" /> {t('c_restore')}
                        </Button>}
                      </>
                    ) : (
                      <>
                        {/* A phone payment that never arrived is voided, so the money can be taken another way */}
                        {canTakePayment && <Button size="sm" variant="ghost" onClick={() => voidPayment(bill.id, p.key)} title={t('c_void_hint')}>
                          <Ban size={14} aria-hidden="true" /> {t('c_void_btn')}
                        </Button>}
                        {canTakePayment && <Button size="sm" variant="secondary" onClick={() => onConfirm(bill.id, p.key)} title={t('c_initiated')}>
                          <Clock size={14} className="text-warning" aria-hidden="true" /> {t('c_confirm')}
                        </Button>}
                      </>
                    )}
                  </span>
                  {canTakePayment && undoing?.key === p.key && (
                    <form
                      className="mt-2 flex w-full flex-wrap items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (!undoing.reason.trim()) return
                        setUndoError('')
                        Promise.resolve(reversePayment(bill.id, p.key, undoing.reason.trim())).then((result) => {
                          if (result?.error) setUndoError(result.error)
                          else setUndoing(null)
                        }).catch((requestError) => setUndoError(requestError.message || t('acc_failed')))
                      }}
                    >
                      <input
                        autoFocus
                        value={undoing.reason}
                        onChange={(e) => setUndoing({ ...undoing, reason: e.target.value })}
                        placeholder={t('c_undo_reason')}
                        aria-label={t('c_undo_reason')}
                        maxLength={120}
                        className="clay-inset h-11 min-w-40 flex-1 rounded-xl border-0 px-3 text-sm outline-none focus:ring-4 focus:ring-primary/15"
                      />
                      <Button size="sm" variant="secondary" type="button" onClick={() => { setUndoing(null); setUndoError('') }}>
                        {t('qr_cancel')}
                      </Button>
                      <Button size="sm" type="submit" disabled={!undoing.reason.trim()}>
                        {t('c_undo_confirm')}
                      </Button>
                    </form>
                  )}
                  {canTakePayment && undoing?.key === p.key && undoError && (
                    <p role="alert" className="mt-2 w-full rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
                      {undoError}
                    </p>
                  )}
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </section>

      {/* Split and collect */}
      {canTakePayment ? <section className="clay p-5">
        <h3 className="font-bold">{t('c_split_method')}</h3>
        <div role="tablist" className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 sm:grid-cols-4">
          {methods.map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={method === key}
              onClick={() => setMethod(key)}
              className={`relative min-h-10 cursor-pointer rounded-lg text-sm font-bold transition-colors ${method === key ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {method === key && <motion.span layoutId="split-pill" className="absolute inset-0 rounded-lg bg-primary" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />}
              <span className="relative">{label}</span>
            </button>
          ))}
        </div>

        {method === 'equal' && (
          <div className="mt-5 flex items-center justify-between">
            <span className="font-semibold">{t('c_people')}</span>
            <Stepper value={people} onChange={setPeople} min={2} label={t('c_people')} />
          </div>
        )}

        {(method === 'items' || method === 'custom') && (
          <div className="mt-5 flex items-center justify-between">
            <span className="font-semibold">
              {t('c_people')}: {payers.length}
            </span>
            <Button size="sm" variant="secondary" onClick={() => setPayers((p) => [...p, String(p.length + 1)])}>
              <UserPlus size={15} aria-hidden="true" /> {t('c_add_payer')}
            </Button>
          </div>
        )}

        {method === 'items' && (
          <div className="mt-4">
            <p className="flex gap-2 rounded-xl bg-info-soft px-3 py-2.5 text-sm font-semibold text-info">
              <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {t('c_assign_note')}
            </p>
            <ul className="mt-3 space-y-2">
              {bill.items.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-sm">
                    {pick(i.name)} <span className="tabular text-muted-foreground">· {formatETB(i.price, lang)}</span>
                  </span>
                  <select
                    value={assign[i.id] ?? ''}
                    onChange={(e) => setAssign((a) => ({ ...a, [i.id]: e.target.value || undefined }))}
                    aria-label={pick(i.name)}
                    className="h-10 shrink-0 cursor-pointer clay-sm rounded-lg px-2 text-sm font-semibold"
                  >
                    <option value="">—</option>
                    {payers.map((p) => (
                      <option key={p} value={p}>
                        {payerName(p)}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
            {unassigned.length > 0 && (
              <p className="mt-3 text-sm font-semibold text-warning">
                {t('c_unassigned')}: {unassigned.length}
              </p>
            )}
          </div>
        )}

        <ul className="mt-5 space-y-2.5">
          {shares.map((s) => {
            const done = paidBy(s.payer, 'confirmed')
            const inFlight = paidBy(s.payer, 'initiated')
            const owed = s.amount - done - inFlight
            const shareSettled = s.amount > 0 && owed <= 0 && inFlight === 0
            return (
              <li key={`${method}-${s.payer}`} className={`rounded-xl border p-3.5 ${shareSettled ? 'border-success/40 bg-success-soft/40' : 'border-border'}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold">{method === 'full' ? t('c_split_full') : payerName(s.payer)}</p>
                    {method === 'custom' ? (
                      <label className="mt-1 flex items-center gap-2 text-sm">
                        <span className="text-muted-foreground">{t('c_amount')}</span>
                        <input
                          inputMode="decimal"
                          value={custom[s.payer] ?? ''}
                          onChange={(e) => setCustom((c) => ({ ...c, [s.payer]: e.target.value.replace(/[^\d.]/g, '') }))}
                          className="tabular clay-inset h-11 w-28 rounded-xl border-0 px-2 font-semibold outline-none focus:ring-4 focus:ring-primary/15"
                          placeholder="0.00"
                        />
                      </label>
                    ) : (
                      <p className="tabular text-sm text-muted-foreground">
                        {t('c_share')}: {formatETB(fromCents(s.amount), lang)}
                      </p>
                    )}
                  </div>
                  {shareSettled ? (
                    <span className="flex items-center gap-1.5 font-bold text-success">
                      <CircleCheck size={18} aria-hidden="true" /> {t('c_confirmed')}
                    </span>
                  ) : inFlight > 0 ? (
                    <span className="flex items-center gap-1.5 text-sm font-bold text-warning">
                      <Clock size={16} aria-hidden="true" /> {t('c_initiated')}
                    </span>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {settings.cash && (
                        <Button size="sm" variant="success" disabled={owed <= 0 || settled} onClick={() => pay(s, 'cash')}>
                          <Banknote size={15} aria-hidden="true" /> {t('c_record_cash')}
                        </Button>
                      )}
                      {settings.digital && (
                        <Button size="sm" variant="secondary" disabled={owed <= 0 || settled} onClick={() => setDigital({ payer: s.payer, provider: settings.providers[0]?.id, ref: '' })}>
                          <Smartphone size={15} aria-hidden="true" /> {t('c_request_digital')}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
                {digital?.payer === s.payer && (
                  <form
                    className="mt-3 flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (/^[A-Za-z0-9_-]{4,40}$/.test(digital.ref.trim())) pay(s, 'digital', digital.ref.trim(), digital.provider)
                    }}
                  >
                    <select value={digital.provider} onChange={(e) => setDigital({ ...digital, provider: e.target.value })} aria-label={t('pay_provider')} className="h-11 clay-sm rounded-lg px-2 text-sm font-semibold">
                      {settings.providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      autoFocus
                      value={digital.ref}
                      onChange={(e) => setDigital({ ...digital, ref: e.target.value })}
                      placeholder={t('pay_ref')}
                      aria-label={t('pay_ref')}
                      autoComplete="off"
                      className="clay-inset h-11 min-w-36 flex-1 rounded-xl border-0 px-3 text-sm font-semibold outline-none focus:ring-4 focus:ring-primary/15"
                    />
                    <Button size="sm" type="submit" disabled={!/^[A-Za-z0-9_-]{4,40}$/.test(digital.ref.trim())}>
                      {t('c_ref_save')}
                    </Button>
                  </form>
                )}
              </li>
            )
          })}
        </ul>

        {method === 'custom' && customTotal !== due && (
          <p className="tabular mt-3 text-sm font-semibold text-warning">
            {formatETB(fromCents(customTotal), lang)} / {formatETB(fromCents(due), lang)}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-primary">
            {error}
          </p>
        )}
      </section> : <section className="clay p-5">
        <h3 className="font-bold">{t('c_split_method')}</h3>
        <p className="mt-3 text-sm text-muted-foreground">{t('t_bill_cashier')}</p>
      </section>}
    </div>
  )
}

// `tableIds` limits the screen to the tables this view should cover; waiters can cover any branch table.
export default function Cashier({ tableIds = null, embedded = false }) {
  const { t, lang } = useLang()
  const { bills: allBills, addPayment, confirmPayment } = useStore()
  const [params] = useSearchParams()
  const mine = allBills.filter((b) => !tableIds || tableIds.includes(b.tableId))
  const bills = mine.filter((b) => !b.closed)
  const [selectedId, setSelectedId] = useState(params.get('bill') ?? bills[0]?.id)

  const cashTaken = mine.flatMap((b) => b.payments).filter((p) => p.method === 'cash' && p.status === 'confirmed').reduce((s, p) => s + p.amount, 0)
  const selected = bills.find((b) => b.id === selectedId) ?? bills[0]

  const awaiting = bills.reduce((n, b) => n + b.payments.filter((p) => p.status === 'initiated').length, 0)

  return (
    <>
      {!embedded && (
        <PageHeader
          title={t('c_title')}
          desc={t('c_desc')}
          stats={[
            { label: t('c_open_bills'), value: bills.filter((b) => billDue(b) > confirmedPaid(b)).length, icon: Receipt },
            // With the backend the till panel below has the real shift's figure
            ...(backendOn ? [] : [{ label: t('c_cash_taken'), value: formatETB(fromCents(cashTaken), lang), icon: Banknote, tone: 'text-success' }]),
            { label: t('c_initiated'), value: awaiting, alert: awaiting > 0, icon: Smartphone },
          ]}
        />
      )}
      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        <nav aria-label={t('c_open_bills')} className="min-w-0">
          <h2 className="mb-2 px-1 text-sm font-bold text-muted-foreground">{t('c_open_bills')}</h2>
          <ul className="flex gap-2 overflow-x-auto lg:flex-col">
            {bills.map((b) => {
              const remaining = billDue(b) - confirmedPaid(b)
              return (
                <li key={b.id} className="shrink-0">
                  <button
                    onClick={() => setSelectedId(b.id)}
                    aria-current={b.id === selected?.id}
                    className={`clay-sm clay-press w-full min-w-52 cursor-pointer p-3.5 text-left transition-all ${
                      b.id === selected?.id ? 'ring-2 ring-foreground' : 'opacity-80 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold">{b.label}</span>
                      {remaining === 0 && <CircleCheck size={16} className="text-success" aria-label={t('c_settled')} />}
                    </div>
                    <p className="tabular mt-1 text-sm text-muted-foreground">
                      {remaining === 0 ? t('c_settled') : `${t('c_remaining')}: ${formatETB(fromCents(remaining), lang)}`}
                    </p>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
        {selected ? <BillDetail key={selected.id} bill={selected} onPay={addPayment} onConfirm={confirmPayment} /> : <p className="py-10 text-center text-muted-foreground">{t('k_empty')}</p>}
      </div>
      {/* Receipts and their registration with the Ministry of Revenues (backend only) */}
      {/* The till and the day's close, then receipts and their registration (backend only) */}
      {!embedded && (
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
          <ShiftPanel />
          <ReceiptQueue canCancel={getSession()?.roles.includes('manager')} />
        </div>
      )}
    </>
  )
}
