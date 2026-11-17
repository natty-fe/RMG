import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Banknote, Smartphone, CircleCheck, Clock, Ban, Undo2, AlertTriangle, Receipt, X, ArrowRight, Printer, Share2 } from 'lucide-react'
import { Button } from '../../components/ui'
import { useLang, formatETB } from '../../lib/i18n'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../components/StaffChrome'
import { useStore, toCents, fromCents, billDue, confirmedPaid, pendingPaid, paymentKey } from '../../lib/store'
import { getSession } from '../../lib/session'
import { BillTaxLines, ReceiptQueue } from './TaxReceipts'
import { ShiftPanel } from './Shift'
import { printHtml } from '../../lib/print'

export function BillDetail({ bill, onPay, onConfirm, compact = false }) {
  const { t, pick, lang } = useLang()
  const { settings, voidPayment, unvoidPayment, reversePayment, discountBill, compItem } = useStore()
  const roles = getSession()?.roles ?? []
  const isManager = roles.includes('manager')
  const canTakePayment = roles.includes('cashier') && !roles.some((role) => ['manager', 'owner'].includes(role))
  const canRecordPayment = roles.includes('waiter') && !roles.some((role) => ['manager', 'owner'].includes(role))
  const [recordAmount, setRecordAmount] = useState('')
  const [recordAmountMode, setRecordAmountMode] = useState('full')
  const [tipConfirmed, setTipConfirmed] = useState(false)
  const [recordMethod, setRecordMethod] = useState(settings.cash ? 'cash' : 'digital')
  const [recordProvider, setRecordProvider] = useState(settings.providers[0]?.id ?? '')
  const [recordRef, setRecordRef] = useState('')
  const [recordSaving, setRecordSaving] = useState(false)
  const [giving, setGiving] = useState(null) // { kind, value, reason } while a discount is entered
  const [comping, setComping] = useState(null) // { id, reason, undo } while a dish is comped
  const [undoing, setUndoing] = useState(null) // { key, reason } while a payment is being undone
  const [error, setError] = useState('')
  const [undoError, setUndoError] = useState('')
  const [paymentHistoryOpen, setPaymentHistoryOpen] = useState(false)

  const due = billDue(bill)
  const paid = confirmedPaid(bill)
  const pending = pendingPaid(bill)
  const remaining = due - paid
  const settled = remaining === 0
  const availableToRecord = due - paid - pending
  const recordCents = toCents(Number(recordAmount) || 0)
  const recordTipCents = Math.max(0, recordCents - availableToRecord)
  const partialRecord = recordCents > 0 && recordCents < availableToRecord
  useEffect(() => {
    setRecordAmount(fromCents(Math.max(availableToRecord, 0)).toFixed(2))
    setRecordAmountMode('full')
  }, [bill.id, availableToRecord])
  const goodRecordRef = /^[A-Za-z0-9_-]{4,40}$/.test(recordRef.trim())
  const failedPaymentCount = bill.payments.filter((payment) => payment.status === 'void' && payment.reason !== 'Taken back by the guest').length
  const unresolvedFailures = bill.payments.filter((payment, index, payments) =>
    payment.status === 'void' && payment.reason !== 'Taken back by the guest' &&
    (!payment.ref || !payments.some((attempt, attemptIndex) =>
      attemptIndex > index && attempt.ref === payment.ref && ['initiated', 'confirmed'].includes(attempt.status),
    )),
  )
  const latestFailure = settled ? null : unresolvedFailures.at(-1)
  const latestPayment = bill.payments.at(-1)
  const visiblePayments = paymentHistoryOpen
    ? bill.payments
    : bill.payments.filter((payment) => payment.status !== 'void' || payment.key === latestFailure?.key)
  const historyLinkTone = latestPayment?.status === 'reversed' || (latestPayment?.status === 'void' && latestPayment.reason !== 'Taken back by the guest')
    ? 'text-red-700'
    : latestPayment?.status === 'confirmed' || settled
      ? 'text-success'
      : latestPayment?.status === 'initiated'
        ? 'text-warning'
        : 'text-muted-foreground'
  const payerName = (p) => p === 'guest' ? t('c_guest') : p === 'waiter' ? t('c_waiter_record') : `${t('c_payer')} ${p}`

  const recordPayment = async (event) => {
    event.preventDefault()
    if (recordSaving || recordCents <= 0 || (recordTipCents > 0 && !tipConfirmed) || (recordMethod === 'digital' && !goodRecordRef)) return
    setError('')
    setRecordSaving(true)
    try {
      const answer = await onPay(bill.id, {
        payer: 'waiter', amount: recordCents, tipConfirmed, method: recordMethod, status: 'initiated',
        ref: recordMethod === 'digital' ? recordRef.trim() : null,
        provider: recordMethod === 'digital' ? recordProvider : null,
        key: paymentKey(bill, 'waiter', recordMethod, recordCents, paid + pending),
      })
      if (answer?.error) setError(answer.error)
      else { setRecordRef('') }
    } catch (recordError) {
      setError(recordError.message || t('acc_failed'))
    } finally {
      setRecordSaving(false)
    }
  }

  return (
    <div className={compact ? 'grid min-w-0 grid-cols-1 gap-4' : 'grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]'}>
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
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">{t('c_payments')}</h3>
          {bill.payments.length > 0 && (
            <button type="button" className={`min-h-10 cursor-pointer text-sm font-bold underline underline-offset-2 ${historyLinkTone}`} aria-expanded={paymentHistoryOpen} onClick={() => setPaymentHistoryOpen((open) => !open)}>
              {paymentHistoryOpen
                ? t('c_payment_history_collapse')
                : failedPaymentCount > 0
                  ? t('c_payment_history_explore_failed').replace('{n}', String(failedPaymentCount))
                  : t('c_payment_history_explore')}
            </button>
          )}
        </div>
        {bill.payments.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t('c_no_payments')}</p>
        ) : (
          <ul className="mt-2 space-y-2">
            <AnimatePresence initial={false}>
              {visiblePayments.map((p) => (
                <motion.li key={p.key} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 clay-sm p-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    {p.method === 'cash' ? <Banknote size={18} className="text-success" aria-hidden="true" /> : <Smartphone size={18} className="text-info" aria-hidden="true" />}
                    <span>
                      <span className="font-semibold">{payerName(p.payer)}</span>
                      <span className="block text-xs text-muted-foreground">{p.method === 'cash' ? t('set_cash_method') : t('set_digital_method')}</span>
                      {p.tip > 0 && <span className="block text-xs font-semibold text-success">{t('tip_for_waiter')}: {formatETB(fromCents(p.tip), lang)}</span>}
                      {p.ref && <span className="block text-xs text-muted-foreground">{p.provider && `${settings.providers.find((x) => x.id === p.provider)?.name ?? p.provider} · `}{t('pay_ref')}: {p.ref}</span>}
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
                        <span title={p.reason} className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-bold text-red-800">{t('notify_status_failed')}</span>
                        {/* Marked "didn't arrive" by mistake: put it back to waiting */}
                        {canTakePayment && <Button size="sm" variant="ghost" onClick={() => unvoidPayment(bill.id, p.key)}>
                          <Undo2 size={14} aria-hidden="true" /> {t('c_restore')}
                        </Button>}
                      </>
                    ) : (
                      <>
                        <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-bold text-warning">{t('c_initiated')}</span>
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

      {canRecordPayment && !settled && !bill.closed ? <section className="clay p-5">
        <h3 className="font-bold">{t('c_record_payment')}</h3>
        <p className="mt-2 text-sm text-muted-foreground">{t('dine_payment_wait')}</p>
        <p className="mt-3 text-sm font-semibold">{t('c_remaining')}: {formatETB(fromCents(availableToRecord), lang)}</p>
        <form className="mt-3 space-y-3" onSubmit={recordPayment}>
          <fieldset className="rounded-xl bg-muted p-3">
            <legend className="px-1 text-sm font-bold">{t('pay_amount_mode')}</legend>
            <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-sm">
              <span className="flex items-center gap-2"><input type="radio" name={`record-amount-${bill.id}`} checked={recordAmountMode === 'full'} onChange={() => { setTipConfirmed(false); setRecordAmountMode('full'); setRecordAmount(fromCents(Math.max(availableToRecord, 0)).toFixed(2)) }} className="h-4 w-4 accent-[var(--color-primary)]" />{t('pay_full')}</span>
              <span className="tabular font-semibold">{formatETB(fromCents(availableToRecord), lang)}</span>
            </label>
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <input type="radio" name={`record-amount-${bill.id}`} checked={recordAmountMode === 'custom'} onChange={() => { setTipConfirmed(false); setRecordAmountMode('custom'); setRecordAmount('') }} className="h-4 w-4 accent-[var(--color-primary)]" />{t('pay_custom_amount')}
            </label>
          </fieldset>
          <label className="block text-sm font-semibold">{t('amount_received')}
            <input inputMode="decimal" value={recordAmount} readOnly={recordAmountMode === 'full'} onChange={(event) => { setTipConfirmed(false); setRecordAmountMode('custom'); setRecordAmount(event.target.value.replace(/[^\d.]/g, '')) }} className="clay-inset mt-1 h-11 w-full rounded-xl border-0 px-3 outline-none focus:ring-4 focus:ring-primary/15 read-only:opacity-80" />
          </label>
          {recordTipCents > 0 && <div className="rounded-xl border border-success/30 bg-success-soft p-3 text-sm text-success">
            <p className="font-bold">{t('tip_for_waiter')}: {formatETB(fromCents(recordTipCents), lang)}</p>
            <label className="mt-2 flex cursor-pointer items-start gap-2 text-foreground"><input type="checkbox" checked={tipConfirmed} onChange={(event) => setTipConfirmed(event.target.checked)} className="mt-1 h-4 w-4 accent-[var(--color-primary)]" />{t('tip_confirm')}</label>
          </div>}
          {partialRecord && <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">{t('pay_partial_warning').replace('{amount}', formatETB(fromCents(availableToRecord - recordCents), lang))}</p>}
          <label className="block text-sm font-semibold">{t('c_payment_method')}
            <select value={recordMethod} onChange={(event) => setRecordMethod(event.target.value)} className="clay-sm mt-1 h-11 w-full rounded-xl px-3">
              {settings.cash && <option value="cash">{t('set_cash')}</option>}
              {settings.digital && <option value="digital">{t('set_digital')}</option>}
            </select>
          </label>
          {recordMethod === 'digital' && <>
            <label className="block text-sm font-semibold">{t('pay_provider')}
              <select value={recordProvider} onChange={(event) => setRecordProvider(event.target.value)} className="clay-sm mt-1 h-11 w-full rounded-xl px-3">
                {settings.providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold">{t('pay_ref')}
              <input value={recordRef} onChange={(event) => setRecordRef(event.target.value)} autoComplete="off" className="clay-inset mt-1 h-11 w-full rounded-xl border-0 px-3 outline-none focus:ring-4 focus:ring-primary/15" />
            </label>
          </>}
          {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-primary">{error}</p>}
          <Button type="submit" className="w-full" disabled={recordSaving || recordCents <= 0 || (recordTipCents > 0 && !tipConfirmed) || (recordMethod === 'digital' && !goodRecordRef)}>
            {recordSaving ? t('cart_placing') : t('c_record_payment')}
          </Button>
        </form>
      </section> : canRecordPayment && settled ? null : canTakePayment ? <section className="clay p-5">
        <h3 className="font-bold">{t('c_title')}</h3>
        <p className="mt-2 text-sm text-muted-foreground">{t('c_verify_hint')}</p>
      </section> : <section className="clay p-5">
        <h3 className="font-bold">{t('c_title')}</h3>
        <p className="mt-3 text-sm text-muted-foreground">{t('t_bill_cashier')}</p>
      </section>}
    </div>
  )
}

function PaymentConfirmations({ bills }) {
  const { t, lang } = useLang()
  const { tax } = useStore()
  const [shareError, setShareError] = useState('')
  const [shareMessage, setShareMessage] = useState('')
  const confirmed = bills.flatMap((bill) => bill.payments
    .filter((payment) => payment.status === 'confirmed')
    .map((payment) => ({ bill, payment })))
    .slice(-12).reverse()

  const receiptText = (bill, payment) => [
    tax.seller?.name || t('app_cashier'),
    tax.seller?.branch,
    t('rc_receipt'),
    `${bill.label} · ${bill.id}`,
    `${t('payrec_confirmed')}: ${formatETB(fromCents(payment.amount), lang)}`,
    `${t('c_payment_method')}: ${payment.method === 'cash' ? t('set_cash_method') : t('set_digital_method')}`,
    payment.ref ? `${t('pay_ref')}: ${payment.ref}` : '',
  ].filter(Boolean).join('\n')

  const printReceipt = (bill, payment) => {
    const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
    const rows = [
      [t('rc_bill'), `${bill.label} · ${bill.id}`],
      [t('payrec_confirmed'), formatETB(fromCents(payment.amount), lang)],
      [t('c_payment_method'), payment.method === 'cash' ? t('set_cash_method') : t('set_digital_method')],
      ...(payment.ref ? [[t('pay_ref'), payment.ref]] : []),
    ]
    const seller = [tax.seller?.name, tax.seller?.branch, tax.seller?.tin].filter(Boolean).map(escape).join('<br>')
    printHtml(`<main style="padding:3mm;font:12px system-ui,sans-serif;color:#111"><header style="text-align:center;font-weight:700">${seller}</header><h1 style="margin:12px 0;text-align:center;font-size:16px">${escape(t('rc_receipt'))}</h1><hr>${rows.map(([label, value]) => `<p style="display:flex;justify-content:space-between;gap:8px"><span>${escape(label)}</span><strong>${escape(value)}</strong></p>`).join('')}<hr><p style="text-align:center">${escape(t('payrec_confirmed'))}</p></main>`)
  }

  const shareReceipt = async (bill, payment) => {
    setShareError('')
    setShareMessage('')
    const text = receiptText(bill, payment)
    try {
      if (navigator.share) await navigator.share({ title: t('rc_receipt'), text })
      else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        setShareMessage(t('ai_copied'))
      }
      else throw new Error(t('acc_failed'))
    } catch (error) {
      if (error.name !== 'AbortError') setShareError(error.message || t('acc_failed'))
    }
  }

  return (
    <section className="clay p-4 sm:p-5" aria-label={t('payrec_title')}>
      <h2 className="font-bold">{t('payrec_title')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t('payrec_desc')}</p>
      {shareError && <p role="alert" className="mt-2 text-sm font-semibold text-primary">{shareError}</p>}
      {shareMessage && <p role="status" className="mt-2 text-sm font-semibold text-success">{shareMessage}</p>}
      <ul className="mt-3 divide-y divide-border">
        {confirmed.map(({ bill, payment }) => (
          <li key={`${bill.id}-${payment.key}`} className="flex min-h-14 items-center gap-3 py-2 text-sm">
            {payment.method === 'cash' ? <Banknote size={18} className="shrink-0 text-success" aria-hidden="true" /> : <Smartphone size={18} className="shrink-0 text-info" aria-hidden="true" />}
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{bill.label} · {payment.method === 'cash' ? t('set_cash_method') : t('set_digital_method')}</span>
              <span className="block text-xs text-muted-foreground">{bill.id}{payment.ref ? ` · ${t('pay_ref')}: ${payment.ref}` : ''}</span>
            </span>
            <span className="text-right">
              <span className="block tabular font-bold">{formatETB(fromCents(payment.amount), lang)}</span>
              <span className="text-xs font-semibold text-success">{t('payrec_confirmed')}</span>
            </span>
            <span className="flex shrink-0 gap-1">
              <Button size="sm" variant="secondary" aria-label={`${t('qr_print')}: ${bill.label}`} onClick={() => printReceipt(bill, payment)}><Printer size={15} aria-hidden="true" /><span className="hidden sm:inline">{t('qr_print')}</span></Button>
              <Button size="sm" variant="secondary" aria-label={`${t('ai_share')}: ${bill.label}`} onClick={() => shareReceipt(bill, payment)}><Share2 size={15} aria-hidden="true" /><span className="hidden sm:inline">{t('ai_share')}</span></Button>
            </span>
          </li>
        ))}
        {!confirmed.length && <li className="py-4 text-center text-sm text-muted-foreground">{t('payrec_none')}</li>}
      </ul>
    </section>
  )
}

// `tableIds` limits the screen to the tables this view should cover; waiters can cover any branch table.
function BillGroup({ title, bills, selectedId, onSelect, t, lang, empty, waiting = false }) {
  return (
    <section className="min-w-0 rounded-2xl border border-border bg-card p-3 sm:p-4">
      <h2 className="mb-3 flex flex-wrap items-center gap-2 font-bold">
        {waiting ? <Clock size={17} className="shrink-0 text-warning" aria-hidden="true" /> : <CircleCheck size={17} className="shrink-0 text-success" aria-hidden="true" />}
        <span className="min-w-0">{title}</span><span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular">{bills.length}</span>
      </h2>
      {bills.length ? <ul className="space-y-2">{bills.map((bill) => {
        const due = billDue(bill)
        const paid = confirmedPaid(bill)
        const pending = pendingPaid(bill)
        const amount = waiting
          ? pending
          : paid
        const status = due <= paid
          ? t('waiter_status_fully_paid')
          : pending > 0
            ? paid > 0
              ? `${t('waiter_status_not_fully_paid')} · ${t('waiter_payment_waiting')}`
              : t('waiter_status_awaiting')
            : paid > 0
              ? `${t('waiter_status_not_fully_paid')} · ${t('waiter_payment_confirmed')}`
              : t('waiter_status_not_paid')
        return <li key={bill.id}>
          <div className={`rounded-xl border p-3 transition-colors ${selectedId === bill.id ? 'border-success bg-success-soft/40 ring-1 ring-success/30' : 'border-border'}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="min-w-0">
                <span className="block font-bold">{bill.label}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{bill.id} · {status}</span>
              </span>
              <span className={`text-sm font-bold tabular ${waiting ? 'text-warning' : 'text-success'}`}>{formatETB(fromCents(amount), lang)}</span>
            </div>
            <button type="button" onClick={() => onSelect(bill.id)} aria-haspopup="dialog" className="mt-2 min-h-9 cursor-pointer text-sm font-semibold text-primary underline underline-offset-2 hover:text-primary/80">
              {t('waiter_see_details')}
            </button>
          </div>
        </li>
      })}</ul> : <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">{empty}</p>}
    </section>
  )
}

function TablePaymentPicker({ tables, onClose, onChoose, t, lang }) {
  return (
    <motion.div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-black/50 p-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <motion.section role="dialog" aria-modal="true" aria-labelledby="waiter-table-payment-title" initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 18, opacity: 0 }} className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3"><div><h2 id="waiter-table-payment-title" className="text-xl font-bold">{t('waiter_choose_table')}</h2><p className="mt-1 text-sm text-muted-foreground">{t('waiter_choose_table_desc')}</p></div><button type="button" onClick={onClose} aria-label={t('fp_close')} className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-muted"><X size={18} /></button></div>
        <ul className="mt-4 max-h-[60vh] space-y-2 overflow-y-auto">{tables.map(({ table, bill, remaining }) => <li key={table.id}><button type="button" onClick={() => onChoose(table.id)} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-border p-3 text-left hover:border-primary hover:bg-primary/5"><span><span className="block font-bold">{t('menu_table')} {table.name}</span><span className="block text-xs text-muted-foreground">{bill.id}</span></span><span className="flex items-center gap-2 font-bold tabular">{formatETB(fromCents(remaining), lang)}<ArrowRight size={17} /></span></button></li>)}</ul>
        {!tables.length && <p className="mt-4 rounded-lg bg-muted p-3 text-sm text-muted-foreground">{t('waiter_no_payable_tables')}</p>}
      </motion.section>
    </motion.div>
  )
}

export default function Cashier({ tableIds = null, embedded = false, onPayForTable }) {
  const { t, lang } = useLang()
  const { bills: allBills, tables, addPayment, confirmPayment } = useStore()
  const [params, setParams] = useSearchParams()
  const [choosingTable, setChoosingTable] = useState(false)
  const mine = allBills.filter((b) => !tableIds || tableIds.includes(b.tableId))
  const bills = mine.filter((b) => !b.closed)
  const [selectedId, setSelectedId] = useState(() => params.get('bill') ?? null)
  const requestedView = params.get('filter')
  const billFilter = requestedView === 'awaiting' || requestedView === 'drawer' ? requestedView : 'open'
  const setBillFilter = (next) => setParams((current) => {
    current.set('filter', next)
    return current
  }, { replace: true })
  const awaitingBills = bills.filter((b) => b.payments.some((p) => p.status === 'initiated'))
  const openBills = bills.filter((b) => !b.payments.some((p) => p.status === 'initiated'))
  // Put a bill in one status group only; an invoice with both paid and pending portions
  // belongs in the cashier-verification group until its latest payment is resolved.
  const confirmedBills = mine.filter((b) => b.payments.some((p) => p.status === 'confirmed') && !b.payments.some((p) => p.status === 'initiated'))
  const selectedEmbedded = [...awaitingBills, ...confirmedBills].find((b) => b.id === selectedId) ?? null
  const payableTables = (tableIds ?? tables.map((table) => table.id)).map((id) => {
    const table = tables.find((entry) => entry.id === id)
    const bill = bills.find((entry) => entry.tableId === id && billDue(entry) > confirmedPaid(entry))
    return table && bill ? { table, bill, remaining: billDue(bill) - confirmedPaid(bill) } : null
  }).filter(Boolean)
  const visibleBills = billFilter === 'awaiting' ? awaitingBills : billFilter === 'open' ? openBills : []
  const selected = visibleBills.find((b) => b.id === selectedId) ?? null
  const awaiting = awaitingBills.length

  useEffect(() => {
    const overlayOpen = choosingTable || (embedded ? Boolean(selectedEmbedded) : Boolean(selected))
    if (!overlayOpen) return undefined
    const body = document.body
    const scrollY = window.scrollY
    const previous = {
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
      overflow: body.style.overflow,
    }
    body.style.position = 'fixed'
    body.style.top = `-${scrollY}px`
    body.style.width = '100%'
    body.style.overflow = 'hidden'
    return () => {
      body.style.position = previous.position
      body.style.top = previous.top
      body.style.width = previous.width
      body.style.overflow = previous.overflow
      window.scrollTo(0, scrollY)
    }
  }, [choosingTable, embedded, selected?.id, selectedEmbedded?.id])

  return (
    <>
      {!embedded && (
        <PageHeader
          title={billFilter === 'awaiting' ? t('c_initiated') : billFilter === 'drawer' ? t('sh_title') : t('c_title')}
          desc={billFilter === 'awaiting' ? t('c_verify_hint') : billFilter === 'drawer' ? undefined : t('c_desc')}
        />
      )}
      {embedded ? (
        <section className="mt-5 space-y-5">
          <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div><h2 className="font-bold">{t('waiter_pay_table_title')}</h2><p className="text-sm text-muted-foreground">{t('waiter_pay_table_desc')}</p></div>
            <Button className="justify-self-end" onClick={() => setChoosingTable(true)} disabled={!payableTables.length}><Receipt size={17} />{t('waiter_pay_table_action')}</Button>
          </div>
          <div className="grid min-w-0 grid-cols-2 gap-2 sm:gap-4">
            <BillGroup title={t('waiter_confirmed_bills')} bills={confirmedBills} selectedId={selectedEmbedded?.id} onSelect={setSelectedId} t={t} lang={lang} empty={t('waiter_no_confirmed_bills')} />
            <BillGroup title={t('waiter_awaiting_bills')} bills={awaitingBills} selectedId={selectedEmbedded?.id} onSelect={setSelectedId} t={t} lang={lang} empty={t('c_no_awaiting')} waiting />
          </div>
          <AnimatePresence>
            {selectedEmbedded && <motion.div key={selectedEmbedded.id} className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-black/55 p-3 sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => event.target === event.currentTarget && setSelectedId(null)}>
              <motion.section role="dialog" aria-modal="true" aria-label={`${t('waiter_see_details')}: ${selectedEmbedded.label}`} className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl" initial={{ y: 16, scale: 0.99 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, scale: 0.99 }}>
                <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 sm:px-5">
                  <div className="min-w-0"><h2 className="truncate font-bold">{selectedEmbedded.label}</h2><p className="text-xs text-muted-foreground">{selectedEmbedded.id}</p></div>
                  <Button variant="secondary" size="sm" onClick={() => setSelectedId(null)}><X size={15} aria-hidden="true" />{t('dismiss')}</Button>
                </header>
                <div className="overflow-y-auto p-3 sm:p-4"><BillDetail key={selectedEmbedded.id} bill={selectedEmbedded} onPay={addPayment} onConfirm={confirmPayment} compact /></div>
              </motion.section>
            </motion.div>}
          </AnimatePresence>
          <AnimatePresence>
            {choosingTable && <TablePaymentPicker tables={payableTables} onClose={() => setChoosingTable(false)} onChoose={(tableId) => { setChoosingTable(false); onPayForTable?.(tableId) }} t={t} lang={lang} />}
          </AnimatePresence>
        </section>
      ) : <div className="mt-6 grid grid-cols-1 items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        <nav aria-label={t('c_title')} className="min-w-0">
          <ul className="mb-3 grid grid-cols-1 gap-2">
            {[
              ['awaiting', 'c_initiated', awaiting],
              ['open', 'c_open_bills', openBills.length],
              ['drawer', 'sh_title', null],
            ].map(([view, label, count]) => (
              <li key={view}>
                <button type="button" aria-pressed={billFilter === view} onClick={() => setBillFilter(view)} className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm font-bold ${billFilter === view ? 'border-[#173f35] bg-[#173f35] text-white' : 'border-border bg-white text-foreground hover:bg-muted'}`}>
                  <span className="min-w-0">{t(label)}</span>
                  {count !== null && <span className={`tabular rounded-full px-2 py-0.5 ${billFilter === view ? 'bg-white/15 text-white' : view === 'awaiting' && count > 0 ? 'bg-warning-soft text-warning' : 'bg-muted text-foreground'}`}>{count}</span>}
                </button>
              </li>
            ))}
          </ul>
          {billFilter !== 'drawer' && <>
          <h2 className="mb-2 px-1 text-sm font-bold text-muted-foreground">{billFilter === 'awaiting' ? t('c_initiated') : t('c_open_bills')}</h2>
          <ul className="flex gap-2 overflow-x-auto lg:flex-col">
            {visibleBills.map((b) => {
              const remaining = billDue(b) - confirmedPaid(b)
              const missingPayments = b.payments.filter((payment) => payment.status === 'void' && payment.reason !== 'Taken back by the guest').length
              return (
                <li key={b.id} className="shrink-0">
                  <div className="clay-sm w-full min-w-52 rounded-xl p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">{b.label}</span>
                      <span className="flex items-center gap-2">
                        {remaining === 0 && <CircleCheck size={16} className="text-success" aria-label={t('c_settled')} />}
                        {missingPayments > 0 && <AlertTriangle size={16} className="text-red-700" aria-label={t('c_void_waiter_notice')} />}
                      </span>
                    </div>
                    <p className="tabular mt-1 text-sm text-muted-foreground">
                      {remaining === 0 ? t('c_settled') : `${t('c_remaining')}: ${formatETB(fromCents(remaining), lang)}`}
                    </p>
                    <button type="button" onClick={() => setSelectedId(b.id)} aria-haspopup="dialog" className="mt-2 min-h-9 cursor-pointer text-sm font-semibold text-primary underline underline-offset-2 hover:text-primary/80">
                      {t('waiter_see_details')}
                    </button>
                  </div>
                </li>
              )
            })}
            {visibleBills.length === 0 && <li className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">{billFilter === 'awaiting' ? t('c_no_awaiting') : t('c_no_open_bills')}</li>}
          </ul>
          </>}
        </nav>
        <div className="min-w-0 space-y-5">
          {billFilter === 'drawer' && <ShiftPanel />}
          {billFilter === 'awaiting' && <>
            <PaymentConfirmations bills={mine} />
            <ReceiptQueue canCancel={getSession()?.roles.includes('manager')} />
          </>}
        </div>
        <AnimatePresence>
          {selected && <motion.div key={selected.id} className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-black/55 p-3 sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => event.target === event.currentTarget && setSelectedId(null)}>
            <motion.section role="dialog" aria-modal="true" aria-label={`${t('waiter_see_details')}: ${selected.label}`} className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl" initial={{ y: 16, scale: 0.99 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, scale: 0.99 }}>
              <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 sm:px-5">
                <div className="min-w-0"><h2 className="truncate font-bold">{selected.label}</h2><p className="text-xs text-muted-foreground">{selected.id}</p></div>
                <Button variant="secondary" size="sm" onClick={() => setSelectedId(null)}><X size={15} aria-hidden="true" />{t('dismiss')}</Button>
              </header>
              <div className="overflow-y-auto p-3 sm:p-4"><BillDetail key={selected.id} bill={selected} onPay={addPayment} onConfirm={confirmPayment} compact /></div>
            </motion.section>
          </motion.div>}
        </AnimatePresence>
      </div>}
    </>
  )
}
