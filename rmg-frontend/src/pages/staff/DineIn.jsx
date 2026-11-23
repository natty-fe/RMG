import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { ClipboardList, ChefHat, BellRing, ConciergeBell, Users, X, Send, Plus, PlusCircle, Minus, CircleCheck, Receipt, Sparkles, UserCog, Check, Smartphone, AlertTriangle, LayoutGrid, Search, Map as MapIcon, List, Layers, Move, MoveRight, Ban, Unlink, Undo2, MoreHorizontal, ChevronDown } from 'lucide-react'
import { Button, StatusBadge } from '../../components/ui'
import { useLang, formatETB } from '../../lib/i18n'
import { useStore, billDue, confirmedPaid, fromCents, areaName } from '../../lib/store'
import { FloorCanvas, useLayoutDraft, pendingLayout, floorStatuses, floorStyle, TableList, ManagerPanel, TableFormModal, AreasModal, QuickActionModal, EditBar } from './FloorPlan'
import { useDialog } from '../../lib/useDialog'
import { BillTaxLines } from './TaxReceipts'
import { dishOut } from '../../lib/stock'
import UnavailableBoard from '../../components/UnavailableBoard'
import { getSession, waiters, staffName } from '../../lib/session'
import Cashier, { BillDetail } from './Cashier'
import { PageHeader } from '../../components/StaffChrome'
import Avatar from '../../components/Avatar'
import { BoardToolbar, OrderCards, countKitchenAndReadyOrders, orderTone } from './WaiterBoard'

const statusStyle = {
  free: { card: 'bg-card border-white', ring: '', chip: 'bg-white text-muted-foreground', dot: 'bg-stone-300', text: 'text-muted-foreground' },
  occupied: { card: 'bg-info-soft border-info/40', ring: 'ring-4 ring-sky-300', chip: 'bg-info-soft text-info', dot: 'bg-info', text: 'text-info' },
  ordering: { card: 'bg-info-soft border-info/40', ring: 'ring-4 ring-sky-400', chip: 'bg-info text-white', dot: 'bg-info', text: 'text-info' },
  kitchen: { card: 'bg-warning-soft border-warning/40', ring: 'ring-4 ring-amber-400', chip: 'bg-warning text-white', dot: 'bg-warning', text: 'text-warning' },
  ready: { card: 'bg-success-soft border-success/50', ring: 'ring-4 ring-emerald-400', chip: 'bg-success text-white', dot: 'bg-success', text: 'text-success' },
  bill: { card: 'bg-danger-soft border-primary/40', ring: 'ring-4 ring-rose-400', chip: 'bg-primary text-white', dot: 'bg-primary', text: 'text-primary' },
  paid: { card: 'bg-success-soft border-success/30', ring: 'ring-4 ring-emerald-300', chip: 'bg-success-soft text-success', dot: 'bg-success', text: 'text-success' },
}

const waiterName = (id) => waiters.find((w) => w.id === id)?.name

function Stepper({ value, onChange }) {
  const { t } = useLang()
  return (
    <span className="clay-sm inline-flex shrink-0 items-center rounded-2xl">
      <button onClick={() => onChange(value - 1)} aria-label={t('fp_less')} className="grid h-11 w-11 cursor-pointer place-items-center hover:bg-muted">
        <Minus size={15} />
      </button>
      <span className="tabular w-6 text-center text-sm font-bold">{value}</span>
      <button onClick={() => onChange(value + 1)} aria-label={t('fp_more')} className="grid h-11 w-11 cursor-pointer place-items-center hover:bg-muted">
        <Plus size={15} />
      </button>
    </span>
  )
}

function MenuPicker({ table }) {
  const { t, pick, lang } = useLang()
  const { addDraft, stock, menu } = useStore()
  const { settings: { categories } } = useStore()
  const [picked, setCat] = useState(null)
  const cat = picked ?? categories[0]?.id
  const [choosing, setChoosing] = useState(null)

  return (
    <div>
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-2 sm:-mx-5 sm:px-5">
        {categories.map((c) => (
          <button
            key={c.id}
            onClick={() => setCat(c.id)}
            aria-pressed={cat === c.id}
            className={`min-h-10 shrink-0 cursor-pointer rounded-full px-4 text-sm font-bold ${cat === c.id ? 'bg-foreground text-white' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
          >
            {pick(c.name)}
          </button>
        ))}
      </div>
      <ul className="mt-1 grid grid-cols-2 gap-2">
        {menu
          .filter((m) => m.category === cat)
          .map((item) => {
            const out = dishOut(menu, stock, item.id)
            return (
            <li key={item.id} className={choosing === item.id ? 'col-span-2' : ''}>
              <button
                disabled={!item.available || out}
                onClick={() => (item.options ? setChoosing(choosing === item.id ? null : item.id) : addDraft(table.id, item))}
                className="flex min-h-16 w-full cursor-pointer touch-manipulation flex-col items-start justify-center clay-sm p-3 text-left transition-colors active:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="text-sm font-bold leading-snug">{pick(item.name)}</span>
                <span className="tabular text-xs text-primary">{!out && item.available ? formatETB(item.price, lang) : t('menu_unavailable')}</span>
              </button>
              <AnimatePresence>
                {choosing === item.id && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <div className="flex flex-wrap gap-2 pt-2">
                      {item.options.choices.map((c) => (
                        <button
                          key={c.id}
                          disabled={Boolean(c.dish && dishOut(menu, stock, c.dish))}
                          onClick={() => {
                            addDraft(table.id, item, c)
                            setChoosing(null)
                          }}
                          className="min-h-11 cursor-pointer rounded-lg border border-primary/40 bg-primary/5 px-4 text-sm font-semibold text-primary active:bg-primary active:text-white disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {pick(c.name)}
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </li>
            )
          })}
      </ul>
    </div>
  )
}

// Order number, who placed it, and where it is in the kitchen
function TicketHead({ ticket }) {
  const { t } = useLang()
  const me = getSession()?.id
  // Orders from before this was recorded carry no `by` at all; show nothing for those
  const who = ticket.by === undefined ? null : ticket.by === null ? t('by_guest') : ticket.by === me ? t('by_you') : `${t('by_staff')} ${staffName(ticket.by) ?? ticket.by}`
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0">
          <span className="font-bold">{ticket.id}</span>
          {ticket.partyLabel && <span className="ml-2 rounded-md bg-info-soft px-1.5 py-0.5 text-[11px] font-bold text-info">{ticket.table} · {ticket.partyLabel}</span>}
          {who && (
            <span className={`ml-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${ticket.by === null ? 'bg-info-soft text-info' : 'bg-muted text-muted-foreground'}`}>
              {ticket.by === null ? <Smartphone size={11} aria-hidden="true" /> : <UserCog size={11} aria-hidden="true" />} {who}
            </span>
          )}
        </span>
        <StatusBadge status={ticket.status} />
      </div>
      {ticket.acceptedBy?.name && (
        <div className="mt-2 flex items-center gap-2 border-t border-border pt-2">
          <Avatar staffId={ticket.acceptedBy.id} name={ticket.acceptedBy.name} profile={ticket.acceptedBy} size={30} />
          <span className="min-w-0 text-xs text-muted-foreground"><span className="mr-1">{t('k_assigned_to')}</span><span className="font-semibold text-foreground">{ticket.acceptedBy.name}</span></span>
        </div>
      )}
      {!ticket.acceptedBy?.name && ticket.status === 'pending' && (
        <p className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">{t('k_waiting_assignment')}</p>
      )}
    </>
  )
}

function SeatDetailsWindow({ table, seat, onClose, onPay, canRecordPayment }) {
  const ref = useDialog(onClose)
  const { pick, lang } = useLang()
  const remaining = seat.bill ? Math.max(0, billDue(seat.bill) - confirmedPaid(seat.bill)) : 0
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <motion.section ref={ref} initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }} role="dialog" aria-modal="true" aria-label={`Table ${table.name}, ${seat.label}`} className="w-full max-w-lg rounded-2xl border border-border bg-card p-4 shadow-2xl">
        <header className="flex items-start justify-between gap-3">
          <div><h2 className="text-lg font-bold">Table {table.name} · {seat.label === 'Main party' ? 'Seat 1' : seat.label}</h2><p className="mt-1 text-sm text-muted-foreground">Seat code</p></div>
          <button type="button" onClick={onClose} aria-label="Close seat details" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-muted"><X size={20} /></button>
        </header>
        {seat.code && <p className="mt-3 inline-flex rounded-lg bg-primary px-4 py-2 font-mono text-xl font-extrabold tracking-[0.2em] text-white">{seat.code}</p>}
        <div className="mt-4 space-y-2">
          <h3 className="font-bold">Orders</h3>
          {seat.orders.length ? seat.orders.map((ticket) => (
            <article key={ticket.id} className="rounded-xl border border-border bg-background p-3">
              <div className="flex items-center justify-between gap-2"><StatusBadge status={ticket.status} /><span className="text-xs text-muted-foreground">{ticket.id}</span></div>
              <p className="mt-2 text-sm">{ticket.items.map((item) => `${item.qty}× ${pick(item.name)}${item.option ? ` (${pick(item.option)})` : ''}`).join(', ')}</p>
            </article>
          )) : <p className="rounded-xl bg-muted p-3 text-sm text-muted-foreground">No orders for this seat yet.</p>}
        </div>
        {seat.bill && <div className="mt-3 flex items-center justify-between rounded-xl bg-muted p-3 text-sm"><span>Bill remaining</span><strong>{formatETB(fromCents(remaining), lang)}</strong></div>}
        {seat.bill && remaining > 0 && canRecordPayment && <Button className="mt-4 w-full" onClick={() => onPay(seat.bill.id)}>Record payment for this seat</Button>}
      </motion.section>
    </motion.div>
  )
}

function TablePanel({ table, startAdding = false, onClose, onPay, onMove }) {
  const { t, pick, lang } = useLang()
  const { tickets, bills, parties, drafts, setDraftQty, sendToKitchen, moveTicket, openBillFor, tableStatus, clearTable, clearPartySeat, restoreTable, requests, resolveRequest, setTableService, setTableShared, mergeParties, tables, splitTable } = useStore()
  const session = getSession()
  const ref = useDialog(onClose)
  const isManager = session.roles.includes('manager')
  const isReadOnlyViewer = session.roles.some((role) => ['manager', 'owner'].includes(role))
  const canManageVisit = session.roles.includes('waiter') && !isReadOnlyViewer
  const out = table.service === 'out'
  const [splitError, setSplitError] = useState(null)
  const [partyMergeError, setPartyMergeError] = useState(null)
  const [partyMergeBusy, setPartyMergeBusy] = useState(false)
  const [sharedError, setSharedError] = useState(null)
  const [sharedBusy, setSharedBusy] = useState(false)
  const [pendingShared, setPendingShared] = useState(null)
  const [orderParty, setOrderParty] = useState('')
  const partyLabels = [...new Set([
    ...(table.parties ?? []).map((party) => party.label),
    ...(table.shared && table.code ? ['Main party'] : []),
    ...parties.filter((party) => party.tableId === table.id).map((party) => party.label),
  ].filter(Boolean))].sort((a, b) => {
    const seatNumber = (label) => label === 'Main party' ? 1 : Number(label.match(/^Seat (\d+)$/)?.[1] ?? Number.MAX_SAFE_INTEGER)
    return seatNumber(a) - seatNumber(b) || a.localeCompare(b)
  })
  const displaySeatLabel = (label) => label === 'Main party' ? 'Seat 1' : label
  const hasPartyChoices = Boolean(table.shared)
  useEffect(() => {
    if (orderParty && !partyLabels.includes(orderParty)) setOrderParty('')
    else if (!orderParty && partyLabels.length === 1) setOrderParty(partyLabels[0])
  }, [orderParty, partyLabels.join('|')])
  useEffect(() => {
    if (pendingShared === null) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !sharedBusy) setPendingShared(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pendingShared, sharedBusy])
  const confirmSharedChange = async () => {
    if (pendingShared === null || sharedBusy) return
    setSharedError(null)
    setSharedBusy(true)
    try {
      const result = await setTableShared(table.id, pendingShared)
      if (result?.error) setSharedError(result.error)
      else setPendingShared(null)
    } finally {
      setSharedBusy(false)
    }
  }
  const [partySource, setPartySource] = useState('')
  const [partyTarget, setPartyTarget] = useState('')
  // Open on the bill when that is the next job (payment due or a guest paid by phone), else on the order
  const [tab, setTab] = useState(() => (['bill', 'paid'].includes(tableStatus(table.id)) || requests.some((r) => r.tableId === table.id && r.kind === 'paid' && !r.done) ? 'bill' : 'order'))
  const nameOf = (id) => tables.find((x) => x.id === id)?.name ?? id
  // Managers and owners can inspect bills; only cashier staff can handle payment actions.
  const canTakePayment = session.roles.includes('cashier') && !session.roles.some((r) => ['manager', 'owner'].includes(r))
  const canRecordPayment = session.roles.includes('waiter') && !session.roles.some((r) => ['manager', 'owner'].includes(r))
  const canClearTable = canManageVisit
  const calls = requests.filter((r) => r.tableId === table.id && !r.done)
  const status = tableStatus(table.id)
  const tableBills = bills.filter((item) => item.tableId === table.id && !item.closed)
  const [selectedBillId, setSelectedBillId] = useState('')
  const bill = tableBills.find((item) => item.id === selectedBillId) ?? tableBills[0] ?? (!hasPartyChoices ? openBillFor(table.id) : null)
  const billForParty = (label) => hasPartyChoices
    ? (label ? tableBills.find((item) => item.partyLabel === label) : null)
    : bill
  const draft = drafts[table.id] ?? []
  const draftTotal = draft.reduce((s, l) => s + l.unitPrice * l.qty, 0)
  const [sendError, setSendError] = useState(null)
  const [sending, setSending] = useState(false)
  const [clearingSeat, setClearingSeat] = useState('')
  const [seatClearError, setSeatClearError] = useState(null)
  const [selectedSeat, setSelectedSeat] = useState('')
  const [seatDetailsLabel, setSeatDetailsLabel] = useState('')
  const [freeSeatPicker, setFreeSeatPicker] = useState(false)
  // Only waiters enter orders, and only for guests who can't order from their phone. Managers,
  // owners and cashiers see the orders but don't take them.
  const takesOrders = canManageVisit
  // "View details" only shows the table. The menu opens only when the waiter came here through
  // "Add order" (and typed this table's number).
  const [adding, setAdding] = useState(takesOrders && startAdding)
  const send = async () => {
    if (sending) return
    setSending(true)
    try {
      const result = await sendToKitchen(table, hasPartyChoices ? selectedPartyForOrder : null)
      setSendError(result.missing ? t('order_some_unavailable') : result.error ?? null)
      if (!result.missing && !result.error) setAdding(false)
    } finally {
      setSending(false)
    }
  }
  const activeSeats = partyLabels.map((label) => ({
    label,
    orders: tickets.filter((ticket) => ticket.tableId === table.id && (ticket.partyLabel ?? 'Main party') === label && !['rejected', 'cancelled'].includes(ticket.status)),
    tickets: tickets.filter((ticket) => ticket.tableId === table.id && (ticket.partyLabel ?? 'Main party') === label && !['completed', 'rejected', 'cancelled'].includes(ticket.status)),
    bill: tableBills.find((item) => (item.partyLabel ?? 'Main party') === label),
    code: table.parties?.find((party) => party.label === label)?.code ?? (label === 'Main party' ? table.code : null),
  }))
  const selectedSeatInfo = activeSeats.find((seat) => seat.label === selectedSeat) ?? null
  const seatDetails = activeSeats.find((seat) => seat.label === seatDetailsLabel) ?? null
  const canFreeSeat = (seat) => !seat.tickets.length && (!seat.bill || billDue(seat.bill) <= confirmedPaid(seat.bill))
  const freeableSeats = activeSeats.filter(canFreeSeat)
  const allTableTickets = tickets.filter((x) => x.tableId === table.id && !['completed', 'rejected', 'cancelled'].includes(x.status))
  const tableTickets = activeSeats.length
    ? selectedSeatInfo ? allTableTickets.filter((ticket) => (ticket.partyLabel ?? 'Main party') === selectedSeatInfo.label) : []
    : allTableTickets
  const selectedPartyForOrder = partyLabels.includes(orderParty) ? orderParty : partyLabels.length === 1 ? partyLabels[0] : ''
  const needsOrderSeat = takesOrders && adding && tab === 'order' && hasPartyChoices && (!partyLabels.length || (partyLabels.length > 1 && !selectedPartyForOrder))
  const freeSeat = async (label) => {
    if (clearingSeat) return
    if (!window.confirm(`Free ${label} at Table ${table.name}? Its bill must be fully paid and its food served. Other seats will remain open.`)) return
    setClearingSeat(label)
    setSeatClearError(null)
    try {
      const result = await clearPartySeat(table.id, label)
      if (result?.error) setSeatClearError(result.error)
    } finally {
      setClearingSeat('')
    }
  }
  const readyTickets = tableTickets.filter((x) => x.status === 'ready')
  const cookingTickets = tableTickets.filter((x) => x.status !== 'ready')
  const due = bill ? billDue(bill) : 0
  const paid = bill ? confirmedPaid(bill) : 0
  const hasCommittedOrder = Boolean(bill || allTableTickets.length || draft.length)

  // Group identical bill lines for a compact summary
  const grouped = Object.values(
    (bill?.items ?? []).reduce((acc, i) => {
      const k = `${i.name.en}|${i.price}`
      acc[k] = acc[k] ? { ...acc[k], qty: acc[k].qty + 1, taxAmount: (acc[k].taxAmount ?? 0) + Number(i.taxAmount ?? 0) } : { name: i.name, price: i.price, qty: 1, taxAmount: Number(i.taxAmount ?? 0), taxRate: i.taxRate }
      return acc
    }, {}),
  )

  return (
    <motion.aside
      ref={ref}
      tabIndex={-1}
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'spring', damping: 32, stiffness: 320 }}
      role="dialog"
      aria-modal="true"
      aria-label={`${t('menu_table')} ${table.name}`}
      className="fixed inset-y-0 left-0 right-0 z-50 mx-auto glass-strong flex w-full flex-col rounded-none sm:w-[440px] lg:w-[460px]"
    >
      <div className={`flex items-start justify-between border-b border-border px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5 ${statusStyle[status].card}`}>
        <div className="min-w-0">
          <h2 className="font-display text-2xl font-bold">
            {t('menu_table')} {table.name}
          </h2>
          <p className={`flex flex-wrap items-center gap-x-2 text-sm font-bold ${statusStyle[status].text}`}>
            <span className={`h-2 w-2 rounded-full ${statusStyle[status].dot}`} /> {t(`tstat_${status}`)}
            {isReadOnlyViewer && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">{t('table_view_only')}</span>}
          </p>
          {selectedSeatInfo?.code && <p className="mt-2 inline-flex items-center gap-2 rounded-lg bg-background/80 px-2.5 py-1.5 text-sm font-semibold"><span>{displaySeatLabel(selectedSeatInfo.label)} code</span><span className="tabular rounded-md bg-primary px-2 py-1 font-black tracking-[0.16em] text-white">{selectedSeatInfo.code}</span></p>}
        </div>
        <button onClick={onClose} aria-label={t('fp_close')} className="-mr-1 -mt-1 grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-black/5">
          <X size={22} />
        </button>
      </div>

      {canManageVisit && (
        <details className="border-b border-border px-4 py-2.5 sm:px-5">
          <summary className="group flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-1 text-sm font-bold marker:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            <span>Table sharing</span>
            <span className="flex items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${table.shared ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>{table.shared ? 'Shared' : 'Private'}</span><ChevronDown size={16} className="text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" /></span>
          </summary>
          <div className="space-y-3 pb-2 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 flex-1 text-xs text-muted-foreground">Separate groups get their own orders and bills.</p>
              <Button size="sm" variant={table.shared ? 'dark' : 'secondary'} disabled={sharedBusy} onClick={() => { setSharedError(null); setPendingShared(!table.shared) }}>
                {table.shared ? 'Turn off sharing' : 'Share table'}
              </Button>
            </div>
            {sharedError && <p role="alert" className="text-xs font-semibold text-red-700">{sharedError}</p>}
            {table.shared && partyLabels.length > 1 && (
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-sm font-bold">Combine two guest bills</p>
                <div className="grid grid-cols-2 gap-2">
                  <select aria-label="Party to merge" className="min-h-10 min-w-0 rounded-lg border border-border bg-background px-2 text-sm" value={partySource} onChange={(event) => setPartySource(event.target.value)}>
                    <option value="">First seat</option>{partyLabels.map((label) => <option key={label} value={label}>{displaySeatLabel(label)}</option>)}
                  </select>
                  <select aria-label="Merge into party" className="min-h-10 min-w-0 rounded-lg border border-border bg-background px-2 text-sm" value={partyTarget} onChange={(event) => setPartyTarget(event.target.value)}>
                    <option value="">Second seat</option>{partyLabels.filter((label) => label !== partySource).map((label) => <option key={label} value={label}>{displaySeatLabel(label)}</option>)}
                  </select>
                </div>
                <Button size="sm" variant="secondary" disabled={!partySource || !partyTarget || partyMergeBusy} onClick={async () => {
                  if (!window.confirm(`Combine ${displaySeatLabel(partySource)} into ${displaySeatLabel(partyTarget)} at Table ${table.name}? Their orders and bill will be combined.`)) return
                  setPartyMergeBusy(true); setPartyMergeError(null)
                  try { const result = await mergeParties(table.id, partySource, partyTarget); if (result?.error) setPartyMergeError(result.error); else { setPartySource(''); setPartyTarget('') } }
                  finally { setPartyMergeBusy(false) }
                }}>{partyMergeBusy ? 'Combining…' : 'Combine seats'}</Button>
                {partyMergeError && <p role="alert" className="text-sm font-semibold text-danger">{partyMergeError}</p>}
              </div>
            )}
          </div>
        </details>
      )}

      <div role="tablist" aria-label={`${t('menu_table')} ${table.name}`} className="flex gap-1 border-b border-border px-4 pt-2 sm:px-5">
        {[
          ['order', t('tp_order'), draft.length ? draft.reduce((n, l) => n + l.qty, 0) : readyTickets.length || null],
          ['bill', t('tp_bill'), bill && due > paid ? formatETB(fromCents(due - paid), lang) : null],
        ].map(([id, label, badge]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`-mb-px flex min-h-11 cursor-pointer items-center gap-2 border-b-2 px-3 text-sm font-semibold ${tab === id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
          >
            {label}
            {badge && <span className={`tabular rounded-full px-2 py-0.5 text-xs font-bold ${tab === id ? 'bg-white text-[#173f35]' : 'bg-muted text-foreground'}`}>{badge}</span>}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain p-4 sm:p-5">
        {table.service && (
          <section className={`flex flex-wrap items-center gap-3 rounded-2xl p-3 ${table.service === 'out' ? 'border border-stone-200 bg-stone-50 text-stone-700' : 'border border-yellow-200 bg-yellow-50 text-yellow-800'}`}>
            {table.service === 'out' ? <Ban size={20} aria-hidden="true" /> : <Sparkles size={20} aria-hidden="true" />}
            <p className="min-w-0 flex-1 text-sm font-bold">{t(table.service === 'out' ? 'fp_out_banner' : 'fp_cleaning_banner')}</p>
            {/* Anyone can mark a table clean; only a manager puts an out-of-service table back */}
            {canManageVisit && (!out || isManager) && (
              <Button size="sm" variant="secondary" onClick={() => setTableService(table.id, null)}>
                <CircleCheck size={15} aria-hidden="true" /> {t(out ? 'fp_back' : 'fp_mark_clean')}
              </Button>
            )}
          </section>
        )}

        {table.closing && canManageVisit && (
          <section className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
            <p className="text-sm font-semibold">{t('visit_restore_prompt')}</p>
            <Button variant="secondary" className="mt-3 w-full" onClick={() => restoreTable(table.id)}>
              <ConciergeBell size={16} aria-hidden="true" /> {t('t_restore_visit')}
            </Button>
          </section>
        )}

        {calls.length > 0 && (
          <section aria-label={t('t_calls')} className="space-y-2">
            {calls.map((r) => (
              <motion.div
                key={r.id}
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-start gap-3 rounded-2xl border-2 border-primary/30 bg-danger-soft p-3"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-white">
                  {r.kind === 'paid' ? <Smartphone size={18} aria-hidden="true" /> : r.kind === 'move' ? <MoveRight size={18} aria-hidden="true" /> : r.kind === 'seat' ? <Users size={18} aria-hidden="true" /> : <ConciergeBell size={18} aria-hidden="true" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">
                    {r.kind === 'paid'
                      ? `${formatETB(fromCents(r.amount), lang)} · ${t('req_paid')}`
                      : r.kind === 'seat'
                        ? `${r.partyLabel ?? 'A guest'} joined the table`
                        : r.kind === 'move'
                        ? t('req_table_moved').replace('{table}', nameOf(r.sourceTableId))
                        : t('req_call')}
                  </p>
                  {r.partyLabel && <p className="mt-1 text-xs font-bold text-primary">Table {table.name} · {r.partyLabel}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {r.kind === 'paid' && canTakePayment && billForParty(r.partyLabel) && (
                      <Button size="sm" onClick={() => onPay(billForParty(r.partyLabel).id)}>
                        {t('t_split_pay')}
                      </Button>
                    )}
                    {r.kind !== 'paid' && canManageVisit ? (
                      <Button size="sm" variant="secondary" onClick={() => resolveRequest(r.id)}>
                        <Check size={15} aria-hidden="true" /> {r.kind === 'call' ? t('req_answered') : r.kind === 'seat' ? t('seat_seen') : t('req_move_ack')}
                      </Button>
                    ) : !canTakePayment && (
                      <span className="self-center text-xs font-semibold text-muted-foreground">{t('t_bill_cashier')}</span>
                    )}
                  </div>
                </div>
              </motion.div>
            ))}
          </section>
        )}

        {activeSeats.length > 0 && (
          <section className="space-y-2 rounded-2xl border border-border bg-card p-3" aria-label="Guest seats">
            <div>
              <h3 className="font-bold">Seat numbers</h3>
              <p className="text-sm text-muted-foreground">Select a seat to view its code and orders.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeSeats.map((seat) => <button key={seat.label} type="button" aria-pressed={selectedSeatInfo?.label === seat.label} onClick={() => { setSelectedSeat(seat.label); setSeatDetailsLabel(seat.label); if (adding) setOrderParty(seat.label) }} className={`min-h-11 rounded-lg border px-3 font-bold transition-colors ${selectedSeatInfo?.label === seat.label ? 'border-primary bg-primary text-white' : 'border-border bg-background text-foreground hover:border-primary/40'}`}>{displaySeatLabel(seat.label)}</button>)}
            </div>
          </section>
        )}

        {tab === 'order' && (needsOrderSeat ? (
          <section className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
            <h3 className="font-bold">{partyLabels.length ? 'Choose a seat for this order' : 'No guest seats are active'}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{partyLabels.length ? 'Select the guest who will receive this order and bill.' : 'Ask a guest to scan the table QR code before adding an order.'}</p>
            {!!partyLabels.length && <div className="mt-3 grid grid-cols-2 gap-2">
              {activeSeats.map((seat) => <button key={seat.label} type="button" onClick={() => { setOrderParty(seat.label); setSelectedSeat(seat.label) }} className="flex min-h-14 items-center rounded-xl border border-border bg-background px-3 text-left font-bold hover:border-primary/50 hover:bg-primary/5">{displaySeatLabel(seat.label)}</button>)}
            </div>}
          </section>
        ) : <>
          {canClearTable && (status === 'occupied' || hasCommittedOrder) && (
            <section className="rounded-2xl border border-border bg-muted/40 p-3">
              <p className="text-sm font-bold">Table visit</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {hasCommittedOrder ? 'This table cannot be cleared after an order has started. Move the table instead.' : 'No order has started. Clear this table if the guests leave before ordering.'}
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Button className="w-full min-w-0 justify-center px-2 text-center leading-tight" variant="secondary" disabled={hasCommittedOrder} onClick={() => clearTable(table.id)}>
                  <Sparkles size={16} aria-hidden="true" /> Clear this table
                </Button>
                <Button className="w-full min-w-0 justify-center px-2 text-center leading-tight" variant="dark" disabled={!hasCommittedOrder} onClick={onMove}>
                  <Move size={16} aria-hidden="true" /> Move table
                </Button>
                {activeSeats.length > 0 && <Button className="w-full min-w-0 justify-center px-2 text-center leading-tight" variant="secondary" disabled={!freeableSeats.length || clearingSeat !== ''} onClick={() => setFreeSeatPicker(true)}>
                  Free seat
                </Button>}
              </div>
              {seatClearError && <p role="alert" className="mt-2 text-sm font-semibold text-danger">{seatClearError}</p>}
            </section>
          )}
            {/* Food to take to the table first, then what's cooking, then the waiter's own additions */}
          {readyTickets.length > 0 && (
            <section>
              <h3 className="font-bold">{t('tstat_ready')}</h3>
              <ul className="mt-2 space-y-2">
                {readyTickets.map((x) => (
                  <li key={x.id} className="clay-sm p-3">
                    <TicketHead ticket={x} />
                    <p className="mt-1 text-sm text-muted-foreground">{x.items.map((i) => `${i.qty}× ${pick(i.name)}${i.option ? ` (${pick(i.option)})` : ''}`).join(', ')}</p>
                    {x.status === 'ready' && canManageVisit && (
                      <Button variant="success" className="mt-2 w-full" onClick={() => moveTicket(x.id, 'completed')}>
                        <CircleCheck size={16} aria-hidden="true" /> {t('t_served')}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Orders already with the kitchen: to see, not to send again. Guests' own orders go straight there. */}
          {cookingTickets.length > 0 && (
            <section>
              <h3 className="font-bold">{t('t_sent')}</h3>
              <ul className="mt-2 space-y-2">
                {cookingTickets.map((x) => (
                  <li key={x.id} className="clay-sm p-3">
                    <TicketHead ticket={x} />
                    <p className="mt-1 text-sm text-muted-foreground">{x.items.map((i) => `${i.qty}× ${pick(i.name)}${i.option ? ` (${pick(i.option)})` : ''}`).join(', ')}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

            {!bill && draft.length === 0 && !tableTickets.length && <p className="text-sm text-muted-foreground">{t('t_empty')}</p>}

          {/* For guests who can't order from their phone: the waiter adds their order and sends it.
              An out-of-service table takes no new orders until a manager puts it back. */}
          {/* Viewing only: an order the waiter started earlier is finished through "Add order" */}
          {takesOrders && !adding && draft.length > 0 && (
            <p className="flex items-start gap-2 rounded-xl border border-dashed border-border p-3 text-sm text-muted-foreground">
              <PlusCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {draft.reduce((n, l) => n + l.qty, 0)} {t('t_unsent')}
            </p>
          )}

          {takesOrders && adding && draft.length > 0 && (
            <section>
              <h3 className="font-bold">{t('t_new')}</h3>
              <ul className="mt-2 space-y-2">
                <AnimatePresence initial={false}>
                  {draft.map((l) => (
                    <motion.li
                      key={l.key}
                      layout
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      className="flex items-center justify-between gap-2 rounded-xl border border-info/30 bg-info-soft/50 p-2.5"
                    >
                      <span className="min-w-0 text-sm">
                        <span className="block truncate font-bold">{pick(l.name)}</span>
                        {l.option && <span className="text-muted-foreground">{pick(l.option)} · </span>}
                        <span className="tabular text-muted-foreground">{formatETB(l.unitPrice * l.qty, lang)}</span>
                      </span>
                      <Stepper value={l.qty} onChange={(v) => setDraftQty(table.id, l.key, v)} />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </section>
          )}

          {takesOrders && !out && adding && (
            <section>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="font-bold">{t('t_add_items')}</h3>
                {draft.length === 0 && (
                  <button onClick={() => setAdding(false)} className="min-h-9 cursor-pointer rounded-lg px-2 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">
                    {t('action_cancel')}
                  </button>
                )}
              </div>
              <MenuPicker table={table} />
            </section>
          )}

          </>)}

        {tab === 'bill' && (bill ? (
          <>
            {hasPartyChoices && tableBills.length > 1 && (
              <label className="block text-sm font-semibold">
                Party bill
                <select className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" value={bill.id} onChange={(event) => setSelectedBillId(event.target.value)}>
                  {tableBills.map((item) => <option key={item.id} value={item.id}>Table {table.name} · {item.partyLabel ?? item.id}</option>)}
                </select>
              </label>
            )}
            <section className="clay-inset rounded-2xl p-4">
              <h3 className="flex flex-wrap items-center gap-2 font-bold">
                <Receipt size={16} aria-hidden="true" /> {bill.id}
                {bill.partyLabel && <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">Table {table.name} · {bill.partyLabel}</span>}
              </h3>
              {/* Tables joined into this one can be split off again, taking their own dishes and payments */}
              {bill.merged?.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  {bill.merged.map((m) => (
                    <div key={m.fromId} className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm">
                      <span className="min-w-0 flex-1">
                        {t('fp_merged_with')} <b>{t('menu_table')} {nameOf(m.fromId)}</b>
                      </span>
                      {canManageVisit && <Button size="sm" variant="secondary" onClick={async () => setSplitError((await splitTable(table.id, m.fromId)) ? null : m.fromId)}>
                        <Unlink size={15} aria-hidden="true" /> {t('fp_split')}
                      </Button>}
                      {splitError === m.fromId && (
                        <span role="alert" className="w-full text-xs font-semibold text-primary">
                          {t('fp_split_busy')}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <ul className="mt-2 space-y-1 text-sm">
                {grouped.map((g) => (
                  <li key={`${g.name.en}${g.price}`} className="flex justify-between gap-2">
                    <span className="min-w-0">
                      <b className="text-primary">{g.qty}×</b> {pick(g.name)}
                      {g.taxAmount > 0 && <small className="ml-2 text-muted-foreground">{t('vat_line')} {g.taxRate ? `${g.taxRate}% · ` : ''}{formatETB(g.taxAmount, lang)}</small>}
                    </span>
                    <span className="tabular shrink-0">{formatETB(g.price * g.qty, lang)}</span>
                  </li>
                ))}
              </ul>
              <dl className="mt-3 space-y-1 border-t border-border pt-3 text-sm">
                <div className="flex justify-between font-bold">
                  <dt>{t('t_total')}</dt>
                  <dd className="tabular">{formatETB(fromCents(due), lang)}</dd>
                </div>
                <BillTaxLines bill={bill} />
                {paid > 0 && (
                  <div className="flex justify-between text-success">
                    <dt>{t('c_paid')}</dt>
                    <dd className="tabular">{formatETB(fromCents(paid), lang)}</dd>
                  </div>
                )}
                {due > paid && (
                  <div className="flex justify-between text-base font-extrabold text-primary">
                    <dt>{t('c_remaining')}</dt>
                    <dd className="tabular">{formatETB(fromCents(due - paid), lang)}</dd>
                  </div>
                )}
              </dl>
              {status === 'paid' && canClearTable ? (
                <Button variant="dark" className="mt-3 w-full" onClick={() => clearTable(table.id)}>
                  <Sparkles size={16} aria-hidden="true" /> {t('t_clear')}
                </Button>
              ) : due <= paid ? (
                // Settled while food is still coming: nothing left to collect
                <p className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-success-soft py-2.5 text-sm font-bold text-success">
                  <CircleCheck size={16} aria-hidden="true" /> {t('t_paid_full')}
                </p>
              ) : canTakePayment || canRecordPayment ? (
                null
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">{t('t_bill_cashier')}</p>
              )}
            </section>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t('t_empty')}</p>
        ))}
      </div>

      {tab === 'bill' && bill && due > paid && (canTakePayment || canRecordPayment) && (
        <div className="shrink-0 border-t border-border bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4">
          {canRecordPayment && bill.payments.some((payment) => payment.status === 'initiated') ? (
            <p className="rounded-xl bg-warning-soft px-3 py-3 text-center text-sm font-semibold text-warning">{t('waiter_payment_waiting')}</p>
          ) : (
            <Button size="lg" className="w-full" onClick={() => onPay(bill.id)}>
              {canRecordPayment ? t('c_record_payment') : t('t_split_pay')}
            </Button>
          )}
        </div>
      )}

      <AnimatePresence>
        {takesOrders && adding && tab === 'order' && draft.length > 0 && (
          <motion.div initial={{ y: 80 }} animate={{ y: 0 }} exit={{ y: 80 }} className="border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4">
            {sendError && (
              <p className="mb-2 flex gap-2 rounded-xl bg-danger-soft p-3 text-sm font-semibold text-primary" role="alert">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {sendError}
              </p>
            )}
            <Button size="lg" className="w-full justify-between" onClick={send} disabled={sending || (hasPartyChoices && !selectedPartyForOrder)} aria-busy={sending}>
              <span className="flex items-center gap-2">
                <Send size={18} aria-hidden="true" /> {t('t_send')} ({draft.reduce((s, l) => s + l.qty, 0)})
              </span>
              <span className="tabular">{formatETB(draftTotal, lang)}</span>
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pendingShared !== null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] grid place-items-center bg-slate-950/45 p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !sharedBusy) setPendingShared(null)
            }}
          >
            <motion.section
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="shared-table-confirm-title"
              aria-describedby="shared-table-confirm-description"
              className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl"
            >
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-warning-soft text-warning">
                  <AlertTriangle size={20} aria-hidden="true" />
                </span>
                <div>
                  <h3 id="shared-table-confirm-title" className="text-lg font-bold">
                    {pendingShared ? `Mark Table ${table.name} as shared?` : `Turn off shared mode for Table ${table.name}?`}
                  </h3>
                  <p id="shared-table-confirm-description" className="mt-2 text-sm text-muted-foreground">
                    {pendingShared
                      ? 'New guest groups can start private seats with separate orders and bills. Existing guests and orders will stay as they are.'
                      : 'Existing guest seats and orders will stay separate. New scans will use the normal table join flow.'}
                  </p>
                </div>
              </div>
              {sharedError && <p role="alert" className="mt-4 rounded-xl bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">{sharedError}</p>}
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="secondary" disabled={sharedBusy} onClick={() => setPendingShared(null)}>Cancel</Button>
                <Button variant="dark" disabled={sharedBusy} onClick={confirmSharedChange} aria-busy={sharedBusy}>
                  {sharedBusy ? 'Saving…' : pendingShared ? 'Mark shared' : 'Turn off sharing'}
                </Button>
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {seatDetails && <SeatDetailsWindow table={table} seat={seatDetails} onClose={() => setSeatDetailsLabel('')} onPay={onPay} canRecordPayment={canRecordPayment} />}
        {freeSeatPicker && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setFreeSeatPicker(false) }}>
            <motion.section initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }} role="dialog" aria-modal="true" aria-labelledby="free-seat-title" className="w-full max-w-sm rounded-2xl border border-border bg-card p-4 shadow-2xl">
              <div className="flex items-center justify-between gap-3"><h2 id="free-seat-title" className="text-lg font-bold">Choose a seat to free</h2><button type="button" onClick={() => setFreeSeatPicker(false)} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full hover:bg-muted"><X size={20} /></button></div>
              <p className="mt-1 text-sm text-muted-foreground">A seat can be freed after its orders are served and its bill is paid.</p>
              <div className="mt-3 grid grid-cols-2 gap-2">{freeableSeats.map((seat) => <Button key={seat.label} variant="secondary" disabled={clearingSeat !== ''} onClick={() => { setFreeSeatPicker(false); void freeSeat(seat.label) }}>{displaySeatLabel(seat.label)}</Button>)}</div>
              {seatClearError && <p role="alert" className="mt-3 text-sm font-semibold text-danger">{seatClearError}</p>}
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.aside>
  )
}

// Manager picks a waiter, then taps tables on the floor to give or take them away
function AssignBar({ onDone }) {
  const { t } = useLang()
  const { assignments, tables, setTableWaiter } = useStore()
  const assignedWaiter = (tableId) => Object.keys(assignments).find((id) => assignments[id]?.includes(tableId)) ?? ''

  return (
    <motion.section
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      className="overflow-hidden"
    >
      <div className="mt-5 rounded-2xl border-2 border-foreground/10 bg-card p-4">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-semibold text-muted-foreground">{t('assign_simple_hint')}</p>
          <Button size="sm" variant="dark" onClick={onDone} className="shrink-0">
            <Check size={16} aria-hidden="true" /> {t('assign_done')}
          </Button>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {tables.map((table) => (
            <label key={table.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-2.5">
              <span className="font-semibold">{t('menu_table')} {table.name}</span>
              <select value={assignedWaiter(table.id)} onChange={(event) => setTableWaiter(table.id, event.target.value)} aria-label={`Waiter for table ${table.name}`} className="min-h-10 max-w-40 rounded-lg border border-border bg-card px-2 text-sm font-semibold">
                <option value="">{t('assign_unassigned')}</option>
                {waiters.map((waiter) => <option key={waiter.id} value={waiter.id}>{waiter.name}</option>)}
              </select>
            </label>
          ))}
        </div>
      </div>
    </motion.section>
  )
}


export default function DineIn() {
  const { t, pick } = useLang()
  const { tableStatus, floorStatus, openBillFor, openBillsFor, bills, addPayment, confirmPayment, assignments, waiterFor, requests, tables, areas, menu, stock, liveTicketsFor, setTableService, removeTable, restoreTables } = useStore()
  const [params, setParams] = useSearchParams()
  const session = getSession()
  const isManager = session.roles.includes('manager')
  const isWaiter = session.roles.includes('waiter')
  const assignedTables = assignments[session.id] ?? []
  // A waiter sees only the tables the manager gave them, so no waiter sees another's orders or bills
  const visibleTables = isManager ? tables : tables.filter((x) => assignedTables.includes(x.id))
  // Everyone sees the whole floor, to know which tables are free; a waiter opens and changes only their own
  const canOpen = (id) => isManager || assignedTables.includes(id) || (isWaiter && !waiterFor(id) && (
    requests.some((r) => r.tableId === id && ['call', 'seat'].includes(r.kind) && !r.done) ||
    liveTicketsFor(id).some((ticket) => !ticket.by) ||
    openBillsFor(id).length > 0
  ))
  const areaLabel = (id) => areaName(areas.find((a) => a.id === id), t, pick)
  const usedAreas = areas.filter((a) => tables.some((x) => x.area === a.id))

  const [kept] = useState(pendingLayout)
  const [areaPick, setArea] = useState(kept?.area ?? null)
  const area = usedAreas.some((a) => a.id === areaPick) ? areaPick : usedAreas[0]?.id
  const [listArea, setListArea] = useState('all')
  // 'floor' plan of one area, 'list' of every table, or (the waiter's board) 'cards'
  const [mode, setMode] = useState(isWaiter ? 'cards' : 'floor')
  const [query, setQuery] = useState('')
  const [q, setQ] = useState('')
  const [filters, setFilters] = useState({ status: 'all', shape: 'all' })
  const [openId, setOpenId] = useState(null)
  const [addingFor, setAddingFor] = useState(null) // a table opened from "Add order" starts on the menu
  const [paying, setPaying] = useState(false)
  const [payingBillId, setPayingBillId] = useState(null)
  const [payFromBills, setPayFromBills] = useState(false)
  const [assigning, setAssigning] = useState(false)
  const [expandedSummary, setExpandedSummary] = useState(isWaiter ? 'tables' : null)
  const summaryDetailsRef = useRef(null)
  const [editing, setEditing] = useState(Boolean(kept) && isManager)
  const [undo, setUndo] = useState(null) // tables just removed, offered back for a few seconds
  const [selectedId, setSelectedId] = useState(null)
  const [modal, setModal] = useState(null) // { kind: 'add' | 'edit' | 'areas' | 'quick', ... }

  // Search waits for a pause in typing, so a big floor isn't re-filtered on every key
  useEffect(() => {
    const id = setTimeout(() => setQ(query.trim().toLowerCase()), 200)
    return () => clearTimeout(id)
  }, [query])

  const openTable = visibleTables.find((x) => x.id === openId)
  const payingBill = openTable && (payingBillId ? bills.find((bill) => bill.id === payingBillId) : openBillFor(openTable.id))

  // A notification's "Open table" link lands here with ?table=t4
  useEffect(() => {
    const id = params.get('table')
    if (!id) return
    setPaying(false)
    setOpenId(id)
    if (!editing) setArea(tables.find((x) => x.id === id)?.area ?? null)
    setParams({}, { replace: true })
  }, [params, setParams])

  // The most urgent open call per table: a phone payment to check beats a call
  const callingFor = (tableId) => {
    const open = requests.filter((r) => r.tableId === tableId && !r.done)
    return open.some((r) => r.kind === 'paid') ? 'paid' : open.some((r) => r.kind === 'move') ? 'move' : open.some((r) => r.kind === 'call') ? 'call' : null
  }

  // Search covers table numbers, service states and order states on every table, plus order details on your own tables.
  const found = (x) => {
    if (!q) return true
    const tableNumber = String(x.name).toLowerCase()
    const numberQuery = q.replace(/^(?:table|t)\s*/, '')
    if (numberQuery === tableNumber) return true
    const floor = floorStatus(x.id)
    const order = tableStatus(x.id)
    const statusAliases = {
      available: ['free', 'available', t('fs_available')],
      occupied: ['occupied', t('fs_occupied')],
      attention: ['attention', t('fs_attention')],
      cleaning: ['cleaning', t('fs_cleaning')],
      out: ['out', 'out of service', t('fs_out')],
    }
    const orderAliases = {
      free: ['free', 'available', t('fs_available')],
      occupied: ['occupied', t('fs_occupied')],
      ordering: ['ordering', 'order', t('tstat_ordering')],
      kitchen: ['kitchen', 'preparing', t('tstat_kitchen')],
      ready: ['ready', 'serve', t('tstat_ready')],
      bill: ['bill', 'payment', 'check', t('tstat_bill')],
      paid: ['paid', 'settled', t('tstat_paid')],
    }
    const statusTerms = [...(statusAliases[floor] ?? []), ...(orderAliases[order] ?? [])]
    if (statusTerms.some((word) => word.toLowerCase().includes(q))) return true
    // Another waiter's table is found by its number, area and service state only, never its orders.
    if (!canOpen(x.id)) return [x.name, `t${x.name}`, areaLabel(x.area)].join(' ').toLowerCase().includes(q)
    const bill = openBillFor(x.id)
    const orders = liveTicketsFor(x.id)
    return [x.name, `t${x.name}`, areaLabel(x.area), waiterName(waiterFor(x.id)), bill?.id, ...orders.flatMap((k) => [k.id, ...k.items.map((i) => pick(i.name))])]
      .join(' ')
      .toLowerCase()
      .includes(q)
  }
  const passes = (x) => found(x) && (filters.status === 'all' || floorStatus(x.id) === filters.status) && (filters.shape === 'all' || x.shape === filters.shape)

  const byId = new Map(tables.map((x) => [x.id, x]))
  const info = (id) => {
    const amount = openBillsFor(id).reduce((total, bill) => total + Math.max(0, billDue(bill) - confirmedPaid(bill)), 0)
    const owner = waiterFor(id)
    const table = byId.get(id)
    return {
      order: tableStatus(id),
      status: floorStatus(id),
      amount: canOpen(id) ? fromCents(amount) : 0,
      waiterId: owner,
      showWaiter: isManager,
      calling: callingFor(id),
      dim: !editing && !assigning && table && !passes(table),
      assigning,
    }
  }

  const areaTables = tables.filter((x) => x.area === area)
  const draft = useLayoutDraft(areaTables, area)
  const selected = draft.items.find((x) => x.id === selectedId)

  const closePanel = () => {
    setPaying(false)
    setPayingBillId(null)
    setPayFromBills(false)
    setOpenId(null)
  }
  const payForTable = (billId) => {
    const bill = bills.find((entry) => entry.id === billId)
    if (!bill) return
    setOpenId(bill.tableId)
    setPayingBillId(billId)
    setPayFromBills(true)
    setPaying(true)
  }
  const open = (id, adding = false) => {
    setPaying(false)
    setAddingFor(adding ? id : null)
    setOpenId(id)
  }
  const tapTable = (id) => (assigning ? null : canOpen(id) && open(id))
  // Jumping to a table in another area would drop unsaved layout edits, so it waits until editing ends
  const goTo = (id, adding = false) => {
    if (editing) return
    setArea(tables.find((x) => x.id === id)?.area ?? null)
    open(id, adding)
  }
  const removed = (list) => {
    setUndo({ list, at: Date.now() })
    if (list.some((r) => r.table.id === selectedId)) setSelectedId(null)
  }
  useEffect(() => {
    if (!undo) return
    const id = setTimeout(() => setUndo(null), 10000)
    return () => clearTimeout(id)
  }, [undo])
  const stopEditing = (save) => {
    if (save) draft.save()
    else draft.cancel()
    setEditing(false)
    setSelectedId(null)
  }

  const counts = Object.fromEntries(floorStatuses.map((s) => [s, 0]))
  visibleTables.forEach((x) => counts[floorStatus(x.id)]++)

  // Waiters can record payments for assigned tables; a cashier confirms each one.
  // Bills stay in the waiter's tab here, without requiring a separate sign-in.
  const view = params.get('view') === 'bills' ? 'bills' : 'floor'
  const ids = visibleTables.map((x) => x.id)
  const calls = requests.filter((r) => !r.done && r.kind === 'call' && ids.includes(r.tableId)).length
  const ready = ids.filter((id) => tableStatus(id) === 'ready').length
  const atStatus = (status) => ids.filter((id) => tableStatus(id) === status).length
  const hasAmountDue = (tableId) => {
    return openBillsFor(tableId).some((bill) => billDue(bill) > confirmedPaid(bill))
  }
  const orderCounts = countKitchenAndReadyOrders(ids.flatMap(liveTicketsFor))
  const boardCounts = {
    all: ids.length,
    ordering: atStatus('ordering'),
    kitchen: orderCounts.kitchen,
    ready: orderCounts.ready,
    bill: atStatus('bill'),
  }
  boardCounts.bill = ids.filter(hasAmountDue).length
  const summaryStat = (id) => ({
    id,
    compact: isWaiter,
    onClick: () => {
      if (isWaiter) {
        setExpandedSummary(id)
        setMode(id === 'unavailable' ? 'unavailable' : 'cards')
      } else setExpandedSummary((current) => current === id ? null : id)
    },
    active: expandedSummary === id,
    activeTone: 'border-success ring-2 ring-success/30',
  })
  const stats = isWaiter
    ? [
        { ...summaryStat('tables'), label: t('my_tables'), value: ids.length, icon: LayoutGrid },
        { ...summaryStat('free'), label: t('stat_free_all'), value: tables.filter((x) => floorStatus(x.id) === 'available').length, icon: CircleCheck, tone: 'text-success' },
        ...['ordering', 'kitchen', 'ready', 'bill'].map((status) => ({ ...summaryStat(status), label: t(`tstat_${status}`), value: boardCounts[status], tone: orderTone[status], icon: { ordering: ClipboardList, kitchen: ChefHat, ready: BellRing, bill: Receipt }[status] })),
        { ...summaryStat('calls'), label: t('stat_calling'), value: calls, alert: calls > 0, icon: ConciergeBell },
        { ...summaryStat('unavailable'), label: t('na_tab'), value: menu.filter((item) => !item.archived && (!item.available || dishOut(menu, stock, item.id))).length, icon: Ban },
      ]
    : [
        { ...summaryStat('tables'), label: t('dine_tables'), value: ids.length, icon: LayoutGrid },
        { ...summaryStat('occupied'), label: t('stat_occupied'), value: counts.occupied + counts.attention, icon: Users, tone: 'text-warning' },
        { ...summaryStat('calls'), label: t('stat_calling'), value: calls, alert: calls > 0, icon: ConciergeBell },
        { ...summaryStat('ready'), label: t('tstat_ready'), value: ready, alert: ready > 0, icon: BellRing },
      ]
  const summaryGroups = {
    tables: visibleTables,
    free: tables.filter((table) => floorStatus(table.id) === 'available'),
    occupied: visibleTables.filter((table) => ['occupied', 'attention'].includes(floorStatus(table.id))),
    ordering: visibleTables.filter((table) => tableStatus(table.id) === 'ordering'),
    kitchen: visibleTables.filter((table) => tableStatus(table.id) === 'kitchen'),
    ready: visibleTables.filter((table) => tableStatus(table.id) === 'ready'),
    bill: visibleTables.filter((table) => hasAmountDue(table.id)),
    calls: visibleTables.filter((table) => callingFor(table.id)),
  }
  useEffect(() => {
    if (!expandedSummary || isWaiter) return
    const frame = requestAnimationFrame(() => summaryDetailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [expandedSummary, isWaiter])
  if (isWaiter && view === 'bills') {
    return (
      <>
        <PageHeader title={t('c_title')} desc={t('dine_bills_desc')} />
        <div className="mt-5">
          <Cashier tableIds={ids} embedded onPayForTable={payForTable} />
        </div>
        <AnimatePresence>
          {paying && payingBill && openTable && <PayDialog key="pay-from-bills" bill={payingBill} tableName={openTable.name} onClose={() => { setPaying(false); setOpenId(null); setPayFromBills(false) }} onPay={addPayment} onConfirm={confirmPayment} />}
        </AnimatePresence>
      </>
    )
  }

  // The area picker on the panel follows the plan's area, or the list's (which can be "all")
  const panelArea = mode === 'list' ? listArea : area
  const areaOptions = [...(mode === 'list' ? [['all', t('fp_all_areas')]] : []), ...usedAreas.map((a) => [a.id, areaName(a, t, pick)])]
  const setPanelFilters = (fn) => {
    const next = fn({ ...filters, area: panelArea })
    if (next.area !== panelArea && !(mode === 'floor' && editing)) (mode === 'list' ? setListArea : setArea)(next.area)
    setFilters({ status: next.status, shape: next.shape })
  }
  const listRows = visibleTables.filter((x) => (listArea === 'all' || x.area === listArea) && passes(x))
  const matches = q ? visibleTables.filter(found) : []
  const areaFree = areaTables.filter((x) => floorStatus(x.id) === 'available').length
  // Waiters start with their assignments and can switch to a restricted overview of the full floor.
  const boardTables = tables
    .filter((table) => assignedTables.includes(table.id) && found(table) && (
      expandedSummary === 'tables' ||
      (expandedSummary === 'free' && floorStatus(table.id) === 'available') ||
      (expandedSummary === 'ordering' && tableStatus(table.id) === 'ordering') ||
      (expandedSummary === 'kitchen' && tableStatus(table.id) === 'kitchen') ||
      (expandedSummary === 'ready' && tableStatus(table.id) === 'ready') ||
      (expandedSummary === 'bill' && hasAmountDue(table.id)) ||
      (expandedSummary === 'calls' && callingFor(table.id))
    ))
    .sort((a, b) => Number(canOpen(b.id)) - Number(canOpen(a.id)))

  const toolBtn = (active) =>
    `relative flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-bold ${active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`

  return (
    <>
      <PageHeader title={isWaiter ? null : t('app_dinein')} desc={isWaiter ? undefined : t('dine_desc_mgr')} stats={stats}
        actionSlot={isWaiter && <button type="button" onClick={() => setModal({ kind: 'quick', mode: 'new' })} className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-2.5 text-xs font-semibold text-white hover:bg-primary-hover sm:px-3 sm:text-sm"><PlusCircle size={18} aria-hidden="true" />{t('t_add_order')}</button>}
      />

      {expandedSummary && !isWaiter && (
        <section ref={summaryDetailsRef} className="mb-4 scroll-mt-4 rounded-2xl border border-success/30 bg-card p-4 shadow-sm" aria-live="polite">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-semibold">{stats.find((stat) => stat.id === expandedSummary)?.label}</h2>
            <button type="button" onClick={() => setExpandedSummary(null)} className="min-h-10 rounded-lg px-3 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">
              {t('fp_close')}
            </button>
          </div>
          {summaryGroups[expandedSummary]?.length ? (
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {summaryGroups[expandedSummary].map((table) => {
                const canOpenTable = canOpen(table.id) && !assigning && !editing
                const status = tableStatus(table.id)
                const call = callingFor(table.id)
                return (
                  <li key={table.id}>
                    <button type="button" disabled={!canOpenTable} onClick={() => open(table.id)} className="flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-2 text-left transition-colors hover:border-success/50 hover:bg-success-soft/30 disabled:cursor-default disabled:hover:border-border disabled:hover:bg-background">
                      <span className="min-w-0">
                        <span className="block font-semibold">{t('menu_table')} {table.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">{areaLabel(table.area)}</span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1 text-xs font-semibold">
                        <span>{t(`tstat_${status}`)}</span>
                        {call && <span className="text-warning">{t(call === 'paid' ? 'req_paid' : call === 'move' ? 'req_table_move_short' : call === 'seat' ? 'new_guest_seat' : 'req_call')}</span>}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="rounded-xl bg-muted px-3 py-3 text-sm text-muted-foreground">{t('dine_summary_empty')}</p>
          )}
        </section>
      )}

      {/* Search, plan or list, and the manager's tools; the waiter's board has its own */}
      {isWaiter ? (
        <BoardToolbar query={query} setQuery={setQuery} />
      ) : (
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative block min-w-56 flex-1">
          <span className="sr-only">{t('fp_search')}</span>
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('fp_search')}
            className="clay-inset h-12 w-full rounded-2xl border-0 pl-11 pr-4 outline-none focus:ring-4 focus:ring-primary/15"
          />
        </label>
        <div role="tablist" aria-label={t('fp_view')} className="clay-inset flex rounded-2xl p-1">
          {[
            ['floor', t('fp_floor'), MapIcon],
            ['list', t('fp_list'), List],
          ].map(([id, label, Icon]) => (
            <button key={id} role="tab" aria-selected={mode === id} disabled={editing} onClick={() => setMode(id)} className={`floor-view-tab ${toolBtn(mode === id)} disabled:cursor-not-allowed`}>
              {mode === id && <motion.span layoutId="floor-mode" className="floor-view-indicator absolute inset-0 rounded-xl" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
              <Icon size={16} className="relative" aria-hidden="true" />
              <span className="relative">{label}</span>
            </button>
          ))}
        </div>
        {isManager && !editing && (
          <div className="flex gap-2">
            <Button onClick={() => setModal({ kind: 'add' })}>
              <Plus size={17} aria-hidden="true" /> {t('fp_add')}
            </Button>
            <Button
              variant="secondary"
              className="floor-edit-button"
              disabled={mode !== 'floor'}
              onClick={() => (setAssigning(false), setEditing(true))}
            >
              <Move size={17} aria-hidden="true" /> {t('fp_edit')}
            </Button>
            <MoreMenu
              items={[
                !assigning && { id: 'assign', icon: UserCog, label: t('assign_btn'), run: () => setAssigning(true) },
                { id: 'areas', icon: Layers, label: t('fp_areas'), run: () => setModal({ kind: 'areas' }) },
              ].filter(Boolean)}
            />
          </div>
        )}
      </div>

      )}

      <AnimatePresence>{assigning && <AssignBar onDone={() => setAssigning(false)} />}</AnimatePresence>

      {isWaiter && mode === 'unavailable' ? (
        <UnavailableBoard />
      ) : isWaiter && mode === 'cards' ? (
        <div className="mt-4">
          <OrderCards tables={boardTables} info={info} orders={liveTicketsFor} areaLabel={areaLabel} mine={(id) => isManager && assignedTables.includes(id)} onOpen={open} canOpen={canOpen} ownerName={(id) => waiterName(waiterFor(id))} />
        </div>
      ) : (
      <div className={`mt-4 ${isManager ? 'grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_280px]' : ''}`}>
        <div className="min-w-0">
          {q && (
            <div className="mb-3 flex flex-wrap items-center gap-2" role="status">
              <span className="text-sm font-bold text-muted-foreground">
                <span className="tabular">{matches.length}</span> {t('fp_matches')}
              </span>
              {matches.slice(0, 12).map((x) => (
                <button
                  key={x.id}
                  onClick={() => goTo(x.id)}
                  disabled={editing}
                  className="clay-sm clay-press inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className={`h-2.5 w-2.5 rounded-full ${floorStyle[floorStatus(x.id)].dot}`} aria-hidden="true" />
                  {x.name}
                  <span className="font-semibold text-muted-foreground">{areaLabel(x.area)}</span>
                </button>
              ))}
            </div>
          )}

          {mode === 'list' ? (
            <>
              <AreaTabs areas={usedAreas} value={listArea} onChange={setListArea} withAll label={areaLabel} />
              <div className="mt-3">
                <TableList rows={listRows} info={info} areaLabel={areaLabel} onOpen={open} onEdit={(x) => setModal({ kind: 'edit', table: x })} canManage={isManager} onRemoved={removed} />
              </div>
            </>
          ) : usedAreas.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center">
              <UserCog size={32} className="mx-auto text-muted-foreground" aria-hidden="true" />
              <p className="mt-3 font-semibold text-muted-foreground">{t('no_tables')}</p>
            </div>
          ) : (
            <section className="glass rounded-[2rem] p-2 sm:p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-2 pt-1">
                <AreaTabs areas={usedAreas} value={area} onChange={setArea} disabled={editing && draft.dirty} label={areaLabel} />
                <p className="tabular text-sm font-semibold text-muted-foreground">
                  {areaTables.length} {t('dine_tables')} · {areaFree} {t('fs_available')}
                </p>
              </div>

              {editing && (
                <EditBar
                  selected={selected}
                  dirty={draft.dirty}
                  bad={Boolean(draft.bad)}
                  onRotate={() => draft.rotate(selectedId)}
                  onService={(v) => setTableService(selectedId, v)}
                  onRemove={(id) => {
                    const r = removeTable(id)
                    if (r) removed([r])
                    return r
                  }}
                  onSave={() => stopEditing(true)}
                  onCancel={() => stopEditing(false)}
                />
              )}

              <div className="relative">
                <FloorCanvas
                  areaId={area}
                  items={draft.items}
                  info={info}
                  editing={editing}
                  selectedId={selectedId}
                  badId={draft.bad}
                  onSelect={(id) => (setSelectedId(id), draft.clearBad())}
                  onOpen={tapTable}
                  onChange={draft.change}
                  onDragEnd={draft.clearBad}
                />
                {areaTables.length === 0 && (
                  <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
                    <div className="pointer-events-auto rounded-3xl bg-white/90 p-6 text-center shadow-xl">
                      <p className="font-semibold text-muted-foreground">{t('fp_empty_area')}</p>
                      {isManager && (
                        <Button className="mt-3" onClick={() => setModal({ kind: 'add' })}>
                          <Plus size={17} aria-hidden="true" /> {t('fp_add')}
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {isManager && (
          <ManagerPanel
            counts={counts}
            total={visibleTables.length}
            filters={{ ...filters, area: panelArea }}
            setFilters={setPanelFilters}
            areaOptions={areaOptions}
            locked={editing}
            onQuick={(kind) => setModal({ kind: 'quick', mode: kind })}
          />
        )}
      </div>
      )}

      <AnimatePresence>
        {modal?.kind === 'add' && <TableFormModal key="add" defaultArea={area ?? areas[0]?.id} onClose={() => setModal(null)} onSaved={(_, a) => mode === 'floor' && !editing && setArea(a)} />}
        {modal?.kind === 'edit' && <TableFormModal key="edit" editing={modal.table} onClose={() => setModal(null)} />}
        {modal?.kind === 'areas' && <AreasModal key="areas" onClose={() => setModal(null)} />}
        {modal?.kind === 'quick' && (
          <QuickActionModal key="quick" mode={modal.mode} tables={visibleTables} fromId={modal.fromId} onClose={() => setModal(null)} onOpen={goTo} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {openTable && !paying && (
          <>
            <motion.div key="overlay" className="fixed inset-0 z-40 bg-black/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closePanel} aria-hidden="true" />
            <TablePanel key={openTable.id} table={openTable} startAdding={addingFor === openTable.id} onClose={closePanel} onPay={(billId) => { setPayingBillId(billId); setPaying(true) }} onMove={() => { closePanel(); setModal({ kind: 'quick', mode: 'move', fromId: openTable.id }) }} />
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {paying && payingBill && openTable && (
          <PayDialog key="pay" bill={payingBill} tableName={openTable.name} onClose={() => { setPaying(false); setPayingBillId(null); if (payFromBills) { setOpenId(null); setPayFromBills(false) } }} onPay={addPayment} onConfirm={confirmPayment} />
        )}
      </AnimatePresence>

      {/* Undo for tables just removed */}
      <AnimatePresence>
        {undo && (
          <motion.div
            role="status"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            className="fixed inset-x-3 bottom-20 z-[65] mx-auto flex max-w-md items-center gap-3 rounded-xl border border-border bg-foreground px-4 py-3 text-sm font-semibold text-white lg:bottom-6"
          >
            <span className="min-w-0 flex-1">
              {undo.list.length === 1 ? `${t('menu_table')} ${undo.list[0].table.name}` : `${undo.list.length} ${t('fp_tables_n')}`} {t('fp_removed')}
            </span>
            <button
              onClick={() => (restoreTables(undo.list), setUndo(null))}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-white/15 px-3 font-bold hover:bg-white/25"
            >
              <Undo2 size={15} aria-hidden="true" /> {t('fp_undo')}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

// Area switcher over the plan (one area at a time) or the list (which can also show all)
function AreaTabs({ areas, value, onChange, withAll = false, disabled = false, label }) {
  const { t } = useLang()
  const options = [...(withAll ? [['all', t('fp_all_areas')]] : []), ...areas.map((a) => [a.id, label(a.id)])]
  if (options.length < 2) return <h2 className="font-display text-2xl font-bold sm:text-3xl">{options[0]?.[1]}</h2>
  return (
    <div role="tablist" aria-label={t('fp_area')} className="clay-inset -mx-1 flex max-w-full overflow-x-auto rounded-2xl p-1">
      {options.map(([id, text]) => (
        <button
          key={id}
          role="tab"
          aria-selected={value === id}
          disabled={disabled && value !== id}
          onClick={() => onChange(id)}
          className={`relative min-h-11 shrink-0 cursor-pointer rounded-xl px-4 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40 ${value === id ? 'text-white' : 'text-muted-foreground hover:text-foreground'}`}
        >
          {value === id && <motion.span layoutId={withAll ? 'list-area-pill' : 'area-pill'} className="absolute inset-0 rounded-xl bg-foreground" transition={{ type: 'spring', stiffness: 400, damping: 30 }} />}
          <span className="relative whitespace-nowrap">{text}</span>
        </button>
      ))}
    </div>
  )
}

function PayDialog({ bill, tableName, onClose, onPay, onConfirm }) {
  const { t } = useLang()
  const ref = useDialog(onClose)
  return (
    <motion.div className="fixed inset-0 z-[60] overflow-y-auto overscroll-contain bg-black/50 sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div
        ref={ref}
        tabIndex={-1}
        initial={{ y: 30, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 30, opacity: 0 }}
        role="dialog"
        aria-modal="true"
        aria-label={t('t_split_pay')}
        className="mx-auto min-h-full max-w-5xl bg-muted p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:min-h-0 sm:rounded-3xl sm:p-6"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-bold sm:text-2xl">
            {t('t_split_pay')} · {t('menu_table')} {tableName}
          </h2>
          <button onClick={onClose} aria-label={t('fp_close')} className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full bg-card hover:bg-white">
            <X size={20} />
          </button>
        </div>
        <BillDetail key={bill.id} bill={bill} onPay={onPay} onConfirm={onConfirm} />
      </motion.div>
    </motion.div>
  )
}

// Overflow menu for the tools used less often, so the toolbar stays on one line on tablets
function MoreMenu({ items }) {
  const { t } = useLang()
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false) }
    const onKeyDown = (event) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  return (
    <div className="relative" ref={rootRef}>
      <Button variant="secondary" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" aria-label={t('fp_more_tools')} className="px-3">
        <MoreHorizontal size={18} aria-hidden="true" />
      </Button>
      {open && (
        <>
          <ul role="menu" className="absolute right-0 z-40 mt-1 w-56 rounded-xl border border-border bg-card p-1">
            {items.map((it) => (
              <li key={it.id} role="none">
                <button
                  role="menuitem"
                  onClick={() => (setOpen(false), it.run())}
                  className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold hover:bg-muted"
                >
                  <it.icon size={16} className="text-muted-foreground" aria-hidden="true" /> {it.label}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
