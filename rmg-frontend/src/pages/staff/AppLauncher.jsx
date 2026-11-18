import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { useLang } from '../../lib/i18n'
import { getSession } from '../../lib/session'
import { appsFor } from '../../lib/apps'
import { PageHeader } from '../../components/StaffChrome'

function AppTile({ app }) {
  const { t } = useLang()
  const Icon = app.icon
  const body = (
    <>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-border bg-muted text-foreground">
        <Icon size={19} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{t(app.label)}</span>
      {app.soon ? (
        <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground ring-1 ring-border">{t('app_soon')}</span>
      ) : (
        <ArrowUpRight size={16} className="text-muted-foreground transition-colors group-hover:text-foreground" aria-hidden="true" />
      )}
    </>
  )
  return app.soon ? (
    <span className="flex items-center gap-3 rounded-lg border border-border bg-card p-4 opacity-60" aria-disabled="true">
      {body}
    </span>
  ) : (
    <Link to={app.route} className="group flex items-center gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:border-[#cbd2dc] hover:bg-[#f8f9fb]">
      {body}
    </Link>
  )
}

export default function AppLauncher() {
  const { t } = useLang()
  const session = getSession()
  const apps = appsFor(session).filter((app) => !(session.roles.includes('manager') && app.id === 'cashier'))
  return (
    <div>
      <PageHeader title={t('nav_apps')} desc={t('apps_desc')} sticky />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {apps.map((app) => (
          <li key={app.id}>
            <AppTile app={app} />
          </li>
        ))}
      </ul>
    </div>
  )
}
