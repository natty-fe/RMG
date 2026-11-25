import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { usage, shortages, usedBy } from './stock'
import { backendOn, usesSupabase, STORE_KEY, call, guestScope, poll, fetchBranches, floorChanges, applyFloor, fetchFloor, myTickets, rememberTicket, tokenFor, wireLine, visitFor, forgetVisit, requestKey, clearRequestKey, outbox, queueAction, flushOutbox, saveDishApi, deleteDishApi, saveIngredientApi, deleteIngredientApi, setStockApi } from './odoo'
import { getSession, setDirectory, setStaffProfile, setSessionPhoto } from './session'

// Demo fixtures are only needed by builds without a backend. Keep them out of the regular app's
// initial bundle; the offline/file build still loads the same fixtures before the store initializes.
let demoData = null
const demoDataPromise = backendOn ? null : import('./data').then((module) => (demoData = module))

// Shared state for customers, dine-in, kitchen and cashier. It is saved in the browser and
// synced between tabs, so a customer tab sees the kitchen accept its order.
//
// With a backend switched on (VITE_BACKEND=supabase or odoo) the server owns:
//   * the floor (areas, tables, waiter assignments): loaded from Odoo, every change sent back;
//   * orders, kitchen tickets, bills, payments and guest calls: every action is done by the server,
//     which checks it, prices it and answers with the current state, which replaces the local copy;
//   * the menu (with recipes and photos), ingredients and stock: orders take ingredients out of
//     stock on the server, and managers' and the kitchen's edits are made there.
//   * the branch's settings and kitchen stations, so every device follows what the manager set.
// Other devices' changes are picked up every few seconds. Unsent items (drafts) stay on the device
// taking them. Staff work done without a connection waits in an outbox and is sent when it returns.

// All money is handled in cents (santim) to avoid floating-point drift
export const toCents = (birr) => Math.round(birr * 100)
export const fromCents = (c) => c / 100
export const billDue = (bill) => (Array.isArray(bill?.items) ? bill.items : []).reduce((s, i) => s + toCents(Number(i?.price) || 0), 0)
export const confirmedPaid = (bill) => (Array.isArray(bill?.payments) ? bill.payments : []).filter((p) => p?.status === 'confirmed').reduce((s, p) => s + (Number(p.amount) || 0) - (Number(p.tip) || 0), 0)
export const pendingPaid = (bill) => (Array.isArray(bill?.payments) ? bill.payments : []).filter((p) => p?.status === 'initiated').reduce((s, p) => s + (Number(p.amount) || 0) - (Number(p.tip) || 0), 0)

// Same bill, payer, method and amount with nothing cancelled in between: the same key, so a retry
// isn't counted twice. A cancelled payment changes the key: paying again after a void or an undo is
// a new payment, however alike it looks.
export function paymentKey(bill, payer, method, amount, paidSoFar) {
  const cancelled = bill.payments.filter((p) => ['void', 'reversed'].includes(p.status)).length
  return `${bill.id}:${payer}:${method}:${amount}:${paidSoFar}:${cancelled}`
}

// Tax is off until a restaurant's own rules are set up (they differ by restaurant and country).
// With the backend the branch's settings come from the server.
export const demoTax = { vatRegistered: false, taxRate: 15, pricesIncludeVat: true, serviceCharge: 0, vatRate: 15, provider: 'none', seller: { name: '', tin: '', vatRegistrationNumber: '', businessLicenseNumber: '', city: '', region: '', branch: '' } }

// What a bill is made of: from the server, or worked out the same way for the demo
export function billTax(bill, tax = demoTax) {
  if (bill.tax) return bill.tax
  const total = fromCents(billDue(bill))
  const vat = tax.vatRegistered ? Math.round((total - total / (1 + tax.vatRate / 100)) * 100) / 100 : 0
  return { net: Math.round((total - vat) * 100) / 100, service: 0, vat, total }
}

// The "I've paid" notices a guest sent from this device, so they can take one back if it was a mistake
const MY_PAYMENTS = 'gebeta-my-payments'
export const myPayments = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(MY_PAYMENTS))
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}
const rememberPayment = (ref) => localStorage.setItem(MY_PAYMENTS, JSON.stringify([...myPayments(), ref].slice(-20)))

// Bump the version in odoo.js when the saved shape changes, so old saved data is replaced
const KEY = STORE_KEY

// With the backend nothing is shown until the server has answered: demo dishes and prices must never
// pass for a real restaurant's
const emptyState = () => ({
  loaded: false,
  branches: [],
  branchDetails: {},
  branchLookups: {},
  tickets: [],
  bills: [],
  parties: [],
  drafts: {},
  assignments: {},
  requests: [],
  stations: {},
  profiles: {},
  guestWaiter: null,
  stock: {},
  menu: [],
  ingredients: [],
  tables: [],
  areas: [],
  settings: { cash: true, digital: true, guestPay: true, guestCall: true, cancelMinutes: 5, siteUrl: '', open: true, takeaway: true, lateMinutes: 10, undoMinutes: 10, maxWaiting: 8, maxQty: 50, categories: [], stations: [], providers: [] },
})

const demoState = () => ({
  loaded: Boolean(demoData),
  branches: [],
  branchDetails: {},
  branchLookups: {},
  tickets: demoData?.initialTickets ?? [],
  bills: demoData?.initialBills ?? [],
  parties: [],
  drafts: {}, // tableId -> unsent lines
  assignments: { 'W-4001': ['t1', 't2', 't3', 't4'], 'W-4002': ['t5', 't6', 't7', 't8'] }, // waiter -> tables
  requests: [], // guests calling their waiter: { id, tableId, kind: 'call' | 'paid', amount, at, done }
  stations: __STAFF_AREA__ && demoData ? { 'K-1001': ['hot', 'fasting'], 'K-1002': ['drinks'] } : {}, // kitchen worker -> kinds of work
  profiles: {}, // staffId -> { photo }
  guestWaiter: null,
  stock: demoData?.initialStock ?? {}, // ingredientId -> portions left
  menu: demoData?.seedMenu() ?? [], // dishes as the manager edits them
  ingredients: demoData?.ingredients ?? [], // { id, name: { en, am }, low }
  // { id, name, area, seats, shape, x, y, w, h, service } — x/y/w/h is the saved floor-plan spot,
  // service is 'cleaning' or 'out' (out of service), kept apart from the table's order status
  tables: demoData?.floor.flatMap((a) => a.tables.map((t) => ({ ...t, area: a.id }))) ?? [],
  areas: defaultAreas.map((id) => ({ id })), // { id, name?: { en, am } } — built-in areas have no name, they use translations
  settings: {
    cash: true, // accept cash
    digital: true, // accept digital payments
    guestPay: true, // guests may pay from their own phone
    guestCall: true, // guests may call their waiter
    cancelMinutes: 5, // guests may cancel within this many minutes, until the kitchen accepts
    siteUrl: '', // public address printed in table QR codes; empty means this device's address
    open: true, // taking orders from guests
    takeaway: true, // guests may order takeaway
    lateMinutes: 10, // a ticket turns red after this long
    undoMinutes: 10, // how long whoever took a payment may undo it
    maxWaiting: 8, // guest orders a table may have waiting for the kitchen
    maxQty: 50, // of one dish on one order
    categories: demoData?.defaultCategories ?? [],
    stations: demoData?.defaultStations ?? [],
    providers: demoData?.defaultProviders ?? [],
  },
})

const initialState = () => (backendOn ? emptyState() : demoState())
const isRecord = (value) => value != null && typeof value === 'object' && !Array.isArray(value)
const asRecord = (value, fallback = {}) => isRecord(value) ? value : fallback
const asArray = (value, fallback = []) => Array.isArray(value) ? value : fallback
const asAssignments = (value, fallback = {}) => isRecord(value)
  ? Object.fromEntries(Object.entries(value).map(([id, tables]) => [id, asArray(tables)]))
  : fallback

function normalizeState(saved = {}) {
  const fresh = initialState()
  const seedStories = new Map((demoData?.seedMenu() ?? []).map((dish) => [dish.id, dish.story]))
  const menu = asArray(saved.menu, fresh.menu).map((dish) => ({
    ...dish,
    story: dish.story ?? seedStories.get(dish.id) ?? { en: '', am: '' },
  }))
  const merged = { ...fresh, ...asRecord(saved), menu, settings: { ...fresh.settings, ...asRecord(saved.settings) }, stock: { ...fresh.stock, ...asRecord(saved.stock) } }
  return {
    ...merged,
    branches: asArray(merged.branches),
    branchDetails: asRecord(merged.branchDetails),
    branchLookups: asRecord(merged.branchLookups),
    tickets: asArray(merged.tickets),
    bills: asArray(merged.bills),
    parties: asArray(merged.parties),
    requests: asArray(merged.requests),
    tables: asArray(merged.tables),
    areas: asArray(merged.areas),
    ingredients: asArray(merged.ingredients),
    assignments: asAssignments(merged.assignments),
    drafts: asRecord(merged.drafts),
    stations: asRecord(merged.stations),
    profiles: asRecord(merged.profiles),
  }
}

function load() {
  try {
    // Repair malformed/null collections from older or synced browser state.
    return normalizeState(JSON.parse(localStorage.getItem(KEY)) ?? {})
  } catch {
    return initialState()
  }
}

// Next number after the highest existing id, e.g. A-1044 -> A-1045
const nextId = (list, prefix, base) => `${prefix}${Math.max(base, ...list.map((x) => Number(x.id.slice(prefix.length)) || 0)) + 1}`

// Turns order lines into a kitchen ticket and price snapshots on a bill
// `by`: the staff ID of the waiter who entered it, or null when the guest ordered from their phone
function addOrder(s, { ticketId, type, table, restaurantId, lines, note, customer, by = null }) {
  const used = usage(s.menu, lines)
  const ticket = {
    id: ticketId,
    type,
    by,
    table: table ? `T${table.name}` : null,
    tableId: table?.id ?? null,
    restaurantId,
    status: 'pending',
    createdAt: Date.now(),
    items: lines.map((l) => ({ name: l.name, qty: l.qty, option: l.option, ...(l.note && { note: l.note }) })),
    ...(note && { note }),
    ...(customer && { customer }),
    used, // ingredients taken from stock, given back if the order is cancelled or rejected
  }
  const items = lines.flatMap((l) =>
    Array.from({ length: l.qty }, (_, n) => ({
      id: `${ticketId}-${l.key}-${n}`,
      name: l.option ? { en: `${l.name.en} (${l.option.en})`, am: `${l.name.am} (${l.option.am})` } : l.name,
      price: l.unitPrice,
    })),
  )
  const open = table && s.bills.find((b) => b.tableId === table.id && !b.closed)
  const bills = open
    ? s.bills.map((b) => (b === open ? { ...b, items: [...b.items, ...items] } : b))
    : [
        ...s.bills,
        {
          id: nextId(s.bills, 'B-', 2200),
          tableId: table?.id ?? null,
          label: table ? `T${table.name}` : `Takeaway ${ticketId}`,
          items,
          payments: [],
        },
      ]
  const stock = { ...s.stock }
  for (const [ing, n] of Object.entries(used)) stock[ing] = Math.max(0, (stock[ing] ?? 0) - n)
  // New guests ordering means the table was clean after all
  const tables = table ? s.tables.map((t) => (t.id === table.id && t.service === 'cleaning' ? { ...t, service: undefined } : t)) : s.tables
  return { ...s, tickets: [...s.tickets, ticket], bills, stock, tables }
}

function closeSettledRequests(s) {
  const settled = (tableId) => {
    const bill = s.bills.find((b) => b.tableId === tableId && !b.closed)
    return !bill || billDue(bill) === confirmedPaid(bill)
  }
  const release = new Set(s.bills.filter((bill) => {
    if (!bill.tableId || bill.closed || !bill.items.length || billDue(bill) !== confirmedPaid(bill) || s.drafts[bill.tableId]?.length) return false
    return !s.tickets.some((ticket) => ticket.tableId === bill.tableId && !['completed', 'rejected', 'cancelled'].includes(ticket.status))
  }).map((bill) => bill.tableId))
  return {
    ...s,
    bills: s.bills.map((bill) => release.has(bill.tableId) ? { ...bill, closed: true } : bill),
    tables: s.tables.map((table) => release.has(table.id) ? { ...table, occupied: true } : table),
    requests: s.requests.map((r) => (!r.done && (settled(r.tableId) || release.has(r.tableId)) ? { ...r, done: true } : r)),
  }
}

// An open bill or food still on its way ties guests to a table
function tableBusy(s, id) {
  return s.bills.some((b) => b.tableId === id && !b.closed) || s.tickets.some((x) => x.tableId === id && !['completed', 'rejected', 'cancelled'].includes(x.status))
}

// Points a table's open bill, live tickets, unsent items and calls at another table
function retarget(s, fromId, toId) {
  const to = s.tables.find((t) => t.id === toId)
  const live = (x) => x.tableId === fromId && !['completed', 'rejected', 'cancelled'].includes(x.status)
  const { [fromId]: moving = [], ...drafts } = s.drafts
  const joined = [...(s.drafts[toId] ?? [])]
  for (const l of moving) {
    const same = joined.findIndex((x) => x.key === l.key)
    if (same >= 0) joined[same] = { ...joined[same], qty: joined[same].qty + l.qty }
    else joined.push(l)
  }
  // The guests' waiter keeps serving them at the new table (unless that table already has a waiter)
  const waiter = Object.keys(s.assignments).find((w) => s.assignments[w].includes(fromId))
  const toHasWaiter = Object.values(s.assignments).some((list) => list.includes(toId))
  const assignments =
    waiter && !toHasWaiter ? Object.fromEntries(Object.entries(s.assignments).map(([w, list]) => [w, w === waiter ? [...list.filter((x) => x !== fromId), toId] : list])) : s.assignments
  return {
    ...s,
    assignments,
    tickets: s.tickets.map((x) => (live(x) ? { ...x, tableId: toId, table: `T${to.name}` } : x)),
    bills: s.bills.map((b) => (b.tableId === fromId && !b.closed ? { ...b, tableId: toId, label: `T${to.name}` } : b)),
    drafts: { ...drafts, [toId]: joined },
    requests: s.requests.map((r) => (r.tableId === fromId && !r.done ? { ...r, tableId: toId } : r)),
    // Guests now sit at the new table. Moving a party releases the old table immediately.
    tables: s.tables.map((t) => (t.id === toId || t.id === fromId ? { ...t, service: undefined } : t)),
  }
}

function restock(stock, used = {}) {
  const next = { ...stock }
  for (const [ing, n] of Object.entries(used)) next[ing] = (next[ing] ?? 0) + n
  return next
}

const StoreContext = createContext(null)

export function StoreProvider({ children }) {
  const [state, setState] = useState(load)
  const [syncError, setSyncError] = useState(null)
  const [runtimeError, setRuntimeError] = useState(null)
  const [offline, setOffline] = useState(false)
  const [waiting, setWaiting] = useState(() => outbox().length) // staff actions waiting to send
  const [visitEnded, setVisitEnded] = useState(0) // bumped when a guest's table visit stops working
  const [visitClosing, setVisitClosing] = useState(0) // bumped when staff frees the guest's table
  const [visitRestored, setVisitRestored] = useState(0) // bumped when staff reopens the visit
  const [visitMoved, setVisitMoved] = useState(null)
  const stamps = useRef({}) // the server's version of what this tab last saw
  const visitStatus = useRef({ key: null, status: null })
  const pending = useRef(0) // changes on their way to the server
  const changes = useRef(0) // bumped by every change, so a check that started before one doesn't undo it

  useEffect(() => {
    if (!demoDataPromise) return
    let active = true
    demoDataPromise.then(() => {
      if (active) setState(load())
    }).catch(() => setSyncError('Could not load the menu data. Reload the page and try again.'))
    return () => { active = false }
  }, [])

  // Keep JavaScript failures inside the app rather than exposing browser-level error details.
  // React render failures are handled by ErrorBoundary.
  useEffect(() => {
    const onError = (event) => {
      event.preventDefault()
      setRuntimeError('Something went wrong. Please try again.')
    }
    const onRejection = (event) => {
      event.preventDefault()
      setRuntimeError('An action could not be completed. Please try again.')
    }
    const onStorageWarning = () => setRuntimeError('Device storage is full. Changes are kept temporarily for this visit.')
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    window.addEventListener('rmg-storage-warning', onStorageWarning)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
      window.removeEventListener('rmg-storage-warning', onStorageWarning)
    }
  }, [])

  // Puts the server's floor into the store (and the tab's saved copy) without sending it back
  const takeFloor = (floor) => {
    if (!isRecord(floor)) return
    stamps.current.floor = floor.stamp
    const latest = load()
    const staff = asArray(floor.staff).filter((person) => person && typeof person.id === 'string' && typeof person.name === 'string' && Array.isArray(person.roles))
    if (Array.isArray(floor.staff)) setDirectory(staff)
    const session = getSession()
    const profiles = staff.length
      ? staff.reduce((all, person) =>
        ({ ...all, [person.id]: {
          ...all[person.id],
          name: person.name,
          roles: person.roles,
          // Keep this tab's newly saved photo if a directory request started before the save.
          photo: person.id === session?.id && Object.hasOwn(session, 'photo') ? session.photo : person.photo || null,
        } }), latest.profiles ?? {})
      : latest.profiles
    const next = {
      ...latest,
      profiles,
      tables: asArray(floor.tables, latest.tables),
      areas: asArray(floor.areas, latest.areas),
      assignments: asAssignments(floor.assignments, latest.assignments),
      ...(isRecord(floor.stations) && { stations: floor.stations }),
    }
    localStorage.setItem(KEY, JSON.stringify(next))
    setState(next)
  }
  const staffBranch = () => getSession()?.branchId

  // Puts the server's orders, bills and calls into the store
  const takeService = (svc) => {
    if (!svc || !Array.isArray(svc.tickets)) return
    const latest = load()
    const waiter = svc.waiter ?? null
    const session = getSession()
    if (waiter) setStaffProfile(waiter)
    const profiles = waiter?.id && Object.hasOwn(waiter, 'photo')
      ? { ...latest.profiles, [waiter.id]: {
        ...latest.profiles?.[waiter.id],
        name: waiter.name,
        roles: waiter.roles,
        // Ignore an older service response for the signed-in waiter's own photo.
        photo: waiter.id === session?.id && Object.hasOwn(session, 'photo') ? session.photo : waiter.photo || null,
      } }
      : latest.profiles
    const next = {
      ...latest,
      tickets: asArray(svc.tickets, latest.tickets),
      bills: asArray(svc.bills, latest.bills),
      parties: asArray(svc.parties, latest.parties),
      requests: asArray(svc.requests, latest.requests),
      profiles,
      guestWaiter: waiter,
      ...(svc.tax && { tax: svc.tax }),
    }
    localStorage.setItem(KEY, JSON.stringify(next))
    setState(next)
  }
  // The menu, ingredients, stock and the branch's settings from the server (photos are served by Odoo too)
  const takeCatalogue = (cat) => {
    if (!Array.isArray(cat?.menu)) return
    stamps.current.catalogue = cat.stamp
    const latest = load()
    const settings = { ...latest.settings, ...asRecord(cat.settings) }
    settings.categories = asArray(settings.categories, latest.settings.categories)
    settings.stations = asArray(settings.stations, latest.settings.stations)
    settings.providers = asArray(settings.providers, latest.settings.providers)
    const next = {
      ...latest,
      loaded: true,
      menu: cat.menu,
      ingredients: asArray(cat.ingredients, latest.ingredients),
      stock: asRecord(cat.stock, latest.stock),
      settings,
    }
    localStorage.setItem(KEY, JSON.stringify(next))
    setState(next)
  }

  // What a guest at a table sends with each action
  const atTable = (table) => {
    const branch = guestScope()?.branch
    return { branch, table, visit: visitFor(branch, table)?.visit ?? null }
  }

  // One action done by the server. Its answer replaces the local orders and bills (and the floor,
  // when tables changed state). On failure the reason is shown and the local copy is left alone.
  // With `queue`, staff work that can't reach the server waits in the outbox instead of failing.
  const serve = async (path, params, { floor = false, stock = false, queue = false, reportError = true } = {}) => {
    pending.current++
    changes.current++
    let answer
    try {
      answer = (await call(path, params)) ?? {}
      takeService(answer?.service ?? answer)
      setSyncError(null)
      setOffline(false)
    } catch (e) {
      if (queue && e.code === 'offline') {
        queueAction(getSession()?.id, path, params)
        setWaiting(outbox().length)
        setOffline(true)
        return { queued: true }
      }
      if (reportError) setSyncError(e.message)
      return { error: e.message, diagnostic: e.diagnostic ?? null }
    } finally {
      pending.current--
    }
    if (floor || stock) await pullRef.current?.()
    return answer
  }

  // Backend: every open screen asks what changed since it last looked. Staff ask often; a guest
  // following an order less often; a guest reading the menu rarely; other pages and hidden tabs not
  // at all. Skipped while this tab's own changes are still being saved.
  const pullRef = useRef(null)
  useEffect(() => {
    if (!backendOn) return
    let stopped = false
    let timer
    const pull = async () => {
      const staff = getSession()
      const scope = guestScope()
      if (pending.current || document.hidden || (!staff && !scope)) return
      const seen = changes.current
      try {
        if (staff && outbox().length) {
          const refused = await flushOutbox(staff.id)
          setWaiting(outbox().length)
          if (refused.length) setSyncError(refused.join(' '))
        }
        const visit = scope?.table ? visitFor(scope.branch, scope.table)?.visit : null
        const answer = await poll({ ...(!staff && { branch: scope.branch, table: visit ? scope.table : null, visit, tickets: myTickets() }), stamps: stamps.current })
        if (stopped || pending.current || changes.current !== seen) return
        if (!answer || typeof answer !== 'object') {
          setSyncError('sync_unavailable')
          return
        }
        setOffline(false)
        if (staff && answer?.who !== 'staff') return window.dispatchEvent(new Event('gebeta-session-ended'))
        if (answer.floor) takeFloor(answer.floor)
        if (answer.service) takeService(answer.service)
        if (answer.catalogue) takeCatalogue(answer.catalogue)
        Object.assign(stamps.current, answer.stamps)
        const visitKey = scope?.table ? `${scope.branch}/${scope.table}` : null
        if (visitStatus.current.key !== visitKey) visitStatus.current = { key: visitKey, status: null }
        if (answer.visit === 'moved' && answer.movedTo && scope?.table) {
          const movedStatus = `moved:${answer.movedTo}`
          if (visitStatus.current.status !== movedStatus) {
            visitStatus.current.status = movedStatus
            setVisitMoved({ branch: scope.branch, from: scope.table, to: answer.movedTo })
          }
        } else if (answer.visit === 'ended' && scope?.table && visitStatus.current.status !== 'ended') {
          visitStatus.current.status = 'ended'
          forgetVisit(scope.branch, scope.table)
          setVisitEnded((n) => n + 1)
        }
        if (answer.visit === 'closing' && scope?.table && visitStatus.current.status !== 'closing') {
          visitStatus.current.status = 'closing'
          setVisitClosing((n) => n + 1)
        }
        if (answer.visit === 'active' && scope?.table && visitStatus.current.status === 'closing') {
          visitStatus.current.status = 'active'
          setVisitRestored((n) => n + 1)
        }
      } catch (e) {
        if (stopped) return
        if (e.code === 'offline') setOffline(true)
        else setSyncError(e.message)
      }
    }
    pullRef.current = pull
    // Kitchen accepts and cashier confirmations are time-sensitive across devices.
    // Keep active staff and table visits in a short polling loop while the page is visible.
    const delay = () => (getSession() ? 2000 : guestScope()?.table || myTickets().length ? 3000 : 60000)
    const loop = async () => {
      await pull()
      if (!stopped) timer = setTimeout(loop, delay())
    }
    loop()
    const onFocus = () => document.visibilityState === 'visible' && pull()
    // Mobile browsers can restore a page from the back/forward cache without a fresh mount.
    // Pull immediately so visit restoration and cashier payment decisions show on return.
    const onPageShow = () => pull()
    const onOnline = () => pull()
    // Someone signed in or out: what is on screen was for someone else
    const onSession = () => {
      stamps.current = {}
      const latest = load()
      const session = getSession()
      if (session?.id) {
        latest.profiles = {
          ...latest.profiles,
          [session.id]: {
            ...latest.profiles?.[session.id],
            name: session.name,
            roles: session.roles,
            photo: session.photo ?? null,
          },
        }
        localStorage.setItem(KEY, JSON.stringify(latest))
      }
      setState(latest)
      pull()
    }
    document.addEventListener('visibilitychange', onFocus)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('online', onOnline)
    window.addEventListener('gebeta-session', onSession)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onFocus)
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('gebeta-session', onSession)
    }
  }, [])

  // The public list of restaurants, for the directory and guest pages
  const loadBranches = async (branchKey = null) => {
    if (!backendOn) return
    if (branchKey) setState((st) => ({ ...st, branchLookups: { ...st.branchLookups, [branchKey]: { status: 'loading' } } }))
    try {
      const branches = await fetchBranches(branchKey)
      const latest = load()
      const branch = asArray(branches).find((row) => row?.id === branchKey)
      const branchDetails = { ...latest.branchDetails }
      if (branch) branchDetails[branchKey] = branch
      else if (branchKey) delete branchDetails[branchKey]
      const next = branchKey
        ? {
            ...latest,
            branchDetails,
            branchLookups: { ...latest.branchLookups, [branchKey]: { status: branch ? 'found' : 'not_found', at: Date.now() } },
            branchesAt: Date.now(),
          }
        : { ...latest, branches: asArray(branches), branchesAt: Date.now() }
      localStorage.setItem(KEY, JSON.stringify(next))
      setState(next)
    } catch (e) {
      if (e.code === 'offline') setOffline(true)
      setState((st) => ({
        ...st,
        branchLookups: branchKey
          ? { ...st.branchLookups, [branchKey]: { status: 'error', code: e.code, at: Date.now() } }
          : st.branchLookups,
        branchesAt: st.branchesAt ?? -1,
      }))
    }
  }

  // Sends one batch of floor changes. The server's answer replaces the local copy, so anything it
  // refused (no permission, table still busy) snaps back to how it really is.
  const pushFloor = async (changes) => {
    pending.current++
    changes.current++
    try {
      const answer = await applyFloor(changes)
      takeFloor(answer.floor)
      setSyncError(answer.refused?.length ? answer.refused.join(' ') : null)
      return !answer.refused?.length
    } catch (e) {
      setSyncError(e.message)
      try {
        takeFloor(await fetchFloor(staffBranch()))
      } catch {
        // still offline: keep the local copy and try again on the next check
      }
      return false
    } finally {
      pending.current--
    }
  }

  // Another tab changed the data (e.g. the kitchen accepted an order)
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === KEY && e.newValue) {
        try { setState(normalizeState(JSON.parse(e.newValue))) } catch { setState(load()) }
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // Apply each change to the latest saved data, not this tab's copy, so two tabs can't undo each other
  const update = (fn) => {
    const prev = load()
    const next = fn(prev)
    localStorage.setItem(KEY, JSON.stringify(next))
    setState(next)
    if (!backendOn) {
      const scope = guestScope()
      const ended = prev.bills.some((bill) => bill.tableId === scope?.table && !bill.closed && next.bills.some((saved) => saved.id === bill.id && saved.closed))
      if (ended) setVisitEnded((n) => n + 1)
    }
    // Staff changes to the floor go to the server; guests never change it
    if (backendOn && getSession()) {
      const changes = floorChanges(prev, next)
      if (changes) pushFloor(changes)
    }
  }
  const { tickets, bills, parties = [], drafts, assignments, requests, stations, profiles, settings, stock, tables, menu, ingredients, areas, tax } = state

  const addDraft = (tableId, item, option) =>
    update((s) => {
      const lines = s.drafts[tableId] ?? []
      const key = `${item.id}|${option?.id ?? ''}`
      const existing = lines.find((l) => l.key === key)
      const next = existing
        ? lines.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l))
        : [...lines, { key, itemId: item.id, optionId: option?.id, name: item.name, option: option?.name, unitPrice: item.price + (option?.price ?? 0), qty: 1 }]
      return { ...s, drafts: { ...s.drafts, [tableId]: next } }
    })

  const setDraftQty = (tableId, key, qty) =>
    update((s) => ({
      ...s,
      drafts: {
        ...s.drafts,
        [tableId]: qty <= 0 ? s.drafts[tableId].filter((l) => l.key !== key) : s.drafts[tableId].map((l) => (l.key === key ? { ...l, qty } : l)),
      },
    }))

  // Waiter sends a table's unsent items to the kitchen. Refused if stock has run out since they were added.
  const sendToKitchen = (table, party = null) => {
    const latest = load()
    const lines = latest.drafts[table.id] ?? []
    if (!lines.length) return {}
    const missing = shortages(latest.menu, latest.stock, lines)
    if (missing.length) return { missing }
    if (backendOn) {
      // The server makes the ticket and bill and takes the ingredients out of stock
      const where = `send:${table.id}:${party ?? 'table'}`
      return serve('/gebeta/order/send', { table: table.id, lines: lines.map(wireLine), key: requestKey(where, lines), party }, { floor: true, stock: true, queue: true }).then((a) => {
        if (a.error) return { error: a.error, diagnostic: a.diagnostic ?? null }
        if (a.missing) return { missing: a.missing }
        clearRequestKey(where)
        update((s) => ({ ...s, drafts: { ...s.drafts, [table.id]: [] } }))
        return { ticketId: a.ticket, queued: a.queued }
      })
    }
    const ticketId = nextId(latest.tickets, 'A-', 1044)
    update((s) => ({ ...addOrder(s, { ticketId, type: 'dinein', table, lines, by: getSession()?.id ?? null }), drafts: { ...s.drafts, [table.id]: [] } }))
    return { ticketId }
  }

  // Customer places an order from a table QR or the directory. Stock is checked again here, at the last
  // moment, so an ingredient that ran out while they were choosing can't slip through.
  const placeOrder = ({ type, table, restaurantId, lines, note, customer, accountToken }) => {
    const latest = load()
    const missing = shortages(latest.menu, latest.stock, lines)
    if (missing.length) return { missing }
    if (backendOn) {
      // Tapping again after a failure sends the same key, so the order can't be placed twice
      const where = `place:${restaurantId}:${table?.id ?? 'takeaway'}`
      const to = table ? atTable(table.id) : { branch: guestScope()?.branch, table: null, visit: null }
      return serve('/gebeta/order/place', { ...to, type, lines: lines.map(wireLine), note: note ?? null, customer: customer ?? null, restaurant: restaurantId, key: requestKey(where, lines), account_token: accountToken ?? null }, { stock: true }).then((a) => {
        if (a.error) return { error: a.error, diagnostic: a.diagnostic ?? null }
        if (a.missing) return { missing: a.missing }
        clearRequestKey(where)
        rememberTicket(a.ticket, a.token)
        return { ticketId: a.ticket }
      })
    }
    const ticketId = nextId(latest.tickets, 'A-', 1044)
    update((s) => addOrder(s, { ticketId, type, table, restaurantId, lines, note, customer }))
    return { ticketId }
  }

  const moveTicket = (id, status) => {
    // A rejected order was never cooked: the server puts its ingredients back
    if (backendOn) {
      return serve('/gebeta/ticket/move', { ticket: id, status }, { stock: status === 'rejected', queue: true }).then((a) => {
        // Shown as done straight away; the kitchen can keep working while the connection is down
        if (a.queued) setState((st) => ({ ...st, tickets: st.tickets.map((x) => (x.id === id ? {
          ...x, status,
          ...(status === 'rejected' ? { rejectedFromStatus: x.status } : {}),
          ...(x.status === 'rejected' && status === x.rejectedFromStatus ? { rejectedFromStatus: undefined } : {}),
        } : x)) }))
        return a
      })
    }
    return update((s) => {
      const ticket = s.tickets.find((x) => x.id === id)
      const rejecting = status === 'rejected' && ticket && ticket.status !== 'rejected'
      const undo = ticket?.status === 'rejected' && status === ticket.rejectedFromStatus
      if (undo && Object.entries(ticket.used ?? {}).some(([key, amount]) => (s.stock[key] ?? 0) < amount)) {
        throw new Error('There is not enough stock to restore this order. Ask a manager for help.')
      }
      // Rejecting returns ingredients; undoing the rejection consumes them again.
      const stock = rejecting ? restock(s.stock, ticket.used) : undo
        ? Object.fromEntries(Object.entries(s.stock).map(([key, qty]) => [key, qty - (ticket.used?.[key] ?? 0)]))
        : s.stock
      const worker = status === 'accepted' ? getSession() : null
      return closeSettledRequests({
        ...s,
        stock,
        tickets: s.tickets.map((x) => (x.id === id ? {
          ...x, status,
          ...(worker ? { acceptedBy: { id: worker.id, name: worker.name, photo: worker.photo ?? null, roles: worker.roles } } : {}),
          ...(rejecting ? { rejectedFromStatus: x.status } : {}),
          ...(undo ? { rejectedFromStatus: undefined } : {}),
        } : x)),
      })
    })
  }

  const addPayment = (billId, payment) =>
    backendOn
      ? serve('/gebeta/payment/add', { bill: billId, payment }, { queue: payment.method === 'cash' }).then((a) => {
          if (!a?.error && payment.method === 'digital' && usesSupabase) {
            void call('/gebeta/payment/recheck', { bill: billId, key: payment.key, branchId: staffBranch() }).catch(() => {})
          }
          if (a.queued) setState((st) => ({ ...st, bills: st.bills.map((b) => {
            if (b.id !== billId) return b
            const room = Math.max(0, billDue(b) - confirmedPaid(b) - pendingPaid(b))
            const tip = Math.max(0, payment.amount - room)
            return { ...b, payments: [...b.payments, { ...payment, tip, tipWaiterId: tip > 0 ? (b.waiterId ?? b.waiter?.id ?? null) : null, queued: true }] }
          }) }))
          return a
        })
      : update((s) => closeSettledRequests({
      ...s,
      bills: s.bills.map((b) => {
        if (b.id !== billId) return b
        // Idempotency: ignore a payment whose key is already recorded
        if (b.payments.some((p) => p.key === payment.key)) return b
        const room = Math.max(0, billDue(b) - confirmedPaid(b) - pendingPaid(b))
        const tip = Math.max(0, payment.amount - room)
        if (tip > 0 && !payment.tipConfirmed) return b
        return { ...b, payments: [...b.payments, { ...payment, tip, tipWaiterId: tip > 0 ? (b.waiterId ?? b.waiter?.id ?? null) : null }] }
      }),
    }))

  const confirmPayment = (billId, key) =>
    backendOn
      ? serve('/gebeta/payment/confirm', { bill: billId, key })
      : update((s) =>
      closeSettledRequests({
        ...s,
        bills: s.bills.map((b) => (b.id === billId ? { ...b, payments: b.payments.map((p) => (p.key === key ? { ...p, status: 'confirmed' } : p)) } : b)),
      }),
    )

  const recheckPayment = (billId, key) =>
    backendOn
      // Recheck failures belong on the payment card; they do not mean ordering is offline.
      ? serve('/gebeta/payment/recheck', { bill: billId, key, ...(usesSupabase ? { branchId: staffBranch() } : {}) }, { reportError: false })
      : update((s) => ({
          ...s,
          bills: s.bills.map((b) => (b.id === billId ? { ...b, payments: b.payments.map((p) => (p.key === key ? { ...p, verificationStatus: 'checking' } : p)) } : b)),
        }))

  // A phone payment that never arrived is voided, so the money can be taken another way
  const voidPayment = (billId, key) =>
    backendOn
      ? serve('/gebeta/payment/void', { bill: billId, key })
      : update((s) => ({
          ...s,
          bills: s.bills.map((b) => (b.id === billId ? { ...b, payments: b.payments.map((p) => (p.key === key && p.status === 'initiated' ? { ...p, status: 'void' } : p)) } : b)),
        }))

  // Guest asks their waiter to come and take payment (one open call per table)
  const callWaiter = (tableId, branchOverride, { reportError = true, returning = false } = {}) =>
    backendOn
      ? (() => {
          const branch = branchOverride ?? guestScope()?.branch
          return serve('/gebeta/guest/call', { ...atTable(tableId), branch, secret: visitFor(branch, tableId)?.secret ?? null, returning }, { reportError })
        })()
      : update((s) => {
          const now = Date.now()
          const pending = s.requests.filter((r) => r.tableId === tableId && r.kind === 'call' && !r.done)
          if (pending.some((r) => now - Number(r.at ?? 0) < 60_000)) return s
          return {
            ...s,
            requests: [
              ...s.requests.map((r) => (r.tableId === tableId && r.kind === 'call' && !r.done ? { ...r, done: true } : r)),
              { id: `R-${now}`, tableId, kind: 'call', at: now },
            ],
          }
        })

  // The guest takes their call back before the waiter answers it
  const cancelCall = (tableId, branchOverride, { reportError = true } = {}) =>
    backendOn
      ? (() => {
          const branch = branchOverride ?? guestScope()?.branch
          return serve('/gebeta/guest/call/cancel', { ...atTable(tableId), branch, secret: visitFor(branch, tableId)?.secret ?? null }, { reportError })
        })()
      : update((s) => ({ ...s, requests: s.requests.map((r) => (r.tableId === tableId && r.kind === 'call' && !r.done ? { ...r, done: true } : r)) }))

  // Guest shares a transaction number from their phone. Supabase starts an automatic receipt check;
  // both backends still leave the payment initiated until a cashier confirms it.
  const guestPay = (tableId, amountCents, ref, provider, tipConfirmed = false, receiptUrl = '') => {
    if (backendOn) {
      const guest = atTable(tableId)
      return serve('/gebeta/guest/pay', { ...guest, amount: amountCents, ref, provider, tipConfirmed, receiptUrl }).then((a) => {
        if (a.ref) {
          rememberPayment(a.ref)
          if (usesSupabase) void call('/gebeta/payment/auto-check', { ...guest, ref: a.ref }).catch(() => {})
        }
        return a
      })
    }
    rememberPayment(ref)
    return update((s) => {
      const bill = s.bills.find((b) => b.tableId === tableId && !b.closed)
      if (!bill) return s
      const open = billDue(bill) - confirmedPaid(bill) - pendingPaid(bill)
      const amount = amountCents
      if (amount <= 0) return s
      const tip = Math.max(0, amount - open)
      if (tip > 0 && !tipConfirmed) return s
      const payment = { key: `${bill.id}:guest:${ref}`, payer: 'guest', amount, tip, tipWaiterId: tip > 0 ? (bill.waiterId ?? bill.waiter?.id ?? null) : null, method: 'digital', provider, status: 'initiated', ref }
      return {
        ...s,
        bills: s.bills.map((b) => (b === bill ? { ...b, payments: [...b.payments, payment] } : b)),
        requests: [...s.requests, { id: `R-${Date.now()}`, tableId, kind: 'paid', amount, at: Date.now() }],
      }
    })
  }

  // Only called from the guest's explicit “Request a tax invoice” form.
  const requestTaxInvoice = (tableId, buyer) =>
    backendOn
      ? serve('/gebeta/guest/invoice-request', { ...atTable(tableId), buyer })
      : update((s) => ({
          ...s,
          bills: s.bills.map((bill) => bill.tableId === tableId && !bill.closed ? { ...bill, invoiceBuyer: { ...buyer, type: 'tax_invoice' } } : bill),
        }))

  // The guest tapped "I've paid" by mistake: they take it back before the staff check it
  const guestPayCancel = (tableId, ref) =>
    backendOn
      ? serve('/gebeta/guest/pay/cancel', { ...atTable(tableId), ref })
      : update((s) => {
          const bill = s.bills.find((b) => b.tableId === tableId && !b.closed)
          const p = bill?.payments.find((x) => x.ref === ref && x.payer === 'guest' && x.status === 'initiated')
          if (!p) return s
          const notice = s.requests.find((r) => r.tableId === tableId && r.kind === 'paid' && r.amount === p.amount && !r.done)
          return {
            ...s,
            bills: s.bills.map((b) => (b === bill ? { ...b, payments: b.payments.map((x) => (x === p ? { ...x, status: 'void', reason: 'Taken back by the guest' } : x)) } : b)),
            requests: s.requests.map((r) => (r === notice ? { ...r, done: true } : r)),
          }
        })

  // A payment confirmed by mistake is reversed (never deleted); the bill is owed again.
  // The server decides who may: whoever took it, within a few minutes, or a manager.
  const reversePayment = (billId, key, reason) =>
    backendOn
      ? serve('/gebeta/payment/reverse', { bill: billId, key, reason }, { reportError: false })
      : update((s) => ({
          ...s,
          bills: s.bills.map((b) => (b.id === billId && !b.closed ? { ...b, payments: b.payments.map((p) => (p.key === key && p.status === 'confirmed' ? { ...p, status: 'reversed', reason } : p)) } : b)),
        }))

  // A phone payment marked "didn't arrive" by mistake goes back to waiting to be checked
  const unvoidPayment = (billId, key) =>
    backendOn
      ? serve('/gebeta/payment/unvoid', { bill: billId, key })
      : update((s) => ({
          ...s,
          bills: s.bills.map((b) => (b.id === billId && !b.closed ? { ...b, payments: b.payments.map((p) => (p.key === key && p.status === 'void' ? { ...p, status: 'initiated' } : p)) } : b)),
        }))

  // Guest cancels before the kitchen accepts and within the restaurant's window; their lines leave the bill
  const cancelOrder = (ticketId) =>
    backendOn
      ? serve('/gebeta/ticket/cancel', { branch: guestScope()?.branch, ticket: ticketId, token: tokenFor(ticketId) ?? '' }, { stock: true })
      : update((s) => {
      const ticket = s.tickets.find((x) => x.id === ticketId)
      const windowMs = s.settings.cancelMinutes * 60000
      if (!ticket || ticket.status !== 'pending' || Date.now() - (ticket.createdAt ?? 0) > windowMs) return s
      const bills = s.bills
        .map((b) => ({ ...b, items: b.items.filter((i) => !i.id.startsWith(`${ticketId}-`)) }))
        .filter((b) => b.items.length || b.payments.length)
      return { ...s, stock: restock(s.stock, ticket.used), tickets: s.tickets.map((x) => (x.id === ticketId ? { ...x, status: 'cancelled' } : x)), bills }
    })

  // A manager's discount on a whole bill (no `kind` takes it off) or comp of one portion, with a reason
  const discountBill = (billId, kind, value, reason) => {
    if (backendOn) return serve('/gebeta/bill/discount', { bill: billId, kind, value, reason })
    return update((s) => ({
      ...s,
      bills: s.bills.map((b) => {
        if (b.id !== billId) return b
        const items = b.items.filter((i) => i.id !== 'discount')
        if (!kind) return { ...b, items, discount: undefined }
        const food = items.reduce((n, i) => n + toCents(i.price), 0)
        const off = kind === 'percent' ? Math.round((food * value) / 100) : Math.min(toCents(value), food)
        return { ...b, discount: { kind, value, reason }, items: [...items, { id: 'discount', fixed: true, name: { en: 'Discount', am: 'ቅናሽ' }, price: -off / 100 }] }
      }),
    }))
  }

  const compItem = (billId, item, reason, undo = false) => {
    if (backendOn) return serve('/gebeta/bill/comp', { bill: billId, item, reason, undo })
    return update((s) => ({
      ...s,
      bills: s.bills.map((b) =>
        b.id !== billId ? b : { ...b, items: b.items.map((i) => (i.id !== item ? i : undo ? { ...i, price: i.was, comped: undefined, was: undefined } : { ...i, was: i.price, price: 0, comped: reason })) },
      ),
    }))
  }

  // Manager gives a kitchen worker a kind of work, or takes it away
  // `current`: the stations the worker takes now, when that differs from what is saved (a barista's default)
  const toggleStation = (workerId, stationId, current) => {
    const list = current ?? load().stations[workerId] ?? []
    setWorkerStations(workerId, list.includes(stationId) ? list.filter((x) => x !== stationId) : [...list, stationId])
  }

  const setWorkerStations = (workerId, list) => {
    const stations = { ...load().stations, [workerId]: list }
    update((s) => ({ ...s, stations }))
    if (backendOn) call('/gebeta/stations/save', { stations }).catch((e) => setSyncError(e.message))
  }

  // Add a table or change one; its QR code follows its id, so the number stays fixed once made
  const saveTable = (table) => {
    const { waiterId, ...tableData } = table
    const apply = (s) => ({
      ...s,
      tables: s.tables.some((t) => t.id === tableData.id) ? s.tables.map((t) => (t.id === tableData.id ? { ...t, ...tableData } : t)) : [...s.tables, tableData],
      ...(Object.hasOwn(table, 'waiterId') && {
        assignments: Object.fromEntries([
          ...Object.entries(s.assignments).map(([id, list]) => [id, list.filter((tableId) => tableId !== tableData.id)]),
          ...(waiterId ? [[waiterId, [...(s.assignments[waiterId] ?? []).filter((tableId) => tableId !== tableData.id), tableData.id]]] : []),
        ]),
      }),
    })
    if (!backendOn || !getSession()) {
      update(apply)
      return Promise.resolve(load().tables.find((t) => t.id === table.id))
    }

    // QR codes need the server-issued table secret. Save the floor change, then fetch the
    // authoritative table before the form opens its QR preview.
    const prev = load()
    const next = apply(prev)
    localStorage.setItem(KEY, JSON.stringify(next))
    setState(next)
    const floorDiff = floorChanges(prev, next)
    return pushFloor(floorDiff).then(async () => {
      // A batch can report a refusal for another floor change while still saving this table.
      // Confirm this table itself from the server instead of treating any batch warning as failure.
      const floor = await fetchFloor(staffBranch())
      takeFloor(floor)
      const savedTable = floor.tables.find((t) => t.id === table.id)
      if (!savedTable) throw new Error('The server did not return the saved table.')
      return savedTable
    })
  }

  // A table with an open bill or food in progress can't be removed. Returns what was removed
  // (the table and its waiter) so the screen can offer Undo, or false if it was kept.
  const removeTable = (id) => {
    const latest = load()
    const table = latest.tables.find((t) => t.id === id)
    if (!table || tableBusy(latest, id)) return false
    const waiter = Object.keys(latest.assignments).find((w) => latest.assignments[w].includes(id)) ?? null
    update((s) => {
      const { [id]: _unsent, ...drafts } = s.drafts
      return {
        ...s,
        tables: s.tables.filter((t) => t.id !== id),
        assignments: Object.fromEntries(Object.entries(s.assignments).map(([w, list]) => [w, list.filter((t) => t !== id)])),
        drafts,
        // Calls from a table that no longer exists can't be answered
        requests: s.requests.map((r) => (r.tableId === id && !r.done ? { ...r, done: true } : r)),
      }
    })
    return { table, waiter }
  }

  // QR cards need to keep a failed removal beside the table instead of only in the global banner.
  const removeTableFromQr = async (id) => {
    const prev = load()
    const table = prev.tables.find((item) => item.id === id)
    if (!table) return { error: 'This table is no longer available.' }
    if (tableBusy(prev, id)) return { error: 'This table has an open bill or an order in progress.' }
    const waiter = Object.keys(prev.assignments).find((staffId) => prev.assignments[staffId].includes(id)) ?? null
    const next = {
      ...prev,
      tables: prev.tables.filter((item) => item.id !== id),
      assignments: Object.fromEntries(Object.entries(prev.assignments).map(([staffId, list]) => [staffId, list.filter((tableId) => tableId !== id)])),
      drafts: Object.fromEntries(Object.entries(prev.drafts).filter(([tableId]) => tableId !== id)),
      requests: prev.requests.map((request) => request.tableId === id && !request.done ? { ...request, done: true } : request),
    }
    localStorage.setItem(KEY, JSON.stringify(next))
    setState(next)
    if (!backendOn || !getSession()) return { removed: { table, waiter } }

    try {
      const answer = await applyFloor(floorChanges(prev, next))
      takeFloor(answer.floor)
      if (answer.refused?.length) return { error: answer.refused.join(' ') }
      return { removed: { table, waiter } }
    } catch (error) {
      try { takeFloor(await fetchFloor(staffBranch())) } catch { /* keep the local state if offline */ }
      return { error: error?.message || 'Could not remove this table. Please try again.' }
    }
  }

  // Undo for removeTable: puts tables back with their waiter, unless the number was reused meanwhile
  const restoreTables = (removed) =>
    update((s) => {
      const back = removed.filter((r) => !s.tables.some((t) => t.id === r.table.id))
      const assignments = { ...s.assignments }
      for (const r of back) if (r.waiter) assignments[r.waiter] = [...(assignments[r.waiter] ?? []), r.table.id]
      return { ...s, tables: [...s.tables, ...back.map((r) => r.table)], assignments }
    })

  // Floor-plan edits: { tableId: { x, y, w, h } } saved in one go when the manager taps Save layout
  const saveLayout = (spots) =>
    update((s) => ({ ...s, tables: s.tables.map((t) => (spots[t.id] ? { ...t, ...spots[t.id] } : t)) }))

  // Cleaning or out of service; null puts the table back into use
  const setTableService = (ids, service) =>
    update((s) => ({ ...s, tables: s.tables.map((t) => ([].concat(ids).includes(t.id) ? { ...t, service: service ?? undefined } : t)) }))

  const saveArea = (area) =>
    update((s) => ({ ...s, areas: s.areas.some((a) => a.id === area.id) ? s.areas.map((a) => (a.id === area.id ? { ...a, ...area } : a)) : [...s.areas, area] }))

  // Only an empty area can go, and there is always at least one
  const removeArea = (id) => {
    const latest = load()
    if (latest.areas.length < 2 || latest.tables.some((t) => t.area === id)) return false
    update((s) => ({ ...s, areas: s.areas.filter((a) => a.id !== id) }))
    return true
  }

  // Guests change table: their bill, food, unsent items and calls follow them to a free table
  const moveGuests = (fromId, toId) => {
    const latest = load()
    if (fromId === toId || tableBusy(latest, toId) || latest.drafts[toId]?.length) return false
    if (backendOn) return serve('/gebeta/table/move', { source: fromId, target: toId }, { floor: true }).then((a) => !a.error && (moveDrafts(fromId, toId), true))
    const targetWaiter = Object.keys(latest.assignments).find((waiterId) => latest.assignments[waiterId].includes(toId))
    const notifyTargetWaiter = targetWaiter && targetWaiter !== getSession()?.id
    update((s) => {
      const moved = retarget(s, fromId, toId)
      return notifyTargetWaiter
        ? { ...moved, requests: [...moved.requests, { id: `R-${Date.now()}`, tableId: toId, sourceTableId: fromId, kind: 'move', at: Date.now(), done: false }] }
        : moved
    })
    return true
  }

  // Unsent items live on this device; they follow the guests to their new table
  const moveDrafts = (fromId, toId) =>
    update((s) => {
      const { [fromId]: moving = [], ...rest } = s.drafts
      return moving.length ? { ...s, drafts: { ...rest, [toId]: [...(s.drafts[toId] ?? []), ...moving] } } : s
    })

  // Two parties become one: everything on `fromId` joins the bill and orders of `intoId`.
  // What came from `fromId` is remembered on the bill, so the tables can be split again.
  const mergeTables = (fromId, intoId) => {
    if (fromId === intoId) return false
    if (backendOn) return serve('/gebeta/table/merge', { source: fromId, target: intoId }, { floor: true }).then((a) => !a.error && (moveDrafts(fromId, intoId), true))
    update((s) => {
      const from = s.bills.find((b) => b.tableId === fromId && !b.closed)
      const into = s.bills.find((b) => b.tableId === intoId && !b.closed)
      const record = {
        fromId,
        itemIds: from?.items.map((i) => i.id) ?? [],
        paymentKeys: from?.payments.map((p) => p.key) ?? [],
        ticketIds: s.tickets.filter((x) => x.tableId === fromId && !['completed', 'rejected', 'cancelled'].includes(x.status)).map((x) => x.id),
        merged: from?.merged ?? [],
      }
      const next = retarget(s, fromId, intoId)
      const target = into ?? next.bills.find((b) => b.id === from?.id)
      const bills = next.bills
        .filter((b) => !(into && from && b.id === from.id))
        .map((b) =>
          b.id === target?.id
            ? {
                ...b,
                ...(into && from && { items: [...b.items, ...from.items], payments: [...b.payments, ...from.payments] }),
                merged: [...(into?.merged ?? []), record],
              }
            : b,
        )
      return { ...next, bills }
    })
    return true
  }

  // Undo a merge: the guests from `fromId` go back to their own table with their own dishes, payments and orders
  const splitTable = (intoId, fromId) => {
    const latest = load()
    if (tableBusy(latest, fromId) || latest.drafts[fromId]?.length) return false
    if (backendOn) return serve('/gebeta/table/split', { target: intoId, source: fromId }, { floor: true }).then((a) => !a.error)
    update((s) => {
      const bill = s.bills.find((b) => b.tableId === intoId && !b.closed)
      const record = bill?.merged?.find((m) => m.fromId === fromId)
      if (!record) return s
      const to = s.tables.find((t) => t.id === fromId)
      const label = `T${to?.name ?? fromId}`
      const own = (i) => record.itemIds.includes(i.id)
      const paid = (p) => record.paymentKeys.includes(p.key)
      const back = {
        id: nextId(s.bills, 'B-', 2200),
        tableId: fromId,
        label,
        items: bill.items.filter(own),
        payments: bill.payments.filter(paid),
        merged: record.merged,
      }
      const rest = { ...bill, items: bill.items.filter((i) => !own(i)), payments: bill.payments.filter((p) => !paid(p)), merged: bill.merged.filter((m) => m !== record) }
      return {
        ...s,
        bills: [...s.bills.map((b) => (b.id === bill.id ? rest : b)), ...(back.items.length || back.payments.length ? [back] : [])],
        tickets: s.tickets.map((x) => (record.ticketIds.includes(x.id) && x.tableId === intoId ? { ...x, tableId: fromId, table: label } : x)),
        tables: s.tables.map((t) => (t.id === fromId ? { ...t, service: undefined } : t)),
      }
    })
    return true
  }

  // Add a dish or replace it. Orders already placed keep the prices they were placed at.
  // With the backend these are done on the server, whose answer (the whole catalogue) replaces the
  // local copy; anything it refuses shows in the sync banner
  const viaServer = async (request) => {
    try {
      const cat = await request
      takeCatalogue(cat)
      setSyncError(null)
      return cat
    } catch (e) {
      setSyncError(e.message)
      return { error: e.message }
    }
  }

  const saveDish = (item) =>
    backendOn
      ? viaServer(saveDishApi(item))
      : update((s) => ({ ...s, menu: s.menu.some((m) => m.id === item.id) ? s.menu.map((m) => (m.id === item.id ? item : m)) : [...s.menu, item] }))

  const deleteDish = (id) => (backendOn ? viaServer(deleteDishApi(id)) : update((s) => ({ ...s, menu: s.menu.filter((m) => m.id !== id) })))

  // A new ingredient starts with the stock entered; an existing one keeps its count
  const saveIngredient = (ing, startStock) =>
    backendOn
      ? viaServer(saveIngredientApi(ing, startStock))
      : update((s) => {
      const exists = s.ingredients.some((i) => i.id === ing.id)
      return {
        ...s,
        ingredients: exists ? s.ingredients.map((i) => (i.id === ing.id ? ing : i)) : [...s.ingredients, ing],
        stock: exists ? s.stock : { ...s.stock, [ing.id]: Math.max(0, startStock ?? 0) },
      }
    })

  // An ingredient still used by a dish or extra can't be deleted; returns (or, with the backend,
  // resolves to) those dishes' names instead
  const deleteIngredient = (id) => {
    if (backendOn) return viaServer(deleteIngredientApi(id)).then((cat) => cat.usedBy ?? [])
    const users = usedBy(load().menu, id)
    if (users.length) return users
    update((s) => {
      const { [id]: _gone, ...stock } = s.stock
      return { ...s, ingredients: s.ingredients.filter((i) => i.id !== id), stock }
    })
    return []
  }

  // A stock count by the kitchen or a manager
  const setStock = (ing, qty) => (backendOn ? viaServer(setStockApi(ing, Math.max(0, qty))) : update((s) => ({ ...s, stock: { ...s.stock, [ing]: Math.max(0, qty) } })))

  const setPhoto = (staffId, photo) => {
    const save = backendOn
      ? call('/gebeta/me/photo', { photo }).then((answer) => answer && Object.hasOwn(answer, 'photo') ? answer.photo : photo)
      : Promise.resolve(photo)
    return save.then((savedPhoto) => {
      if (getSession()?.id === staffId) setSessionPhoto(savedPhoto)
      update((s) => ({
        ...s,
        profiles: { ...s.profiles, [staffId]: { ...s.profiles[staffId], photo: savedPhoto ?? null } },
      }))
    })
  }
  // Shown at once; with the backend, sent a moment after the last change (the address is typed)
  const settingsTimer = useRef(null)
  const updateSetting = (key, value) => {
    update((s) => ({ ...s, settings: { ...s.settings, [key]: value } }))
    if (!backendOn) return
    clearTimeout(settingsTimer.current)
    settingsTimer.current = setTimeout(() => call('/gebeta/settings/save', { settings: load().settings }).catch((e) => setSyncError(e.message)), 500)
  }

  const resolveRequest = (id) =>
    backendOn ? serve('/gebeta/request/resolve', { id }) : update((s) => ({ ...s, requests: s.requests.map((r) => (r.id === id ? { ...r, done: true } : r)) }))

  // A table can only be cleared once its bill is fully confirmed as paid; then it waits to be cleaned
  const clearTable = (tableId) =>
    backendOn
      ? serve('/gebeta/table/clear', { table: tableId }).then((result) => {
          if (!result?.error) {
            // The clear endpoint has already committed the change. Reflect the known table state
            // immediately; the normal background poll will reconcile the rest of the floor.
            const latest = load()
            const next = {
              ...latest,
              requests: latest.requests.map((request) => request.tableId === tableId && !request.done
                ? { ...request, done: true }
                : request),
              tables: latest.tables.map((table) => table.id === tableId
                ? { ...table, occupied: false, service: 'cleaning' }
                : table),
            }
            localStorage.setItem(KEY, JSON.stringify(next))
            setState(next)
          }
          return result
        })
      : update((s) => ({
      ...s,
      requests: s.requests.map((request) => request.tableId === tableId && !request.done
        ? { ...request, done: true }
        : request),
      bills: s.bills.map((b) => (b.tableId === tableId && !b.closed && billDue(b) === confirmedPaid(b) ? { ...b, closed: true } : b)),
      tables: s.tables.map((t) => t.id === tableId ? { ...t, occupied: false, ...(!t.service ? { service: 'cleaning' } : {}) } : t),
    }))

  const clearPartySeat = (tableId, party) =>
    backendOn
      ? serve('/gebeta/table/party/clear', { table: tableId, party }, { floor: true })
      : Promise.resolve({ error: 'Freeing an individual guest seat needs the restaurant server.' })

  const restoreTable = (tableId) =>
    backendOn ? serve('/gebeta/table/restore', { table: tableId }, { floor: true }) : Promise.resolve({ error: 'This action needs the restaurant server.' })

  const setTableShared = (tableId, shared) =>
    backendOn
      ? serve('/gebeta/table/shared', { table: tableId, shared }, { floor: true }).then((result) => {
          if (!result.error) update((s) => ({ ...s, tables: s.tables.map((t) => t.id === tableId ? { ...t, shared: Boolean(shared) } : t) }))
          return result
        })
      : update((s) => ({ ...s, tables: s.tables.map((t) => t.id === tableId ? { ...t, shared: Boolean(shared) } : t) }))

  const mergeParties = (tableId, source, target) =>
    backendOn ? serve('/gebeta/table/party/merge', { table: tableId, source, target }) : Promise.resolve({ error: 'Party merging needs the restaurant server.' })

  // Manager moves a table to a waiter, or takes it away if they already have it
  const toggleAssignment = (waiterId, tableId) =>
    update((s) => {
      const had = (s.assignments[waiterId] ?? []).includes(tableId)
      const next = Object.fromEntries(Object.entries(s.assignments).map(([w, list]) => [w, list.filter((t) => t !== tableId)]))
      if (!had) next[waiterId] = [...(next[waiterId] ?? []), tableId]
      return { ...s, assignments: next }
    })

  // Set a table's waiter directly, in one update so reassignment never briefly unassigns it.
  const setTableWaiter = (tableId, waiterId) => update((s) => ({
    ...s,
    assignments: Object.fromEntries([
      ...Object.entries(s.assignments).map(([id, list]) => [id, list.filter((id) => id !== tableId)]),
      ...(waiterId ? [[waiterId, [...(s.assignments[waiterId] ?? []).filter((id) => id !== tableId), tableId]]] : []),
    ]),
  }))

  // Only in the demo: with a backend everything here is the restaurant's real data
  const resetDemo = () => !backendOn && update(() => initialState())

  // Per-table lookups built once per change, so a floor with hundreds of tables doesn't rescan
  // every order and bill for every table on every render
  const index = useMemo(() => {
    const live = new Map() // tableId -> its tickets still in progress
    for (const x of tickets) {
      if (!x.tableId || ['completed', 'rejected', 'cancelled'].includes(x.status)) continue
      live.set(x.tableId, [...(live.get(x.tableId) ?? []), x])
    }
    const openBills = new Map()
    for (const bill of bills) {
      if (!bill.tableId || bill.closed) continue
      openBills.set(bill.tableId, [...(openBills.get(bill.tableId) ?? []), bill])
    }
    const openBill = new Map([...openBills].map(([tableId, rows]) => [tableId, rows.at(-1)]))
    // A new guest-seat event is a heads-up, not a request for the waiter to come over.
    const calling = new Set(requests.filter((r) => !r.done && r.kind !== 'seat').map((r) => r.tableId))
    const byId = new Map(tables.map((t) => [t.id, t]))
    const waiter = new Map(Object.entries(assignments).flatMap(([w, list]) => list.map((id) => [id, w])))
    return { live, openBill, openBills, calling, byId, waiter }
  }, [tickets, bills, requests, tables, assignments])

  const waiterFor = (tableId) => {
    const scope = guestScope()
    if (scope?.table === tableId && state.guestWaiter?.id) return state.guestWaiter.id
    return index.waiter.get(tableId)
  }
  const openBillFor = (tableId) => index.openBill.get(tableId)
  const openBillsFor = (tableId) => index.openBills.get(tableId) ?? []
  // Guests retain access to the current visit's closed bill as an in-app receipt.
  const billFor = (tableId) => bills.filter((bill) => bill.tableId === tableId).at(-1)
  const liveTicketsFor = (tableId) => index.live.get(tableId) ?? []

  const tableStatus = (tableId) => {
    const billsForTable = index.openBills.get(tableId) ?? []
    const active = index.live.get(tableId) ?? []
    if (active.some((t) => t.status === 'ready')) return 'ready'
    if (active.length) return 'kitchen'
    if (drafts[tableId]?.length) return 'ordering'
    if (billsForTable.length) return billsForTable.some((bill) => billDue(bill) > confirmedPaid(bill)) ? 'bill' : 'paid'
    // A guest confirming they are seated opens a server-side table visit.
    const table = index.byId.get(tableId)
    if (table?.occupied) return 'occupied'
    return 'free'
  }

  // The five states the manager's floor plan shows: available, occupied, attention, cleaning, out
  const floorStatus = (tableId) => {
    const table = index.byId.get(tableId)
    const order = tableStatus(tableId)
    if (table?.service === 'out' && order === 'free' && !index.calling.has(tableId)) return 'out'
    if (order === 'ready' || index.calling.has(tableId)) return 'attention'
    if (order !== 'free') return 'occupied'
    if (table?.occupied) return 'occupied'
    if (table?.service === 'cleaning') return 'cleaning'
    return 'available'
  }

  return (
    <StoreContext.Provider
      value={{
        tickets, bills, parties, drafts, assignments, requests, stations, profiles, settings, stock, tables, menu, ingredients, areas, tax: tax ?? demoTax,
        addDraft, setDraftQty, sendToKitchen, placeOrder, moveTicket, addPayment, confirmPayment, recheckPayment, clearTable, clearPartySeat, restoreTable,
        callWaiter, cancelCall, guestPay, requestTaxInvoice, resolveRequest, cancelOrder, toggleStation, setWorkerStations, setPhoto, updateSetting, setStock, saveTable, removeTable, removeTableFromQr, saveDish, deleteDish, saveIngredient, deleteIngredient,
        saveLayout, setTableService, setTableShared, mergeParties, saveArea, removeArea, moveGuests, mergeTables, splitTable, restoreTables, voidPayment, unvoidPayment, reversePayment, guestPayCancel,
        toggleAssignment, setTableWaiter, resetDemo, waiterFor, openBillFor, openBillsFor, billFor, liveTicketsFor, tableStatus, floorStatus, discountBill, compItem, loadBranches,
        loaded: state.loaded, branches: state.branches, branchDetails: state.branchDetails, branchLookups: state.branchLookups, branchesAt: state.branchesAt, offline, waiting, visitEnded, visitClosing, visitRestored, visitMoved, guestWaiter: state.guestWaiter,
        applyGuestService: takeService,
        isBusy: (id) => index.live.has(id) || index.openBill.has(id),
        syncError,
        runtimeError,
        clearRuntimeError: () => setRuntimeError(null),
        clearSyncError: () => setSyncError(null),
        // After goods arrive (purchasing), stock and menu are read again
        refreshCatalogue: () => (backendOn ? pullRef.current?.() : null),
        refresh: () => pullRef.current?.(),
      }}
    >
      {children}
    </StoreContext.Provider>
  )
}

// The floor grouped by area, as the dine-in screens draw it
const defaultAreas = ['hall', 'terrace']

// A manager-made area has its own name; the built-in ones are translated
export const areaName = (area, t, pick) => (area?.name ? pick(area.name) : t(`area_${area?.id}`))

export function useStore() {
  return useContext(StoreContext)
}
