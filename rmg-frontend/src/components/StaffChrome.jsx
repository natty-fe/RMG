import { createContext, useContext } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { CircleDot } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { dockFor } from '../lib/roles'

// The layout puts its bell, language and settings buttons here, so every page header carries them
export const HeaderActions = createContext(null)

// Top of every staff page: a white title bar, then the page's numbers as one strip whose first
// figure stands out. A stat's `tone` colours its number; one with onClick filters the page.
export function PageHeader({ title, stats = [], children, actionSlot, sticky = true, childrenAlign = 'end' }) {
  const actions = useContext(HeaderActions)
  return <BoardHeader title={title} stats={stats} actions={actions} actionSlot={actionSlot} sticky={sticky} childrenAlign={childrenAlign}>{children}</BoardHeader>
}

// A stat's round icon takes its colour from the stat's tone (a text-colour class) or its alert flag
const TINT = {
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  info: 'bg-info-soft text-info',
  danger: 'bg-danger-soft text-danger',
  primary: 'bg-danger-soft text-danger',
  sky: 'bg-info-soft text-info',
  amber: 'bg-warning-soft text-warning',
  emerald: 'bg-success-soft text-success',
  rose: 'bg-danger-soft text-danger',
  red: 'bg-danger-soft text-danger',
}
const tintOf = (s, first) => {
  const hue = s.tone?.match(/text-(success|warning|info|danger|primary|sky|amber|emerald|rose|red)/)?.[1]
  if (hue) return TINT[hue]
  if (s.alert && s.value) return TINT.danger
  return first ? 'bg-accent-soft text-primary' : 'bg-muted text-muted-foreground'
}
const surfaceOf = (s, first) => {
  const hue = s.tone?.match(/text-(success|warning|info|danger|primary|sky|amber|emerald|rose|red)/)?.[1]
  if (hue === 'success' || hue === 'emerald') return 'bg-success-soft/45'
  if (hue === 'warning' || hue === 'amber') return 'bg-warning-soft/45'
  if (hue === 'info' || hue === 'sky') return 'bg-info-soft/45'
  if (hue === 'danger' || hue === 'primary' || hue === 'rose' || hue === 'red') return 'bg-danger-soft/40'
  if (s.alert && s.value) return 'bg-warning-soft/35'
  return first ? 'bg-accent-soft/35' : 'bg-muted/35'
}

function StatCard({ stat, first }) {
  const Icon = stat.icon ?? CircleDot
  const compact = stat.compact
  const body = (
    <>
      <span className={`grid shrink-0 place-items-center rounded-full ${compact ? 'h-7 w-7' : 'h-10 w-10'} ${tintOf(stat, first)}`}>
        <Icon size={compact ? 15 : 18} aria-hidden="true" />
      </span>
      <span className={`min-w-0 ${compact ? 'flex flex-1 items-center justify-between gap-1' : 'flex-1'}`}>
        <span className={`block text-xs font-medium text-muted-foreground ${compact ? 'truncate leading-tight' : 'truncate'}`}>{stat.label}</span>
        <span className={`tabular ${compact ? 'shrink-0 text-sm' : 'mt-0.5 block truncate text-xl'} font-bold leading-tight tracking-tight ${stat.tone ?? (stat.alert && stat.value ? 'text-danger' : 'text-foreground')}`}>{stat.value}</span>
      </span>
    </>
  )
  const box = `flex min-w-0 ${compact ? 'min-h-12 w-full flex-row items-center gap-2 rounded-lg px-2 py-1.5' : 'items-center gap-3 rounded-[1rem] p-3.5'} border bg-card ${surfaceOf(stat, first)}`
  return stat.onClick ? (
    <button
      type="button"
      onClick={stat.onClick}
      aria-pressed={Boolean(stat.active)}
      aria-expanded={Boolean(stat.active)}
      className={`board-stat ${box} cursor-pointer text-left transition-colors ${stat.active ? (stat.activeTone ?? 'border-primary ring-1 ring-primary') : 'border-border hover:border-[#cbd2dc]'}`}
    >
      {body}
    </button>
  ) : (
    <div className={`board-stat ${box} border-border`}>{body}</div>
  )
}

function BoardHeader({ title, stats, actions, actionSlot, children, sticky, childrenAlign }) {
  const cols = { 1: 'lg:grid-cols-1', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5', 6: 'lg:grid-cols-6' }[stats.length] ?? 'lg:grid-cols-4 2xl:grid-cols-7'
  const compactStats = stats.length > 0 && stats.every((stat) => stat.compact)
  const denseStats = compactStats || stats.length >= 7
  const statsLayout = compactStats
    ? 'grid grid-cols-3 gap-2 sm:grid-cols-4'
    : denseStats
      ? 'grid grid-cols-4 gap-1.5 sm:gap-2'
      : `grid grid-cols-2 gap-3 sm:grid-cols-3 ${cols}`
  return (
    <header className="contents">
      <div className={`mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-[1rem] border border-border bg-card px-5 py-4 ${sticky ? 'sticky top-0 z-30 shadow-sm' : ''}`}>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
        </div>
        {/* The page's own buttons: beside the title, or on their own row on phones */}
        {children && <div className={`order-last flex w-full flex-wrap gap-2 sm:order-none sm:w-auto ${childrenAlign === 'start' ? 'justify-start' : 'justify-end'}`}>{children}</div>}
        <div className="flex shrink-0 items-center gap-1">{typeof actions === 'function' ? actions(actionSlot) : <>{actions}{actionSlot}</>}</div>
      </div>
      {stats.length > 0 && (
        <div className={`mb-4 ${statsLayout}`}>
          {stats.map((s, i) => (
            <StatCard key={s.label} stat={denseStats ? { ...s, compact: true } : s} first={i === 0} />
          ))}
        </div>
      )}
    </header>
  )
}

// Bottom dock with the role's everyday tools (phones and tablets; laptops use the sidebar)
export function RoleDock({ session }) {
  const { t } = useLang()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const dockItems = dockFor(session)
  const items = [...dockItems.filter((item) => item.to !== '/staff/profile'), ...dockItems.filter((item) => item.to === '/staff/profile')]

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
