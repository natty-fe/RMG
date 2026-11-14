import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { ArrowRight, Building2, Crown, Landmark, ReceiptText, ShieldCheck, UsersRound, UserRoundCog, WalletCards } from 'lucide-react'
import { PageHeader } from '../../components/StaffChrome'
import { getSession } from '../../lib/session'
import { backendOn, fetchTeam } from '../../lib/odoo'
import { useLang, formatETB } from '../../lib/i18n'
import { useStore } from '../../lib/store'

function ControlCard({ icon: Icon, title, description, to, action }) {
  return (
    <Link to={to} className="group flex min-h-[5.5rem] items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-[0_1px_3px_rgb(23_63_53/0.05)] transition hover:border-primary/40 hover:bg-muted/30">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-primary"><Icon size={18} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{description}</span>
        <span className="mt-1 block text-xs font-semibold text-primary group-hover:underline">{action}</span>
      </span>
      <ArrowRight size={17} className="shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden="true" />
    </Link>
  )
}

// The owner view is intentionally a control desk, not a second copy of the
// shift dashboard. Operations stay in Reports; ownership controls live here.
export default function Owner() {
  const session = getSession()
  const { lang } = useLang()
  const store = useStore()
  const [team, setTeam] = useState([])
  const [teamError, setTeamError] = useState('')

  useEffect(() => {
    if (!backendOn) return
    let active = true
    fetchTeam().then(
      (people) => { if (active) setTeam(people) },
      () => { if (active) setTeamError('Staff information is temporarily unavailable.') },
    )
    return () => { active = false }
  }, [])

  const paid = store.bills?.filter((bill) => bill.status === 'paid') ?? []
  const sales = paid.reduce((total, bill) => total + Number(bill.total ?? 0), 0)
  const people = team.length || backendOn ? team : []
  const managerCount = people.filter((person) => person.roles?.includes('manager') && !person.roles?.includes('owner')).length
  const activeCount = people.filter((person) => person.active !== false).length
  const operational = useMemo(() => [
    { icon: WalletCards, label: 'Sales recorded', value: formatETB(sales, lang), note: 'Current local view' },
    { icon: ReceiptText, label: 'Bills still open', value: String(store.bills?.filter((bill) => bill.status !== 'paid').length ?? 0), note: 'Needs follow-up' },
    { icon: UsersRound, label: 'Active staff', value: backendOn && !team.length ? '—' : String(activeCount), note: teamError || 'This branch' },
    { icon: UserRoundCog, label: 'Managers', value: backendOn && !team.length ? '—' : String(managerCount), note: 'Owner-controlled accounts' },
  ], [activeCount, lang, managerCount, sales, store.bills, team.length, teamError])

  if (!session?.roles?.includes('owner')) return <Navigate to="/staff/manager" replace />

  return (
    <div className="space-y-4">
      <PageHeader title="Owner control desk" desc="Business oversight, sensitive access and restaurant-level decisions.">
        <span className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-3 text-sm font-semibold text-white"><Crown size={16} aria-hidden="true" /> Owner</span>
      </PageHeader>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {operational.map(({ icon: Icon, label, value, note }) => (
          <div key={label} className="rounded-[1rem] border border-border bg-card p-3">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-accent-soft text-primary"><Icon size={16} aria-hidden="true" /></span>
            <p className="mt-1.5 text-xs font-medium text-muted-foreground">{label}</p>
            <p className="mt-0.5 truncate text-lg font-bold tabular">{value}</p>
            <p className="mt-1 truncate text-[11px] text-muted-foreground">{note}</p>
          </div>
        ))}
      </section>

      <section>
        <div className="mb-2">
          <h2 className="font-semibold">Owner controls</h2>
          <p className="text-sm text-muted-foreground">Legal identity, tax and account access stay with the owner; managers run daily service.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <ControlCard icon={UserRoundCog} title="Manager accounts" description="Create, deactivate and review manager access for this restaurant." to="/staff/team" action="Manage access" />
          <ControlCard icon={Building2} title="Business identity & tax" description="TIN, VAT, licence, fiscal receipts and restaurant profile." to="/staff/restaurant-profile" action="Manage sensitive settings" />
          <ControlCard icon={Landmark} title="Business reports" description="Review sales, payment mix, cashier closings and operating performance." to="/staff/manager" action="Open reports" />
          <ControlCard icon={WalletCards} title="Accounting ledger" description="Review recorded financial activity and receipts." to="/staff/ledger" action="Open ledger" />
          <ControlCard icon={ShieldCheck} title="Your security" description="Manage your verified recovery email and account password." to="/staff/profile" action="Open personal profile" />
        </div>
      </section>
    </div>
  )
}
