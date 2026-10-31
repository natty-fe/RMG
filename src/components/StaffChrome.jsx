import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { MapPin } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { getSession } from '../lib/session'
import { themeFor, mainRole, dockFor } from '../lib/roles'
import { findRestaurant, demoRestaurantId } from '../lib/data'

// "Waiter", "Kitchen"... with the role's icon, shown in the staff header
export function RoleBadge({ session }) {
  const { t } = useLang()
  const theme = themeFor(session)
  const Icon = theme.icon
  return (
    <span className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 text-xs font-semibold text-foreground">
      <Icon size={14} className="text-muted-foreground" aria-hidden="true" />
      {t(`role_${mainRole(session)}`)}
    </span>
  )
}

// Top of every staff page: where you are, what the page is for, and its live numbers as KPI cards
export function PageHeader({ title, desc, stats = [], children }) {
  const { t, pick } = useLang()
  const session = getSession()
  const restaurant = findRestaurant(demoRestaurantId)

  return (
    <header className="mb-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <MapPin size={13} aria-hidden="true" /> {pick(restaurant.name)} · {session.branch.split('·').pop().trim()}
            <span aria-hidden="true">/</span>
            {t(`role_${mainRole(session)}`)} · {session.name}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
          {desc && <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">{desc}</p>}
        </div>
        {children && <div className="flex flex-wrap gap-2">{children}</div>}
      </div>
      {stats.length > 0 && (
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
          {stats.map((s) => {
            const tile = `block w-full rounded-lg border bg-card px-4 py-3 text-left ${s.alert ? 'border-primary/50' : 'border-border'}`
            const label = <span className="block text-xs font-medium text-muted-foreground">{s.label}</span>
            const value = (
              <span className={`tabular mt-1 flex items-center gap-2 text-2xl font-semibold leading-none ${s.alert ? 'text-primary' : 'text-foreground'}`}>
                {s.value}
                {s.alert && <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />}
              </span>
            )
            // Tiles with onClick act as filters; `active` marks the one in use
            return s.onClick ? (
              <div key={s.label}>
                <dt className="sr-only">{s.label}</dt>
                <dd>
                  <button
                    type="button"
                    onClick={s.onClick}
                    aria-pressed={Boolean(s.active)}
                    className={`${tile} cursor-pointer transition-colors hover:border-[#cbd2dc] hover:bg-[#f8f9fb] ${s.active ? 'ring-2 ring-blue-500' : ''}`}
                  >
                    {label}
                    {value}
                  </button>
                </dd>
              </div>
            ) : (
              <div key={s.label} className={tile}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            )
          })}
        </dl>
      )}
    </header>
  )
}

// Bottom dock with the role's everyday tools (phones and tablets; laptops use the sidebar)
export function RoleDock({ session }) {
  const { t } = useLang()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const items = dockFor(session)

  return (
    <nav aria-label={t('nav_apps')} className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white px-2 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden">
      <ul className="flex justify-around gap-1">
        {items.map((item) => {
          const Icon = item.icon
          const active = item.match ? item.match(pathname, params) : pathname === item.to
          return (
            <li key={item.to} className="min-w-0 flex-1">
              <Link
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[11px] font-medium transition-colors ${
                  active ? 'bg-muted font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon size={21} aria-hidden="true" />
                <span className="max-w-full truncate">{t(item.label)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
