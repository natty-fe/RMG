// The manager's AI assistant: builds a compact summary of the restaurant's own figures and sends it,
// with the manager's question, to the manager-ai Edge Function on Supabase (which calls Claude).
// No guest names, phone numbers or staff IDs are sent: only business figures.
import { stockLevel, fullAt, kindOf } from './stock'
import { toEthiopian } from './dates'

const URL_BASE = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

// Whether this build knows where the assistant lives
export const aiAvailable = Boolean(URL_BASE && KEY)

const en = (name) => (typeof name === 'string' ? name : name?.en ?? '')

// Everything the assistant may use, as small as it can be
export function buildSnapshot(store, report, { branch, days = 1 } = {}) {
  const now = new Date()
  const eth = toEthiopian(now)
  const tickets = store.tickets ?? []
  const counts = (list, key) => list.reduce((acc, x) => ((acc[x[key]] = (acc[x[key]] ?? 0) + 1), acc), {})
  const readyMinutes = tickets
    .filter((x) => x.readyAt && x.createdAt)
    .map((x) => Math.round((x.readyAt - x.createdAt) / 60000))
  const floor = store.tables.map((x) => store.floorStatus?.(x.id) ?? 'available')
  return {
    restaurant: branch ?? 'Restaurant',
    today: { ethiopian: `${eth.day}/${eth.month}/${eth.year} E.C.`, gregorian: now.toISOString().slice(0, 10), time: now.toTimeString().slice(0, 5) },
    period_days: days,
    totals: report?.kpis ?? null, // sales, bills, average, tax, open bills, rejected (birr)
    sales_over_time: (report?.series ?? []).map((s) => ({ when: s.label ?? s.key, sales: s.sales, bills: s.bills })),
    best_sellers: (report?.best ?? []).map((b) => ({ dish: en(b.name), sold: b.qty, revenue: b.revenue, food_cost: b.costComplete ? b.foodCost : null })),
    payments: report?.methods ?? null,
    kitchen: report?.kitchen ?? { avg_ready_minutes: readyMinutes.length ? Math.round(readyMinutes.reduce((a, b) => a + b, 0) / readyMinutes.length) : null },
    orders_now: { by_status: counts(tickets, 'status'), by_type: counts(tickets, 'type'), guest_phone_orders: tickets.filter((x) => x.by === null).length },
    tables: { total: store.tables.length, by_status: floor.reduce((acc, s) => ((acc[s] = (acc[s] ?? 0) + 1), acc), {}) },
    guest_calls_open: (store.requests ?? []).filter((r) => !r.done).length,
    menu: (store.menu ?? []).map((d) => ({ id: d.id, dish: en(d.name), category: d.category, price: d.price, available: d.available !== false, recipe: (d.recipe ?? []).filter((r) => !r.optional).map((r) => r.ing) })),
    stock: (store.ingredients ?? []).map((i) => ({
      id: i.id,
      name: en(i.name),
      kind: kindOf(i),
      have: store.stock?.[i.id] ?? 0,
      low_at: i.low,
      full_at: fullAt(i),
      level: stockLevel(store.stock ?? {}, i),
      unit: 'portions',
    })),
    shifts: (report?.shifts ?? []).slice(0, 5).map((s) => ({ closed: s.closedAt, expected: s.expected, counted: s.counted, difference: s.difference })),
    corrections: (report?.corrections ?? []).slice(0, 15).map((c) => ({ kind: c.kind, amount: c.amount, reason: c.reason ?? null })),
  }
}

export class AiError extends Error {
  constructor(code) {
    super(code)
    this.code = code // not_configured | too_many | busy | refused | offline | server | ...
  }
}

// mode: 'ask' | 'briefing' | 'stock'
export async function askAssistant({ mode, lang, replyLang, snapshot, question, history }) {
  if (!aiAvailable) throw new AiError('not_configured')
  let res
  try {
    res = await fetch(`${URL_BASE.replace(/\/$/, '')}/functions/v1/manager-ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${KEY}` },
      body: JSON.stringify({ mode, lang, reply_lang: replyLang && replyLang !== 'auto' ? replyLang : undefined, snapshot, question, history }),
      signal: AbortSignal.timeout(120000),
    })
  } catch {
    // Offline, or online but the service didn't answer (not deployed yet, blocked, or down)
    throw new AiError(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'unreachable')
  }
  let body = null
  try {
    body = await res.json()
  } catch {
    /* not JSON: handled below */
  }
  if (res.status === 404) throw new AiError('not_configured')
  if (!res.ok || body?.error) throw new AiError(body?.error ?? 'server')
  return body
}
