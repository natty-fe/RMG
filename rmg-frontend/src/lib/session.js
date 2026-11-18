import { workAppsFor } from './apps'
import { backendOn, login, logout, STORE_KEY } from './odoo'

// Staff directory. In demo mode it is the fixed list below and anyone can sign in by ID.
// With the Odoo backend, Odoo checks the staff ID and password and decides the person's roles
// and branch; the browser only keeps a copy of the answer for display.
// The customer and QR files keep only the waiters, whose names a guest at a table sees.
const demoWaiters = {
  'W-4001': { name: 'Dawit', roles: ['waiter'], branch: 'Habesha Kitchen (demo)' },
  'W-4002': { name: 'Meron', roles: ['waiter'], branch: 'Habesha Kitchen (demo)' },
}
const demoStaff = !__STAFF_AREA__ ? demoWaiters : {
  ...demoWaiters,
  'K-1001': { name: 'Abebe', roles: ['kitchen'], branch: 'Habesha Kitchen (demo)' },
  'K-1002': { name: 'Tigist', roles: ['kitchen'], branch: 'Habesha Kitchen (demo)' },
  'B-5001': { name: 'Liya', roles: ['barista'], branch: 'Habesha Kitchen (demo)' },
  'C-2001': { name: 'Selam', roles: ['cashier'], branch: 'Habesha Kitchen (demo)' },
  'M-3001': { name: 'Hanna', roles: ['manager'], branch: 'Habesha Kitchen (demo)' },
  'O-3000': { name: 'Yonas', roles: ['manager', 'owner'], branch: 'Habesha Kitchen (demo)' },
}

// These lists are shared by reference across the app, so the backend's staff list is copied
// into them in place (see setDirectory) rather than replacing them.
// With the backend they start empty: nobody is named until the server says who works here.
export const demoStaffIds = backendOn ? [] : Object.entries(demoStaff).map(([id, s]) => ({ id, ...s }))
export const waiters = demoStaffIds.filter((s) => s.roles.includes('waiter'))
// Everyone who works the order queue: cooks and baristas
const makesOrders = (s) => s.roles.includes('kitchen') || s.roles.includes('barista')
export const kitchenStaff = demoStaffIds.filter(makesOrders)
const names = new Map(demoStaffIds.map((s) => [s.id, s.name]))
export const staffName = (id) => names.get(id)

// The branch's staff as the backend reports it: [{ id, name, roles }]
export function setDirectory(list) {
  if (!Array.isArray(list)) return
  const staff = list.filter((person) => person && typeof person.id === 'string' && Array.isArray(person.roles))
  const fill = (arr, items) => arr.splice(0, arr.length, ...items)
  fill(demoStaffIds, staff)
  fill(waiters, staff.filter((s) => s.roles.includes('waiter')))
  fill(kitchenStaff, staff.filter(makesOrders))
  names.clear()
  staff.forEach((s) => names.set(s.id, s.name))
}

// A guest QR response can disclose just the waiter assigned to that table. Merge that single
// public profile into the name/role lookup without replacing the complete staff directory.
export function setStaffProfile(person) {
  if (!person?.id || !person.name) return
  const existing = demoStaffIds.find((s) => s.id === person.id)
  const next = { ...(existing ?? {}), ...person }
  if (existing) Object.assign(existing, next)
  else demoStaffIds.push(next)
  if (next.roles?.includes('waiter') && !waiters.some((s) => s.id === next.id)) waiters.push(next)
  names.set(next.id, next.name)
}

export function setSessionPhoto(photo) {
  let updated = null
  try {
    const session = JSON.parse(sessionStorage.getItem(KEY))
    if (session) {
      updated = { ...session, photo: photo ?? null }
      sessionStorage.setItem(KEY, JSON.stringify(updated))
    }
  } catch {
    // Photo changes still update the app store if session storage is unavailable.
  }
  if (updated) {
    setStaffProfile({ id: updated.id, name: updated.name, roles: updated.roles, photo: updated.photo })
    window.dispatchEvent(new Event('gebeta-session'))
  }
}

export function updateSessionProfile(updates) {
  try {
    const session = JSON.parse(sessionStorage.getItem(KEY))
    if (session) sessionStorage.setItem(KEY, JSON.stringify({ ...session, ...updates }))
  } catch {
    // Profile changes still reach the server if session storage is unavailable.
  }
  const session = getSession()
  if (session) setStaffProfile({ id: session.id, name: session.name, roles: session.roles, photo: session.photo })
  window.dispatchEvent(new Event('gebeta-session'))
}

const KEY = 'gebeta-staff'

function start(p) {
  if (!p) return null
  const session = { id: p.staff_id, name: p.name, roles: p.roles, branch: p.branch_name, branchId: p.branch, photo: p.photo ?? null }
  sessionStorage.setItem(KEY, JSON.stringify(session))
  // Another person's bills and tickets may be saved here from before
  window.dispatchEvent(new Event('gebeta-session'))
  return session
}

// Demo: returns the session or null. Backend: async, resolves to the session or null for a wrong
// ID or password, and throws a BackendError if the server can't be reached.
export function signIn(staffId, password) {
  const id = staffId.trim().toUpperCase()
  if (backendOn) {
    return login(id, password).then(start)
  }
  const person = demoStaff[id]
  if (!person) return null
  const session = { id, ...person }
  sessionStorage.setItem(KEY, JSON.stringify(session))
  return session
}

export function getSession() {
  try {
    const session = JSON.parse(sessionStorage.getItem(KEY))
    // In the demo, the restaurant name the manager set in Settings (kept by lib/platform.js)
    const saved = !backendOn && session && JSON.parse(localStorage.getItem('gebeta-demo-platform'))?.places?.['habesha-kitchen']?.name?.en
    return saved ? { ...session, branch: saved } : session
  } catch {
    return null
  }
}

export function signOut() {
  sessionStorage.removeItem(KEY)
  if (backendOn) {
    logout()
    localStorage.removeItem(STORE_KEY)
    window.dispatchEvent(new Event('gebeta-session'))
  }
}

// One app: go straight to it. Several: open the app launcher.
export function homeFor(session) {
  if (session.roles.includes('owner')) return '/staff/owner'
  if (session.roles.includes('manager')) return '/staff/dashboard'
  if (session.roles.includes('waiter') && !session.roles.some((role) => ['manager', 'owner'].includes(role))) return '/staff/dine-in'
  if (session.roles.includes('cashier') && !session.roles.some((role) => ['manager', 'owner'].includes(role))) return '/staff/cashier'
  if (session.roles.some((role) => ['kitchen', 'barista'].includes(role)) && !session.roles.some((role) => ['manager', 'owner'].includes(role))) return '/staff/kitchen'
  const work = workAppsFor(session)
  return work.length === 1 ? work[0].route : '/staff/apps'
}
