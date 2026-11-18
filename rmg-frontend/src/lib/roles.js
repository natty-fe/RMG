import { Banknote, ChefHat, CircleUserRound, Crown, LayoutDashboard, LayoutGrid, Receipt, Settings, Boxes, Utensils, QrCode, BarChart3, Clock3, Smartphone, Users } from 'lucide-react'
import { GurshaIcon } from '../components/GurshaLogo'
import { liveAppsFor, workAppsFor } from './apps'

export const mainRole = (session) => session.roles.includes('owner') ? 'owner' : session.roles[0]

export function appsLauncherAvailable(session) {
  if (session.roles.includes('owner')) return false
  const hasManagementRole = session.roles.some((role) => ['manager', 'owner'].includes(role))
  if (!hasManagementRole && ['kitchen', 'barista'].includes(mainRole(session))) return false
  return workAppsFor(session).length > 1
}

// The bottom dock: each role's everyday tools in one place (phones and tablets)
// Apps: straight to the list of the person's apps (the #apps section of the launcher)
const APPS = { to: '/staff/apps', label: 'nav_apps', icon: LayoutGrid, match: (p) => p === '/staff/apps' }
const STAFF = { to: '/staff/team', label: 'f_staff_t', icon: Users }

export function dockFor(session) {
  const items = dockItems(session)
  // Waiters already have direct Tables and Bills destinations; an Apps shortcut would replace
  // the bills destination on mobile and make the payment workflow harder to reach.
  if (session.roles.includes('waiter') && !session.roles.some((r) => ['manager', 'owner'].includes(r))) return items
  // Cashiers have direct bill filters and their own history destination; don't replace those
  // useful shortcuts with the Apps launcher just because they have more than one work app.
  if (session.roles.includes('cashier') && !session.roles.some((r) => ['manager', 'owner'].includes(r))) return items
  // Kitchen and barista staff keep their personal settings shortcut instead of Apps.
  if (['kitchen', 'barista'].includes(mainRole(session))) return items
  // Someone who does more than one job also gets Apps, in place of Personal settings.
  if (mainRole(session) !== 'manager' && mainRole(session) !== 'owner' && workAppsFor(session).length > 1) return [...items.filter((i) => i.to !== '/staff/profile'), APPS]
  return items
}

function dockItems(session) {
  const role = mainRole(session)
  const settings = { to: '/staff/profile', label: 'set_personal_profile', icon: Settings }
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
      { to: '/staff/kitchen', label: 'k_title', icon: ChefHat },
      { to: '/staff/inventory', label: 'inv_stock', icon: Boxes },
      settings,
    ]
  if (role === 'cashier') return [
    { to: '/staff/cashier', label: 'c_title', icon: Receipt },
    { to: '/staff/history', label: 'app_history', icon: Clock3 },
    settings,
  ]
  if (role === 'manager') return [
    { to: '/staff/dashboard', label: 'm_dashboard', icon: LayoutDashboard },
    { to: '/staff/kitchen', label: 'role_kitchen', icon: ChefHat },
    STAFF,
    { to: '/staff/manager', label: 'app_reports', icon: BarChart3 },
    APPS,
  ]
  // Keep the owner's phone dock focused on oversight and account administration.
  if (role === 'owner') return [
    { to: '/staff/owner', label: 'role_owner', icon: Crown },
    { to: '/staff/manager', label: 'app_reports', icon: BarChart3 },
    STAFF,
    { to: '/staff/ai', label: 'ai_title', icon: GurshaIcon },
  ]
  return [
    { to: '/staff/dine-in', label: 'app_dinein', icon: Utensils },
    { to: '/staff/kitchen', label: 'role_kitchen', icon: ChefHat },
    { to: '/staff/menu', label: 'menu_tab', icon: QrCode },
    { to: '/staff/manager', label: 'app_reports', icon: BarChart3 },
    APPS,
  ]
}

export function sideItemsFor(session) {
  const profile = { to: '/staff/profile', label: 'set_personal_profile', icon: CircleUserRound, utility: true }
  const roleSet = new Set(session.roles)

  if (roleSet.has('owner')) {
    return [
      { to: '/staff/owner', label: 'role_owner', icon: Crown },
      { to: '/staff/ai', label: 'ai_title', icon: GurshaIcon },
      profile,
    ]
  }

  if (roleSet.has('manager')) {
    return [
      { to: '/staff/dashboard', label: 'm_dashboard', icon: LayoutDashboard },
      ...liveAppsFor(session).filter((app) => app.id !== 'cashier').map((app) => ({
        to: app.id === 'cashier' ? `${app.route}?filter=open` : app.route,
        label: app.label,
        icon: app.icon,
        utility: app.utility,
      })),
    ]
  }

  // Kitchen and barista staff see their assigned work and personal settings, not the Apps launcher.
  if (['kitchen', 'barista'].includes(mainRole(session))) {
    return liveAppsFor(session).map((app) => ({
      to: app.route,
      label: app.label,
      icon: app.icon,
      utility: app.utility,
    }))
  }

  if (roleSet.has('waiter') && !roleSet.has('manager')) {
    return [
      { to: '/staff/dine-in', label: 'dine_tables', icon: LayoutGrid, match: (p, q) => p === '/staff/dine-in' && q.get('view') !== 'bills' },
      { to: '/staff/dine-in?view=bills', label: 'c_title', icon: Receipt, match: (p, q) => p === '/staff/dine-in' && q.get('view') === 'bills' },
      { to: '/staff/history', label: 'app_history', icon: Clock3 },
      { to: '/staff/profile', label: 'set_personal_profile', icon: Settings, utility: true },
    ]
  }

  const cashierFilters = [
    { to: '/staff/cashier?filter=awaiting', label: 'c_initiated', icon: Smartphone, multiline: true, match: (p, q) => p === '/staff/cashier' && q.get('filter') === 'awaiting' },
    { to: '/staff/cashier?filter=open', label: 'c_open_bills', icon: Receipt, match: (p, q) => p === '/staff/cashier' && q.get('filter') !== 'awaiting' && q.get('filter') !== 'drawer' },
    { to: '/staff/cashier?filter=drawer', label: 'sh_title', icon: Banknote, match: (p, q) => p === '/staff/cashier' && q.get('filter') === 'drawer' },
  ]
  if (roleSet.has('cashier') && !roleSet.has('manager')) {
    return liveAppsFor(session).flatMap((app) => app.id === 'cashier'
      ? cashierFilters
      : [{ to: app.route, label: app.label, icon: app.icon, utility: app.utility }])
  }

  if (workAppsFor(session).length > 1) {
    const apps = liveAppsFor(session).flatMap((app) => app.id === 'cashier'
      ? roleSet.has('manager') || roleSet.has('owner') ? [cashierFilters[0]] : cashierFilters
      : [{ to: app.route, label: app.label, icon: app.icon, utility: app.utility }])
    const home = roleSet.has('owner')
      ? { label: 'role_owner', icon: LayoutDashboard, to: '/staff/owner' }
      : roleSet.has('manager')
        ? { label: 'm_dashboard', icon: LayoutDashboard, to: '/staff/dashboard' }
        : { label: 'nav_apps', icon: LayoutGrid, to: '/staff/apps' }
    return [home, ...apps]
  }
  if (roleSet.has('cashier')) return [
    ...cashierFilters,
    { to: '/staff/profile', label: 'set_personal_profile', icon: Settings, utility: true },
  ]
  return dockFor(session).map((item) => ({ ...item, utility: item.to === '/staff/profile' }))
}

// The kinds of work someone in the kitchen or at the bar takes. A barista nobody has set up makes the
// drinks, so drinks orders always reach someone.
export function stationsFor(worker, assigned, stations, categories = []) {
  const own = assigned[worker.id] ?? []
  if (!worker.roles?.includes('barista')) return own
  if (!Array.isArray(categories)) return own
  const drinkCategories = new Set([
    'drinks',
    ...categories.filter((category) => category.drink).map((category) => category.id),
  ])
  const drinkStations = stations.filter((station) => station.categories.some((id) => drinkCategories.has(id))).map((station) => station.id)
  return [...new Set([...own, ...drinkStations])]
}
