import { useEffect, useRef } from 'react'
import { Search, ChevronRight, BellRing } from 'lucide-react'
import { useLang, formatETB } from '../../lib/i18n'
import { formatTime } from '../../lib/dates'

// What each order status looks like on the waiter's board
export const orderPill = {
  free: 'bg-stone-100 text-stone-600',
  occupied: 'bg-sky-50 text-sky-700',
  ordering: 'bg-sky-50 text-sky-700',
  kitchen: 'bg-amber-50 text-amber-700',
  ready: 'bg-emerald-50 text-emerald-700',
  bill: 'bg-rose-50 text-rose-700',
  paid: 'bg-emerald-50 text-emerald-800',
}
const servicePill = {
  available: orderPill.free,
  occupied: orderPill.occupied,
  attention: 'bg-amber-50 text-amber-700',
  cleaning: 'bg-stone-100 text-stone-600',
  out: 'bg-rose-50 text-rose-700',
}
const serviceLabel = (status, t) => status === 'available' ? t('tstat_free') : t(`fs_${status}`)
export const orderTone = { ordering: 'text-sky-600', kitchen: 'text-amber-600', ready: 'text-emerald-600', bill: 'text-rose-600', paid: 'text-emerald-700' }
export function countKitchenAndReadyOrders(tickets) {
  let kitchen = 0
  let ready = 0
  for (const ticket of tickets) {
    if (ticket.status === 'ready') ready += 1
    else if (['pending', 'accepted', 'preparing'].includes(ticket.status)) kitchen += 1
  }
  return { kitchen, ready }
}
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

// Search (Ctrl/⌘ K jumps to it), the way to see the tables, and a new order.
export function BoardToolbar({ query, setQuery }) {
  const { t } = useLang()
  const search = useRef(null)
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        search.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <div className="-mx-1 flex flex-col gap-2 px-1 pb-3 pt-2 lg:flex-row lg:items-center lg:gap-3">
        <label className="relative flex items-center rounded-[0.875rem] border border-border bg-white lg:min-w-56 lg:flex-1">
          <span className="sr-only">{t('fp_search')}</span>
          <Search size={18} className="pointer-events-none absolute left-4 text-muted-foreground" aria-hidden="true" />
          <input
            ref={search}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('fp_search')}
            className="h-12 w-full rounded-[0.875rem] border-0 bg-transparent pl-11 pr-16 text-sm outline-none focus:ring-4 focus:ring-[#173f35]/15"
          />
          <kbd className="pointer-events-none absolute right-3 hidden rounded-md bg-muted px-1.5 py-0.5 font-sans text-xs text-muted-foreground sm:block">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
        </label>
      </div>
    </>
  )
}

// One card per table: its latest order and time, what is still due, and the way into its details
// `canOpen`: tables this person serves. Another waiter's table shows only whether it is free and
// whose it is: no orders, no money, nothing to tap.
export function OrderCards({ tables, info, orders, areaLabel, mine, onOpen, canOpen = () => true, ownerName = () => null }) {
  const { t, lang } = useLang()
  if (!tables.length)
    return <p className="rounded-[1rem] border border-dashed border-border bg-white p-10 text-center text-sm font-medium text-muted-foreground">{t('board_none')}</p>
  return (
    <ul className="grid grid-cols-2 gap-2 xl:grid-cols-4">
      {tables.map((x) => {
        const { order, amount, calling, status } = info(x.id)
        const orderIsFree = order === 'free'
        const pillLabel = orderIsFree ? serviceLabel(status, t) : t(`tstat_${order}`)
        const pillTone = orderIsFree ? servicePill[status] : orderPill[order]
        if (!canOpen(x.id)) {
          const owner = ownerName(x.id)
          return (
            <li key={x.id}>
            <article className="flex min-h-24 h-full items-start justify-between gap-1.5 rounded-xl border border-dashed border-border bg-white/60 px-2.5 py-2 sm:items-center sm:gap-2 sm:px-3" aria-label={`${t('menu_table')} ${x.name} · ${t(status === 'available' ? 'fs_available' : 'fs_occupied')}`}>
                <p className="min-w-0">
                  <span className="font-semibold text-sm text-foreground">
                    {t('menu_table')} {x.name}
                  </span>
                  <span className="ml-1.5 text-[11px] text-muted-foreground">{areaLabel(x.area)}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{owner ? `${t('board_served_by')} ${owner}` : t('unassigned')}</span>
                  {calling && <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><BellRing size={13} aria-hidden="true" />{t('stat_calling')}</span>}
                </p>
                <span className={`max-w-[6rem] shrink-0 rounded-full px-2 py-1 text-center text-xs font-semibold leading-tight whitespace-normal ${servicePill[status] ?? servicePill.occupied}`}>{serviceLabel(status, t)}</span>
              </article>
            </li>
          )
        }
        const tableOrders = orders(x.id)
        const latest = tableOrders.at(-1)
        return (
          <li key={x.id}>
            <article
              role="button"
              tabIndex={0}
              aria-label={`${t('menu_table')} ${x.name} · ${t('board_details')}`}
              onClick={() => onOpen(x.id)}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onOpen(x.id)
                }
              }}
              className="flex h-full min-h-28 cursor-pointer flex-col gap-1 rounded-xl bg-white p-2.5 transition-shadow hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary sm:min-h-32 sm:gap-1.5 sm:p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0">
                  <span className="font-semibold text-sm text-foreground">
                    {t('menu_table')} {x.name}
                  </span>
                  <span className="ml-1.5 text-[11px] text-muted-foreground">{areaLabel(x.area)}</span>
                  {mine(x.id) && <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground">{t('board_mine')}</span>}
                </p>
                <span className={`max-w-[6rem] shrink-0 rounded-full px-2 py-1 text-center text-xs font-semibold leading-tight whitespace-normal ${pillTone}`}>{pillLabel}</span>
              </div>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                {latest ? (
                  <>
                    <span className="font-mono">#{latest.id}</span>
                    {latest.createdAt && <span className="tabular">{formatTime(latest.createdAt, lang)}</span>}
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                      {tableOrders.length === 1 ? t('board_one_active_order') : t('board_many_active_orders').replace('{n}', String(tableOrders.length))}
                    </span>
                  </>
                ) : (
                  <span>{t('board_no_orders')}</span>
                )}
                {calling && (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                    <BellRing size={13} aria-hidden="true" /> {t('stat_calling')}
                  </span>
                )}
              </p>
              {x.code && <p className="inline-flex w-fit items-center gap-2 rounded-lg bg-primary/5 px-2.5 py-1 text-xs font-semibold text-primary">
                <span>{t('code_share')}</span>
                <span className="tabular font-black tracking-[0.16em]">{x.code}</span>
              </p>}
              <div className="mt-auto flex items-end justify-between gap-2 pt-1">
                <span className="tabular text-base font-semibold text-foreground">{formatETB(amount, lang)}</span>
                <span className="text-link-forest inline-flex min-h-9 items-center gap-0.5 rounded-lg px-1 text-xs font-medium">
                  {t('board_details')} <ChevronRight size={14} aria-hidden="true" />
                </span>
              </div>
            </article>
          </li>
        )
      })}
    </ul>
  )
}
