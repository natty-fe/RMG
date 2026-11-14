import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Lock, Unlock, AlertTriangle, Printer, X, History, CircleCheck, Banknote } from 'lucide-react'
import { Button } from '../../components/ui'
import { formatDateTime } from '../../lib/dates'
import { useLang, formatETB } from '../../lib/i18n'
import { backendOn, getShift, openShift, closeShift, shiftHistory, recordShiftCashMovement } from '../../lib/odoo'
import { useDialog } from '../../lib/useDialog'

const field = 'clay-inset h-12 w-full rounded-xl border-0 px-3 text-lg font-semibold outline-none focus:ring-4 focus:ring-primary/15'
const when = (ms, lang) => (ms ? formatDateTime(ms, lang) : '—')

// Difference between counted and expected cash: green when it matches, red when short
function Difference({ value }) {
  const { t, lang } = useLang()
  const v = Math.round((value ?? 0) * 100) / 100
  const tone = v === 0 ? 'text-success' : v < 0 ? 'text-primary' : 'text-warning'
  return (
    <span className={`tabular font-bold ${tone}`}>
      {v === 0 ? t('sh_matches') : `${v > 0 ? '+' : ''}${formatETB(v, lang)} ${v < 0 ? t('sh_short') : t('sh_over')}`}
    </span>
  )
}

function Row({ label, children, strong }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? 'text-base font-bold' : ''}`}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular text-right">{children}</dd>
    </div>
  )
}

// The day's figures; used for the open shift and as the printed "Z report" after closing
function Figures({ s }) {
  const { t, lang } = useLang()
  return (
    <dl className="space-y-1 text-sm">
      <Row label={t('sh_bills')}>{s.bills}</Row>
      <Row label={t('sh_sales')}>{formatETB(s.sales, lang)}</Row>
      {s.tax > 0 && <Row label={t('vat_line')}>{formatETB(s.tax, lang)}</Row>}
      <Row label={t('sh_digital')}>{formatETB(s.digitalTaken, lang)}</Row>
      <Row label={t('sh_cash')}>{formatETB(s.cashTaken, lang)}</Row>
      {Number(s.cashIn) > 0 && <Row label={t('sh_cash_in')}>{formatETB(s.cashIn, lang)}</Row>}
      {Number(s.cashOut) > 0 && <Row label={t('sh_cash_out')}>{formatETB(s.cashOut, lang)}</Row>}
      <Row label={t('sh_float')}>{formatETB(s.openingCash, lang)}</Row>
      <Row label={t('sh_expected')} strong>
        {formatETB(s.expectedCash, lang)}
      </Row>
      {s.state === 'closed' && (
        <>
          <Row label={t('sh_counted')} strong>
            {formatETB(s.countedCash, lang)}
          </Row>
          <Row label={t('sh_difference')}>
            <Difference value={s.difference} />
          </Row>
      {s.difference !== 0 && s.differenceReason && (
        <Row label={t('sh_difference_reason')}>{s.differenceReason}</Row>
      )}
        </>
      )}
    </dl>
  )
}

function ZReport({ shift, onClose }) {
  const { t, lang } = useLang()
  const ref = useDialog(onClose)
  return (
    <motion.div className="fixed inset-0 z-[70] overflow-y-auto bg-black/40 p-3 sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`${t('sh_report')} ${shift.id}`}
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        onClick={(e) => e.stopPropagation()}
        className="mx-auto mt-[4vh] max-w-sm rounded-2xl bg-card p-4"
      >
        <div className="mb-2 flex items-center justify-end gap-2 print:hidden">
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            <Printer size={15} aria-hidden="true" /> {t('qr_print')}
          </Button>
          <button onClick={onClose} aria-label={t('fp_close')} className="grid h-11 w-11 cursor-pointer place-items-center rounded-full hover:bg-muted">
            <X size={18} />
          </button>
        </div>
        <div className="print-area space-y-3 rounded-xl border border-dashed border-border bg-[#fff] p-4 text-[#111] [--color-muted-foreground:#444]">
          <div className="text-center">
            <p className="font-bold uppercase">{t('sh_report')}</p>
            <p className="font-mono text-sm">{shift.id}</p>
            <p className="text-xs">
              {when(shift.openedAt, lang)} → {when(shift.closedAt, lang)}
            </p>
          </div>
          <Figures s={shift} />
          {shift.openBalances?.length > 0 && <div className="rounded-lg bg-info-soft p-3 text-sm">
            <p className="font-semibold">{t('sh_carry_forward')}</p>
            {shift.openBalances.map((bill) => <p key={bill.bill} className="flex justify-between gap-3"><span>{bill.bill} · {bill.table}</span><span className="tabular">{formatETB(bill.due, lang)}</span></p>)}
          </div>}
          {shift.cashMovements?.length > 0 && <ul className="divide-y divide-border rounded-lg border border-border px-3 text-sm">
            {shift.cashMovements.map((movement, index) => <li key={`${movement.at}-${index}`} className="flex flex-wrap justify-between gap-2 py-2">
              <span>{t(movement.kind === 'in' ? 'sh_cash_in' : 'sh_cash_out')} · {movement.note}{movement.reference ? ` · ${movement.reference}` : ''}</span>
              <span className="tabular font-semibold">{formatETB(movement.amount, lang)}</span>
            </li>)}
          </ul>}
          {shift.accountingEntry && (
            <p className="border-t border-dashed border-[#111] pt-2 text-xs">
              {t('sh_entry')}: <span className="font-mono">{shift.accountingEntry}</span>
            </p>
          )}
          {shift.unregisteredReceipts > 0 && (
            <p className="text-xs">
              {shift.unregisteredReceipts} {t('sh_unregistered')}
            </p>
          )}
        </div>
      </motion.div>
    </motion.div>
  )
}

function OpenShiftConfirmation({ amount, updatingFloat, busy, onConfirm, onClose }) {
  const { t, lang } = useLang()
  const ref = useDialog(onClose)
  const action = updatingFloat ? t('sh_set_float') : t('sh_open')
  return (
    <motion.div className="fixed inset-0 z-[70] overflow-y-auto bg-black/40 p-3 sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shift-opening-confirm-title"
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        onClick={(event) => event.stopPropagation()}
        className="mx-auto mt-[12vh] max-w-sm rounded-2xl border border-border bg-card p-5 shadow-xl"
      >
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-success-soft text-success"><Banknote size={21} aria-hidden="true" /></span>
          <div>
            <h2 id="shift-opening-confirm-title" className="text-lg font-bold">{action}?</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('sh_set_float_desc')}</p>
          </div>
        </div>
        <div className="mt-4 rounded-xl bg-muted/70 p-3">
          <p className="text-xs font-semibold text-muted-foreground">{t('sh_float_in')}</p>
          <p className="tabular mt-1 text-xl font-bold">{formatETB(amount, lang)}</p>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={onClose}>{t('qr_cancel')}</Button>
          <Button disabled={busy} onClick={onConfirm}><CircleCheck size={16} aria-hidden="true" />{action}</Button>
        </div>
      </motion.div>
    </motion.div>
  )
}

// Cashier and manager: open the till with its float, follow the day, count the cash and close
export function ShiftPanel() {
  const { t, lang } = useLang()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [counted, setCounted] = useState('')
  const [differenceReason, setDifferenceReason] = useState('')
  const [float, setFloat] = useState('')
  const [confirmingOpen, setConfirmingOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState(null)
  const [history, setHistory] = useState(null)
  const [historyDay, setHistoryDay] = useState('')
  const [historyLoading, setHistoryLoading] = useState(false)
  const [movementKind, setMovementKind] = useState('out')
  const [movementAmount, setMovementAmount] = useState('')
  const [movementNote, setMovementNote] = useState('')
  const [movementReference, setMovementReference] = useState('')

  const load = () => getShift().then((d) => (setData(d), setError('')), (e) => setError(e.message))
  useEffect(() => {
    if (!backendOn) return
    load()
    const id = setInterval(load, 15000)
    return () => clearInterval(id)
  }, [])
  if (!backendOn) return null

  const act = async (fn) => {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const shift = data?.current
  const blocked = shift && shift.waitingPayments > 0
  const openingAmount = Number(float)
  const validOpeningAmount = float.trim() !== '' && Number.isFinite(openingAmount) && openingAmount >= 0
  const countedValue = counted === '' ? null : Number(counted)
  const cashDifference = countedValue === null || !shift ? 0 : Math.round((countedValue - shift.expectedCash) * 100) / 100
  const needsDifferenceReason = cashDifference !== 0
  const validDifferenceReason = differenceReason.trim().length >= 8
  const showHistoryDay = async (day) => {
    setHistoryDay(day)
    setHistoryLoading(true)
    setError('')
    try {
      setHistory((await shiftHistory(50, day)).shifts)
    } catch (e) {
      setError(e.message)
      setHistory([])
    } finally {
      setHistoryLoading(false)
    }
  }
  const clearHistoryDay = () => {
    setHistoryDay('')
    setHistory(null)
  }

  return (
    <section className="clay p-4 sm:p-5" aria-label={t('sh_title')}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex flex-1 items-center gap-2 font-bold">
          {shift ? <Unlock size={17} aria-hidden="true" /> : <Lock size={17} aria-hidden="true" />}
          {t('sh_title')}
        </h2>
        <Button size="sm" variant="ghost" onClick={() => { clearHistoryDay(); act(async () => setHistory((await shiftHistory()).shifts)) }}>
          <History size={15} aria-hidden="true" /> {t('sh_history')}
        </Button>
      </div>

      {history !== null && (
        <div className="mt-3 space-y-3 border-b border-border pb-3">
          <label className="block text-sm font-semibold">
            {t('sh_choose_day')}
            <input type="date" value={historyDay} onChange={(event) => showHistoryDay(event.target.value)} className="clay-inset mt-1 h-11 w-full rounded-xl border-0 px-3 font-normal outline-none focus:ring-4 focus:ring-primary/15" />
          </label>
          {historyDay && <Button size="sm" variant="ghost" onClick={clearHistoryDay}>{t('sh_show_recent')}</Button>}
          {historyLoading && <p className="text-sm text-muted-foreground">{t('tax_loading')}</p>}
          {!historyLoading && historyDay && history.length === 0 && <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">{t('sh_no_data_day')}</p>}
          {!historyLoading && historyDay && history.map((h) => h.state === 'open' ? (
            <div key={h.id} className="space-y-2 rounded-lg bg-muted/50 p-3">
              <p className="font-semibold">{t('sh_current_day')} · <span className="font-mono">{h.id}</span></p>
              <Figures s={h} />
            </div>
          ) : (
            <button key={h.id} onClick={() => setReport(h)} className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg px-1 text-left text-sm hover:bg-muted">
              <CircleCheck size={15} className="shrink-0 text-success" aria-hidden="true" />
              <span className="min-w-0 flex-1"><span className="block font-mono font-semibold">{h.id}</span><span className="block text-xs text-muted-foreground">{when(h.closedAt, lang)}</span></span>
              <span className="tabular font-semibold">{formatETB(h.sales, lang)}</span><Difference value={h.difference} />
            </button>
          ))}
        </div>
      )}

      {!data && !error && <p className="mt-2 text-sm text-muted-foreground">{t('tax_loading')}</p>}

      {historyDay ? null : data && (!shift || !shift.openingSet) && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">{shift ? t('sh_set_float_desc') : t('sh_none_open')}</p>
          <label className="block text-sm font-semibold">
            {t('sh_float_in')}
            <input type="number" inputMode="decimal" min={0} step="0.01" value={float} onChange={(e) => setFloat(e.target.value)} placeholder="0" className={`${field} tabular mt-1`} />
          </label>
          <Button disabled={busy || !validOpeningAmount} onClick={() => setConfirmingOpen(true)}>
            <Unlock size={16} aria-hidden="true" /> {shift ? t('sh_set_float') : t('sh_open')}
          </Button>
          {data.last && (
            <button onClick={() => setReport(data.last)} className="block cursor-pointer text-sm font-semibold text-primary underline-offset-4 hover:underline">
              {t('sh_last')} · {data.last.id} · {when(data.last.closedAt, lang)}
            </button>
          )}
        </div>
      )}

      {!historyDay && shift?.openingSet && (
        <div className="mt-3 space-y-4">
          <p className="text-sm text-muted-foreground">
            {shift.id} · {t('sh_since')} {when(shift.openedAt, lang)}
          </p>
          <Figures s={shift} />

          {shift.openBalances?.length > 0 && (
            <div role="status" className="space-y-1 rounded-lg bg-info-soft p-3 text-sm">
              <p className="font-semibold">{t('sh_carry_forward')}</p>
              {shift.openBalances.map((bill) => <p key={bill.bill} className="flex justify-between gap-3"><span>{bill.bill} · {bill.table}</span><span className="tabular font-semibold">{formatETB(bill.due, lang)}</span></p>)}
              <p className="flex justify-between border-t border-info/20 pt-1 font-bold"><span>{t('sh_open_balance_total')}</span><span className="tabular">{formatETB(shift.openBalanceTotal, lang)}</span></p>
            </div>
          )}

          {blocked && (
            <div role="status" className="space-y-1 rounded-lg bg-warning-soft p-3 text-sm font-semibold text-warning">
              <p className="flex items-center gap-2">
                <AlertTriangle size={16} aria-hidden="true" /> {t('sh_blocked')}
              </p>
              {shift.waitingPayments > 0 && (
                <div>
                  <p>
                    {shift.waitingPayments} {t('sh_waiting')}
                  </p>
                  <Link to="/staff/cashier?filter=awaiting" className="mt-1 inline-block font-semibold underline underline-offset-2">
                    {t('c_initiated')}
                  </Link>
                </div>
              )}
            </div>
          )}

          <form className="space-y-2 rounded-xl border border-border p-3" onSubmit={(event) => {
            event.preventDefault()
            if (busy || !(Number(movementAmount) > 0) || movementNote.trim().length < 3) return
            act(async () => {
              await recordShiftCashMovement(movementKind, Number(movementAmount), movementNote.trim(), movementReference.trim())
              setMovementAmount(''); setMovementNote(''); setMovementReference(''); await load()
            })
          }}>
            <h3 className="flex items-center gap-2 text-sm font-bold"><Banknote size={16} aria-hidden="true" />{t('sh_cash_movement')}</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-xs font-semibold">{t('sh_movement_type')}
                <select value={movementKind} onChange={(event) => setMovementKind(event.target.value)} className="clay-sm mt-1 h-11 w-full rounded-lg px-2 text-sm">
                  <option value="out">{t('sh_cash_out')}</option><option value="in">{t('sh_cash_in')}</option>
                </select>
              </label>
              <label className="text-xs font-semibold">{t('sh_movement_amount')}
                <input type="number" inputMode="decimal" min="0.01" step="0.01" value={movementAmount} onChange={(event) => setMovementAmount(event.target.value)} className="clay-inset mt-1 h-11 w-full rounded-xl border-0 px-3 text-sm outline-none focus:ring-4 focus:ring-primary/15" />
              </label>
            </div>
            <label className="block text-xs font-semibold">{t('sh_movement_note')}
              <input value={movementNote} onChange={(event) => setMovementNote(event.target.value)} maxLength={200} className="clay-inset mt-1 h-11 w-full rounded-xl border-0 px-3 text-sm outline-none focus:ring-4 focus:ring-primary/15" />
            </label>
            <label className="block text-xs font-semibold">{t('sh_movement_reference')}
              <input value={movementReference} onChange={(event) => setMovementReference(event.target.value)} maxLength={80} className="clay-inset mt-1 h-11 w-full rounded-xl border-0 px-3 text-sm outline-none focus:ring-4 focus:ring-primary/15" />
            </label>
            <Button size="sm" type="submit" disabled={busy || !(Number(movementAmount) > 0) || movementNote.trim().length < 3}>{t('sh_movement_record')}</Button>
          </form>

          <div className="space-y-2 border-t border-border pt-3">
            <label className="block text-sm font-semibold">
              {t('sh_count')}
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={counted}
                onChange={(e) => (setCounted(e.target.value), setConfirming(false))}
                placeholder={String(shift.expectedCash)}
                className={`${field} tabular mt-1`}
              />
            </label>
            {countedValue !== null && (
              <p className="text-sm">
                {t('sh_difference')}: <Difference value={cashDifference} />
              </p>
            )}
            {countedValue !== null && needsDifferenceReason && (
              <label className="block text-sm font-semibold">
                {t('sh_difference_reason')}
                <textarea
                  value={differenceReason}
                  onChange={(event) => setDifferenceReason(event.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder={t('sh_difference_reason_hint')}
                  className="clay-inset mt-1 w-full rounded-xl border-0 p-3 text-sm font-normal outline-none focus:ring-4 focus:ring-primary/15"
                />
                {!validDifferenceReason && <span className="mt-1 block text-xs font-normal text-muted-foreground">{t('sh_difference_reason_required')}</span>}
              </label>
            )}
            {confirming ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">{t('sh_confirm')}</span>
                <Button size="sm" variant="secondary" onClick={() => setConfirming(false)}>
                  {t('qr_cancel')}
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      const { closed } = await closeShift(countedValue, differenceReason.trim())
                      setReport(closed)
                      setCounted('')
                      setDifferenceReason('')
                      setConfirming(false)
                      await load()
                    })
                  }
                >
                  <Lock size={15} aria-hidden="true" /> {t('sh_close')}
                </Button>
              </div>
            ) : (
              <Button disabled={busy || blocked || countedValue === null || countedValue < 0 || (needsDifferenceReason && !validDifferenceReason)} onClick={() => setConfirming(true)}>
                <Lock size={16} aria-hidden="true" /> {t('sh_close')}
              </Button>
            )}
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-primary">
          {error}
        </p>
      )}

      {history !== null && !historyDay && (
        <ul className="mt-4 divide-y divide-border border-t border-border">
          {history.length === 0 && <li className="py-3 text-sm text-muted-foreground">{t('sh_no_history')}</li>}
          {history.map((h) => (
            <li key={h.id}>
              <button onClick={() => setReport(h)} className="flex min-h-12 w-full cursor-pointer items-center gap-3 px-1 text-left text-sm hover:bg-muted">
                <CircleCheck size={15} className="shrink-0 text-success" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block font-mono font-semibold">{h.id}</span>
                  <span className="block text-xs text-muted-foreground">{when(h.closedAt, lang)}</span>
                </span>
                <span className="tabular font-semibold">{formatETB(h.sales, lang)}</span>
                <Difference value={h.difference} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <AnimatePresence>
        {confirmingOpen && <OpenShiftConfirmation
          amount={openingAmount}
          updatingFloat={Boolean(shift)}
          busy={busy}
          onClose={() => setConfirmingOpen(false)}
          onConfirm={() => {
            setConfirmingOpen(false)
            act(async () => {
              setData(await openShift(openingAmount))
              setFloat('')
            })
          }}
        />}
        {report && <ZReport key={report.id} shift={report} onClose={() => setReport(null)} />}
      </AnimatePresence>
    </section>
  )
}
