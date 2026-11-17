import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { ArrowRight, BookOpenCheck, Building2, Crown, Landmark, ReceiptText, ShieldCheck, UsersRound, UserRoundCog, WalletCards } from 'lucide-react'
import { PageHeader } from '../../components/StaffChrome'
import { getSession } from '../../lib/session'
import { backendOn, fetchTeam } from '../../lib/odoo'
import { useLang, formatETB } from '../../lib/i18n'
import { useStore } from '../../lib/store'

function ControlCard({ icon: Icon, title, description, to, action, featured = false }) {
  return <Link to={to} className={`group flex items-center gap-3 rounded-xl border p-3 transition ${featured ? 'border-primary/20 bg-primary/[0.04] hover:bg-primary/[0.08]' : 'border-border bg-card hover:border-primary/40 hover:bg-muted/30'}`}>
    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${featured ? 'bg-primary text-white' : 'bg-accent-soft text-primary'}`}><Icon size={18} aria-hidden="true" /></span>
    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{title}</span><span className="mt-0.5 block truncate text-xs text-muted-foreground">{description}</span><span className="mt-1 block text-xs font-semibold text-primary group-hover:underline">{action}</span></span>
    <ArrowRight size={17} className="shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden="true" />
  </Link>
}

export default function Owner() {
  const session = getSession()
  const { lang } = useLang()
  const store = useStore()
  const [team, setTeam] = useState([])
  const [teamError, setTeamError] = useState('')
  useEffect(() => {
    if (!backendOn) return
    let active = true
    fetchTeam().then((people) => { if (active) setTeam(people) }, () => { if (active) setTeamError('Staff information is temporarily unavailable.') })
    return () => { active = false }
  }, [])

  const paid = store.bills?.filter((bill) => bill.status === 'paid') ?? []
  const sales = paid.reduce((total, bill) => total + Number(bill.total ?? 0), 0)
  const people = team.length || backendOn ? team : []
  const managerCount = people.filter((person) => person.roles?.includes('manager') && !person.roles?.includes('owner')).length
  const activeCount = people.filter((person) => person.active !== false).length
  const operational = useMemo(() => [
    { icon: WalletCards, label: 'Sales today', value: formatETB(sales, lang), note: 'Recorded payments' },
    { icon: ReceiptText, label: 'Open bills', value: String(store.bills?.filter((bill) => bill.status !== 'paid').length ?? 0), note: 'Need follow-up' },
    { icon: UsersRound, label: 'Staff active', value: backendOn && !team.length ? '—' : String(activeCount), note: teamError || `${managerCount} manager${managerCount === 1 ? '' : 's'}` },
  ], [activeCount, lang, managerCount, sales, store.bills, team.length, teamError])
  if (!session?.roles?.includes('owner')) return <Navigate to="/staff/manager" replace />

  return <div className="space-y-3">
    <PageHeader title="Owner hub" desc="The essential controls for your restaurant." />
    <section className="overflow-hidden rounded-2xl bg-[#173f35] p-5 text-white shadow-[0_12px_30px_rgb(23_63_53/0.16)] sm:p-6">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85"><Crown size={14} aria-hidden="true" /> Owner workspace</span><h2 className="mt-3 text-2xl font-bold tracking-tight">{session.branch}</h2><p className="mt-1 max-w-xl text-sm text-white/75">Protect the business identity, control manager access, and review what needs your attention.</p></div><div className="flex flex-wrap gap-2"><Link to="/staff/team" className="rounded-xl bg-white px-3 py-2 text-sm font-semibold text-primary transition hover:bg-white/90">Manage people</Link><Link to="/staff/restaurant-profile" className="rounded-xl border border-white/30 px-3 py-2 text-sm font-semibold text-white transition hover:bg-white/10">Business & tax</Link></div></div>
    </section>
    <section className="rounded-xl border border-border bg-card px-3 py-1 sm:px-4"><div className="grid grid-cols-3 divide-x divide-border">{operational.map(({ icon: Icon, label, value, note }) => <div key={label} className="min-w-0 px-3 py-3 first:pl-0 last:pr-0 sm:px-5"><span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Icon size={15} className="text-primary" aria-hidden="true" /> {label}</span><p className="mt-1 truncate text-lg font-bold tabular">{value}</p><p className="truncate text-[11px] text-muted-foreground">{note}</p></div>)}</div></section>
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5"><div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><h2 className="font-semibold">Control centre</h2><p className="text-sm text-muted-foreground">Owner-only controls are separate from daily service.</p></div><span className="text-xs font-medium text-muted-foreground">Sensitive changes are recorded</span></div><div className="grid gap-2 sm:grid-cols-2"><ControlCard featured icon={Building2} title="Business identity & tax" description="TIN, VAT, licence and fiscal receipts." to="/staff/restaurant-profile" action="Open protected settings" /><ControlCard featured icon={UserRoundCog} title="Manager accounts" description="Grant, review or remove manager access." to="/staff/team" action="Manage access" /><ControlCard icon={Landmark} title="Reports & closings" description="Sales, payment mix and cashier close-outs." to="/staff/manager" action="Review operations" /><ControlCard icon={BookOpenCheck} title="Financial ledger" description="Account balances and journal entries." to="/staff/ledger" action="Review accounts" /><ControlCard icon={ShieldCheck} title="Your security" description="Recovery email and password." to="/staff/profile" action="Open personal profile" /></div></section>
  </div>
}
