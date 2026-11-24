import { Utensils, ChefHat, Calculator, BarChart3, Boxes, QrCode, Users, Settings, MessageSquareWarning, Cctv, Megaphone, BookOpenCheck, History, CalendarDays, Crown } from 'lucide-react'
import { GurshaIcon } from '../components/GurshaLogo'

// Staff apps, shown in the launcher and sidebar. `roles` lists who may open each one.
// Orders are dine-in (at a table) or takeaway.
export const apps = [
  // Owners get a separate control desk and only the owner hub and Gursha AI in their app list.
  { id: 'owner', label: 'role_owner', icon: Crown, tone: 'from-amber-500 to-yellow-700', route: '/staff/owner', roles: ['owner'] },
  { id: 'dinein', label: 'app_dinein', icon: Utensils, tone: 'from-red-600 to-red-800', route: '/staff/dine-in', roles: ['waiter', 'manager'] },
  { id: 'kitchen', label: 'role_kitchen', icon: ChefHat, tone: 'from-amber-500 to-orange-600', route: '/staff/kitchen', roles: ['kitchen', 'barista', 'manager'] },
  { id: 'cashier', label: 'app_cashier', icon: Calculator, tone: 'from-emerald-600 to-green-800', route: '/staff/cashier', roles: ['cashier', 'manager'] },
  { id: 'history', label: 'app_history', icon: History, tone: 'from-slate-600 to-slate-800', route: '/staff/history', roles: ['waiter', 'cashier', 'kitchen', 'barista'] },
  { id: 'reports', label: 'app_reports', icon: BarChart3, tone: 'from-sky-600 to-indigo-700', route: '/staff/manager', roles: ['manager'] },
  { id: 'ledger', label: 'ledger_title', icon: BookOpenCheck, tone: 'from-emerald-700 to-teal-900', route: '/staff/ledger', roles: ['manager'] },
  { id: 'ai', label: 'ai_title', icon: GurshaIcon, tone: 'from-[#173f35] to-[#2c6b55]', route: '/staff/ai', roles: ['manager', 'owner'] },
  { id: 'cameras', label: 'cam_page', icon: Cctv, tone: 'from-slate-700 to-slate-900', route: '/staff/cameras', roles: ['manager'] },
  { id: 'updates', label: 'up_title_page', icon: Megaphone, tone: 'from-amber-500 to-amber-700', route: '/staff/updates', roles: ['manager'] },
  { id: 'staff', label: 'f_staff_t', icon: Users, tone: 'from-teal-500 to-cyan-700', route: '/staff/team', roles: ['manager'] },
  { id: 'schedule', label: 'schedule_title', icon: CalendarDays, tone: 'from-indigo-600 to-blue-800', route: '/staff/schedule', roles: ['manager'] },
  { id: 'issues', label: 'rep_title', icon: MessageSquareWarning, tone: 'from-amber-500 to-red-700', route: '/staff/issues', roles: ['manager'] },
  { id: 'settings', label: 'set_personal_profile', icon: Settings, tone: 'from-slate-500 to-slate-700', route: '/staff/profile', roles: ['waiter', 'kitchen', 'barista', 'cashier', 'manager'], utility: true },
  { id: 'menu', label: 'f_menu_t', icon: QrCode, tone: 'from-rose-500 to-pink-700', route: '/staff/menu', roles: ['manager'] },
  // Kitchen staff and baristas reach stock from the queue, so it doesn't count as a separate job for them
  { id: 'inventory', label: 'f_inventory_t', icon: Boxes, tone: 'from-stone-500 to-stone-700', route: '/staff/inventory', roles: ['manager', 'kitchen', 'barista'], utility: true },
]

export const appsFor = (session) => {
  // Owners use the owner hub and Gursha AI; they do not inherit staff operations.
  if (session.roles.includes('owner')) return apps.filter((app) => app.roles.includes('owner'))
  return apps.filter((app) => app.roles.some((role) => session.roles.includes(role)))
}
export const liveAppsFor = (session) => appsFor(session).filter((a) => !a.soon)
// The apps that make up someone's actual job; Personal settings is always there but doesn't count
export const workAppsFor = (session) => liveAppsFor(session).filter((a) => !a.utility)
