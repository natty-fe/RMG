import { Link } from 'react-router-dom'
import { ChefHat, Coffee, Boxes } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { getSession } from '../lib/session'

export default function KitchenModeSwitch({ active, pending = 0 }) {
  const { t } = useLang()
  const barista = getSession()?.roles.includes('barista')
  const options = [
    { id: 'queue', to: '/staff/kitchen', label: t(barista ? 'b_title' : 'k_title'), icon: barista ? Coffee : ChefHat, count: pending },
    { id: 'stock', to: '/staff/inventory', label: t('inv_stock'), icon: Boxes },
  ]

  return (
    <nav aria-label={t('role_kitchen')} className="mb-4 inline-flex gap-1 rounded-[0.875rem] border border-border bg-white p-1">
      {options.map(({ id, to, label, icon: Icon, count }) => (
        <Link
          key={id}
          to={to}
          aria-current={active === id ? 'page' : undefined}
          className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-[0.625rem] px-4 text-sm transition-colors ${active === id ? 'bg-[#e6f0eb] font-semibold text-[#173f35]' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
        >
          <Icon size={16} aria-hidden="true" />
          {label}
          {count > 0 && <span className={`min-w-5 rounded-full px-1.5 py-0.5 text-center text-xs tabular-nums ${active === id ? 'bg-[#173f35] text-white' : 'bg-warning-soft text-warning'}`}>{count}</span>}
        </Link>
      ))}
    </nav>
  )
}
