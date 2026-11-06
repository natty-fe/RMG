import { createContext, useContext } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { LayoutGrid } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { dockFor } from '../lib/roles'

// The layout puts its bell, language and settings buttons here, so every page header carries them
export const HeaderActions = createContext(null)

// Top of every staff page: a white title bar, then the page's numbers as one strip whose first
// figure stands out. A stat's `tone` colours its number; one with onClick filters the page.
export function PageHeader({ title, desc, stats = [], children }) {
  const actions = useContext(HeaderActions)
  return <BoardHeader title={title} desc={desc} stats={stats} actions={actions}>{children}</BoardHeader>
}

function BoardHeader({ title, desc, stats, actions, children }) {
  const [lead, ...rest] = stats
  const LeadIcon = lead?.icon
  const press = (s, className, body) =>
    s.onClick ? (
      <button type="button" onClick={s.onClick} aria-pressed={Boolean(s.active)} className={`${className} cursor-pointer text-left transition-colors`}>
        {body}
      </button>
    ) : (
      <div className={className}>{body}</div>
    )
  // `contents`: the strip belongs to the page itself, so it can stay in view the whole way down
  return (
    <header className="contents">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-[1rem] bg-white px-5 py-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
          {desc && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{desc}</p>}
        </div>
        {/* The page's own buttons: beside the title, or on their own row on phones */}
        {children && <div className="order-last flex w-full flex-wrap gap-2 sm:order-none sm:w-auto">{children}</div>}
        <div className="flex shrink-0 items-center gap-1">{actions}</div>
      </div>
      {lead && (
        // Stays at the top as the page scrolls: frosted glass, 60% white, so the page shows through
        <div className="board-strip sticky top-2 z-30 mb-4 hidden h-28 overflow-hidden rounded-[1rem] border border-white/70 bg-white/60 backdrop-blur-md backdrop-saturate-150 sm:flex">
          {press(
            lead,
            `board-lead flex h-full w-56 shrink-0 flex-col justify-between rounded-[1rem] bg-gradient-to-br from-[#173f35]/60 to-[#2c6b55]/60 p-5 text-white backdrop-blur-md`,
            <>
              <span className="flex items-start justify-between gap-3">
                <span className="text-base font-medium">{lead.label}</span>
                {LeadIcon && <LeadIcon size={24} strokeWidth={1.6} aria-hidden="true" />}
              </span>
              <span className="tabular text-2xl font-semibold leading-none">{lead.value}</span>
            </>,
          )}
          {rest.map((s) => (
            <div key={s.label} className="min-w-0 flex-1 border-l border-black/5 first-of-type:border-l-0">
              {press(
                s,
                `board-stat flex h-full w-full items-center justify-between gap-3 bg-transparent px-5 py-4 ${s.onClick ? 'hover:bg-white/50' : ''}`,
                <>
                  <span className="truncate text-sm font-medium text-foreground">{s.label}</span>
                  <span className={`tabular text-2xl font-semibold leading-none ${s.tone ?? (s.alert ? 'text-primary' : 'text-foreground')}`}>{s.value}</span>
                </>,
              )}
            </div>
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
