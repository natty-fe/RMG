import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { Search, LayoutGrid, Map as MapIcon, ChevronRight, BellRing, PlusCircle, CircleSlash } from 'lucide-react'
import { useLang, formatETB } from '../../lib/i18n'
import { formatTime } from '../../lib/dates'

// What each order status looks like on the waiter's board
export const orderPill = {
  free: 'bg-stone-100 text-stone-600',
  ordering: 'bg-sky-50 text-sky-700',
  kitchen: 'bg-amber-50 text-amber-700',
  ready: 'bg-emerald-50 text-emerald-700',
  bill: 'bg-rose-50 text-rose-700',
  paid: 'bg-emerald-50 text-emerald-800',
}
export const orderTone = { ordering: 'text-sky-600', kitchen: 'text-amber-600', ready: 'text-emerald-600', bill: 'text-rose-600', paid: 'text-emerald-700' }
export const orderFilters = ['all', 'ordering', 'kitchen', 'ready', 'bill']

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

// Stays at the top while the cards scroll: what to show (with how many), the search box
// (Ctrl/⌘ K jumps to it), the way to see the tables, and a new order
export function BoardToolbar({ filter, setFilter, counts, query, setQuery, mode, setMode, onNew }) {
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
      <div className="board-toolbar sticky top-0 z-20 -mx-1 sm:top-[7.5rem] flex flex-col gap-2 bg-[#f4f5f7] px-1 pb-3 pt-2 lg:flex-row lg:gap-3">
        <div role="tablist" aria-label={t('board_status')} className="flex min-w-0 gap-1 overflow-x-auto rounded-[0.875rem] border border-border bg-white p-1 lg:flex-[2] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {orderFilters.map((id) => (
            <button
              key={id}
              role="tab"
              aria-selected={filter === id}
              onClick={() => setFilter(id)}
              className={`board-tab relative flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[0.625rem] px-3 text-sm ${filter === id ? 'font-semibold text-[#173f35]' : 'text-foreground hover:bg-muted'}`}
            >
              {filter === id && <motion.span layoutId="board-tab" className="absolute inset-0 rounded-[0.625rem] bg-[#e6f0eb]" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
              <span className="relative">{id === 'all' ? t('board_all') : t(`tstat_${id}`)}</span>
              <span className={`tabular relative grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-xs font-semibold ${counts[id] ? 'bg-[#173f35] text-white' : 'bg-muted text-muted-foreground'}`}>{counts[id] ?? 0}</span>
            </button>
          ))}
        </div>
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
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <button onClick={onNew} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[0.75rem] bg-gradient-to-r from-[#173f35] to-[#2c6b55] px-4 text-sm font-semibold text-white hover:brightness-110">
          <PlusCircle size={17} aria-hidden="true" /> {t('t_add_order')}
        </button>
        <div role="tablist" aria-label={t('fp_view')} className="flex gap-1 rounded-[0.75rem] border border-border bg-white p-1">
          {[
            ['cards', t('board_cards'), LayoutGrid],
            ['floor', t('fp_floor'), MapIcon],
            ['unavailable', t('na_tab'), CircleSlash],
          ].map(([id, label, Icon]) => (
            <button
              key={id}
              role="tab"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={`board-view inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-[0.5rem] px-2.5 text-sm sm:gap-2 sm:px-3 ${mode === id ? 'font-semibold' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <Icon size={17} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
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
    <ul className="grid gap-3 md:grid-cols-2">
      {tables.map((x) => {
        const { order, amount, calling, status } = info(x.id)
        if (!canOpen(x.id)) {
          const free = status === 'available'
          const owner = ownerName(x.id)
          return (
            <li key={x.id}>
              <article className="flex h-full items-center justify-between gap-3 rounded-[1rem] border border-dashed border-border bg-white/60 px-5 py-4" aria-label={`${t('menu_table')} ${x.name} · ${t(free ? 'fs_available' : 'fs_occupied')}`}>
                <p className="min-w-0">
                  <span className="font-semibold text-foreground">
                    {t('menu_table')} {x.name}
                  </span>
                  <span className="ml-2 text-xs text-muted-foreground">{areaLabel(x.area)}</span>
                  <span className="block truncate text-xs text-muted-foreground">{owner ? `${t('board_served_by')} ${owner}` : t('unassigned')}</span>
                  {calling && <span className="mt-2 inline-flex items-center gap-1 font-semibold text-amber-700"><BellRing size={14} aria-hidden="true" />{t('stat_calling')}</span>}
                </p>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${free ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground'}`}>{t(free ? 'fs_available' : 'fs_occupied')}</span>
              </article>
            </li>
          )
        }
        const latest = orders(x.id).at(-1)
        return (
          <li key={x.id}>
            <article className="flex h-full flex-col gap-2 rounded-[1rem] bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0">
                  <span className="font-semibold text-foreground">
                    {t('menu_table')} {x.name}
                  </span>
                  <span className="ml-2 text-xs text-muted-foreground">{areaLabel(x.area)}</span>
                  {mine(x.id) && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">{t('board_mine')}</span>}
                </p>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${orderPill[order]}`}>{t(`tstat_${order}`)}</span>
              </div>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                {latest ? (
                  <>
                    <span className="font-mono text-xs">#{latest.id}</span>
                    {latest.createdAt && <span className="tabular">{formatTime(latest.createdAt, lang)}</span>}
                  </>
                ) : (
                  <span>{t('board_no_orders')}</span>
                )}
                {calling && (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                    <BellRing size={14} aria-hidden="true" /> {t('stat_calling')}
                  </span>
                )}
              </p>
              <div className="mt-auto flex items-end justify-between gap-3 pt-1">
                <span className="tabular text-xl font-semibold text-foreground">{formatETB(amount, lang)}</span>
                <button onClick={() => onOpen(x.id)} className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-lg px-1 text-sm font-medium text-foreground hover:text-[#173f35]">
                  {t('board_details')} <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            </article>
          </li>
        )
      })}
    </ul>
  )
}
