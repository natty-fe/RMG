import { useCallback, useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Banknote, Smartphone, CircleCheck, Clock, Ban, Undo2, AlertTriangle, Receipt, X, ArrowRight, Printer, Download, QrCode, Copy, Check } from 'lucide-react'
import { Button } from '../../components/ui'
import { useLang, formatETB } from '../../lib/i18n'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../components/StaffChrome'
import { useStore, toCents, fromCents, billDue, confirmedPaid, pendingPaid, paymentKey } from '../../lib/store'
import { getSession, staffName } from '../../lib/session'
import { BillTaxLines } from './TaxReceipts'
import { ShiftPanel } from './Shift'
import { downloadPaymentReceipt, printPaymentReceipt } from '../../lib/paymentReceipt'
import { parsePaymentReference, supportsReceiptQr } from '../../lib/paymentReference'
import ReceiptQrScanner from '../../components/ReceiptQrScanner'

async function copyPaymentReference(value) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value)
  const field = document.createElement('textarea')
  field.value = value
  field.setAttribute('readonly', '')
  field.style.position = 'fixed'
  field.style.opacity = '0'
  document.body.appendChild(field)
  field.select()
  const copied = document.execCommand('copy')
  field.remove()
  if (!copied) throw new Error('Clipboard unavailable')
}

export function BillDetail({ bill, onPay, onConfirm, compact = false, denseMobile = true }) {
  const { t, pick, lang } = useLang()
  const { settings, tax, voidPayment, unvoidPayment, reversePayment, recheckPayment, discountBill, compItem } = useStore()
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
  const [recordReceiptUrl, setRecordReceiptUrl] = useState('')
  const [recordScannerOpen, setRecordScannerOpen] = useState(false)
  const [recordSaving, setRecordSaving] = useState(false)
  const [giving, setGiving] = useState(null) // { kind, value, reason } while a discount is entered
  const [comping, setComping] = useState(null) // { id, reason, undo } while a dish is comped
  const [undoing, setUndoing] = useState(null) // { key, reason } while a payment is being undone
  const [error, setError] = useState('')
  const [undoError, setUndoError] = useState('')
  const [recheckingKey, setRecheckingKey] = useState(null)
  const [recheckError, setRecheckError] = useState('')
  const [paymentHistoryOpen, setPaymentHistoryOpen] = useState(false)
  const [copiedReferenceKey, setCopiedReferenceKey] = useState(null)

  const due = billDue(bill)
  const paid = confirmedPaid(bill)
  const pending = pendingPaid(bill)
  const remaining = Math.max(0, due - paid)
  const overpaid = Math.max(0, paid - due)
  const settled = remaining === 0
  const availableToRecord = Math.max(0, due - paid - pending)
  const recordCents = toCents(Number(recordAmount) || 0)
  const recordTipCents = Math.max(0, recordCents - availableToRecord)
  const partialRecord = recordCents > 0 && recordCents < availableToRecord
  useEffect(() => {
    setRecordAmount(fromCents(Math.max(availableToRecord, 0)).toFixed(2))
    setRecordAmountMode('full')
  }, [bill.id, availableToRecord])
  const recordProviderOption = settings.providers.find((provider) => provider.id === recordProvider)
  const parsedRecordRef = parsePaymentReference(recordRef, recordProviderOption || recordProvider)
  const goodRecordRef = Boolean(parsedRecordRef)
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
  const receiptDetails = (payment) => ({
    billLabel: bill.label,
    billId: bill.id,
    amount: formatETB(fromCents(payment.amount), lang),
    method: payment.method === 'cash' ? t('set_cash_method') : t('set_digital_method'),
    reference: payment.ref,
    seller: tax.seller?.name,
    branch: tax.seller?.branch,
    tin: tax.seller?.tin,
    labels: { receipt: t('rc_receipt'), bill: t('rc_bill'), amount: t('c_paid'), method: t('c_payment_method'), reference: t('pay_ref'), confirmed: t('c_confirmed') },
  })

  const recordPayment = async (event) => {
    event.preventDefault()
    if (recordSaving || recordCents <= 0 || (recordTipCents > 0 && !tipConfirmed) || (recordMethod === 'digital' && !goodRecordRef)) return
    setError('')
    setRecordSaving(true)
    try {
      const answer = await onPay(bill.id, {
        payer: 'waiter', amount: recordCents, tipConfirmed, method: recordMethod, status: 'initiated',
        ref: recordMethod === 'digital' ? parsedRecordRef.ref : null,
        receiptUrl: recordMethod === 'digital' ? (parsedRecordRef.receiptUrl || recordReceiptUrl) : null,
        provider: recordMethod === 'digital' ? recordProvider : null,
        key: paymentKey(bill, 'waiter', recordMethod, recordCents, paid + pending),
      })
      if (answer?.error) setError(answer.error)
      else { setRecordRef(''); setRecordReceiptUrl('') }
    } catch (recordError) {
      setError(recordError.message || t('acc_failed'))
    } finally {
      setRecordSaving(false)
    }
  }

  const handleReceiptScan = useCallback((rawValue) => {
    const parsed = parsePaymentReference(rawValue, recordProviderOption || recordProvider, { qr: true })
    if (!parsed) {
      setError(t('pay_scan_invalid'))
      setRecordScannerOpen(false)
      return
    }
    setRecordRef(parsed.ref)
    setRecordReceiptUrl(parsed.receiptUrl || '')
    setError('')
    setRecordScannerOpen(false)
  }, [recordProvider, recordProviderOption, t])

  const checkPaymentAgain = async (key) => {
    setRecheckError('')
    setRecheckingKey(key)
    try {
      const answer = await recheckPayment(bill.id, key)
      if (answer?.error) setRecheckError(answer.error)
    } catch (cause) {
      setRecheckError(cause.message || t('pay_check_error'))
    } finally {
      setRecheckingKey(null)
    }
  }

  return (
    <div className={compact ? 'grid min-w-0 grid-cols-1 gap-4' : `grid min-w-0 grid-cols-1 ${denseMobile ? 'gap-3 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]' : 'gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]'}`}>
      {/* Bill summary */}
      <section className={`clay ${denseMobile ? 'p-3 sm:p-5' : 'p-5'}`}>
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
        {denseMobile && <details className="mt-3 sm:hidden">
          <summary className="min-h-10 cursor-pointer py-2 text-sm font-semibold text-primary">{t('waiter_see_details')} · {bill.items.length}</summary>
          <ul className="divide-y divide-border">
            {bill.items.map((i) => <li key={i.id} className="flex justify-between gap-2 py-2 text-sm"><span>{pick(i.name)}{i.orderSource && <span className="block text-xs text-muted-foreground">{i.orderSource === 'guest' ? t('by_guest') : `${t('by_staff')} ${staffName(i.orderedBy) ?? ''}`}</span>}</span><span className="tabular shrink-0 font-semibold">{formatETB(i.price, lang)}</span></li>)}
          </ul>
        </details>}
        <ul className={`${denseMobile ? 'hidden sm:block' : ''} mt-4 divide-y divide-border`}>
          {bill.items.map((i) => (
            <li key={i.id} className="py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0">
                  {pick(i.name)}
                  {i.orderSource && <span className="ml-2 text-xs text-muted-foreground">{i.orderSource === 'guest' ? t('by_guest') : `${t('by_staff')} ${staffName(i.orderedBy) ?? ''}`}</span>}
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
        <dl className={`clay-inset mt-3 space-y-1.5 rounded-2xl ${denseMobile ? 'p-3 sm:mt-4 sm:space-y-2 sm:p-4' : 'mt-4 space-y-2 p-4'}`}>
          <div className="flex justify-between">
            <dt>{t('c_due')}</dt>
            <dd className="tabular font-bold">{formatETB(fromCents(due), lang)}</dd>
          </div>
          <BillTaxLines bill={bill} />
          <div className="flex justify-between text-foreground">
            <dt>{t('c_paid')}</dt>
            <dd className="tabular font-bold">{formatETB(fromCents(paid), lang)}</dd>
          </div>
          {overpaid > 0 && <div className="flex justify-between font-semibold text-success">
            <dt>{t('c_overpaid')}</dt>
            <dd className="tabular">{formatETB(fromCents(overpaid), lang)}</dd>
          </div>}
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
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    {p.method === 'cash' ? <Banknote size={18} className="text-success" aria-hidden="true" /> : <Smartphone size={18} className="text-info" aria-hidden="true" />}
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold">{payerName(p.payer)}</span>
                      <span className="block text-xs text-muted-foreground">{p.method === 'cash' ? t('set_cash_method') : t('set_digital_method')}</span>
                      {p.tip > 0 && <span className="block text-xs font-semibold text-success">{t('tip_for_waiter')}: {formatETB(fromCents(p.tip), lang)}</span>}
                      {p.ref && <div className="mt-2 w-full rounded-xl border border-info/20 bg-info-soft p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-muted-foreground">{p.provider && `${settings.providers.find((x) => x.id === p.provider)?.name ?? p.provider} / `}{t('pay_ref')}</span>
                          <Button type="button" size="sm" variant="secondary" className="min-h-10" onClick={async () => { try { await copyPaymentReference(String(p.ref)); setCopiedReferenceKey(p.key); window.setTimeout(() => setCopiedReferenceKey((key) => key === p.key ? null : key), 2200) } catch { setCopiedReferenceKey(null) } }}>
                            {copiedReferenceKey === p.key ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}{copiedReferenceKey === p.key ? t('pay_reference_copied') : t('pay_copy_reference')}
                          </Button>
                        </div>
                        <code className="mt-1 block select-all break-all text-base font-bold leading-6 tracking-wide text-foreground sm:text-lg">{p.ref}</code>
                      </div>}
                      {p.queued && <span className="block text-xs font-semibold text-warning">{t('off_waiting')}</span>}
                    </div>
                  </div>
                  <span className="ml-auto flex w-full flex-wrap items-center justify-end gap-2">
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
                        {canTakePayment && <>
                          <Button size="sm" variant="secondary" onClick={() => printPaymentReceipt(receiptDetails(p))}>
                            <Printer size={14} aria-hidden="true" /> {t('qr_print')}
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => downloadPaymentReceipt(receiptDetails(p), `${bill.id}-${p.key}`)}>
                            <Download size={14} aria-hidden="true" /> {t('qr_download')}
                          </Button>
                        </>}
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
                        {p.method === 'digital' && <span className={`w-full rounded-lg border px-3 py-2 text-left text-xs font-semibold ${p.verificationStatus === 'verified' ? 'border-success/20 bg-success-soft text-success' : p.verificationStatus === 'failed' ? 'border-red-200 bg-red-50 text-red-800' : p.verificationStatus === 'manual' ? 'border-warning/30 bg-warning-soft text-warning' : 'border-border bg-muted text-muted-foreground'}`}>
                          {p.verificationStatus === 'verified' ? t('pay_check_matched') : p.verificationStatus === 'failed' ? t('pay_check_failed') : p.verificationStatus === 'checking' || p.verificationStatus === 'queued' ? t('pay_check_running') : t('pay_check_manual')}
                          {p.verificationMessage && <span className="block font-normal">{p.verificationMessage}</span>}
                          {p.receiptTransactionId && <span className="block font-normal">{t('pay_receipt_id')}: {p.receiptTransactionId}</span>}
                          <span className="block pt-1 font-normal">{t('pay_cashier_final_check')}</span>
                        </span>}
                        {/* A phone payment that never arrived is voided, so the money can be taken another way */}
                        {canTakePayment && <Button size="sm" variant="danger" onClick={() => voidPayment(bill.id, p.key)} title={t('c_void_hint')}>
                          <Ban size={14} aria-hidden="true" /> {t('c_void_btn')}
                        </Button>}
                        {canTakePayment && p.method === 'digital' && <Button size="sm" variant="secondary" className="border-info/30 bg-info-soft text-info hover:bg-info/10" disabled={recheckingKey === p.key} onClick={() => checkPaymentAgain(p.key)}>
                          {recheckingKey === p.key ? t('pay_check_running') : t('pay_check_again')}
                        </Button>}
                        {canTakePayment && <Button size="sm" variant="success" onClick={() => onConfirm(bill.id, p.key)} title={t('c_initiated')}>
                          <CircleCheck size={14} aria-hidden="true" /> {t('c_confirm')}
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
                  {canTakePayment && recheckError && <p role="alert" className="mt-2 w-full rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-primary">{recheckError}</p>}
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

      {canRecordPayment && !settled && !bill.closed && pending === 0 ? <section className={`clay ${denseMobile ? 'p-3 sm:p-5' : 'p-5'}`}>
        <h3 className="font-bold">{t('c_record_payment')}</h3>
        <p className={`mt-2 text-sm text-muted-foreground ${denseMobile ? 'hidden sm:block' : ''}`}>{t('dine_payment_wait')}</p>
        <p className="mt-2 text-sm font-semibold">{t('c_remaining')}: {formatETB(fromCents(availableToRecord), lang)}</p>
        <form className={`mt-2 ${denseMobile ? 'space-y-2 sm:mt-3 sm:space-y-3' : 'space-y-3'}`} onSubmit={recordPayment}>
          <fieldset className={`rounded-xl bg-muted ${denseMobile ? 'p-2 sm:p-3' : 'p-3'}`}>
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
              <select value={recordProvider} onChange={(event) => { setRecordProvider(event.target.value); setRecordReceiptUrl('') }} className="clay-sm mt-1 h-11 w-full rounded-xl px-3">
                {settings.providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
              </select>
            </label>
            {supportsReceiptQr(recordProviderOption || recordProvider) && <Button type="button" variant="secondary" className="w-full min-h-12" onClick={() => setRecordScannerOpen(true)}><QrCode size={16} />{t('pay_scan_action')}</Button>}
            <label className="block text-sm font-semibold">{t('pay_ref')}
              <input value={recordRef} onChange={(event) => { setRecordRef(event.target.value); setRecordReceiptUrl('') }} autoComplete="off" className="clay-inset mt-1 h-11 w-full rounded-xl border-0 px-3 outline-none focus:ring-4 focus:ring-primary/15" />
              <span className="mt-1 block text-xs font-normal text-muted-foreground">{t('pay_ref_d')}</span>
            </label>
          </>}
          {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-primary">{error}</p>}
          <Button type="submit" className="w-full" disabled={recordSaving || recordCents <= 0 || (recordTipCents > 0 && !tipConfirmed) || (recordMethod === 'digital' && !goodRecordRef)}>
            {recordSaving ? t('cart_placing') : t('c_record_payment')}
          </Button>
        </form>
      </section> : canRecordPayment && pending > 0 ? <section className="clay p-5">
        <h3 className="font-bold">{t('c_record_payment')}</h3>
        <p className="mt-2 text-sm text-warning">{t('waiter_payment_waiting')}</p>
      </section> : canRecordPayment && settled ? null : canTakePayment ? <section className="clay p-5">
        <h3 className="font-bold">{t('c_title')}</h3>
      </section> : <section className="clay p-5">
        <h3 className="font-bold">{t('c_title')}</h3>
        <p className="mt-3 text-sm text-muted-foreground">{t('t_bill_cashier')}</p>
      </section>}
      {recordScannerOpen && <ReceiptQrScanner t={t} onScan={handleReceiptScan} onClose={() => setRecordScannerOpen(false)} />}
    </div>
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

function TablePaymentPicker({ bills, onClose, onChoose, t, lang }) {
  return (
    <motion.div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-black/50 p-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <motion.section role="dialog" aria-modal="true" aria-labelledby="waiter-table-payment-title" initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 18, opacity: 0 }} className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3"><div><h2 id="waiter-table-payment-title" className="text-xl font-bold">{t('waiter_choose_table')}</h2><p className="mt-1 text-sm text-muted-foreground">{t('waiter_choose_table_desc')}</p></div><button type="button" onClick={onClose} aria-label={t('fp_close')} className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-muted"><X size={18} /></button></div>
        <ul className="mt-4 max-h-[60vh] space-y-2 overflow-y-auto">{bills.map(({ table, bill, remaining }) => <li key={bill.id}><button type="button" onClick={() => onChoose(bill.id)} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-border p-3 text-left hover:border-primary hover:bg-primary/5"><span><span className="block font-bold">{t('menu_table')} {table.name}{bill.partyLabel ? ` · ${bill.partyLabel}` : ''}</span><span className="block text-xs text-muted-foreground">{bill.id}</span></span><span className="flex items-center gap-2 font-bold tabular">{formatETB(fromCents(remaining), lang)}<ArrowRight size={17} /></span></button></li>)}</ul>
        {!bills.length && <p className="mt-4 rounded-lg bg-muted p-3 text-sm text-muted-foreground">{t('waiter_no_payable_tables')}</p>}
      </motion.section>
    </motion.div>
  )
}

export default function Cashier({ tableIds = null, embedded = false, onPayForTable }) {
  const { t, lang } = useLang()
  const { bills: allBills, tables, addPayment, confirmPayment } = useStore()
  const [params] = useSearchParams()
  const [choosingTable, setChoosingTable] = useState(false)
  const [embeddedBillTab, setEmbeddedBillTab] = useState('awaiting')
  const mine = allBills.filter((b) => !tableIds || tableIds.includes(b.tableId))
  const bills = mine.filter((b) => !b.closed)
  const [selectedId, setSelectedId] = useState(() => params.get('bill') ?? null)
  const requestedView = params.get('filter')
  const billFilter = requestedView === 'awaiting' || requestedView === 'drawer' ? requestedView : 'open'
  const awaitingBills = bills.filter((b) => b.payments.some((p) => p.status === 'initiated'))
  const openBills = bills.filter((b) => !b.payments.some((p) => p.status === 'initiated'))
  // Put a bill in one status group only; an invoice with both paid and pending portions
  // belongs in the cashier-verification group until its latest payment is resolved.
  const confirmedBills = mine.filter((b) => b.payments.some((p) => p.status === 'confirmed') && !b.payments.some((p) => p.status === 'initiated'))
  const selectedEmbedded = [...awaitingBills, ...confirmedBills].find((b) => b.id === selectedId) ?? null
  const payableBills = bills.filter((bill) =>
    (!tableIds || tableIds.includes(bill.tableId)) && billDue(bill) > confirmedPaid(bill),
  ).map((bill) => ({
    bill,
    table: tables.find((entry) => entry.id === bill.tableId),
    remaining: billDue(bill) - confirmedPaid(bill),
  })).filter((entry) => entry.table)
  const visibleBills = billFilter === 'awaiting' ? awaitingBills : billFilter === 'open' ? openBills : []
  const selected = visibleBills.find((b) => b.id === selectedId)
    ?? (billFilter === 'awaiting' ? mine.find((b) => b.id === selectedId && b.payments.some((p) => p.status === 'confirmed')) : null)
    ?? null
  const renderBillRow = (b) => {
    const paid = confirmedPaid(b)
    const due = billDue(b)
    const remaining = Math.max(0, due - paid)
    const overpaid = Math.max(0, paid - due)
    const missingPayments = b.payments.filter((payment) => payment.status === 'void' && payment.reason !== 'Taken back by the guest').length
    return (
      <li key={b.id} className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-border bg-card px-4 py-3">
        <span className="flex min-w-28 items-center gap-2 font-bold">
          {missingPayments > 0 && <AlertTriangle size={16} className="shrink-0 text-red-700" aria-label={t('c_void_waiter_notice')} />}
          {b.label}
        </span>
        <span className="flex flex-1 flex-wrap items-center justify-end gap-x-4 gap-y-1 text-sm">
          <span className={`tabular ${overpaid > 0 ? 'font-semibold text-success' : remaining === 0 ? 'text-success' : 'text-muted-foreground'}`}>{overpaid > 0 ? `${t('c_overpaid')}: ${formatETB(fromCents(overpaid), lang)}` : remaining === 0 ? t('c_settled') : `${t('c_remaining')}: ${formatETB(fromCents(remaining), lang)}`}</span>
          {billFilter === 'awaiting' && <span className="rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning">{t('c_initiated')}</span>}
        </span>
        <button type="button" onClick={() => setSelectedId(b.id)} aria-haspopup="dialog" className="min-h-9 shrink-0 cursor-pointer text-sm font-semibold text-primary underline underline-offset-2 hover:text-primary/80">
          {t('waiter_see_details')}
        </button>
      </li>
    )
  }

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
            <Button className="justify-self-end" onClick={() => setChoosingTable(true)} disabled={!payableBills.length}><Receipt size={17} />{t('waiter_pay_table_action')}</Button>
          </div>
          <div role="tablist" aria-label={t('c_title')} className="flex gap-1 rounded-xl border border-border bg-white p-1">
            {[
              ['awaiting', t('waiter_awaiting_bills')],
              ['confirmed', t('waiter_confirmed_bills')],
            ].map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={embeddedBillTab === id} onClick={() => setEmbeddedBillTab(id)} className={`min-h-11 flex-1 rounded-lg px-2 text-sm font-semibold transition-colors ${embeddedBillTab === id ? 'bg-primary text-white shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>{label}</button>)}
          </div>
          {embeddedBillTab === 'awaiting'
            ? <BillGroup title={t('waiter_awaiting_bills')} bills={awaitingBills} selectedId={selectedEmbedded?.id} onSelect={setSelectedId} t={t} lang={lang} empty={t('c_no_awaiting')} waiting />
            : <BillGroup title={t('waiter_confirmed_bills')} bills={confirmedBills} selectedId={selectedEmbedded?.id} onSelect={setSelectedId} t={t} lang={lang} empty={t('waiter_no_confirmed_bills')} />}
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
            {choosingTable && <TablePaymentPicker bills={payableBills} onClose={() => setChoosingTable(false)} onChoose={(billId) => { setChoosingTable(false); onPayForTable?.(billId) }} t={t} lang={lang} />}
          </AnimatePresence>
        </section>
      ) : <div className="mt-6 min-w-0">
        {billFilter === 'drawer' ? <ShiftPanel /> : (
          visibleBills.length === 0 ? <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">{billFilter === 'awaiting' ? t('c_no_awaiting') : t('c_no_open_bills')}</p> : (
            <div className="grid min-w-0 grid-cols-1 items-stretch gap-3 md:grid-cols-[minmax(0,1fr)_2px_minmax(0,1fr)] md:gap-5">
              <ul className="space-y-3">{visibleBills.filter((_, index) => index % 2 === 0).map(renderBillRow)}</ul>
              <div aria-hidden="true" className="hidden bg-border md:block" />
              <ul className="space-y-3">{visibleBills.filter((_, index) => index % 2 === 1).map(renderBillRow)}</ul>
            </div>
          )
        )}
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
