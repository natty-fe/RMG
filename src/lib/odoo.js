// Talking to Gebeta's Odoo backend (the `gebeta` Odoo module, see odoo/addons/gebeta).
//
// The backend is switched on with VITE_BACKEND=odoo (see .env.example). Without it the app runs
// as the in-browser demo it always was, so the single-file builds keep working offline.
//
// Requests go to /odoo/..., which Vite (and the production web server) forwards to Odoo, so the
// browser sees one site and Odoo's session cookie works without cross-site rules.

// The single-file builds open from disk with no server behind them, so they always run as the demo
export const backendOn = import.meta.env.VITE_BACKEND === 'odoo' && import.meta.env.MODE !== 'file'
const base = import.meta.env.VITE_ODOO_PATH ?? '/odoo'

// The branch guests see when they open a table QR code. Staff use their own branch.
export const publicBranch = import.meta.env.VITE_ODOO_BRANCH ?? 'habesha-bole'

export class BackendError extends Error {
  constructor(message, { code, status } = {}) {
    super(message)
    this.code = code // e.g. 'session_expired', 'access_denied', 'not_found'
    this.status = status
  }
}

// One JSON call to a /gebeta/... route. Odoo wraps answers as JSON-RPC: { result } or { error }.
export async function call(path, params = {}) {
  let res
  try {
    res = await fetch(`${base}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params }),
    })
  } catch {
    throw new BackendError('The server can’t be reached. Check the connection.', { code: 'offline' })
  }
  if (!res.ok) throw new BackendError(`Server error (${res.status})`, { status: res.status })
  const body = await res.json()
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
export const logout = () => call('/gebeta/logout').catch(() => null)
export const me = () => call('/gebeta/me')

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

export const fetchService = (params = {}) => call('/gebeta/service', params)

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

// The table in a guest's QR address (/order/<restaurant>/<table>), if they came from one
export const guestTable = () => window.location.pathname.match(/\/order\/[^/]+\/([^/?#]+)/)?.[1] ?? null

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
