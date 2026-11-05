// Talking to RMG's Odoo backend (the `gebeta` Odoo module, see odoo/addons/gebeta).
//
// The backend is switched on with VITE_BACKEND=odoo (see .env.example). Without it the app runs
// as the in-browser demo it always was, so the single-file builds keep working offline.
//
// Requests go to /odoo/..., which Vite (and the production web server) forwards to Odoo, so the
// browser sees one site and Odoo's session cookie works without cross-site rules.

// The single-file builds open from disk with no server behind them, so they always run as the demo
export const backendOn = import.meta.env.VITE_BACKEND === 'odoo' && import.meta.env.MODE !== 'file'
const base = import.meta.env.VITE_ODOO_PATH ?? '/odoo'

// Where the shared store is saved on this device
export const STORE_KEY = backendOn ? 'gebeta-store-v7' : 'gebeta-demo-store-v6'

// The restaurant and table a guest's page is open on. Set by that page; other pages don't poll.
let scope = null
export const setGuestScope = (next) => (scope = next)
export const guestScope = () => scope

export class BackendError extends Error {
  constructor(message, { code, status } = {}) {
    super(message)
    this.code = code // e.g. 'session_expired', 'access_denied', 'not_found'
    this.status = status
  }
}

const TIMEOUT_MS = 20000

// One JSON call to a /gebeta/... route. Odoo wraps answers as JSON-RPC: { result } or { error }.
export async function call(path, params = {}) {
  let res
  try {
    res = await fetch(`${base}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params }),
      // A weak connection can leave a request hanging with no answer; treat that as being offline
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new BackendError('The server can’t be reached. Check the connection.', { code: 'offline' })
  }
  if (!res.ok) throw new BackendError(`Server error (${res.status})`, { status: res.status })
  let body
  try {
    body = await res.json()
  } catch {
    // A page instead of an answer: usually a proxy in the way
    throw new BackendError('The server sent something unexpected. Try again.', { code: 'server', status: res.status })
  }
  if (body.error) {
    const data = body.error.data ?? {}
    const expired = data.name === 'odoo.http.SessionExpiredException'
    const denied = /AccessError|AccessDenied|UserError|ValidationError/.test(data.name ?? '')
    throw new BackendError(data.message || body.error.message, { code: expired ? 'session_expired' : denied ? 'access_denied' : 'server' })
  }
  return body.result
}

// --- Staff sign-in -------------------------------------------------------------------------

export const login = (staffId, password) => call('/gebeta/login', { staff_id: staffId, password })

// A shared tablet a manager has trusted: staff switch user on it with their PIN
const DEVICE = 'gebeta-device'
export const deviceToken = () => localStorage.getItem(DEVICE)
export const trustDevice = async (name) => localStorage.setItem(DEVICE, (await call('/gebeta/device/trust', { name })).device)
export const untrustDevice = () => localStorage.removeItem(DEVICE)
export const deviceStaff = () => call('/gebeta/device/staff', { device: deviceToken() })
export const loginPin = (staffId, pin) => call('/gebeta/login/pin', { staff_id: staffId, pin, device: deviceToken() })
export const setPin = (pin) => call('/gebeta/pin/set', { pin })
export const logout = () => call('/gebeta/logout').catch(() => null)
export const me = () => call('/gebeta/me')
export const submitStockReport = (payload) => call('/gebeta/stock/report', payload)
export const fetchStockReports = () => call('/gebeta/stock/reports', { state: 'open' })
export const resolveStockReport = (report) => call('/gebeta/stock/report/resolve', { report })
export const fetchTeam = () => call('/gebeta/team/list')
export const addTeamMember = (person) => call('/gebeta/team/add', { person })
export const updateTeamMember = (id, values) => call('/gebeta/team/update', { id, values })
export const setTeamMemberActive = (id, active) => call('/gebeta/team/active', { id, active })

// --- The floor (areas, tables, waiter assignments) -----------------------------------------

// { areas, tables, assignments, staff, stamp } in the same shapes the store uses
export const fetchFloor = (branch) => call('/gebeta/floor', branch ? { branch } : {})

const tableFields = ['name', 'area', 'seats', 'shape', 'x', 'y', 'w', 'h', 'service']
const same = (a, b, fields) => fields.every((f) => (a[f] ?? null) === (b[f] ?? null))

// What changed on the floor between two store states, as one batch for /gebeta/floor/apply
export function floorChanges(prev, next) {
  const changes = { tables: { upsert: [], remove: [] }, areas: { upsert: [], remove: [] }, assignments: {} }
  const before = new Map(prev.tables.map((t) => [t.id, t]))
  for (const t of next.tables) {
    const was = before.get(t.id)
    if (!was || !same(was, t, tableFields)) changes.tables.upsert.push(Object.fromEntries(['id', ...tableFields].map((f) => [f, t[f] ?? null])))
    before.delete(t.id)
  }
  changes.tables.remove = [...before.keys()]

  const areasBefore = new Map(prev.areas.map((a) => [a.id, a]))
  for (const a of next.areas) {
    const was = areasBefore.get(a.id)
    if (!was || JSON.stringify(was.name ?? null) !== JSON.stringify(a.name ?? null)) changes.areas.upsert.push({ id: a.id, name: a.name ?? null })
    areasBefore.delete(a.id)
  }
  changes.areas.remove = [...areasBefore.keys()]

  const owner = (assignments) => new Map(Object.entries(assignments).flatMap(([w, ids]) => ids.map((id) => [id, w])))
  const was = owner(prev.assignments)
  const now = owner(next.assignments)
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    if (was.get(id) !== now.get(id) && next.tables.some((t) => t.id === id)) changes.assignments[id] = now.get(id) ?? null
  }

  const empty = !changes.tables.upsert.length && !changes.tables.remove.length && !changes.areas.upsert.length && !changes.areas.remove.length && !Object.keys(changes.assignments).length
  return empty ? null : changes
}

// Sends a batch; the answer is the floor as the server now has it (rejected changes are simply absent)
export const applyFloor = (changes) => call('/gebeta/floor/apply', { changes })

// --- Orders, tickets, bills and calls (stage 2) --------------------------------------------
// Every action answers with { service: { tickets, bills, requests } } for the branch (staff) or
// for the guest's own table and orders.

// One request that brings only what changed since the versions in `stamps`
export const poll = (params) => call('/gebeta/poll', params)
export const fetchBranches = () => call('/gebeta/branches')

// A guest's place at a table: the QR code's secret and the visit it let them join
const VISITS = 'gebeta-visits'
const visits = () => {
  try {
    return JSON.parse(localStorage.getItem(VISITS)) ?? {}
  } catch {
    return {}
  }
}
const saveVisit = (id, value) => localStorage.setItem(VISITS, JSON.stringify({ ...visits(), [id]: value }))
export const visitFor = (branch, table) => visits()[`${branch}/${table}`] ?? null
export const rememberVisit = (branch, table, value) => saveVisit(`${branch}/${table}`, { ...visitFor(branch, table), ...value })
export const forgetVisit = (branch, table) => saveVisit(`${branch}/${table}`, { secret: visitFor(branch, table)?.secret, visit: null, code: null })
export const joinTable = (branch, table, code) => {
  const v = visitFor(branch, table)
  return call('/gebeta/table/join', { branch, table, secret: v?.secret ?? '', visit: v?.visit ?? null, code: code ?? null })
}

// A key for sending these lines. It stays the same until the order succeeds, so tapping again after
// a timeout can't order twice; changing the order makes a new one.
const KEYS = 'gebeta-order-keys'
const keys = () => {
  try {
    return JSON.parse(localStorage.getItem(KEYS)) ?? {}
  } catch {
    return {}
  }
}
const random = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
export function requestKey(where, lines) {
  const body = JSON.stringify(lines.map(wireLine))
  const saved = keys()[where]
  if (saved?.body === body) return saved.key
  const key = random()
  localStorage.setItem(KEYS, JSON.stringify({ ...keys(), [where]: { key, body } }))
  return key
}
export const clearRequestKey = (where) => {
  const { [where]: _done, ...rest } = keys()
  localStorage.setItem(KEYS, JSON.stringify(rest))
}

// Staff work done with no connection waits here and is sent, in order, when it comes back. Only
// actions the server can safely receive twice are queued. Each remembers who did it, so nothing is
// sent under the name of whoever signs in next.
const OUTBOX = 'gebeta-outbox'
export const outbox = () => {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX)) ?? []
  } catch {
    return []
  }
}
const saveOutbox = (list) => localStorage.setItem(OUTBOX, JSON.stringify(list))
export const queueAction = (who, path, params) => saveOutbox([...outbox(), { who, path, params }])

// Answers with what the server refused. Stops at the first sign the connection is still down.
export async function flushOutbox(who) {
  const refused = []
  for (const action of outbox().filter((a) => a.who === who)) {
    try {
      await call(action.path, action.params)
    } catch (e) {
      if (e.code === 'offline' || e.code === 'session_expired') break
      refused.push(e.message)
    }
    saveOutbox(outbox().filter((a) => JSON.stringify(a) !== JSON.stringify(action)))
  }
  return refused
}

// The orders a guest placed on this device, with the token that lets them cancel one
const MINE = 'gebeta-my-tickets'
export const myTickets = () => {
  try {
    return JSON.parse(localStorage.getItem(MINE)) ?? []
  } catch {
    return []
  }
}
export const rememberTicket = (id, token) => localStorage.setItem(MINE, JSON.stringify([...myTickets().filter((t) => t.id !== id), { id, token }].slice(-20)))
export const tokenFor = (id) => myTickets().find((t) => t.id === id)?.token

// An order line as the server needs it. Prices are left out on purpose: the server works them out.
export const wireLine = (l) => ({
  key: l.key,
  itemId: l.itemId,
  optionId: l.optionId ?? null,
  upgradeIds: l.upgradeIds ?? [],
  removed: l.removed ?? [],
  note: l.note ?? null,
  qty: l.qty,
  option: l.option ?? null,
})

// --- Menu and stock (stage 4) -----------------------------------------------------------------
// Each answers with the whole catalogue: { menu, ingredients, stock, stamp }
export const fetchCatalogue = (branch) => call('/gebeta/menu', branch ? { branch } : {})
export const saveDishApi = (item) => call('/gebeta/menu/save', { item })
export const deleteDishApi = (id) => call('/gebeta/menu/delete', { id })
export const saveIngredientApi = (ingredient, start) => call('/gebeta/ingredient/save', { ingredient, start })
export const deleteIngredientApi = (id) => call('/gebeta/ingredient/delete', { id })
export const setStockApi = (ingredient, qty) => call('/gebeta/stock/set', { ingredient, qty })

// --- VAT and fiscal receipts (stage 3) ------------------------------------------------------
export const getTax = () => call('/gebeta/tax')
export const saveTax = (settings) => call('/gebeta/tax/save', { settings })
export const fiscalList = (limit = 50) => call('/gebeta/fiscal/list', { limit })
export const fiscalRetry = () => call('/gebeta/fiscal/retry')
export const fiscalCancel = (number, reason) => call('/gebeta/fiscal/cancel', { number, reason })

export const verifyReceipts = () => call('/gebeta/fiscal/verify')

// --- Shifts: opening the till and closing the day ------------------------------------------
export const getShift = () => call('/gebeta/shift')
export const openShift = (openingCash) => call('/gebeta/shift/open', { openingCash })
export const closeShift = (countedCash) => call('/gebeta/shift/close', { countedCash })
export const shiftHistory = (limit = 10) => call('/gebeta/shift/history', { limit })

// --- Purchasing: suppliers, purchase orders, goods arriving -----------------------------------
// Each answers with { purchasing: { suppliers, orders, suggestions }, stock }
export const getPurchasing = () => call('/gebeta/purchasing')
export const saveSupplier = (supplier) => call('/gebeta/supplier/save', { supplier })
export const archiveSupplier = (id) => call('/gebeta/supplier/archive', { id })
export const setSupply = (ingredient, supplier, cost) => call('/gebeta/ingredient/supply', { ingredient, supplier, cost })
export const createPurchase = (supplier, lines, confirm) => call('/gebeta/purchase/create', { supplier, lines, confirm })
export const confirmPurchase = (id) => call('/gebeta/purchase/confirm', { id })
export const cancelPurchase = (id) => call('/gebeta/purchase/cancel', { id })
export const receivePurchase = (id, lines, final) => call('/gebeta/purchase/receive', { id, lines, final })
