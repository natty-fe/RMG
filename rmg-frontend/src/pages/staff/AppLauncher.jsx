import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { useLang } from '../../lib/i18n'
import { formatDate } from '../../lib/dates'
import { getSession } from '../../lib/session'
import { appsFor } from '../../lib/apps'
import { PageHeader } from '../../components/StaffChrome'
import Manager from './Manager'

function AppTile({ app, compact }) {
  const { t } = useLang()
  const Icon = app.icon
  const box = compact ? 'gap-2.5 rounded-xl p-3' : 'gap-3 rounded-lg p-4'
  const body = (
    <>
      <span className={`grid shrink-0 place-items-center rounded-lg ${compact ? 'h-9 w-9 bg-accent-soft text-primary' : 'h-10 w-10 border border-border bg-muted text-foreground'}`}>
        <Icon size={compact ? 17 : 19} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">
        {app.id === 'ai' && compact ? <><span className="sm:hidden">AI</span><span className="hidden sm:inline">{t(app.label)}</span></> : t(app.label)}
      </span>
      {app.soon ? (
        <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground ring-1 ring-border">{t('app_soon')}</span>
      ) : (
        !compact && <ArrowUpRight size={16} className="text-muted-foreground transition-colors group-hover:text-foreground" aria-hidden="true" />
      )}
    </>
  )
  return app.soon ? (
    <span className={`flex items-center border border-border bg-card opacity-60 ${box}`} aria-disabled="true">
      {body}
    </span>
  ) : (
    <Link to={app.route} className={`group flex items-center border border-border bg-card transition-colors hover:border-[#cbd2dc] hover:bg-[#f8f9fb] ${box}`}>
      {body}
    </Link>
  )
}

export default function AppLauncher() {
  const { t, lang } = useLang()
  const session = getSession()
  const apps = appsFor(session).filter((app) => !(session.roles.includes('manager') && app.id === 'cashier'))
  const location = useLocation()
  // Apps in the bottom bar: straight to the list, every time it is tapped
  useEffect(() => {
    if (location.hash !== '#apps') return undefined
    const id = setTimeout(() => document.getElementById('apps')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
    return () => clearTimeout(id)
  }, [location.key, location.hash])

  // A manager lands on the dashboard; their apps stay one tap away underneath it
  if (session.roles.includes('manager'))
    return (
      <Manager
        home
        extra={
          <section id="apps" className="scroll-mt-4 rounded-[1rem] border border-border bg-card p-4 shadow-[0_1px_3px_rgb(23_63_53/0.05)] sm:p-5 lg:hidden">
            <h2 className="text-[0.95rem] font-semibold tracking-tight">{t('nav_apps')}</h2>
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
              {apps.map((app) => (
                <li key={app.id} className={app.id === 'ai' ? 'col-span-2 sm:col-span-1' : ''}>
                  <AppTile app={app} compact />
                </li>
              ))}
            </ul>
          </section>
        }
      />
    )

  const today = formatDate(Date.now(), lang, { weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <div>
      <PageHeader title={`${t('apps_hello')}, ${session.name}`} desc={`${today}. ${t('apps_desc')}`} />
      <ul id="apps" className="scroll-mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {apps.map((app) => (
          <li key={app.id}>
            <AppTile app={app} />
          </li>
        ))}
      </ul>
    </div>
  )
}
