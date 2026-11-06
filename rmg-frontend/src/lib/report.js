// The manager's figures worked out from this browser's data, for the demo without a server.
// Shared by the dashboard and the floating AI assistant.
import { billDue, billTax, fromCents } from './store'
import { stockLevel } from './stock'

export function demoReport(store) {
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
