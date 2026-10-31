import { ConciergeBell, ChefHat, Wallet, Crown, LayoutGrid, Receipt, Settings, Boxes, Utensils, QrCode, BarChart3 } from 'lucide-react'

// Every role shares one brand colour; the icon and line sketch tell you whose screen it is
const brand = 'from-[#2b0a0a] to-[#5c2316]'
export const roleTheme = {
  waiter: { icon: ConciergeBell, grad: brand, sketch: 'waiter' },
  kitchen: { icon: ChefHat, grad: brand, sketch: 'kitchen' },
  cashier: { icon: Wallet, grad: brand, sketch: 'cashier' },
  manager: { icon: Crown, grad: brand, sketch: 'manager' },
}

export const mainRole = (session) => session.roles[0]
export const themeFor = (session) => roleTheme[mainRole(session)] ?? roleTheme.manager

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
  if (role === 'cashier') return [{ to: '/staff/cashier', label: 'c_title', icon: Receipt }, settings]
  return [
    { to: '/staff/dine-in', label: 'app_dinein', icon: Utensils },
    { to: '/staff/kitchen', label: 'role_kitchen', icon: ChefHat },
    { to: '/staff/menu', label: 'menu_tab', icon: QrCode },
    { to: '/staff/manager', label: 'app_reports', icon: BarChart3 },
    { to: '/staff/apps', label: 'nav_apps', icon: LayoutGrid },
  ]
}
