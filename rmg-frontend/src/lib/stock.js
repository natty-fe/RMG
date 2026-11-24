// Stock rules, worked out against the live (manager-edited) menu.
// A "plate" is one dish as the guest built it: { itemId, optionId, removed: [ingredientId], upgradeIds: [id], qty }

const dish = (menu, id) => menu.find((m) => m.id === id)

// Ingredients one portion of a plate uses
export function plateNeeds(menu, { itemId, optionId, removed = [], upgradeIds = [] }) {
  const item = dish(menu, itemId)
  if (!item) return []
  const needs = (item.recipe ?? []).filter((r) => !(r.optional && removed.includes(r.ing))).map((r) => r.ing)
  // A combo's main is a whole dish: count its core ingredients
  const choice = item.options?.choices?.find((c) => c.id === optionId)
  if (choice?.dish) needs.push(...(dish(menu, choice.dish)?.recipe ?? []).filter((r) => !r.optional).map((r) => r.ing))
  // Each extra counts as many times as the guest took it (upgradeIds repeats it)
  for (const id of upgradeIds) {
    const u = item.upgrades?.find((x) => x.id === id)
    if (u?.ing) needs.push(u.ing)
  }
  return needs
}

// Portions of each ingredient a set of plates uses
export function usage(menu, plates) {
  const total = {}
  for (const p of plates) for (const ing of plateNeeds(menu, p)) total[ing] = (total[ing] ?? 0) + (p.qty ?? 1)
  return total
}

// Ingredients the plates need more of than is in stock
export function shortages(menu, stock, plates) {
  return Object.entries(usage(menu, plates))
    .filter(([ing, n]) => (stock[ing] ?? 0) < n)
    .map(([ing]) => ing)
}

export const inStock = (stock, ing, n = 1) => (stock[ing] ?? 0) >= n

// A dish is out when one of its core ingredients is gone
export const dishOut = (menu, stock, itemId) => (dish(menu, itemId)?.recipe ?? []).some((r) => !r.optional && !inStock(stock, r.ing))

export const ingredientName = (ingredients, id) => ingredients.find((i) => i.id === id)?.name ?? { en: id, am: id }

// Dishes and extras that use an ingredient
export function usedBy(menu, ingId) {
  const dishes = menu.filter((m) => (m.recipe ?? []).some((r) => r.ing === ingId)).map((m) => m.name)
  const extras = menu.flatMap((m) => (m.upgrades ?? []).filter((u) => u.ing === ingId)).map((u) => u.name)
  const names = [...dishes, ...extras]
  // Several dishes can offer the same extra; list each name once
  return names.filter((n, i) => names.findIndex((m) => m.en === n.en) === i)
}

// The kinds of ingredient, so the stock can be checked a shelf at a time
export const ingredientKinds = ['drinks', 'produce', 'meat', 'dairy', 'other']
export const kindOf = (ing) => (ingredientKinds.includes(ing.kind) ? ing.kind : 'other')

// Who keeps an eye on an ingredient: the bar (what drinks are made from) and/or the kitchen (what the
// food is made from). One no dish uses yet goes by its kind.
export function stockFor(menu, ing) {
  const users = menu.filter((m) => (m.recipe ?? []).some((r) => r.ing === ing.id) || (m.upgrades ?? []).some((u) => u.ing === ing.id))
  if (!users.length) return kindOf(ing) === 'drinks' ? { bar: true, kitchen: false } : { bar: false, kitchen: true }
  return { bar: kindOf(ing) === 'drinks' || users.some((m) => m.category === 'drinks'), kitchen: users.some((m) => m.category !== 'drinks') }
}

// Portions that count as a full shelf. Older saved ingredients have no `full`, so fall back to four times the low mark.
export const fullAt = (ing) => Math.max(ing.full ?? ing.low * 4, ing.low + 1)

// out: nothing left · low: at or under the low mark · ok: in stock · full: at or over the full mark
export function stockLevel(stock, ing) {
  const n = stock[ing.id] ?? 0
  if (n === 0) return 'out'
  if (n <= ing.low) return 'low'
  return n >= fullAt(ing) ? 'full' : 'ok'
}
