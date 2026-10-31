import { Link } from 'react-router-dom'
import { Check, Plus, ArrowRight } from 'lucide-react'
import Avatar from '../../components/Avatar'
import { useLang } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { demoStaffIds, kitchenStaff, waiters } from '../../lib/session'
import { PageHeader } from '../../components/StaffChrome'
import { stations } from '../../lib/data'

// Each kitchen worker with the kinds of work they do; tap a chip to give or take it away
export function StationAssign() {
  const { t, pick } = useLang()
  const { stations: assigned, toggleStation } = useStore()
  const uncovered = stations.filter((st) => !kitchenStaff.some((k) => (assigned[k.id] ?? []).includes(st.id)))

  return (
    <div className="space-y-3">
      {kitchenStaff.map((k) => {
        const mine = assigned[k.id] ?? []
        return (
          <div key={k.id} className="clay p-4">
            <div className="flex items-center gap-3">
              <Avatar staffId={k.id} name={k.name} size={44} />
              <div className="min-w-0">
                <p className="font-bold">
                  {k.name} <span className="font-mono text-xs text-muted-foreground">{k.id}</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  {mine.length} / {stations.length} {t('kw_types')}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {stations.map((st) => {
                const on = mine.includes(st.id)
                return (
                  <button
                    key={st.id}
                    role="switch"
                    aria-checked={on}
                    onClick={() => toggleStation(k.id, st.id)}
                    className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 px-4 text-sm font-bold transition-colors ${
                      on ? 'border-success bg-success-soft text-success' : 'border-dashed border-border text-muted-foreground hover:border-foreground/30'
                    }`}
                  >
                    {on ? <Check size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
                    {pick(st.name)}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
      {uncovered.length > 0 && (
        <p className="text-sm font-semibold text-warning">
          {t('kw_uncovered')}: {uncovered.map((st) => pick(st.name)).join(', ')}
        </p>
      )}
    </div>
  )
}

export default function Team() {
  const { t } = useLang()
  const { assignments, tables } = useStore()
  const tableName = (id) => tables.find((x) => x.id === id)?.name
  const others = demoStaffIds.filter((s) => !s.roles.includes('waiter') && !s.roles.includes('kitchen'))

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        title={t('f_staff_t')}
        desc={t('team_sub')}
        stats={[
          { label: t('role_waiter'), value: waiters.length },
          { label: t('role_kitchen'), value: kitchenStaff.length },
          { label: t('unassigned'), value: tables.filter((x) => !Object.values(assignments).some((l) => l.includes(x.id))).length },
        ]}
      />

      <section>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-lg font-bold">{t('role_waiter')}</h2>
          <Link to="/staff/dine-in" className="flex min-h-11 items-center gap-1 text-sm font-bold text-primary">
            {t('assign_btn')} <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {waiters.map((w) => (
            <div key={w.id} className="flex items-center gap-3 clay p-4">
              <Avatar staffId={w.id} name={w.name} size={44} />
              <div className="min-w-0">
                <p className="font-bold">
                  {w.name} <span className="font-mono text-xs text-muted-foreground">{w.id}</span>
                </p>
                <p className="mt-1 flex flex-wrap gap-1">
                  {(assignments[w.id] ?? []).length ? (
                    assignments[w.id].map((id) => (
                      <span key={id} className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold">
                        {t('menu_table')} {tableName(id)}
                      </span>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">0 {t('assign_tables')}</span>
                  )}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-lg font-bold">{t('role_kitchen')}</h2>
        <p className="text-sm text-muted-foreground">{t('kw_hint')}</p>
        <div className="mt-3">
          <StationAssign />
        </div>
      </section>

      <section>
        <h2 className="text-lg font-bold">
          {t('role_cashier')} · {t('role_manager')}
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {others.map((s) => (
            <div key={s.id} className="flex items-center gap-3 clay p-4">
              <Avatar staffId={s.id} name={s.name} size={44} />
              <div>
                <p className="font-bold">
                  {s.name} <span className="font-mono text-xs text-muted-foreground">{s.id}</span>
                </p>
                <p className="text-sm text-muted-foreground">{s.roles.map((r) => t(`role_${r}`)).join(', ')}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{t('team_backend_note')}</p>
      </section>
    </div>
  )
}
