import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { BellRing, Flame, CircleCheck, Utensils, ShoppingBag, StickyNote, Eye, UserCog, Check, MessageSquare, Printer, Undo2 } from 'lucide-react'
import { Button, StatusBadge } from '../../components/ui'
import { useLang } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { getSession } from '../../lib/session'
import { stationOf } from '../../lib/data'
import { stationsFor } from '../../lib/roles'
import { PageHeader } from '../../components/StaffChrome'
import { buzz, read } from '../../lib/prefs'
import { ding } from '../../lib/sound'
import { kitchenTicketHtml, printHtml } from '../../lib/print'
import { formatTime } from '../../lib/dates'
import { StationAssign } from './Team'
import KitchenModeSwitch from '../../components/KitchenModeSwitch'

const typeIcon = { dinein: Utensils, takeaway: ShoppingBag }

function printTicket(ticket, { t, pick, lang }) {
  const label = ticket.type === 'dinein' ? `${t('menu_table')} ${ticket.table.slice(1)}` : t('dir_takeaway')
  printHtml(kitchenTicketHtml(ticket, { label, pick, time: formatTime(ticket.createdAt ?? Date.now(), lang) }))
}

function Ticket({ ticket, onMove, readOnly, myStations }) {
  const { t, pick, lang } = useLang()
  const { menu, settings: { stations, lateMinutes } } = useStore()
  const Icon = typeIcon[ticket.type]
  // Seeded demo tickets carry a fixed age; new ones count from when they arrived
  const minutes = ticket.createdAt ? Math.floor((Date.now() - ticket.createdAt) / 60000) : ticket.minutes
  const label = ticket.type === 'dinein' ? `${t('menu_table')} ${ticket.table.slice(1)}` : t('dir_takeaway')

  // Two steps for the kitchen: Accept (the guest then sees it being prepared), then Finished.
  // A dine-in order that is ready is the waiter's to serve; takeaway leaves from the counter.
  const action = {
    pending: ['preparing', t('k_accept'), 'success'],
    accepted: ['ready', t('k_finished'), 'success'],
    preparing: ['ready', t('k_finished'), 'success'],
    ready: ticket.type === 'takeaway' ? ['completed', t('k_handed'), 'secondary'] : null,
  }[ticket.status]

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.15 } }}
      className={`clay p-4 ${ticket.status === 'pending' ? 'ring-2 ring-warning/40' : ''}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
        <div className="min-w-0">
          <p className="whitespace-nowrap text-lg font-extrabold">{ticket.id}</p>
          <p className="flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-muted-foreground">
            <Icon size={15} aria-hidden="true" /> {label}
          </p>
        </div>
        <div className="ml-auto flex shrink-0 flex-col items-end gap-1">
          <StatusBadge status={ticket.status} />
          <span className={`tabular text-xs font-bold ${minutes >= lateMinutes ? 'text-primary' : 'text-muted-foreground'}`}>
            {minutes} {t('k_ago')}
          </span>
          <button onClick={() => printTicket(ticket, { t, pick, lang })} aria-label={`${t('k_print')} ${ticket.id}`} title={t('k_print')} className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted print:hidden">
            <Printer size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
      <ul className="mt-3 space-y-1.5 border-t border-border pt-3">
        {ticket.items.map((it, i) => {
          const station = stationOf(menu, it.name, stations)
          // Lines for another station stay visible for context but are dimmed
          const other = myStations && !myStations.includes(station)
          return (
            <li key={i} className={`flex gap-2 ${other ? 'opacity-40' : ''}`}>
              <span className="tabular w-7 shrink-0 font-extrabold text-primary">{it.qty}×</span>
              <span className="min-w-0">
                <span className="font-semibold">{pick(it.name)}</span>
                {it.option && <span className="text-muted-foreground"> · {pick(it.option)}</span>}
                {other && <span className="block text-xs text-muted-foreground">{pick(stations.find((s) => s.id === station)?.name)}</span>}
                {it.note && (
                  <span className="mt-1 flex items-start gap-1.5 rounded-lg bg-accent-soft px-2 py-1 text-sm font-semibold text-accent">
                    <MessageSquare size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> “{it.note}”
                  </span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
      {ticket.note && (
        <p className="mt-3 flex gap-2 rounded-lg bg-accent-soft px-3 py-2 text-sm font-semibold text-accent">
          <StickyNote size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {pick(ticket.note)}
        </p>
      )}
      {!readOnly && ticket.status === 'rejected' && (
        <div className="mt-4">
          <Button variant="secondary" className="w-full" disabled={!ticket.rejectedFromStatus} onClick={() => onMove(ticket, ticket.rejectedFromStatus)}>
            <Undo2 size={16} aria-hidden="true" /> {t('k_undo_reject')}
          </Button>
          {!ticket.rejectedFromStatus && <p className="mt-2 text-xs text-muted-foreground">{t('k_undo_unavailable')}</p>}
        </div>
      )}
      {!readOnly && action && (
        <div className="mt-4">
          <Button variant={action[2]} className="w-full" onClick={() => onMove(ticket, action[0])}>
            {action[0] === 'ready' && <Check size={17} aria-hidden="true" />} {action[1]}
          </Button>
          {/* Rejecting is rare (something ran out), so it is a quiet link under Accept */}
          {ticket.status === 'pending' && (
            <button onClick={() => onMove(ticket, 'rejected')} className="mt-2 min-h-9 w-full cursor-pointer rounded-lg text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-danger">
              {t('k_reject')}
            </button>
          )}
        </div>
      )}
    </motion.article>
  )
}

export default function Kitchen() {
  const { t, pick, lang } = useLang()
  const { tickets, moveTicket, stations: assigned, menu, offline, settings: { stations } } = useStore()
  const session = getSession()
  // Only kitchen workers and baristas act on tickets; a manager watches the status
  const isBarista = session.roles.includes('barista')
  const isCook = session.roles.includes('kitchen') || isBarista
  const readOnly = !isCook
  // A cook with no stations yet sees everything: no order may go unseen because nobody set them up.
  // A barista starts on the drinks.
  const own = isCook ? stationsFor(session, assigned, stations) : []
  const myStations = own.length ? own : null
  // Accept takes a new order straight to "preparing". The server only lets a new order become
  // "accepted" first, so one tap sends both steps, in order.
  const move = async (ticket, next) => {
    if (ticket.status === 'pending' && next === 'preparing') {
      await moveTicket(ticket.id, 'accepted')
      return moveTicket(ticket.id, 'preparing')
    }
    return moveTicket(ticket.id, next)
  }
  const [tab, setTab] = useState('pending')
  const pendingTabScroll = useRef(false)
  const columnRefs = useRef({})
  const [assigning, setAssigning] = useState(false)
  const [filter, setFilter] = useState('all')

  // Workers see tickets with work for their stations; the manager can filter by station
  const visible = tickets.filter((tk) => {
    const st = tk.items.map((i) => stationOf(menu, i.name, stations))
    if (myStations) return st.some((s) => myStations.includes(s))
    return filter === 'all' || st.includes(filter)
  })

  // New tickets ring on kitchen devices, not on the manager's read-only kitchen view.
  // Only orders that arrive after the screen opened, and only this cook's.
  const seen = useRef(null)
  useEffect(() => {
    const waiting = visible.filter((tk) => tk.status === 'pending')
    if (seen.current === null) {
      seen.current = new Set(waiting.map((tk) => tk.id))
      return
    }
    const fresh = waiting.filter((tk) => !seen.current.has(tk.id))
    if (!fresh.length) return
    fresh.forEach((tk) => seen.current.add(tk.id))
    if (isCook) {
      ding(3)
      buzz([200, 100, 200])
    }
    if (isCook && read().autoPrint) fresh.forEach((tk) => printTicket(tk, { t, pick, lang }))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the tickets change
  }, [tickets])

  const columns = [
    ['pending', t('k_pending'), ['pending']],
    ['active', t('k_active'), ['accepted', 'preparing']],
    ['ready', t('k_ready'), ['ready']],
    ['rejected', t('k_rejected'), ['rejected']],
  ]

  const count = (statuses) => visible.filter((tk) => statuses.includes(tk.status)).length

  useEffect(() => {
    if (!pendingTabScroll.current) return
    pendingTabScroll.current = false
    columnRefs.current[tab]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [tab])

  const goToColumn = (key) => {
    if (tab === key) {
      columnRefs.current[key]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    pendingTabScroll.current = true
    setTab(key)
  }

  return (
    <>
      <PageHeader
        title={t(isBarista ? 'b_title' : 'k_title')}
        desc={isBarista ? t('b_desc') : isCook ? t('k_desc_cook') : t('k_desc_mgr')}
        stats={[
          { label: t('k_pending'), value: count(['pending']), alert: count(['pending']) > 0, icon: BellRing, onClick: () => goToColumn('pending') },
          { label: t('stat_cooking'), value: count(['accepted', 'preparing']), icon: Flame, tone: 'text-warning', onClick: () => goToColumn('active') },
          { label: t('k_ready'), value: count(['ready']), icon: CircleCheck, tone: 'text-success', onClick: () => goToColumn('ready') },
        ]}
      />
      <KitchenModeSwitch active="queue" pending={count(['pending'])} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {readOnly && !assigning && (
            <Button variant="secondary" onClick={() => setAssigning(true)}>
              <UserCog size={17} aria-hidden="true" /> {t('kw_assign')}
            </Button>
          )}
        </div>
      </div>

      {isCook && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-muted-foreground">{t('kw_yours')}:</span>
          {myStations ? (
            myStations.map((id) => (
              <span key={id} className="rounded-full bg-success-soft px-3 py-1 font-bold text-success">
                {pick(stations.find((s) => s.id === id)?.name)}
              </span>
            ))
          ) : (
            <span className="font-semibold text-warning">{t('kw_none')}</span>
          )}
        </p>
      )}

      {readOnly && (
        <>
          <p className="mt-3 flex items-center gap-2 rounded-xl bg-info-soft px-4 py-3 text-sm font-semibold text-info">
            <Eye size={17} className="shrink-0" aria-hidden="true" /> {t('kw_view_only')}
          </p>
          <AnimatePresence>
            {assigning && (
              <motion.section initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <div className="mt-4 rounded-2xl border-2 border-foreground/10 bg-muted p-4">
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold text-muted-foreground">{t('kw_hint')}</p>
                    <Button size="sm" variant="dark" className="shrink-0" onClick={() => setAssigning(false)}>
                      <Check size={16} aria-hidden="true" /> {t('assign_done')}
                    </Button>
                  </div>
                  <StationAssign />
                </div>
              </motion.section>
            )}
          </AnimatePresence>
          <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label={t('kw_types')}>
            {[{ id: 'all', name: { en: t('menu_all'), am: t('menu_all') } }, ...stations].map((st) => (
              <button
                key={st.id}
                onClick={() => setFilter(st.id)}
                aria-pressed={filter === st.id}
                className={`min-h-11 shrink-0 cursor-pointer rounded-full px-4 text-sm font-bold ${filter === st.id ? 'bg-foreground text-white' : 'bg-card text-muted-foreground'}`}
              >
                {pick(st.name)}
              </button>
            ))}
          </div>
        </>
      )}

      <AnimatePresence>
        {offline && (
          <motion.p
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            role="status"
            className="mt-4 overflow-hidden rounded-xl bg-warning-soft px-4 py-3 font-semibold text-warning"
          >
            {t('k_offline')}
          </motion.p>
        )}
      </AnimatePresence>

      {/* Phones: one column at a time behind tabs. Tablets and up: all three side by side. */}
      <div role="tablist" className="glass sticky top-16 z-20 -mx-4 mt-4 grid grid-cols-4 gap-1 rounded-none border-x-0 px-4 py-2 md:hidden">
        {columns.map(([key, title, statuses]) => {
          const n = visible.filter((tk) => statuses.includes(tk.status)).length
          return (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`flex min-h-12 cursor-pointer flex-col items-center justify-center rounded-xl px-1 text-xs font-bold leading-tight ${tab === key ? 'bg-foreground text-white' : 'bg-card text-muted-foreground'}`}
            >
              <span className="text-center">{title}</span>
              <span className="tabular text-base">{n}</span>
            </button>
          )
        })}
      </div>

      <div className="mt-4 grid gap-4 md:mt-6 md:grid-cols-2 xl:grid-cols-4 lg:gap-5">
        {columns.map(([key, title, statuses]) => {
          const list = visible.filter((tk) => statuses.includes(tk.status))
          return (
            <section key={key} ref={(node) => { columnRefs.current[key] = node }} aria-labelledby={`col-${key}`} className={`glass min-w-0 scroll-mt-24 rounded-[1.75rem] p-2 sm:p-3 ${tab === key ? '' : 'hidden md:block'}`}>
              <h2 id={`col-${key}`} className="hidden items-center justify-between px-1 pb-3 font-bold md:flex">
                {title}
                <span className="tabular grid h-7 min-w-7 place-items-center rounded-full bg-card px-2 text-sm">{list.length}</span>
              </h2>
              <div className="space-y-3">
                <AnimatePresence mode="popLayout">
                  {list.map((tk) => (
                    <Ticket key={tk.id} ticket={tk} onMove={move} readOnly={readOnly} myStations={myStations} />
                  ))}
                </AnimatePresence>
                {list.length === 0 && <p className="px-1 py-6 text-center text-sm text-muted-foreground">{t('k_empty')}</p>}
              </div>
            </section>
          )
        })}
      </div>
    </>
  )
}
