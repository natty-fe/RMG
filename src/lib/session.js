import { workAppsFor } from './apps'
import { backendOn, login, logout } from './odoo'

// Staff directory. In demo mode it is the fixed list below and anyone can sign in by ID.
// With the Odoo backend, Odoo checks the staff ID and password and decides the person's roles
// and branch; the browser only keeps a copy of the answer for display.
const demoStaff = {
  'W-4001': { name: 'Dawit', roles: ['waiter'], branch: 'Habesha Kitchen · Bole' },
  'W-4002': { name: 'Meron', roles: ['waiter'], branch: 'Habesha Kitchen · Bole' },
  'K-1001': { name: 'Abebe', roles: ['kitchen'], branch: 'Habesha Kitchen · Bole' },
  'K-1002': { name: 'Tigist', roles: ['kitchen'], branch: 'Habesha Kitchen · Bole' },
  'C-2001': { name: 'Selam', roles: ['cashier'], branch: 'Habesha Kitchen · Bole' },
  'M-3001': { name: 'Hanna', roles: ['manager'], branch: 'Habesha Kitchen · Bole' },
}

// These lists are shared by reference across the app, so the backend's staff list is copied
// into them in place (see setDirectory) rather than replacing them.
export const demoStaffIds = Object.entries(demoStaff).map(([id, s]) => ({ id, ...s }))
export const waiters = demoStaffIds.filter((s) => s.roles.includes('waiter'))
export const kitchenStaff = demoStaffIds.filter((s) => s.roles.includes('kitchen'))
const names = new Map(demoStaffIds.map((s) => [s.id, s.name]))
export const staffName = (id) => names.get(id)

// The branch's staff as the backend reports it: [{ id, name, roles }]
export function setDirectory(list) {
  if (!list) return
  const fill = (arr, items) => arr.splice(0, arr.length, ...items)
  fill(demoStaffIds, list)
  fill(waiters, list.filter((s) => s.roles.includes('waiter')))
  fill(kitchenStaff, list.filter((s) => s.roles.includes('kitchen')))
  names.clear()
  list.forEach((s) => names.set(s.id, s.name))
}

const KEY = 'gebeta-staff'

// Demo: returns the session or null. Backend: async, resolves to the session or null for a wrong
// ID or password, and throws a BackendError if the server can't be reached.
export function signIn(staffId, password) {
  const id = staffId.trim().toUpperCase()
  if (backendOn) {
    return login(id, password).then((p) => {
      if (!p) return null
      const session = { id: p.staff_id, name: p.name, roles: p.roles, branch: p.branch_name, branchId: p.branch }
      sessionStorage.setItem(KEY, JSON.stringify(session))
      return session
    })
  }
  const person = demoStaff[id]
  if (!person) return null
  const session = { id, ...person }
  sessionStorage.setItem(KEY, JSON.stringify(session))
  return session
}

export function getSession() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY))
  } catch {
    return null
  }
}

export function signOut() {
  sessionStorage.removeItem(KEY)
  if (backendOn) logout()
}

// One app: go straight to it. Several: open the app launcher.
export function homeFor(session) {
  const work = workAppsFor(session)
  return work.length === 1 ? work[0].route : '/staff/apps'
}
