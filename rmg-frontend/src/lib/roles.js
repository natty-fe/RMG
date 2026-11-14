import { ChefHat, Coffee, LayoutGrid, Receipt, Settings, Boxes, Utensils, QrCode, BarChart3, Clock3, Crown, Cctv, Users } from 'lucide-react'
import { workAppsFor } from './apps'

export const mainRole = (session) => session.roles.includes('owner') ? 'owner' : session.roles[0]

// The bottom dock: each role's everyday tools in one place (phones and tablets)
// Apps: straight to the list of the person's apps (the #apps section of the launcher)
const APPS = { to: '/staff/apps#apps', label: 'nav_apps', icon: LayoutGrid, match: (p) => p === '/staff/apps' }

export function dockFor(session) {
  const items = dockItems(session)
  // Waiters already have direct Tables and Bills destinations; an Apps shortcut would replace
  // the bills destination on mobile and make the payment workflow harder to reach.
  if (session.roles.includes('waiter') && !session.roles.some((r) => ['manager', 'owner'].includes(r))) return items
  // Cashiers have direct bill filters and their own history destination; don't replace those
  // useful shortcuts with the Apps launcher just because they have more than one work app.
  if (session.roles.includes('cashier') && !session.roles.some((r) => ['manager', 'owner'].includes(r))) return items
  // Someone who does more than one job also gets Apps, in place of Settings (Settings is one of their apps)
  if (mainRole(session) !== 'manager' && mainRole(session) !== 'owner' && workAppsFor(session).length > 1) return [...items.filter((i) => i.to !== '/staff/settings'), APPS]
  return items
}

function dockItems(session) {
  const role = mainRole(session)
  const settings = { to: '/staff/settings', label: 'app_settings', icon: Settings }
  if (role === 'waiter')
    return [
      { to: '/staff/dine-in', label: 'dine_tables', icon: LayoutGrid, match: (p, q) => p === '/staff/dine-in' && q.get('view') !== 'bills' },
      { to: '/staff/dine-in?view=bills', label: 'c_title', icon: Receipt, match: (p, q) => p === '/staff/dine-in' && q.get('view') === 'bills' },
      { to: '/staff/history', label: 'app_history', icon: Clock3 },
      settings,
    ]
  if (role === 'kitchen')
    return [
      { to: '/staff/kitchen', label: 'k_title', icon: ChefHat },
      { to: '/staff/inventory', label: 'inv_stock', icon: Boxes },
      settings,
    ]
  if (role === 'barista')
    return [
      { to: '/staff/kitchen', label: 'b_title', icon: Coffee },
      { to: '/staff/inventory', label: 'inv_stock', icon: Boxes },
      settings,
    ]
  if (role === 'cashier') return [
    { to: '/staff/cashier', label: 'c_title', icon: Receipt },
    { to: '/staff/history', label: 'app_history', icon: Clock3 },
    settings,
  ]
  // Keep the owner's phone dock focused on oversight and account administration.
  // Daily floor and kitchen work remains available from Apps.
  if (role === 'owner') return [
    { to: '/staff/owner', label: 'role_owner', icon: Crown },
    { to: '/staff/cameras', label: 'cam_page', icon: Cctv },
    { to: '/staff/manager', label: 'app_reports', icon: BarChart3 },
    { to: '/staff/team', label: 'f_staff_t', icon: Users },
    APPS,
  ]
  return [
    { to: '/staff/dine-in', label: 'app_dinein', icon: Utensils },
    { to: '/staff/kitchen', label: 'role_kitchen', icon: ChefHat },
    { to: '/staff/menu', label: 'menu_tab', icon: QrCode },
    { to: '/staff/manager', label: 'app_reports', icon: BarChart3 },
    APPS,
  ]
}

// The kinds of work someone in the kitchen or at the bar takes. A barista nobody has set up makes the
// drinks, so drinks orders always reach someone.
export function stationsFor(worker, assigned, stations) {
  const own = assigned[worker.id] ?? []
  if (own.length || !worker.roles?.includes('barista')) return own
  return stations.filter((s) => s.categories.includes('drinks')).map((s) => s.id)
}
