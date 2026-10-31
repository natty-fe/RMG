// Floor-plan geometry. Every area is drawn on a canvas 1200 units wide that grows downwards as
// tables are added, so an area with hundreds of tables scrolls instead of getting crowded.

export const FLOOR_W = 1200
export const FLOOR_MIN_H = 360 // an empty or small area still has room to place tables
export const GRID = 10 // tables snap to this many units
const EDGE = 30 // gap kept free along the walls

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const snap = (n) => Math.round(n / GRID) * GRID

// Long tables and booths seat people on their two long sides
export const sided = (shape) => shape === 'long' || shape === 'booth'

// A sensible starting size for a new table
export function defaultSize(shape, seats) {
  const perSide = Math.ceil(seats / 2)
  if (shape === 'round') {
    const d = clamp(110 + (seats - 2) * 14, 110, 240)
    return { w: d, h: d }
  }
  if (shape === 'square') {
    const s = clamp(120 + (seats - 4) * 12, 110, 220)
    return { w: s, h: s }
  }
  if (shape === 'booth') return { w: Math.max(150, 62 * perSide + 30), h: 100 }
  return { w: Math.max(200, 64 * perSide + 40), h: 120 }
}

// Room the chairs (or booth benches) take around the table top
export const chairRoom = (shape) => (shape === 'booth' ? 40 : 34)

// The space a table really needs on the floor: its top plus the chairs around it
const footprint = (t) => {
  const p = chairRoom(t.shape)
  return { x: t.x - p, y: t.y - p, w: t.w + p * 2, h: t.h + p * 2 }
}

const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

export const collides = (table, others) => {
  const f = footprint(table)
  return others.some((o) => o.id !== table.id && hits(f, footprint(o)))
}

// Keeps a table inside the walls (the canvas has no bottom wall; it grows)
export function keepInside(t) {
  const p = chairRoom(t.shape)
  return { ...t, x: clamp(snap(t.x), EDGE + p, FLOOR_W - EDGE - p - t.w), y: Math.max(EDGE + p, snap(t.y)) }
}

// While resizing, the table stays put and stops growing at the wall instead of being pushed away from it
export function fitInside(t) {
  const p = chairRoom(t.shape)
  const maxW = FLOOR_W - EDGE - p - t.x
  const w = Math.min(t.w, maxW)
  return sided(t.shape) ? { ...t, w } : { ...t, w: Math.min(w, t.h), h: Math.min(w, t.h) }
}

// First free spot, reading the floor left to right, top to bottom
export function findSpot(table, placed) {
  const p = chairRoom(table.shape)
  if (table.w + (p + EDGE) * 2 > FLOOR_W) return { x: EDGE + p, y: floorHeight(placed) }
  for (let y = EDGE + p; ; y += GRID * 2) {
    for (let x = EDGE + p; x + table.w + p + EDGE <= FLOOR_W; x += GRID * 2) {
      const at = { ...table, x, y }
      if (!collides(at, placed)) return { x, y }
    }
  }
}

// Fills in a spot and size for tables that were never placed (e.g. made before the floor plan existed)
export function layout(tables) {
  const sized = tables.map((t) => ({ ...t, ...(t.w && t.h ? {} : defaultSize(t.shape, t.seats)) }))
  // Saved spots first, so the rest fit around them
  const placed = sized.filter((t) => t.x != null && t.y != null)
  return sized.map((t) => {
    if (t.x != null && t.y != null) return t
    const at = { ...t, ...findSpot(t, placed) }
    placed.push(at)
    return at
  })
}

export const spotOf = ({ x, y, w, h }) => ({ x, y, w, h })

// As tall as the tables need, plus room for the entrance sign along the bottom wall
export const floorHeight = (tables) => Math.max(FLOOR_MIN_H, ...tables.map((t) => t.y + t.h + chairRoom(t.shape) + 70))
