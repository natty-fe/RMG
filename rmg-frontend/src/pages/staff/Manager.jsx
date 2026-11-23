import { Link } from 'react-router-dom'
import { useEffect, useMemo, useState } from 'react'
import { TrendingUp, ReceiptText, Clock, AlertTriangle, ChefHat, Ban, Undo2, Info, CalendarDays, ChevronRight, ShoppingBag, UtensilsCrossed, Timer, Users, Wallet, MessageSquareWarning } from 'lucide-react'
import { PageHeader } from '../../components/StaffChrome'
import { useLang, formatETB } from '../../lib/i18n'
import { useStore, areaName } from '../../lib/store'
import { getSession, staffName } from '../../lib/session'
import { demoReport } from '../../lib/report'
import { backendOn, call, managerCashierClosings } from '../../lib/odoo'
import { dateFromISO, dateToISO, formatDate, formatDateTime } from '../../lib/dates'
import CalendarDatePicker from '../../components/CalendarDatePicker'
import { FiscalReceiptModal } from './TaxReceipts'
import { Skeleton } from '../../components/ui'

// Brand colours only: green for the main series, gold for the second
const GREEN = '#173f35'
const GOLD = '#c68b42'
const METHOD = { cash: GREEN, digital: GOLD }

// Table tiles: the status shows as colour, a word in the label, and a legend
const TILE = {
  available: 'border-success/30 bg-success-soft text-success',
  occupied: 'border-accent/50 bg-accent/15 text-[#7a4f18]',
  attention: 'border-warning/40 bg-warning-soft text-warning',
  cleaning: 'border-dashed border-border bg-muted text-muted-foreground',
  out: 'border-danger/30 bg-danger-soft text-danger',
}
const DOT = { available: 'bg-success', occupied: 'bg-accent', attention: 'bg-warning', cleaning: 'bg-muted-foreground/50', out: 'bg-danger' }
const STATUS_PILL = {
  pending: 'bg-warning-soft text-warning',
  accepted: 'bg-info-soft text-info',
  preparing: 'bg-info-soft text-info',
  ready: 'bg-success-soft text-success',
  completed: 'bg-muted text-muted-foreground',
  rejected: 'bg-danger-soft text-danger',
  cancelled: 'bg-danger-soft text-danger',
}



// A white card with a title row; `action` sits at the right of the title (a link or a control)
function Panel({ title, note, action, children, className = '', id }) {
  return (
    <section id={id} className={`min-w-0 scroll-mt-6 rounded-[1rem] border border-border bg-card p-4 shadow-[0_1px_3px_rgb(23_63_53/0.05)] sm:p-5 ${className}`}>
      <div className="flex min-h-9 items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-[0.95rem] font-semibold tracking-tight">{title}</h2>
          {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function PanelLink({ to, children }) {
  return (
    <Link to={to} className="text-link-forest inline-flex min-h-9 shrink-0 items-center gap-0.5 rounded-lg px-2 text-xs font-semibold hover:bg-primary/5">
      {children} <ChevronRight size={14} aria-hidden="true" />
    </Link>
  )
}

// A tiny trend line for a KPI card. Decorative: the full figures are in the sales chart.
function Spark({ values, color }) {
  if (values.length < 2) return null
  const max = Math.max(...values, 1)
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${30 - (v / max) * 26 - 2}`).join(' ')
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-8 w-20 shrink-0" aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

const TONES = {
  green: 'bg-accent-soft text-primary',
  gold: 'bg-accent/15 text-[#7a4f18]',
  info: 'bg-info-soft text-info',
  danger: 'bg-danger-soft text-danger',
}

function StatCard({ icon: Icon, tone, label, value, note, spark, sparkColor = GREEN, link, scrollTarget, compact = false }) {
  const content = compact ? (
    <>
      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${TONES[tone]}`}>
        <Icon size={15} aria-hidden="true" />
      </span>
      <div className="min-w-0 w-full flex-1">
        <p className="line-clamp-2 min-h-[2.25em] whitespace-normal break-words text-[10px] font-medium leading-tight text-muted-foreground sm:text-xs">{label}</p>
        <p className="tabular mt-1 truncate text-base font-bold leading-tight tracking-tight sm:text-xl" title={String(value)}>{value}</p>
      </div>
      <p className="mt-auto w-full truncate text-[9px] leading-tight text-muted-foreground sm:text-xs" title={note}>{note}</p>
    </>
  ) : (
    <>
      <div className="flex min-w-0 items-center gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${TONES[tone]}`}>
          <Icon size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
          <p className="tabular mt-0.5 truncate text-xl font-bold leading-tight tracking-tight" title={String(value)}>{value}</p>
        </div>
      </div>
      <div className="mt-2 flex min-h-8 items-end justify-between gap-3">
        {link ? (
          <Link to={link.to} className="inline-flex items-center gap-0.5 text-xs font-semibold text-danger hover:underline">
            {link.label} <ChevronRight size={13} aria-hidden="true" />
          </Link>
        ) : (
          <p className="min-w-0 truncate text-xs text-muted-foreground" title={note}>{note}</p>
        )}
        {spark && <Spark values={spark} color={sparkColor} />}
      </div>
    </>
  )
  const className = `min-w-0 rounded-[1rem] border border-border bg-card text-left shadow-[0_1px_3px_rgb(23_63_53/0.05)] ${compact ? 'flex h-full min-h-[112px] flex-col items-start gap-1.5 p-2 sm:min-h-[132px] sm:gap-2 sm:p-3' : 'p-4'} ${scrollTarget ? 'w-full cursor-pointer transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary' : ''}`
  return scrollTarget ? (
    <a href={`#${scrollTarget}`} onClick={(event) => { event.preventDefault(); scrollToDashboardSection(scrollTarget) }} className={className}>
      {content}
    </a>
  ) : <div className={className}>{content}</div>
}

function scrollToDashboardSection(id) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// Sales over time as a filled line. Hover or focus a point for its figures; screen readers get the table.
function SalesChart({ series, hourly, height = 'h-52' }) {
  const { t, lang } = useLang()
  const [hover, setHover] = useState(null)
  const max = Math.max(1, ...series.map((s) => s.sales))
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const ticks = [0, 1, 2, 3].map((n) => (top / 3) * n)
  const label = (s) => {
    if (hourly) return s.label ?? s.key
    const date = dateFromISO(s.key)
    return Number.isNaN(date.getTime()) ? String(s.label ?? s.key ?? '') : formatDate(date, lang, { day: 'numeric', month: 'short' })
  }
  const every = Math.ceil(series.length / 7)
  const x = (i) => (series.length === 1 ? 50 : (i / (series.length - 1)) * 100)
  const y = (v) => 100 - (v / top) * 100
  const line = series.map((s, i) => `${i ? 'L' : 'M'}${x(i)},${y(s.sales)}`).join(' ')

  return (
    <div className="mt-4">
      <div className={`relative ml-9 ${height}`}>
        {ticks.map((v) => (
          <div key={v} className="absolute inset-x-0 border-t border-dashed border-border" style={{ bottom: `${(v / top) * 100}%` }}>
            <span className="tabular absolute -left-9 -top-2 w-8 text-right text-[10px] text-muted-foreground">{v >= 1000 ? `${Math.round(v / 100) / 10}k` : Math.round(v)}</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id="manager-sales-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={GOLD} stopOpacity="0.35" />
              <stop offset="100%" stopColor={GOLD} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <path d={`${line} L${x(series.length - 1)},100 L${x(0)},100 Z`} fill="url(#manager-sales-fill)" />
          <path d={line} fill="none" stroke={GOLD} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <ul className="absolute inset-0">
          {series.map((s, i) => (
            <li
              key={s.key}
              tabIndex={0}
              aria-label={`${label(s)}: ${formatETB(s.sales, lang)}, ${s.bills} ${t('rp_bills_n')}`}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              className="absolute top-0 h-full -translate-x-1/2 cursor-default outline-none"
              style={{ left: `${x(i)}%`, width: `${Math.max(100 / series.length, 2)}%` }}
            >
              <span
                className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white transition-all ${hover === i ? 'h-3.5 w-3.5' : 'h-2 w-2'}`}
                style={{ bottom: `${(s.sales / top) * 100}%`, background: GOLD }}
              />
              {hover === i && (
                <div role="tooltip" className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs shadow-md" style={{ bottom: `calc(${(s.sales / top) * 100}% + 0.9rem)` }}>
                  <p className="font-semibold">{label(s)}</p>
                  <p className="tabular">{formatETB(s.sales, lang)}</p>
                  <p className="tabular text-muted-foreground">{s.bills} {t('rp_bills_n')}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
      <div className="relative ml-9 mt-1.5 h-4" aria-hidden="true">
        {series.map((s, i) =>
          i % every === 0 ? (
            <span key={s.key} className="absolute -translate-x-1/2 whitespace-nowrap text-[10px] text-muted-foreground" style={{ left: `${x(i)}%` }}>
              {label(s)}
            </span>
          ) : null,
        )}
      </div>
      <table className="sr-only">
        <caption>{t('rp_sales_time')}</caption>
        <tbody>
          {series.map((s) => (
            <tr key={s.key}>
              <th scope="row">{label(s)}</th>
              <td>{formatETB(s.sales, lang)}</td>
              <td>{s.bills} {t('rp_bills_n')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// Round gridline steps (100, 200, 500, 1000, ...)
function niceStep(max) {
  const raw = max / 3
  const p = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw)
}

function localDateValue(date = new Date()) {
  return dateToISO(date)
}

function CashierClosingReport({ money }) {
  const { t, lang } = useLang()
  const [date, setDate] = useState(() => localDateValue())
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [selectedReceipt, setSelectedReceipt] = useState(null)

  useEffect(() => {
    let live = true
    setReport(null)
    setError('')
    managerCashierClosings(date)
      .then((value) => { if (live) setReport(value) })
      .catch((cause) => { if (live) setError(cause.message || 'Could not load cashier closing records for this day.') })
    return () => { live = false }
  }, [date])

  return (
    <>
    <Panel
      title={t('m_cashier_close_title')}
      note={t('m_cashier_close_desc')}
      className="lg:col-span-12"
      action={(
        <div className="flex shrink-0 items-center gap-2 text-xs font-semibold text-muted-foreground">
          <span>{t('m_choose_day')}</span>
          <CalendarDatePicker value={date} onChange={setDate} lang={lang} />
        </div>
      )}
    >
      {error ? (
        <p role="alert" className="mt-3 rounded-lg bg-danger-soft p-3 text-sm font-medium text-danger">{error}</p>
      ) : !report ? (
        <div role="status" aria-label={t('tax_loading')} className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((item) => <div key={item} className="rounded-lg bg-muted/50 p-3"><Skeleton className="h-3 w-2/3" /><Skeleton className="mt-2 h-5 w-4/5" /></div>)}
        </div>
      ) : report.closings?.length ? (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              [t('m_close_sales'), money(report.totals.sales)],
              [t('sh_bills'), String(report.totals.bills)],
              [t('m_close_cash'), money(report.totals.cash)],
              [t('m_close_digital'), money(report.totals.digital)],
              [t('m_close_tips'), money(report.totals.tips)],
              [t('sh_cash_in'), money(report.totals.cashIn)],
              [t('sh_cash_out'), money(report.totals.cashOut)],
              [t('sh_float'), money(report.totals.opening)],
              [t('m_close_expected_cash'), money(report.totals.expected)],
              [t('m_close_counted_cash'), money(report.totals.counted)],
              [t('sh_difference'), money(report.totals.difference)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-muted/70 p-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="tabular mt-1 font-bold">{value}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-3">
            {report.closings.map((closing) => (
              <article key={closing.id} className="rounded-xl border border-border p-3 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold">{closing.id} <span className="font-normal text-muted-foreground">· {closing.cashier}</span></h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">{t('m_close_closed_at')}: {formatDateTime(closing.closedAt, lang)}</p>
                  </div>
                  <p className={`tabular font-bold ${closing.difference === 0 ? 'text-success' : closing.difference < 0 ? 'text-danger' : 'text-warning'}`}>
                    {closing.difference === 0 ? t('sh_matches') : `${closing.difference > 0 ? '+' : ''}${money(closing.difference)} ${closing.difference < 0 ? t('sh_short') : t('sh_over')}`}
                  </p>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
                  {[
                    [t('m_close_sales'), money(closing.sales)],
                    [t('sh_float'), money(closing.opening)],
                    [t('m_close_expected_cash'), money(closing.expected)],
                    [t('m_close_counted_cash'), money(closing.counted)],
                    [t('m_close_cash'), money(closing.cash)],
                    [t('m_close_digital'), money(closing.digital)],
                    [t('m_close_tips'), money(closing.tips)],
                    [t('sh_cash_in'), money(closing.cashIn)],
                    [t('sh_cash_out'), money(closing.cashOut)],
                    [t('sh_bills'), String(closing.bills)],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="tabular font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
                {closing.difference !== 0 && (
                  <p className="mt-3 rounded-lg bg-warning-soft p-3 text-sm">
                    <span className="font-semibold">{t('m_close_difference_reason')}: </span>
                    {closing.differenceReason || t('m_close_difference_reason_missing')}
                  </p>
                )}
                {closing.openBalances?.length > 0 && <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
                  <p className="font-semibold">{t('sh_carry_forward')}</p>
                  <ul className="mt-1 space-y-1">{closing.openBalances.map((balance) => <li key={balance.bill} className="flex flex-wrap justify-between gap-3"><span>{balance.bill} · {balance.table} · {t(balance.status === 'paid' ? 'm_close_balance_paid' : balance.status === 'cancelled' ? 'm_close_balance_cancelled' : 'm_close_balance_open')}</span><span className="tabular font-semibold">{money(balance.currentDue)} <span className="font-normal text-muted-foreground">({t('m_close_at_close')}: {money(balance.due)})</span></span></li>)}</ul>
                </div>}
                <details className="mt-3 rounded-lg border border-border p-3">
                  <summary className="cursor-pointer text-sm font-semibold">{t('m_close_transactions')} ({closing.payments?.length ?? 0})</summary>
                  {closing.payments?.length ? <ul className="mt-2 divide-y divide-border">{closing.payments.map((payment, index) => <li key={`${payment.bill}-${payment.paidAt}-${index}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm">
                    <span><span className="font-semibold">{payment.bill} · {payment.table}</span><span className="block text-xs text-muted-foreground">{payment.method === 'cash' ? t('set_cash') : t('set_digital')} · {t(payment.status === 'confirmed' ? 'c_confirmed' : payment.status === 'initiated' ? 'c_initiated' : payment.status === 'reversed' ? 'c_reversed' : 'notify_status_failed')}{payment.reference ? ` · ${t('pay_ref')}: ${payment.reference}` : ''}{payment.tip > 0 ? ` · ${t('m_close_tips')}: ${money(payment.tip)}` : ''}{payment.reason ? ` · ${payment.reason}` : ''}</span></span>
                    <span className="tabular font-semibold">{money(payment.amount)}</span>
                  </li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">{t('m_close_no_transactions')}</p>}
                  {closing.movements?.length > 0 && <>
                    <h4 className="mt-3 border-t border-border pt-3 text-sm font-semibold">{t('sh_cash_movement')}</h4>
                    <ul className="divide-y divide-border">{closing.movements.map((movement, index) => <li key={`${movement.at}-${index}`} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><span>{t(movement.kind === 'in' ? 'sh_cash_in' : 'sh_cash_out')}: {movement.note}{movement.reference ? ` · ${t('sh_movement_reference')}: ${movement.reference}` : ''}</span><span className="tabular font-semibold">{money(movement.amount)}</span></li>)}</ul>
                  </>}
                </details>
                <details className="mt-3 rounded-lg border border-border p-3">
                  <summary className="cursor-pointer text-sm font-semibold">{t('rc_title')} ({closing.receipts?.length ?? 0})</summary>
                  {closing.receipts?.length ? <ul className="mt-2 divide-y divide-border">{closing.receipts.map((receipt) => (
                    <li key={receipt.number}>
                      <button type="button" onClick={() => setSelectedReceipt(receipt)} className="flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-1 py-2 text-left text-sm hover:bg-muted">
                        <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{receipt.number} · {receipt.data?.bill ?? ''}</span><span className="block text-xs text-muted-foreground">{formatDateTime(receipt.issuedAt, lang)} · {t(`rc_state_${receipt.state}`)}</span></span>
                        <span className="tabular font-semibold">{money(receipt.kind === 'credit_note' ? -Number(receipt.data?.totals?.total ?? 0) : Number(receipt.data?.totals?.total ?? 0))}</span>
                      </button>
                    </li>
                  ))}</ul> : <p className="mt-2 text-sm text-muted-foreground">{t('rc_none')}</p>}
                </details>
              </article>
            ))}
          </div>
        </>
      ) : (
        <p className="mt-4 rounded-lg bg-muted/70 p-3 text-sm text-muted-foreground">{t('m_close_empty')}</p>
      )}
    </Panel>
    {selectedReceipt && <FiscalReceiptModal doc={selectedReceipt} onClose={() => setSelectedReceipt(null)} />}
    </>
  )
}

// Every table in the chosen area, as a small table with chairs, linked to its order
function Occupancy() {
  const { t, pick } = useLang()
  const store = useStore()
  const [area, setArea] = useState('all')
  const shown = store.tables.filter((tb) => area === 'all' || tb.area === area)
  const counts = store.tables.reduce((c, tb) => {
    const s = store.floorStatus(tb.id)
    c[s] = (c[s] ?? 0) + 1
    return c
  }, {})
  return (
    <Panel
      id="manager-occupancy"
      title={t('rp_occupancy')}
      className="lg:col-span-6"
      action={
        <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" aria-hidden="true" /> {t('m_live')}
        </span>
      }
    >
      {store.areas.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={t('rp_occupancy')}>
          {[{ id: 'all' }, ...store.areas].map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={area === a.id}
              onClick={() => setArea(a.id)}
              className="min-h-8 cursor-pointer rounded-lg border border-border bg-card px-3 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {a.id === 'all' ? t('m_all_areas') : areaName(a, t, pick)}
            </button>
          ))}
        </div>
      )}
      <ul className="mt-3 grid grid-cols-4 gap-x-2 gap-y-3 rounded-xl border border-border/70 bg-muted/30 p-3">
        {shown.map((table) => {
          const status = store.floorStatus(table.id)
          const name = `${t('menu_table')} ${table.name} · ${t(`fs_${status}`)}`
          return (
            <li key={table.id}>
              <Link to={`/staff/dine-in?table=${encodeURIComponent(table.id)}`} aria-label={name} title={name} className="group flex flex-col items-center gap-[3px]">
                <span className={`h-1 w-5 rounded-full ${DOT[status]} opacity-60`} aria-hidden="true" />
                <span className={`grid h-10 w-full max-w-14 place-items-center rounded-lg border text-xs font-bold transition-transform group-hover:-translate-y-0.5 ${TILE[status]}`}>T{table.name}</span>
                <span className={`h-1 w-5 rounded-full ${DOT[status]} opacity-60`} aria-hidden="true" />
              </Link>
            </li>
          )
        })}
      </ul>
      <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
        {['available', 'occupied', 'attention', 'cleaning', 'out'].map((s) => (
          <li key={s} className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className={`h-2 w-2 rounded-full ${DOT[s]}`} aria-hidden="true" />
            {t(`fs_${s}`)} <span className="tabular font-semibold text-foreground">{counts[s] ?? 0}</span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

const minutesAgo = (at) => Math.max(0, Math.floor((Date.now() - at) / 60000))

// A dish's photo from the menu, or a plain plate when there is none
function Thumb({ name }) {
  const { menu } = useStore()
  const base = name?.en?.replace(/\s*\(.*\)$/, '')
  const src = menu.find((d) => d.name?.en === base)?.photo
  return src ? (
    <img src={src} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
  ) : (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-accent-soft text-primary" aria-hidden="true">
      <UtensilsCrossed size={16} />
    </span>
  )
}

function RecentOrders() {
  const { t, pick, lang } = useLang()
  const { tickets, bills } = useStore()
  const recent = useMemo(() => [...tickets].sort((a, b) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0)).slice(0, 5), [tickets])
  const totalOf = (ticket) => bills.flatMap((b) => b.items).filter((i) => i.id?.startsWith(`${ticket.id}-`)).reduce((s, i) => s + i.price, 0)
  return (
    <Panel id="manager-recent-orders" title={t('m_recent')} className="lg:col-span-3">
      {recent.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">{t('m_no_orders')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border/70">
          {recent.map((ticket) => {
            const ago = ticket.createdAt ? minutesAgo(ticket.createdAt) : null
            const where = ticket.type === 'dinein' && ticket.table ? `${t('menu_table')} ${ticket.table.slice(1)}` : t('dir_takeaway')
            const total = totalOf(ticket)
            return (
              <li key={ticket.id} className="flex items-center gap-3 py-2.5">
                <Thumb name={ticket.items[0]?.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold" title={`${ticket.id} · ${ticket.items.map((i) => `${i.qty}× ${pick(i.name)}`).join(', ')}`}>
                    {ticket.items.map((i) => `${i.qty}× ${pick(i.name)}`).join(', ')}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {where}
                    {ticket.by !== undefined && ` · ${ticket.by === null ? t('by_guest') : `${t('by_staff')} ${staffName(ticket.by) ?? ticket.by}`}`}
                    {ago !== null && ` · ${ago === 0 ? t('m_just_now') : `${ago} ${t('minutes')} ${t('m_ago')}`}`}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  {total > 0 && <p className="tabular text-sm font-semibold">{formatETB(total, lang)}</p>}
                  <span className={`whitespace-nowrap rounded-md px-1.5 py-px text-[10px] font-semibold ${STATUS_PILL[ticket.status] ?? 'bg-muted text-muted-foreground'}`}>{t(`status_${ticket.status}`)}</span>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}

function AcceptedOrders() {
  const { t, pick } = useLang()
  const { tickets } = useStore()
  const accepted = useMemo(
    () => tickets.filter((ticket) => ticket.status === 'accepted').sort((a, b) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0)),
    [tickets],
  )

  return (
    <Panel id="manager-kitchen-orders" title={`${t('status_accepted')} · ${accepted.length}`} className="lg:col-span-3">
      {accepted.length ? (
        <ul className="mt-2 divide-y divide-border/70">
          {accepted.map((ticket) => (
            <li key={ticket.id} className="flex items-center gap-3 py-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-info-soft text-info" aria-hidden="true"><ChefHat size={16} /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold" title={`${ticket.id} · ${ticket.items.map((item) => `${item.qty}× ${pick(item.name)}`).join(', ')}`}>
                  {ticket.items.map((item) => `${item.qty}× ${pick(item.name)}`).join(', ')}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {ticket.type === 'dinein' && ticket.table ? `${t('menu_table')} ${ticket.table.slice(1)} · ` : ''}
                  {ticket.by !== undefined && `${ticket.by === null ? t('by_guest') : `${t('by_staff')} ${staffName(ticket.by) ?? ticket.by}`} · `}
                  #{ticket.id}
                </p>
              </div>
              <span className={`rounded-md px-1.5 py-px text-[10px] font-semibold ${STATUS_PILL.accepted}`}>{t('status_accepted')}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">{t('rp_nothing')}</p>
      )}
    </Panel>
  )
}

// `home`: shown as the manager's landing page, with `extra` (the app shortcuts) at the bottom
export default function Manager({ home = false, extra = null }) {
  const { t, pick, lang } = useLang()
  const store = useStore()
  const session = getSession()
  const [days, setDays] = useState(1)
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!backendOn) return
    let live = true
    setReport(null)
    setError('')
    const load = () => call('/gebeta/report', { days }).then((r) => {
      if (!live) return
      setReport(r)
      setError('')
    }, async (firstError) => {
      // A brief backend/database wake-up can fail the first request after a cold reload.
      if (firstError.status >= 500 || firstError.code === 'server') {
        await new Promise((resolve) => window.setTimeout(resolve, 700))
        try {
          const next = await call('/gebeta/report', { days })
          if (live) { setReport(next); setError('') }
          return
        } catch (retryError) {
          if (live) setError(retryError.message)
          return
        }
      }
      if (live) setError(firstError.message)
    })
    load()
    const id = setInterval(load, 30000)
    return () => {
      live = false
      clearInterval(id)
    }
  }, [days, home, store.tickets])

  const r = backendOn ? report : demoReport(store)
  const periods = [
    [1, t('rp_today')],
    [0, t('rp_yesterday')],
    [3, t('rp_3')],
    [7, t('rp_7')],
    [30, t('rp_30')],
  ]
  const hourly = days <= 1
  const chartNote = days === 0 ? t('rp_by_hour_yesterday') : hourly ? t('rp_by_hour') : t('rp_by_day')
  const money = (v) => formatETB(v ?? 0, lang)
  const methodTotal = r ? r.methods.cash + r.methods.digital : 0
  const topQty = Math.max(1, ...(r?.best ?? []).map((b) => b.qty))
  const sparkSales = r?.series?.map((s) => s.sales) ?? []
  const sparkBills = r?.series?.map((s) => s.bills) ?? []
  const firstName = session?.name?.split(' ')[0]
  const topWaiter = Math.max(1, ...(r?.waiters ?? []).map((w) => w.sales))
  const activeOrders = store.tickets.filter((ticket) => ['pending', 'accepted', 'preparing', 'ready'].includes(ticket.status))
  const occupiedTables = store.tables.filter((table) => store.floorStatus(table.id) === 'occupied').length
  const readyOrders = store.tickets.filter((ticket) => ticket.status === 'ready').length
  const kitchenOrders = store.tickets.filter((ticket) => ['accepted', 'preparing'].includes(ticket.status)).length

  const periodPicker = backendOn && (
    <select
      value={days}
      onChange={(e) => setDays(Number(e.target.value))}
      aria-label={t('rp_period')}
      className="min-h-9 cursor-pointer rounded-lg border border-border bg-card px-2.5 text-xs font-semibold"
    >
      {periods.map(([d, label]) => (
        <option key={d} value={d}>{label}</option>
      ))}
    </select>
  )

  return (
    <div className="manager-dashboard">
      <PageHeader sticky title={home ? t('m_dashboard') : t('app_reports')} desc={`${t('apps_hello')}${firstName ? `, ${firstName}` : ''}. ${home ? t('m_today_note') : t('rp_page_desc')}`} childrenAlign="start">
        <span className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-semibold">
          {formatDate(new Date(), lang, { day: 'numeric', month: 'long', year: 'numeric' })}
          <CalendarDays size={16} className="text-muted-foreground" aria-hidden="true" />
        </span>
        {home && <Link to="/staff/manager" className="inline-flex min-h-10 items-center justify-center rounded-xl bg-primary px-3 text-sm font-semibold !text-white hover:bg-primary/90">{t('rp_open_page')}</Link>}
        {!home && <Link to="/staff/issues" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-semibold hover:bg-muted"><MessageSquareWarning size={16} aria-hidden="true" />{t('rep_title')}</Link>}
      </PageHeader>

      {error && (
        <p role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
          <AlertTriangle size={15} aria-hidden="true" /> {error}
        </p>
      )}
      {r?.demo && (
        <p className="mb-4 flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm text-muted-foreground">
          <Info size={15} aria-hidden="true" /> {t('rp_demo')}
        </p>
      )}
      {home && (
        <>
          <div className="grid grid-cols-4 gap-2 sm:gap-3">
            <StatCard compact scrollTarget="manager-occupancy" icon={UtensilsCrossed} tone="green" label={t('rp_occupancy')} value={`${occupiedTables} / ${store.tables.length}`} note={t('fs_occupied')} />
            <StatCard compact scrollTarget="manager-recent-orders" icon={ShoppingBag} tone="info" label={t('m_orders')} value={activeOrders.length} note={t('m_live')} />
            <StatCard compact scrollTarget="manager-kitchen-orders" icon={ChefHat} tone="gold" label={t('rp_kitchen')} value={kitchenOrders} note={t('m_team')} />
            <StatCard compact scrollTarget="manager-recent-orders" icon={Clock} tone="green" label={t('status_ready')} value={readyOrders} note={t('m_recent')} />
          </div>
          {backendOn && <div className="mt-4"><CashierClosingReport money={money} /></div>}
          {r && (
            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
              <Panel title={t('rp_sales_time')} note={chartNote} className="lg:col-span-12" action={periodPicker}>
                <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p className="tabular text-2xl font-bold tracking-tight">{money(r.kpis.sales)}</p>
                  <p className="tabular text-xs text-muted-foreground">{t('vat_line')}: {money(r.kpis.tax)}</p>
                </div>
                {r.series.length ? <SalesChart series={r.series} hourly={hourly} height="h-60 sm:h-72" /> : <p className="mt-4 text-sm text-muted-foreground">{t('rp_needs_backend')}</p>}
              </Panel>
            </div>
          )}
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-12">
            <Occupancy />
            <RecentOrders />
            <AcceptedOrders />
          </div>
        </>
      )}
      {!home && !r && !error && (
        <div role="status" aria-label={t('tax_loading')} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((item) => <div key={item} className="rounded-2xl border border-border bg-card p-4"><Skeleton className="h-4 w-2/3" /><Skeleton className="mt-4 h-8 w-1/2" /><Skeleton className="mt-3 h-3 w-4/5" /></div>)}</div>
          <div className="grid gap-4 lg:grid-cols-2">{[0, 1].map((item) => <div key={item} className="rounded-2xl border border-border bg-card p-5"><Skeleton className="h-5 w-1/3" /><Skeleton className="mt-5 h-48 w-full" /></div>)}</div>
        </div>
      )}

      {!home && r && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={TrendingUp} tone="gold" label={t('rp_sales')} value={money(r.kpis.sales)} note={`${t('rp_average')}: ${money(r.kpis.average)}`} spark={sparkSales} sparkColor={GOLD} />
            <StatCard icon={ShoppingBag} tone="green" label={t('m_orders')} value={r.kpis.bills} note={`${t('rp_rejected')}: ${r.kpis.rejected}`} spark={sparkBills} />
            <StatCard icon={Clock} tone="info" label={t('rp_open')} value={r.kpis.open} note={t('rp_open_note')} />
            <StatCard icon={AlertTriangle} tone="danger" label={t('m_alerts')} value={r.low.length} link={r.low.length ? { to: '/staff/inventory', label: t('m_view_alerts') } : null} note={t('po_nothing_low')} />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-12">
            {backendOn && <CashierClosingReport money={money} />}
            <Panel title={t('rp_sales_time')} note={chartNote} className="md:col-span-2 lg:col-span-8" action={periodPicker}>
              <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="tabular text-2xl font-bold tracking-tight">{money(r.kpis.sales)}</p>
                <p className="tabular text-xs text-muted-foreground">{t('vat_line')}: {money(r.kpis.tax)}</p>
              </div>
              {r.series.length ? <SalesChart series={r.series} hourly={hourly} height="h-64 sm:h-72" /> : <p className="mt-4 text-sm text-muted-foreground">{t('rp_needs_backend')}</p>}
            </Panel>

            <Panel title={t('rp_payments')} className="lg:col-span-4">
              {methodTotal > 0 ? (
                <>
                  {/* Two categories: a split bar with a 2px gap, labelled with names and amounts */}
                  <div className="mt-4 flex h-3 gap-[2px] overflow-hidden rounded-full" aria-hidden="true">
                    {['cash', 'digital'].map((m) => r.methods[m] > 0 && <div key={m} style={{ width: `${(r.methods[m] / methodTotal) * 100}%`, background: METHOD[m] }} />)}
                  </div>
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {['cash', 'digital'].map((m) => (
                      <li key={m} className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: METHOD[m] }} aria-hidden="true" />
                        <span className="flex-1">{t(m === 'cash' ? 'sh_cash' : 'sh_digital')}</span>
                        <span className="tabular font-semibold">{money(r.methods[m])}</span>
                        <span className="tabular w-10 text-right text-muted-foreground">{Math.round((r.methods[m] / methodTotal) * 100)}%</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">{t('rp_nothing')}</p>
              )}
              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border/70 pt-4">
                {[
                  [t('rp_most_ordered'), r.mostOrdered],
                  [t('rp_least_ordered'), r.leastOrdered],
                ].map(([label, item]) => (
                  <div key={label} className="min-w-0 rounded-lg bg-muted/50 px-3 py-2.5">
                    <p className="text-[11px] font-semibold text-muted-foreground">{label}</p>
                    {item ? (
                      <>
                        <p className="mt-1 truncate text-sm font-semibold" title={pick(item.name)}>{pick(item.name)}</p>
                        <p className="text-xs text-muted-foreground"><span className="tabular font-bold text-foreground">{item.qty}</span> {t('rp_sold')}</p>
                      </>
                    ) : (
                      <p className="mt-1 text-xs text-muted-foreground">{t('rp_nothing')}</p>
                    )}
                  </div>
                ))}
              </div>
            </Panel>

            <Panel title={t('rp_best')} note={t('rp_cost_note')} className="lg:col-span-4">
              {r.best.length ? (
                <ul className="mt-3 space-y-3">
                  {r.best.slice(0, 5).map((b) => (
                    <li key={b.id} className="flex items-center gap-3">
                      <Thumb name={b.name} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="truncate text-sm font-semibold">{pick(b.name)}</p>
                          <p className="tabular shrink-0 text-sm font-semibold">{money(b.revenue)}</p>
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                            <div className="h-full rounded-full" style={{ width: `${(b.qty / topQty) * 100}%`, background: GOLD }} />
                          </div>
                          <span className="tabular shrink-0 text-[11px] text-muted-foreground">
                            {b.qty} {t('rp_sold')}
                            {b.costComplete && ` · ${t('rp_food_cost')} ${Math.round((b.foodCost / b.revenue) * 100)}%`}
                          </span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">{t('rp_nothing')}</p>
              )}
            </Panel>

            <Panel title={t('rp_low')} className="lg:col-span-4" action={r.low.length > 0 && <PanelLink to="/staff/inventory">{t('m_view_all')}</PanelLink>}>
              <ul className="mt-2 divide-y divide-border/70">
                {r.low.length === 0 && <li className="py-2 text-sm text-muted-foreground">{t('po_nothing_low')}</li>}
                {r.low.slice(0, 6).map((l) => (
                  <li key={l.ingredient} className="flex items-center gap-3 py-2.5">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-warning-soft text-warning" aria-hidden="true">
                      <AlertTriangle size={16} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{pick(l.name)}</p>
                      <p className="tabular text-xs text-muted-foreground">
                        {l.onHand} {t('rp_left')}
                        {l.coming > 0 && ` · +${l.coming} ${t('rp_coming')}`}
                      </p>
                    </div>
                    <Link to="/staff/purchasing" className="shrink-0 text-xs font-semibold text-danger hover:underline">
                      {t('m_reorder')}
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>

            {(r.kitchen || backendOn) && (
              <Panel title={t('m_team')} className="md:col-span-2 lg:col-span-12">
                <div className="mt-3 grid grid-cols-1 gap-5 lg:grid-cols-2">
                  {r.kitchen ? (
                    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {[
                        [Timer, t('rp_avg_ready'), r.kitchen.avgReadyMinutes == null ? '—' : `${r.kitchen.avgReadyMinutes} ${t('minutes')}`, 'green'],
                        [ChefHat, t('rp_slowest'), r.kitchen.slowest == null ? '—' : `${r.kitchen.slowest} ${t('minutes')}`, 'gold'],
                        [ReceiptText, t('rp_tickets'), r.kitchen.tickets, 'info'],
                        [Ban, t('rp_rejected_k'), `${r.kitchen.rejected} · ${r.kitchen.cancelled}`, 'danger'],
                      ].map(([Icon, label, value, tone]) => (
                        <li key={label} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-border/70 p-3">
                          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${TONES[tone]}`}><Icon size={16} aria-hidden="true" /></span>
                          <span className="min-w-0">
                            <span className="block truncate text-[11px] text-muted-foreground">{label}</span>
                            <span className="tabular block text-base font-bold">{value}</span>
                          </span>
                        </li>
                      ))}
                      {r.kitchen.timed < r.kitchen.tickets && <li className="col-span-full text-xs text-muted-foreground">{t('rp_timed_note')}</li>}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">{t('rp_nothing')}</p>
                  )}
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><Users size={14} aria-hidden="true" /> {t('rp_waiters')}</p>
                    <ul className="mt-2 space-y-2.5">
                      {r.waiters.length === 0 && <li className="text-sm text-muted-foreground">{t('rp_nothing')}</li>}
                      {r.waiters.map((w) => (
                        <li key={w.id} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
                          <span className="truncate font-medium">{w.name}</span>
                          <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                            <span className="block h-full rounded-full" style={{ width: `${(w.sales / topWaiter) * 100}%`, background: GREEN }} />
                          </span>
                          <span className="tabular text-right text-xs text-muted-foreground">
                            {w.bills} {t('rp_bills_n')} · <span className="font-semibold text-foreground">{money(w.sales)}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Panel>
            )}

            {backendOn && (
              <Panel title={t('rp_corrections')} note={t('rp_corrections_note')} className="lg:col-span-6">
                <ul className="mt-3 space-y-2 text-sm">
                  {r.corrections.length === 0 && <li className="text-muted-foreground">{t('rp_nothing')}</li>}
                  {r.corrections.map((c, i) => (
                    <li key={i} className="flex gap-2">
                      {c.kind === 'reversed' ? <Undo2 size={15} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" /> : <Ban size={15} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">
                          {t({ reversed: 'rp_undone', discount: 'rp_discount', comp: 'rp_comp', undone: 'rp_adjust_undone' }[c.kind] ?? 'rc_credit_note')} · {c.bill} · <span className="tabular">{money(c.amount)}</span>
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {[c.by, c.reason && (c.kind === 'credit_note' ? t(`rc_reason_${c.reason}`) : c.reason), formatDateTime(c.at, lang)].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            {backendOn && (
              <Panel title={t('rp_shifts')} className="lg:col-span-6">
                {r.shifts.length ? (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[420px] table-fixed text-sm">
                      <thead className="text-left text-xs text-muted-foreground [overflow-wrap:anywhere]">
                        <tr>
                          <th className="w-[28%] py-1.5 font-semibold">{t('c_shift')}</th>
                          <th className="w-[28%] py-1.5 text-right font-semibold">{t('sh_expected')}</th>
                          <th className="w-[22%] py-1.5 text-right font-semibold">{t('sh_counted')}</th>
                          <th className="w-[22%] py-1.5 text-right font-semibold">{t('sh_difference')}</th>
                        </tr>
                      </thead>
                      <tbody className="tabular">
                        {r.shifts.map((s) => (
                          <tr key={s.id} className="border-t border-border/70">
                            <td className="py-2 [overflow-wrap:anywhere]">
                              <span className="font-mono font-semibold">{s.id}</span>
                              <span className="block text-xs text-muted-foreground">{s.by} · {formatDateTime(s.closedAt, lang)}</span>
                            </td>
                            <td className="py-2 text-right [overflow-wrap:anywhere]">{money(s.expected)}</td>
                            <td className="py-2 text-right [overflow-wrap:anywhere]">{money(s.counted)}</td>
                            {/* Shortages show with a minus sign and a word, not by colour alone */}
                            <td className={`py-2 text-right font-semibold [overflow-wrap:anywhere] ${s.difference < 0 ? 'text-danger' : ''}`}>
                              {s.difference === 0 ? t('sh_matches') : `${s.difference > 0 ? '+' : ''}${money(s.difference)} ${s.difference < 0 ? t('sh_short') : t('sh_over')}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-muted-foreground">{t('sh_no_history')}</p>
                )}
              </Panel>
            )}

            {r.branches.length > 1 && (
              <Panel title={t('m_branches')} className="lg:col-span-4">
                <ul className="mt-3 space-y-2 text-sm">
                  {r.branches.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-medium"><Wallet size={14} className="text-muted-foreground" aria-hidden="true" />{b.name}</span>
                      <span className="tabular font-semibold">{money(b.sales)}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
        </>
      )}
      {extra && <div className="mt-4">{extra}</div>}
    </div>
  )
}
