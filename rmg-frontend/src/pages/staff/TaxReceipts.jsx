import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import QRCode from 'qrcode'
import { Receipt, RefreshCw, Printer, X, AlertTriangle, CircleCheck, Clock, FlaskConical, FileX, Ban } from 'lucide-react'
import { Button, Skeleton } from '../../components/ui'
import { useLang, formatETB } from '../../lib/i18n'
import { useStore, billTax } from '../../lib/store'
import { formatDateTime } from '../../lib/dates'
import { printNode } from '../../lib/print'
import { backendOn, getTax, saveTax, fiscalList, fiscalRetry, fiscalCancel } from '../../lib/odoo'
import { useDialog } from '../../lib/useDialog'

// How each receipt state looks, and what it means for tax
const states = {
  registered: { icon: CircleCheck, chip: 'bg-success-soft text-success' },
  test: { icon: FlaskConical, chip: 'bg-info-soft text-info' },
  pending: { icon: Clock, chip: 'bg-warning-soft text-warning' },
  failed: { icon: AlertTriangle, chip: 'bg-danger-soft text-primary' },
  local: { icon: FileX, chip: 'bg-muted text-muted-foreground' },
  cancelled: { icon: Ban, chip: 'bg-muted text-muted-foreground line-through' },
}
const reasons = ['order_cancelled', 'data_entry_error', 'calculation_error', 'duplicate']
const field = 'clay-inset h-11 w-full rounded-xl border-0 px-3 font-semibold outline-none focus:ring-4 focus:ring-primary/15 disabled:opacity-60'

function StateChip({ state }) {
  const { t } = useLang()
  const { icon: Icon, chip } = states[state] ?? states.local
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${chip}`}>
      <Icon size={12} aria-hidden="true" /> {t(`rc_state_${state}`)}
    </span>
  )
}

// A bill's VAT breakdown: food (and service charge) before VAT, the VAT, and the total
export function BillTaxLines({ bill }) {
  const { t, lang } = useLang()
  const { tax } = useStore()
  const b = billTax(bill, tax)
  if (!tax.vatRegistered && !b.service) return null
  return (
    <div className="space-y-0.5 text-xs text-muted-foreground">
      <div className="flex justify-between gap-2">
        <dt>{t('vat_net')}</dt>
        <dd className="tabular">{formatETB(b.net, lang)}</dd>
      </div>
      {b.service > 0 && (
        <div className="flex justify-between gap-2">
          <dt>
            {t('vat_service')} {tax.serviceCharge}%
          </dt>
          <dd className="tabular">{formatETB(b.service, lang)}</dd>
        </div>
      )}
      {tax.vatRegistered && (
        <div className="flex justify-between gap-2">
          <dt>
            {t('vat_line')} {tax.vatRate}%{tax.pricesIncludeVat ? ` · ${t('vat_included')}` : ''}
          </dt>
          <dd className="tabular">{formatETB(b.vat, lang)}</dd>
        </div>
      )}
    </div>
  )
}

function QrImage({ value, label }) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    let live = true
    QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then((s) => live && setSvg(s))
    return () => {
      live = false
    }
  }, [value])
  // The SVG comes from the QR library, not from user input
  return <div role="img" aria-label={label} className="mx-auto h-36 w-36 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
}

// The printable receipt, as registered (or waiting to be)
export function FiscalReceiptModal({ doc, canCancel = false, onClose, onCancelled = () => {} }) {
  const { t, lang } = useLang()
  const ref = useDialog(onClose)
  const paper = useRef(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const d = doc.data
  const note = doc.kind === 'credit_note'

  const cancel = async () => {
    setBusy(true)
    setError('')
    try {
      onCancelled(await fiscalCancel(doc.number, reason))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <motion.div className="fixed inset-0 z-[70] overflow-y-auto bg-black/40 p-3 sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`${t(note ? 'rc_credit_note' : 'rc_receipt')} ${doc.number}`}
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        onClick={(e) => e.stopPropagation()}
        className="mx-auto mt-[4vh] max-w-sm rounded-2xl bg-card p-4"
      >
        <div className="mb-2 flex items-center justify-end gap-2 print:hidden">
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            <Printer size={15} aria-hidden="true" /> {t('qr_print')}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => printNode(paper.current)}>
            <Printer size={15} aria-hidden="true" /> {t('print_80')}
          </Button>
          <button onClick={onClose} aria-label={t('fp_close')} className="grid h-11 w-11 cursor-pointer place-items-center rounded-full hover:bg-muted">
            <X size={18} />
          </button>
        </div>

        {/* Paper receipt: plain black on white, also when printed */}
        <div ref={paper} className="print-area rounded-xl border border-dashed border-border bg-[#fff] p-4 font-mono text-[12px] leading-snug text-[#111]">
          {doc.state !== 'registered' && (
            <p className="mb-2 rounded border border-[#111] p-1.5 text-center text-[11px] font-bold uppercase">{t(`rc_banner_${doc.state === 'test' ? 'test' : 'provisional'}`)}</p>
          )}
          <p className="text-center text-sm font-bold">{d.seller.name}</p>
          <p className="text-center">{d.seller.branch}</p>
          <p className="text-center">
            {t('rc_tin')}: {d.seller.tin || '—'} · {d.seller.city}
          </p>
          {d.seller.vatRegistrationNumber && <p className="text-center">{t('tax_vat_registration')}: {d.seller.vatRegistrationNumber}</p>}
          {d.seller.businessLicenseNumber && <p className="text-center">{t('tax_business_license')}: {d.seller.businessLicenseNumber}</p>}
          <p className="mt-2 text-center font-bold uppercase">{t(note ? 'rc_credit_note' : d.documentType === 'TAX_INVOICE' ? 'tax_invoice' : 'rc_receipt')}</p>
          {d.buyer?.type === 'tax_invoice' && <div className="mt-1 text-center"><p>{d.buyer.name}</p><p>{d.buyer.address}</p><p>{t('tax_buyer_tin')}: {d.buyer.tin}</p>{d.buyer.vatRegistrationNumber && <p>{t('tax_buyer_vat')}: {d.buyer.vatRegistrationNumber}</p>}</div>}
          <div className="mt-1 flex justify-between">
            <span>{doc.number}</span>
            <span>{d.date.replace('T', ' ')}</span>
          </div>
          {d.bill && (
            <p>
              {t('rc_bill')}: {d.bill}
            </p>
          )}
          {note && d.reference && (
            <p>
              {t('rc_cancels')}: {d.reference.number} {d.reference.irn ? `(${d.reference.irn})` : ''}
            </p>
          )}
          <div className="my-2 border-t border-dashed border-[#111]" />
          {d.items.map((i, n) => (
            <div key={n} className="mb-1">
              <p>{lang === 'am' && i.descriptionAm ? i.descriptionAm : i.description}</p>
              <p className="flex justify-between pl-2">
                <span>
                  {i.quantity} × {i.unitPrice.toFixed(2)} {i.taxRate ? `· ${t('vat_line')} ${i.taxRate}%` : ''}
                </span>
                <span>{i.totalAmount.toFixed(2)}</span>
              </p>
            </div>
          ))}
          <div className="my-2 border-t border-dashed border-[#111]" />
          <p className="flex justify-between">
            <span>{t('rc_pre_tax')}</span>
            <span>{d.totals.preTax.toFixed(2)}</span>
          </p>
          <p className="flex justify-between">
            <span>{t('vat_line')}</span>
            <span>{d.totals.tax.toFixed(2)}</span>
          </p>
          <p className="flex justify-between text-sm font-bold">
            <span>{t('t_total')} (ETB)</span>
            <span>{(note ? -d.totals.total : d.totals.total).toFixed(2)}</span>
          </p>
          <p className="mt-1">
            {t('rc_paid_by')}: {d.paymentMode}
          </p>
          <div className="my-2 border-t border-dashed border-[#111]" />
          {doc.irn ? (
            <>
              <p className="break-all text-center">
                {t('rc_irn')}: {doc.irn}
              </p>
              {doc.qr && <QrImage value={doc.qr} label={`${t('rc_irn')} ${doc.irn}`} />}
            </>
          ) : (
            <p className="text-center">{t('rc_no_irn')}</p>
          )}
        </div>

        <p className="mt-3 flex items-center gap-2 text-sm print:hidden">
          <StateChip state={doc.state} />
          {doc.overdue && <span className="font-semibold text-primary">{t('rc_overdue')}</span>}
          {doc.cancelledBy && (
            <span className="text-muted-foreground">
              {t('rc_cancelled_by')} {doc.cancelledBy}
            </span>
          )}
        </p>
        {doc.error && <p className="mt-1 text-xs text-primary print:hidden">{doc.error}</p>}

        {canCancel && doc.kind === 'receipt' && doc.state !== 'cancelled' && (
          <div className="mt-3 space-y-2 border-t border-border pt-3 print:hidden">
            <label className="block text-sm font-semibold">
              {t('rc_cancel_reason')}
              <select value={reason} onChange={(e) => setReason(e.target.value)} className={`${field} mt-1 cursor-pointer`}>
                <option value="">—</option>
                {reasons.map((r) => (
                  <option key={r} value={r}>
                    {t(`rc_reason_${r}`)}
                  </option>
                ))}
              </select>
            </label>
            <Button variant="secondary" className="w-full" disabled={!reason || busy} onClick={cancel}>
              <Ban size={15} aria-hidden="true" /> {t('rc_cancel')}
            </Button>
            {error && (
              <p role="alert" className="text-sm font-semibold text-primary">
                {error}
              </p>
            )}
          </div>
        )}
      </motion.div>
    </motion.div>
  )
}

// Manager: the branch's TIN, VAT registration, prices with or without VAT, service charge,
// and how receipts are registered
export function TaxSettingsCard() {
  const { t } = useLang()
  const [form, setForm] = useState(null)
  const [state, setState] = useState({ busy: false, error: '', saved: false })
  const set = (k, v) => (setForm((f) => ({ ...f, [k]: v })), setState((s) => ({ ...s, saved: false, error: '' })))
  const setSeller = (k, v) => set('seller', { ...form.seller, [k]: v })

  useEffect(() => {
    if (backendOn) getTax().then(setForm, (e) => setState((s) => ({ ...s, error: e.message })))
  }, [])

  if (!backendOn) return <p className="clay p-4 text-sm text-muted-foreground">{t('tax_demo')}</p>
  if (!form) return state.error
    ? <p role="alert" className="clay p-4 text-sm text-danger">{state.error}</p>
    : <div role="status" aria-label={t('tax_loading')} className="clay space-y-4 p-4 sm:p-5"><Skeleton className="h-5 w-1/3" /><div className="grid gap-3 sm:grid-cols-2">{[0, 1, 2, 3].map((item) => <div key={item}><Skeleton className="mb-2 h-3 w-1/2" /><Skeleton className="h-11 w-full rounded-xl" /></div>)}</div><Skeleton className="h-11 w-32 rounded-xl" /></div>

  const save = async (e) => {
    e.preventDefault()
    setState({ busy: true, error: '', saved: false })
    try {
      setForm(await saveTax(form))
      setState({ busy: false, error: '', saved: true })
    } catch (err) {
      setState({ busy: false, error: err.message, saved: false })
    }
  }
  const check = (k, label, desc) => (
    <label className="flex cursor-pointer items-start gap-3 py-2">
      <input type="checkbox" checked={form[k]} onChange={(e) => set(k, e.target.checked)} className="mt-1 h-5 w-5 cursor-pointer" />
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-muted-foreground">{desc}</span>
      </span>
    </label>
  )

  return (
    <form onSubmit={save} className="clay space-y-3 p-4 sm:p-5" noValidate>
      <h2 className="font-bold">{t('tax_title')}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          {t('rc_tin')}
          <input value={form.seller.tin} onChange={(e) => setSeller('tin', e.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric" placeholder="0012345678" className={`${field} tabular mt-1`} />
        </label>
        <label className="block text-sm font-semibold">
          {t('tax_vat_registration')}
          <input value={form.seller.vatRegistrationNumber || ''} onChange={(e) => setSeller('vatRegistrationNumber', e.target.value.slice(0, 80))} className={`${field} mt-1`} />
        </label>
        <label className="block text-sm font-semibold">
          {t('tax_business_license')}
          <input value={form.seller.businessLicenseNumber || ''} onChange={(e) => setSeller('businessLicenseNumber', e.target.value.slice(0, 80))} className={`${field} mt-1`} />
        </label>
        <label className="block text-sm font-semibold">
          {t('tax_legal_name')}
          <input value={form.seller.name} onChange={(e) => setSeller('name', e.target.value)} className={`${field} mt-1`} />
        </label>
        <label className="block text-sm font-semibold">
          {t('tax_city')}
          <input value={form.seller.city} onChange={(e) => setSeller('city', e.target.value)} className={`${field} mt-1`} />
        </label>
        <label className="block text-sm font-semibold">
          {t('tax_service')}
          <span className="mt-1 flex items-center gap-2">
            <input type="number" min={0} max={25} step={0.5} value={form.serviceCharge} onChange={(e) => set('serviceCharge', Number(e.target.value) || 0)} className={`${field} tabular`} />
            <span className="text-muted-foreground">%</span>
          </span>
        </label>
      </div>
      <div className="divide-y divide-border">
        {check('vatRegistered', t('tax_registered'), t('tax_registered_d'))}
        {form.vatRegistered && <p className="py-2 text-sm font-semibold">{t('tax_rate')}: 15%</p>}
        {form.vatRegistered && check('pricesIncludeVat', t('tax_included'), t('tax_included_d'))}
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">{t('tax_provider')}</legend>
        <div className="mt-1 space-y-1">
          {['none', 'simulator'].map((p) => (
            <label key={p} className={`flex items-start gap-3 rounded-lg p-2 ${p === 'mor' ? 'opacity-60' : 'cursor-pointer hover:bg-muted'}`}>
              <input type="radio" name="provider" value={p} checked={form.provider === p} disabled={p === 'mor'} onChange={() => set('provider', p)} className="mt-1 h-5 w-5" />
              <span>
                <span className="block font-semibold">{t(`tax_p_${p}`)}</span>
                <span className="block text-sm text-muted-foreground">{t(`tax_p_${p}_d`)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-primary">
          {state.error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={state.busy}>
          {t('item_save')}
        </Button>
        {state.saved && (
          <span role="status" className="flex items-center gap-1.5 text-sm font-semibold text-success">
            <CircleCheck size={16} aria-hidden="true" /> {t('tax_saved')}
          </span>
        )}
      </div>
    </form>
  )
}

// Cashier and manager: every receipt and whether the Ministry has registered it
export function ReceiptQueue({ canCancel }) {
  const { t, lang } = useLang()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = () => fiscalList().then((d) => (setData(d), setError('')), (e) => setError(e.message))

  useEffect(() => {
    if (!backendOn) return
    load()
    const id = setInterval(load, 15000)
    return () => clearInterval(id)
  }, [])

  if (!backendOn) return null
  const counts = data?.counts ?? {}
  const waiting = (counts.pending ?? 0) + (counts.failed ?? 0)

  return (
    <section className="clay p-4 sm:p-5" aria-label={t('rc_title')}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex-1 font-bold">
          <Receipt size={17} className="mr-1.5 inline" aria-hidden="true" />
          {t('rc_title')}
        </h2>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || !waiting}
          onClick={async () => {
            setBusy(true)
            try {
              setData(await fiscalRetry())
            } catch (e) {
              setError(e.message)
            } finally {
              setBusy(false)
            }
          }}
        >
          <RefreshCw size={15} aria-hidden="true" /> {t('rc_retry')}
        </Button>
      </div>
      {data && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {Object.entries(counts)
            .filter(([, n]) => n)
            .map(([state, n]) => (
              <li key={state} className="flex items-center gap-1">
                <StateChip state={state} />
                <span className="tabular text-sm font-bold">{n}</span>
              </li>
            ))}
        </ul>
      )}
      {data?.provider === 'none' && <p className="mt-2 text-sm text-muted-foreground">{t('rc_not_connected')}</p>}
      {data?.overdue > 0 && (
        <p role="alert" className="mt-2 flex items-center gap-2 rounded-lg bg-danger-soft p-2 text-sm font-semibold text-primary">
          <AlertTriangle size={16} aria-hidden="true" /> {data.overdue} {t('rc_overdue_n')}
        </p>
      )}
      {error && <p className="mt-2 text-sm font-semibold text-primary">{error}</p>}
      <ul className="mt-3 divide-y divide-border">
        {(data?.documents ?? []).map((doc) => (
          <li key={doc.number}>
            <button onClick={() => setOpen(doc)} className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg px-1 text-left text-sm hover:bg-muted">
              <span className="min-w-0 flex-1">
                <span className="block font-mono font-semibold">
                  {doc.number} {doc.kind === 'credit_note' && <span className="font-sans text-xs text-muted-foreground">· {t('rc_credit_note')}</span>}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {formatDateTime(doc.issuedAt, lang)} · {doc.data.bill}
                </span>
              </span>
              <span className="tabular font-semibold">{formatETB(doc.kind === 'credit_note' ? -doc.data.totals.total : doc.data.totals.total, lang)}</span>
              <StateChip state={doc.state} />
            </button>
          </li>
        ))}
        {data && !data.documents.length && <li className="py-4 text-center text-sm text-muted-foreground">{t('rc_none')}</li>}
      </ul>
      <AnimatePresence>
        {open && (
          <FiscalReceiptModal
            key={open.number}
            doc={open}
            canCancel={canCancel}
            onClose={() => setOpen(null)}
            onCancelled={({ creditNote }) => {
              setOpen(creditNote)
              load()
            }}
          />
        )}
      </AnimatePresence>
    </section>
  )
}
