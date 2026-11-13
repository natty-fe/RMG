import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Lock, Unlock, AlertTriangle, Printer, X, History, CircleCheck } from 'lucide-react'
import { Button } from '../../components/ui'
import { formatDateTime } from '../../lib/dates'
import { useLang, formatETB } from '../../lib/i18n'
import { backendOn, getShift, openShift, closeShift, shiftHistory } from '../../lib/odoo'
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

// Cashier and manager: open the till with its float, follow the day, count the cash and close
export function ShiftPanel() {
  const { t, lang } = useLang()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [counted, setCounted] = useState('')
  const [differenceReason, setDifferenceReason] = useState('')
  const [float, setFloat] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState(null)
  const [history, setHistory] = useState(null)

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
  const blocked = shift && (shift.openBills.length > 0 || shift.waitingPayments > 0)
  const countedValue = counted === '' ? null : Number(counted)
  const cashDifference = countedValue === null || !shift ? 0 : Math.round((countedValue - shift.expectedCash) * 100) / 100
  const needsDifferenceReason = cashDifference !== 0
  const validDifferenceReason = differenceReason.trim().length >= 8

  return (
    <section className="clay p-4 sm:p-5" aria-label={t('sh_title')}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex flex-1 items-center gap-2 font-bold">
          {shift ? <Unlock size={17} aria-hidden="true" /> : <Lock size={17} aria-hidden="true" />}
          {t('sh_title')}
        </h2>
        <Button size="sm" variant="ghost" onClick={() => act(async () => setHistory((await shiftHistory()).shifts))}>
          <History size={15} aria-hidden="true" /> {t('sh_history')}
        </Button>
      </div>

      {!data && !error && <p className="mt-2 text-sm text-muted-foreground">{t('tax_loading')}</p>}

      {data && !shift && (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">{t('sh_none_open')}</p>
          <label className="block text-sm font-semibold">
            {t('sh_float_in')}
            <input type="number" inputMode="decimal" min={0} step="0.01" value={float} onChange={(e) => setFloat(e.target.value)} placeholder="0" className={`${field} tabular mt-1`} />
          </label>
          <Button disabled={busy} onClick={() => act(async () => (setData(await openShift(Number(float) || 0)), setFloat('')))}>
            <Unlock size={16} aria-hidden="true" /> {t('sh_open')}
          </Button>
          {data.last && (
            <button onClick={() => setReport(data.last)} className="block cursor-pointer text-sm font-semibold text-primary underline-offset-4 hover:underline">
              {t('sh_last')} · {data.last.id} · {when(data.last.closedAt, lang)}
            </button>
          )}
        </div>
      )}

      {shift && (
        <div className="mt-3 space-y-4">
          <p className="text-sm text-muted-foreground">
            {shift.id} · {t('sh_since')} {when(shift.openedAt, lang)}
          </p>
          <Figures s={shift} />

          {blocked && (
            <div role="status" className="space-y-1 rounded-lg bg-warning-soft p-3 text-sm font-semibold text-warning">
              <p className="flex items-center gap-2">
                <AlertTriangle size={16} aria-hidden="true" /> {t('sh_blocked')}
              </p>
              {shift.openBills.length > 0 && (
                <div>
                  <p>
                    {t('sh_open_bills')}: {shift.openBills.join(', ')}
                  </p>
                  <Link to="/staff/cashier?filter=open" className="mt-1 inline-block font-semibold underline underline-offset-2">
                    {t('c_open_bills')}
                  </Link>
                </div>
              )}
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

      {history && (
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

      <AnimatePresence>{report && <ZReport key={report.id} shift={report} onClose={() => setReport(null)} />}</AnimatePresence>
    </section>
  )
}
