import { ChefHat, Coffee, LayoutGrid, Receipt, Settings, Boxes, Utensils, QrCode, BarChart3 } from 'lucide-react'

export const mainRole = (session) => session.roles[0]

// The bottom dock: each role's everyday tools in one place (phones and tablets)
export function dockFor(session) {
  const role = mainRole(session)
  const settings = { to: '/staff/settings', label: 'app_settings', icon: Settings }
  if (role === 'waiter')
    return [
      { to: '/staff/dine-in', label: 'dine_tables', icon: LayoutGrid, match: (p, q) => p === '/staff/dine-in' && q.get('view') !== 'bills' },
      { to: '/staff/dine-in?view=bills', label: 'c_title', icon: Receipt, match: (p, q) => p === '/staff/dine-in' && q.get('view') === 'bills' },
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
  if (role === 'cashier') return [{ to: '/staff/cashier', label: 'c_title', icon: Receipt }, settings]
  return [
    { to: '/staff/dine-in', label: 'app_dinein', icon: Utensils },
    { to: '/staff/kitchen', label: 'role_kitchen', icon: ChefHat },
    { to: '/staff/menu', label: 'menu_tab', icon: QrCode },
    { to: '/staff/manager', label: 'app_reports', icon: BarChart3 },
    { to: '/staff/apps', label: 'nav_apps', icon: LayoutGrid },
  ]
}

// The kinds of work someone in the kitchen or at the bar takes. A barista nobody has set up makes the
// drinks, so drinks orders always reach someone.
export function stationsFor(worker, assigned, stations) {
  const own = assigned[worker.id] ?? []
  if (own.length || !worker.roles?.includes('barista')) return own
  return stations.filter((s) => s.categories.includes('drinks')).map((s) => s.id)
}
