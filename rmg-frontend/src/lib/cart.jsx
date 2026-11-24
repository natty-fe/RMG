import { createContext, useContext, useEffect, useState } from 'react'
import { useStore } from './store'

const CartContext = createContext(null)

// One cart per place a guest orders from ("<restaurant>" for takeaway, "<restaurant>/<table>" at a
// table), kept on the phone so a refresh or going back doesn't empty it. Old carts are dropped.
const KEY = 'gebeta-carts'
const KEEP_MS = 12 * 60 * 60 * 1000

function readAll() {
  try {
    const all = JSON.parse(localStorage.getItem(KEY)) ?? {}
    const now = Date.now()
    return Object.fromEntries(Object.entries(all).filter(([, c]) => now - (c.at ?? 0) < KEEP_MS))
  } catch {
    return {}
  }
}

export function moveCart(fromScope, toScope) {
  if (fromScope === toScope) return
  const all = readAll()
  if (all[fromScope]) all[toScope] = all[fromScope]
  else delete all[toScope]
  delete all[fromScope]
  localStorage.setItem(KEY, JSON.stringify(all))
}

// What a line costs with today's menu: prices the manager changed apply, and a dish (or choice, or
// extra) that is off the menu marks the line as no longer available
function reprice(line, menu) {
  const item = menu.find((m) => m.id === line.itemId)
  if (!item || !item.available) return { ...line, gone: true }
  const option = line.optionId ? item.options?.choices?.find((c) => c.id === line.optionId) : null
  if (line.optionId && !option) return { ...line, gone: true }
  const extras = (line.upgradeIds ?? []).map((id) => item.upgrades?.find((u) => u.id === id))
  if (extras.some((u) => !u)) return { ...line, gone: true }
  const unitPrice = item.price + (option?.price ?? 0) + extras.reduce((s, u) => s + u.price, 0)
  return { ...line, name: item.name, unitPrice, gone: false }
}

export function CartProvider({ scope, children }) {
  const { menu } = useStore()
  const [saved, setSaved] = useState(() => readAll()[scope]?.lines ?? [])

  // Another restaurant or table opened in the same page: load its own cart
  useEffect(() => setSaved(readAll()[scope]?.lines ?? []), [scope])
  useEffect(() => {
    const all = readAll()
    if (saved.length) all[scope] = { lines: saved, at: Date.now() }
    else delete all[scope]
    localStorage.setItem(KEY, JSON.stringify(all))
  }, [saved, scope])

  const lines = saved.map((l) => reprice(l, menu))

  // Each line stores how the guest built the plate; name and price follow the live menu
  const add = (item, { option, upgrades = [], removed = [], qty = 1, note = '' }) => {
    const unitPrice = item.price + (option?.price ?? 0) + upgrades.reduce((s, u) => s + u.price, 0)
    const key = [item.id, option?.id, ...upgrades.map((u) => u.id).sort(), ...removed.map((r) => `-${r}`).sort(), note && `"${note}`].join('|')
    setSaved((prev) => {
      const existing = prev.find((l) => l.key === key)
      if (existing) return prev.map((l) => (l.key === key ? { ...l, qty: l.qty + qty } : l))
      return [
        ...prev,
        { key, itemId: item.id, optionId: option?.id, upgradeIds: upgrades.map((u) => u.id), name: item.name, option, upgrades, removed, note, unitPrice, qty },
      ]
    })
  }

  const setQty = (key, qty) => setSaved((prev) => (qty <= 0 ? prev.filter((l) => l.key !== key) : prev.map((l) => (l.key === key ? { ...l, qty } : l))))
  const remove = (key) => setSaved((prev) => prev.filter((l) => l.key !== key))
  const clear = () => setSaved([])
  const live = lines.filter((l) => !l.gone)
  const count = lines.reduce((s, l) => s + l.qty, 0)
  const subtotal = live.reduce((s, l) => s + l.unitPrice * l.qty, 0)
  const gone = lines.filter((l) => l.gone)

  return <CartContext.Provider value={{ lines, add, setQty, remove, clear, count, subtotal, gone }}>{children}</CartContext.Provider>
}

export function useCart() {
  return useContext(CartContext)
}
