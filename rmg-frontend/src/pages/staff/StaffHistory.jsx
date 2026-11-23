import { useEffect, useState } from 'react'
import { Banknote, Smartphone, Clock3, CircleCheck, ChefHat, Printer, Download } from 'lucide-react'
import { PageHeader } from '../../components/StaffChrome'
import { useLang, formatETB } from '../../lib/i18n'
import { backendOn, staffHistory } from '../../lib/odoo'
import { formatDateTime } from '../../lib/dates'
import { getSession } from '../../lib/session'
import { useStore } from '../../lib/store'
import { downloadPaymentReceipt, printPaymentReceipt } from '../../lib/paymentReceipt'
import { Skeleton } from '../../components/ui'

const ticketStatuses = {
  pending: 'status_pending', accepted: 'k_active', preparing: 'stat_cooking',
  ready: 'k_ready', completed: 'k_finished', rejected: 'k_rejected', cancelled: 'hist_cancelled',
}

export default function StaffHistory() {
  const { t, pick, lang } = useLang()
  const { tax } = useStore()
  const session = getSession()
  const isWaiter = session?.roles.includes('waiter') && !session?.roles.includes('cashier')
  const isKitchen = !isWaiter && !session?.roles.includes('cashier') && session?.roles.some((role) => ['kitchen', 'barista'].includes(role))
  const [days, setDays] = useState(30)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [receiptOpen, setReceiptOpen] = useState(null)
  const [expandedTickets, setExpandedTickets] = useState(() => new Set())
  const [expandedPayments, setExpandedPayments] = useState(() => new Set())

  useEffect(() => {
    let active = true
    setLoading(true)
    if (!backendOn) {
      setData(null)
      setError('')
      setLoading(false)
      return () => { active = false }
    }
    staffHistory(days).then((result) => {
      if (!active) return
      setData(result)
      setError('')
    }, (failure) => active && setError(failure.message || t('acc_failed')))
      .finally(() => active && setLoading(false))
    return () => { active = false }
  }, [days, t])

  const title = t('app_history')
  const isTicketHistory = data?.kind === 'waiter' || data?.kind === 'kitchen'
  const entries = isTicketHistory ? data.tickets ?? [] : data?.payments ?? []
  const tips = isWaiter ? data?.tips ?? [] : []
  const tipTotal = tips.reduce((sum, tip) => sum + (tip.tip ?? 0), 0)
  const date = (value) => value ? formatDateTime(value, lang) : null
  const statusLabel = (status) => t(ticketStatuses[status] ?? 'k_pending')

  return (
    <>
      <PageHeader title={title} desc={isWaiter ? t('hist_waiter_desc') : isKitchen ? t('hist_kitchen_desc') : t('hist_cashier_desc')} />
      <section className="clay mt-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold">{isWaiter ? t('hist_waiter_title') : isKitchen ? t('hist_kitchen_title') : t('hist_cashier_title')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('hist_period_desc')}</p>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold">
            {t('hist_period')}
            <select value={days} onChange={(event) => setDays(Number(event.target.value))} className="clay-sm min-h-10 rounded-lg px-3">
              <option value={1}>{t('rp_today')}</option>
              <option value={0}>{t('hist_yesterday')}</option>
              <option value={3}>{t('hist_3_days')}</option>
              {[7, 30, 90].map((period) => <option key={period} value={period}>{t('hist_days').replace('{n}', String(period))}</option>)}
            </select>
          </label>
        </div>

        {!backendOn ? (
          <p className="mt-5 rounded-xl bg-muted p-4 text-sm text-muted-foreground">{t('hist_backend_required')}</p>
        ) : loading ? (
          <div role="status" aria-label={t('tax_loading')} className="mt-5 divide-y divide-border">{[0, 1, 2, 3].map((item) => <div key={item} className="flex items-center gap-3 py-4"><Skeleton className="h-10 w-10 shrink-0 rounded-full" /><div className="flex-1"><Skeleton className="h-4 w-1/3" /><Skeleton className="mt-2 h-3 w-2/3" /></div><Skeleton className="h-6 w-20" /></div>)}</div>
        ) : error ? (
          <p role="alert" className="mt-5 rounded-xl bg-danger-soft p-4 text-sm font-semibold text-primary">{error}</p>
        ) : entries.length === 0 && tips.length === 0 ? (
          <p className="mt-5 rounded-xl bg-muted p-4 text-sm text-muted-foreground">{t('hist_empty')}</p>
        ) : isTicketHistory ? (
          <>
            {tips.length > 0 && <section className="mt-4 rounded-xl border border-border bg-success-soft/40 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-bold">{t('hist_tips_total')}</h3>
                <span className="tabular text-lg font-bold text-success">{formatETB(tipTotal / 100, lang)}</span>
              </div>
              <ul className="mt-2 divide-y divide-border">
                {tips.map((tip, index) => <li key={`${tip.bill}-${tip.at}-${index}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="text-muted-foreground">{tip.bill}{tip.table ? ` · ${tip.table}` : ''}{tip.at ? ` · ${date(tip.at)}` : ''}</span>
                  <span className="tabular font-semibold text-success">{formatETB((tip.tip ?? 0) / 100, lang)}</span>
                </li>)}
              </ul>
            </section>}
            {entries.length > 0 && <ul className="mt-4 divide-y divide-border">
              {entries.map((ticket) => {
              const expanded = expandedTickets.has(ticket.id)
              const ticketItems = ticket.items ?? []
              const storedTicketTotal = Number(ticket.totalPrice)
              const ticketTotal = ticket.totalPrice != null && Number.isFinite(storedTicketTotal) ? storedTicketTotal : ticketItems.reduce((sum, item) => {
                const quantity = Number(item.qty) || 1
                const total = Number(item.totalPrice)
                const unit = Number(item.unitPrice ?? item.price)
                return sum + (Number.isFinite(total) ? total : Number.isFinite(unit) ? unit * quantity : 0)
              }, 0)
              const hasTicketTotal = (ticket.totalPrice != null && Number.isFinite(storedTicketTotal)) || (ticketItems.length > 0 && ticketItems.every((item) => (item.totalPrice != null && Number.isFinite(Number(item.totalPrice))) || ((item.unitPrice ?? item.price) != null && Number.isFinite(Number(item.unitPrice ?? item.price)))))
              const milestones = [
                [t('hist_order_sent'), ticket.createdAt],
                [t('hist_kitchen_accepted'), ticket.acceptedAt],
                [t('hist_ready_time'), ticket.readyAt],
                [t('hist_completed_time'), ticket.completedAt],
                ...(!ticket.completedAt && ticket.updatedAt ? [[t('hist_last_update'), ticket.updatedAt]] : []),
              ].filter(([, value]) => value)
              return (
                <li key={ticket.id} className="py-4">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                    <div className="flex min-w-0 items-start gap-3">
                      <ChefHat size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block font-semibold">{ticket.table || t('work_no_table')}</span>
                        {(ticket.items ?? []).length > 0 ? (
                          <span className="mt-1 grid gap-1.5">
                            {ticket.items.map((item, itemIndex) => {
                              const quantity = Number(item.qty) || 1
                              const itemName = pick(item.name) || t('hist_no_items')
                              const options = [item.option && pick(item.option), ...(item.extras ?? []).map((extra) => pick(extra.name))].filter(Boolean)
                              return (
                                <span key={`${ticket.id}-item-${itemIndex}`} className="block text-sm">
                                  <span className="min-w-0 text-muted-foreground">{quantity}× {itemName}{options.length > 0 ? ` · ${options.join(', ')}` : ''}</span>
                                </span>
                              )
                            })}
                          </span>
                        ) : <span className="block text-sm text-muted-foreground">{ticket.note || t('hist_no_items')}</span>}
                        {hasTicketTotal && <span className="mt-1 block tabular text-sm font-bold text-foreground">{t('t_total')}: {formatETB(ticketTotal, lang)}</span>}
                      </span>
                    </div>
                    <div className="flex min-w-0 flex-col items-end gap-1">
                      <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">{statusLabel(ticket.status)}</span>
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setExpandedTickets((current) => {
                          const next = new Set(current)
                          if (next.has(ticket.id)) next.delete(ticket.id)
                          else next.add(ticket.id)
                          return next
                        })}
                        className="text-link-forest min-h-9 cursor-pointer whitespace-nowrap rounded-lg px-2 text-xs font-semibold hover:bg-primary/5"
                      >
                        {t(expanded ? 'hist_see_less' : 'hist_see_more')}
                      </button>
                    </div>
                  </div>
                  {expanded && <div className="ml-8 mt-2 space-y-2">
                    <p className="text-xs text-muted-foreground">{t('hist_order_id')}: {ticket.id}</p>
                    {(ticket.partyLabel || ticket.table) && <p className="text-sm font-semibold">{ticket.table || t('work_no_table')}{ticket.partyLabel ? ` · ${ticket.partyLabel}` : ''}</p>}
                    {ticket.note && <p className="text-sm text-muted-foreground">{ticket.note}</p>}
                    {(ticket.items ?? []).some((item) => item.note) && <ul className="space-y-1 text-xs text-muted-foreground">
                      {ticket.items.filter((item) => item.note).map((item, itemIndex) => <li key={`${ticket.id}-note-${itemIndex}`}>{pick(item.name)}: {item.note}</li>)}
                    </ul>}
                    <ol className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      {milestones.map(([label, value]) => <li key={label}><span className="font-semibold text-foreground">{label}:</span> {date(value)}</li>)}
                    </ol>
                  </div>}
                </li>
              )
              })}
            </ul>}
          </>
        ) : (
          <ul className="mt-4 divide-y divide-border">
            {entries.map((payment, index) => {
              const expanded = expandedPayments.has(payment.key)
              return (
              <li key={`${payment.key}-${index}`} className="py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-3">
                    {payment.method === 'cash' ? <Banknote size={18} className="shrink-0 text-success" aria-hidden="true" /> : <Smartphone size={18} className="shrink-0 text-info" aria-hidden="true" />}
                    <span className="min-w-0">
                      <span className="block font-semibold">{payment.bill}{payment.table ? ` · ${payment.table}` : ''} · {payment.method === 'cash' ? t('set_cash_method') : t('set_digital_method')}</span>
                      {payment.tip > 0 && <span className="block text-xs font-semibold text-success">{t('tip_for_waiter')}: {formatETB((payment.tip ?? 0) / 100, lang)}</span>}
                      {payment.ref && <span className="block text-xs text-muted-foreground">{t('pay_ref')}: {payment.ref}</span>}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="tabular font-bold">{formatETB((payment.amount ?? 0) / 100, lang)}</span>
                    <span className={`rounded-full px-2 py-1 text-xs font-bold ${payment.status === 'confirmed' ? 'bg-success-soft text-success' : payment.status === 'reversed' || payment.status === 'void' ? 'bg-danger-soft text-primary' : 'bg-warning-soft text-warning'}`}>
                      {t(({ confirmed: 'c_confirmed', initiated: 'c_initiated', void: 'notify_status_failed', reversed: 'c_reversed' })[payment.status] ?? 'c_initiated')}
                    </span>
                  </span>
                </div>
                {(payment.items ?? []).length > 0 && <div className="ml-8 mt-2">
                  <button type="button" aria-expanded={expanded} onClick={() => setExpandedPayments((current) => {
                    const next = new Set(current)
                    if (next.has(payment.key)) next.delete(payment.key)
                    else next.add(payment.key)
                    return next
                  })} className="text-link-forest min-h-9 cursor-pointer rounded-lg px-2 text-xs font-semibold hover:bg-primary/5">
                    {t(expanded ? 'hist_see_less' : 'hist_see_more')}
                  </button>
                  {expanded && <ul className="mt-1 divide-y divide-border rounded-lg bg-muted/60 px-3">
                    {payment.items.map((item, itemIndex) => <li key={`${payment.key}-item-${itemIndex}`} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                      <span className="text-muted-foreground">{Number(item.qty) || 1}× {pick(item.name)}</span>
                      <span className="tabular font-semibold">{formatETB(Number(item.price) || 0, lang)}</span>
                    </li>)}
                  </ul>}
                </div>}
                <div className="ml-8 mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {payment.createdAt && <span><Clock3 size={12} className="mr-1 inline" aria-hidden="true" />{t('hist_payment_recorded')}: {date(payment.createdAt)}</span>}
                  {payment.confirmedAt && <span><CircleCheck size={12} className="mr-1 inline text-success" aria-hidden="true" />{t('hist_payment_confirmed')}: {date(payment.confirmedAt)}</span>}
                  {payment.reversedAt && <span>{t('hist_payment_reversed')}: {date(payment.reversedAt)}</span>}
                </div>
                {payment.status === 'confirmed' && <div className="ml-8 mt-2">
                  <button type="button" className="text-link-forest min-h-9 cursor-pointer text-sm font-semibold underline underline-offset-2" aria-expanded={receiptOpen === payment.key} onClick={() => setReceiptOpen((current) => current === payment.key ? null : payment.key)}>
                    {t('hist_view_receipt')}
                  </button>
                  {receiptOpen === payment.key && <div className="mt-2 max-w-md rounded-xl border border-border bg-card p-4 text-sm">
                    <h3 className="font-bold">{t('rc_receipt')}</h3>
                    <p className="mt-2">{t('rc_bill')}: {payment.bill}{payment.table ? ` · ${payment.table}` : ''}</p>
                    <p>{t('c_payment_method')}: {payment.method === 'cash' ? t('set_cash_method') : t('set_digital_method')}</p>
                    <p>{t('c_paid')}: <strong>{formatETB((payment.amount ?? 0) / 100, lang)}</strong></p>
                    {payment.ref && <p>{t('pay_ref')}: {payment.ref}</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-3 font-semibold hover:bg-muted" onClick={() => printPaymentReceipt({ billLabel: payment.bill, billId: payment.key, amount: formatETB((payment.amount ?? 0) / 100, lang), method: payment.method === 'cash' ? t('set_cash_method') : t('set_digital_method'), reference: payment.ref, seller: tax.seller?.name, branch: tax.seller?.branch, tin: tax.seller?.tin, labels: { receipt: t('rc_receipt'), bill: t('rc_bill'), amount: t('c_paid'), method: t('c_payment_method'), reference: t('pay_ref'), confirmed: t('c_confirmed') } })}><Printer size={14} aria-hidden="true" />{t('qr_print')}</button>
                      <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-3 font-semibold hover:bg-muted" onClick={() => downloadPaymentReceipt({ billLabel: payment.bill, billId: payment.key, amount: formatETB((payment.amount ?? 0) / 100, lang), method: payment.method === 'cash' ? t('set_cash_method') : t('set_digital_method'), reference: payment.ref, seller: tax.seller?.name, branch: tax.seller?.branch, tin: tax.seller?.tin, labels: { receipt: t('rc_receipt'), bill: t('rc_bill'), amount: t('c_paid'), method: t('c_payment_method'), reference: t('pay_ref'), confirmed: t('c_confirmed') } }, `${payment.bill}-${payment.key}`)}><Download size={14} aria-hidden="true" />{t('qr_download')}</button>
                    </div>
                  </div>}
                </div>}
              </li>
              )
            })}
          </ul>
        )}
      </section>
    </>
  )
}
