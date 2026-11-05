import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { TrendingUp, ReceiptText, Wallet, Clock, AlertTriangle, ChefHat, Percent, Ban, Undo2, Info } from 'lucide-react'
import { PageHeader } from '../../components/StaffChrome'
import { useLang, formatETB } from '../../lib/i18n'
import { useStore, billDue, billTax, fromCents } from '../../lib/store'
import { stockLevel } from '../../lib/stock'
import { backendOn, call } from '../../lib/odoo'
import { formatDate, formatDateTime } from '../../lib/dates'

// Chart colours (validated: lightness band, chroma, colour-blind separation, contrast on white).
// One series = one hue; cash vs digital = the first two categorical slots in fixed order.
const SERIES = '#173f35'
const METHOD = { cash: '#173f35', digital: '#c68b42' }
const FLOOR_STATUS_STYLE = {
  available: 'bg-success-soft text-success',
  occupied: 'bg-primary/10 text-primary',
  attention: 'bg-warning-soft text-warning',
  cleaning: 'bg-muted text-muted-foreground',
  out: 'bg-danger-soft text-danger',
}

// The same figures worked out from this browser's data, for the demo without a server
function demoReport(store) {
  const closed = store.bills.filter((b) => b.closed)
  const sales = closed.reduce((s, b) => s + fromCents(billDue(b)), 0)
  const sold = {}
  for (const b of closed)
    for (const i of b.items) {
      const k = i.name.en
      sold[k] = sold[k] ?? { id: k, name: i.name, qty: 0, revenue: 0, foodCost: 0, costComplete: false }
      sold[k].qty += 1
      sold[k].revenue += i.price
    }
  const pays = closed.flatMap((b) => b.payments).filter((p) => p.status === 'confirmed')
  const sum = (m) => fromCents(pays.filter((p) => p.method === m).reduce((s, p) => s + p.amount, 0))
  const byQuantity = Object.values(sold).sort((a, b) => a.qty - b.qty || a.id.localeCompare(b.id))
  return {
    demo: true,
    kpis: { sales, bills: closed.length, average: closed.length ? sales / closed.length : 0, tax: closed.reduce((s, b) => s + billTax(b).vat, 0), open: store.bills.filter((b) => !b.closed && b.items.length).length, rejected: store.tickets.filter((t) => ['rejected', 'cancelled'].includes(t.status)).length },
    series: [],
    best: Object.values(sold).sort((a, b) => b.revenue - a.revenue).slice(0, 10),
    mostOrdered: byQuantity.at(-1) ?? null,
    leastOrdered: byQuantity[0] ?? null,
    methods: { cash: sum('cash'), digital: sum('digital') },
    waiters: [],
    kitchen: null,
    corrections: [],
    shifts: [],
    low: store.ingredients.filter((i) => ['out', 'low'].includes(stockLevel(store.stock, i))).map((i) => ({ ingredient: i.id, name: i.name, onHand: store.stock[i.id] ?? 0, coming: 0 })),
    branches: [],
  }
}

function Kpi({ icon: Icon, label, value, note }) {
  return (
    <div className="manager-kpi min-w-0 rounded-lg border border-border bg-card px-4 py-3">
      <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <span className="manager-kpi-icon grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-primary"><Icon size={16} aria-hidden="true" /></span>
        {label}
      </p>
      <p className="tabular mt-2 text-2xl font-bold leading-tight tracking-tight">{value}</p>
      {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
    </div>
  )
}

function Card({ title, children, className = '', note }) {
  return (
    <section className={`manager-panel min-w-0 clay p-4 sm:p-5 ${className}`}>
      <h2 className="manager-panel-title font-bold">{title}</h2>
      {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
      {children}
    </section>
  )
}

// Sales over time: one series, so one colour and no legend; every bar shows its figures on hover
// (and to keyboard and screen-reader users through the table below the chart)
function SalesChart({ series, hourly }) {
  const { t, lang } = useLang()
  const [hover, setHover] = useState(null)
  const max = Math.max(1, ...series.map((s) => s.sales))
  const step = max > 0 ? niceStep(max) : 1
  const top = Math.ceil(max / step) * step
  const ticks = [0, 1, 2, 3].map((n) => (top / 3) * n)
  const label = (s) => (hourly ? s.label : formatDate(s.key, lang, { day: 'numeric', month: 'short' }))
  const every = Math.ceil(series.length / 8) // a label every few bars, never on all of them

  return (
    <div className="mt-4">
      <div className="relative h-48 sm:h-56">
        {/* Recessive grid and its values */}
        {ticks.map((v) => (
          <div key={v} className="absolute inset-x-0 border-t border-border/70" style={{ bottom: `${(v / top) * 100}%` }}>
            <span className="tabular absolute -top-2.5 left-0 bg-card pr-1 text-[10px] text-muted-foreground">{v >= 1000 ? `${Math.round(v / 100) / 10}k` : Math.round(v)}</span>
          </div>
        ))}
        <ul className="absolute inset-0 left-8 flex items-end gap-[2px]">
          {series.map((s, i) => (
            <li
              key={s.key}
              className="relative flex h-full flex-1 cursor-default items-end"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              tabIndex={0}
              aria-label={`${label(s)}: ${formatETB(s.sales, lang)}, ${s.bills} ${t('rp_bills_n')}`}
            >
              <div className="w-full rounded-t-[4px]" style={{ height: `${(s.sales / top) * 100}%`, minHeight: s.sales ? 2 : 0, background: SERIES, opacity: hover === null || hover === i ? 1 : 0.55 }} />
              {hover === i && (
                <div role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs">
                  <p className="font-semibold">{label(s)}</p>
                  <p className="tabular">{formatETB(s.sales, lang)}</p>
                  <p className="tabular text-muted-foreground">
                    {s.bills} {t('rp_bills_n')}
                  </p>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
      <ul className="ml-8 mt-1 flex gap-[2px]" aria-hidden="true">
        {series.map((s, i) => (
          <li key={s.key} className="flex-1 truncate text-center text-[10px] text-muted-foreground">
            {i % every === 0 ? label(s) : ''}
          </li>
        ))}
      </ul>
      <table className="sr-only">
        <caption>{t('rp_sales_time')}</caption>
        <tbody>
          {series.map((s) => (
            <tr key={s.key}>
              <th scope="row">{label(s)}</th>
              <td>{formatETB(s.sales, lang)}</td>
              <td>
                {s.bills} {t('rp_bills_n')}
              </td>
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

export default function Manager() {
  const { t, pick, lang } = useLang()
  const store = useStore()
  const floorCounts = store.tables.reduce((counts, table) => {
    const status = store.floorStatus(table.id)
    counts[status] = (counts[status] ?? 0) + 1
    return counts
  }, {})
  const [days, setDays] = useState(1)
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!backendOn) return
    let live = true
    setError('')
    const load = () => call('/gebeta/report', { days }).then((r) => live && setReport(r), (e) => live && setError(e.message))
    load()
    const id = setInterval(load, 30000)
    return () => {
      live = false
      clearInterval(id)
    }
  }, [days])

  const r = backendOn ? report : demoReport(store)
  const periods = [
    [1, t('rp_today')],
    [7, t('rp_7')],
    [30, t('rp_30')],
  ]
  const money = (v) => formatETB(v ?? 0, lang)
  const methodTotal = r ? r.methods.cash + r.methods.digital : 0
  const topRevenue = r?.best[0]?.revenue || 1

  return (
    <div className="manager-dashboard">
      <PageHeader title={t('m_title')} desc={t('m_desc')}>
        {backendOn && (
          <div role="radiogroup" aria-label={t('rp_period')} className="manager-period clay-inset inline-flex rounded-xl p-1">
            {periods.map(([d, label]) => (
              <button
                key={d}
                role="radio"
                aria-checked={days === d}
                onClick={() => setDays(d)}
                className={`min-h-10 cursor-pointer rounded-lg px-3 text-sm font-semibold ${days === d ? 'bg-foreground text-white' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </PageHeader>

      {error && (
        <p role="alert" className="manager-message mb-4 flex items-center gap-2 text-sm font-semibold text-primary">
          <AlertTriangle size={15} aria-hidden="true" /> {error}
        </p>
      )}
      {r?.demo && (
        <p className="manager-message mb-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Info size={15} aria-hidden="true" /> {t('rp_demo')}
        </p>
      )}
      {!r && !error && <p className="text-sm text-muted-foreground">{t('tax_loading')}</p>}

      {r && (
        <>
          <div className="manager-kpis grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Kpi icon={TrendingUp} label={t('rp_sales')} value={money(r.kpis.sales)} />
            <Kpi icon={ReceiptText} label={t('rp_bills')} value={r.kpis.bills} />
            <Kpi icon={Wallet} label={t('rp_average')} value={money(r.kpis.average)} />
            <Kpi icon={Percent} label={t('vat_line')} value={money(r.kpis.tax)} />
            <Kpi icon={Clock} label={t('rp_open')} value={r.kpis.open} note={t('rp_open_note')} />
            <Kpi icon={Ban} label={t('rp_rejected')} value={r.kpis.rejected} />
          </div>

          <div className="manager-panels mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card title={t('rp_sales_time')} className="sm:col-span-2" note={days === 1 ? t('rp_by_hour') : t('rp_by_day')}>
              {r.series.length ? <SalesChart series={r.series} hourly={days === 1} /> : <p className="mt-4 text-sm text-muted-foreground">{t('rp_needs_backend')}</p>}
            </Card>

            <Card title={t('rp_occupancy')}>
              <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5" aria-label={t('rp_occupancy')}>
                {['available', 'occupied', 'attention', 'cleaning', 'out'].map((status) => (
                  <span key={status} className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <span className={`h-2 w-2 rounded-full ${FLOOR_STATUS_STYLE[status].split(' ')[0]}`} aria-hidden="true" />
                    {t(`fs_${status}`)} <span className="tabular font-semibold text-foreground">{floorCounts[status] ?? 0}</span>
                  </span>
                ))}
              </div>
              <ul className="manager-table-grid mt-3 grid grid-cols-4 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {store.tables.map((table) => {
                  const status = store.floorStatus(table.id)
                  return (
                    <li key={table.id}>
                      <Link
                        to={`/staff/dine-in?table=${encodeURIComponent(table.id)}`}
                        aria-label={`${t('menu_table')} ${table.name} · ${t(`fs_${status}`)}`}
                        title={`${t('menu_table')} ${table.name} · ${t(`fs_${status}`)}`}
                        className={`manager-table-tile flex min-h-10 items-center justify-center rounded-lg px-2 text-sm font-bold transition-transform hover:-translate-y-0.5 ${FLOOR_STATUS_STYLE[status]}`}
                      >
                        {t('menu_table')} {table.name}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </Card>

            <Card title={t('rp_item_orders')}>
              <div className="mt-3 space-y-3">
                {[
                  [t('rp_most_ordered'), r.mostOrdered],
                  [t('rp_least_ordered'), r.leastOrdered],
                ].map(([label, item]) => (
                  <div key={label} className="rounded-lg border border-border/70 bg-muted/40 px-3 py-2.5">
                    <p className="text-xs font-semibold text-muted-foreground">{label}</p>
                    {item ? (
                      <>
                        <p className="mt-1 truncate font-semibold" title={pick(item.name)}>{pick(item.name)}</p>
                        <p className="mt-0.5 text-sm text-muted-foreground"><span className="tabular font-bold text-foreground">{item.qty}</span> {t('rp_sold')}</p>
                      </>
                    ) : (
                      <p className="mt-1 text-sm text-muted-foreground">{t('rp_nothing')}</p>
                    )}
                  </div>
                ))}
              </div>
            </Card>

            <Card title={t('rp_best')} className="sm:col-span-2" note={t('rp_cost_note')}>
              {r.best.length ? (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[480px] text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="py-1.5 font-semibold">{t('rp_dish')}</th>
                        <th className="py-1.5 text-right font-semibold">{t('rp_sold')}</th>
                        <th className="py-1.5 font-semibold">
                          <span className="sr-only">{t('rp_revenue')}</span>
                        </th>
                        <th className="py-1.5 text-right font-semibold">{t('rp_revenue')}</th>
                        <th className="py-1.5 text-right font-semibold">{t('rp_food_cost')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.best.map((b) => (
                        <tr key={b.id} className="border-t border-border/70">
                          <td className="py-2 font-medium">{pick(b.name)}</td>
                          <td className="tabular py-2 text-right">{b.qty}</td>
                          <td className="w-1/4 py-2 pl-3" aria-hidden="true">
                            <div className="h-2 rounded-r-[4px]" style={{ width: `${(b.revenue / topRevenue) * 100}%`, background: SERIES }} />
                          </td>
                          <td className="tabular py-2 text-right font-semibold">{money(b.revenue)}</td>
                          <td className="tabular py-2 text-right text-muted-foreground">
                            {b.costComplete ? `${money(b.foodCost)} · ${Math.round((b.foodCost / b.revenue) * 100)}%` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">{t('rp_nothing')}</p>
              )}
            </Card>

            <Card title={t('rp_payments')}>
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
            </Card>

            <Card title={t('rp_low')}>
              <ul className="mt-3 space-y-2">
                {r.low.length === 0 && <li className="text-sm text-muted-foreground">{t('po_nothing_low')}</li>}
                {r.low.map((l) => (
                  <li key={l.ingredient} className="flex items-center gap-2 text-sm">
                    <AlertTriangle size={16} className="shrink-0 text-warning" aria-hidden="true" />
                    <span className="flex-1 font-medium">{pick(l.name)}</span>
                    <span className="tabular text-muted-foreground">
                      {l.onHand} {t('rp_left')}
                      {l.coming > 0 && ` · +${l.coming} ${t('rp_coming')}`}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>

            {r.kitchen && (
              <Card title={t('rp_kitchen')}>
                <dl className="mt-3 space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <dt className="flex items-center gap-1.5 text-muted-foreground">
                      <ChefHat size={14} aria-hidden="true" /> {t('rp_avg_ready')}
                    </dt>
                    <dd className="tabular font-semibold">{r.kitchen.avgReadyMinutes == null ? '—' : `${r.kitchen.avgReadyMinutes} ${t('minutes')}`}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t('rp_slowest')}</dt>
                    <dd className="tabular">{r.kitchen.slowest == null ? '—' : `${r.kitchen.slowest} ${t('minutes')}`}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t('rp_tickets')}</dt>
                    <dd className="tabular">{r.kitchen.tickets}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t('rp_rejected_k')}</dt>
                    <dd className="tabular">
                      {r.kitchen.rejected} · {r.kitchen.cancelled}
                    </dd>
                  </div>
                </dl>
                {r.kitchen.timed < r.kitchen.tickets && <p className="mt-2 text-xs text-muted-foreground">{t('rp_timed_note')}</p>}
              </Card>
            )}

            {backendOn && (
              <Card title={t('rp_waiters')} className={r.kitchen ? '' : 'lg:col-span-1'}>
                <ul className="mt-3 space-y-2 text-sm">
                  {r.waiters.length === 0 && <li className="text-muted-foreground">{t('rp_nothing')}</li>}
                  {r.waiters.map((w) => (
                    <li key={w.id} className="flex justify-between gap-2">
                      <span className="font-medium">{w.name}</span>
                      <span className="tabular text-muted-foreground">
                        {w.bills} {t('rp_bills_n')} · <span className="font-semibold text-foreground">{money(w.sales)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {backendOn && (
              <Card title={t('rp_corrections')} note={t('rp_corrections_note')}>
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
              </Card>
            )}

            {backendOn && (
              <Card title={t('rp_shifts')} className="sm:col-span-2">
                {r.shifts.length ? (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[480px] text-sm">
                      <thead className="text-left text-xs text-muted-foreground">
                        <tr>
                          <th className="py-1.5 font-semibold">{t('c_shift')}</th>
                          <th className="py-1.5 text-right font-semibold">{t('sh_expected')}</th>
                          <th className="py-1.5 text-right font-semibold">{t('sh_counted')}</th>
                          <th className="py-1.5 text-right font-semibold">{t('sh_difference')}</th>
                        </tr>
                      </thead>
                      <tbody className="tabular">
                        {r.shifts.map((s) => (
                          <tr key={s.id} className="border-t border-border/70">
                            <td className="py-2">
                              <span className="font-mono font-semibold">{s.id}</span>
                              <span className="block text-xs text-muted-foreground">
                                {s.by} · {formatDateTime(s.closedAt, lang)}
                              </span>
                            </td>
                            <td className="py-2 text-right">{money(s.expected)}</td>
                            <td className="py-2 text-right">{money(s.counted)}</td>
                            {/* Shortages show with a minus sign and a word, not by colour alone */}
                            <td className={`py-2 text-right font-semibold ${s.difference < 0 ? 'text-primary' : ''}`}>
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
              </Card>
            )}

            {r.branches.length > 1 && (
              <Card title={t('m_branches')}>
                <ul className="mt-3 space-y-2 text-sm">
                  {r.branches.map((b) => (
                    <li key={b.id} className="flex justify-between">
                      <span className="font-medium">{b.name}</span>
                      <span className="tabular font-semibold">{money(b.sales)}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  )
}
