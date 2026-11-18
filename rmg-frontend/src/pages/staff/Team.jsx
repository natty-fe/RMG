import { ChefHat, LayoutGrid, Users, Check, Plus, Crown, Copy, KeyRound, RefreshCw, Ban, Trash2, ShieldAlert, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '../../components/ui'
import Avatar from '../../components/Avatar'
import { useLang } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { demoStaffIds, getSession, kitchenStaff, waiters } from '../../lib/session'
import { addTeamMember, backendOn, fetchTeam, passwordProblem, staffAccountAction, updateTeamMember } from '../../lib/odoo'
import { PageHeader } from '../../components/StaffChrome'
import { stationsFor } from '../../lib/roles'

function ManagerAccess() {
  const { t } = useLang()
  const session = getSession()
  const [managers, setManagers] = useState(() => demoStaffIds.filter((person) => person.roles.includes('manager') && !person.roles.includes('owner')))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ id: '', name: '', password: '' })
  const isOwner = session.roles.includes('owner')

  const load = useCallback(async () => {
    try {
      const people = await fetchTeam()
      setManagers(people.filter((person) => person.roles.includes('manager') && !person.roles.includes('owner') && person.id !== session.id))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [session.id])

  useEffect(() => {
    if (isOwner && backendOn) load()
  }, [isOwner, load])

  if (!isOwner) return null

  const createManager = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const people = await addTeamMember({ ...form, id: form.id.trim().toUpperCase(), roles: ['manager'] })
      setManagers(people.filter((person) => person.roles.includes('manager') && !person.roles.includes('owner') && person.id !== session.id))
      setForm({ id: '', name: '', password: '' })
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="clay space-y-4 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-success-soft text-success"><Crown size={19} aria-hidden="true" /></span>
        <div>
          <h2 className="font-bold">{t('owner_manager_access')}</h2>
          <p className="text-sm text-muted-foreground">{t('owner_manager_access_desc')}</p>
        </div>
      </div>
      {!backendOn && <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{t('owner_live_required')}</p>}
      {backendOn && (
        <>
          <form onSubmit={createManager} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-3">
            <label className="text-sm font-semibold">{t('team_staff_id')}
              <input required value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} className="clay-inset mt-1.5 h-11 w-full rounded-lg border-0 px-3 outline-none focus:ring-2 focus:ring-primary/20" />
            </label>
            <label className="text-sm font-semibold">{t('menu_name_en')}
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="clay-inset mt-1.5 h-11 w-full rounded-lg border-0 px-3 outline-none focus:ring-2 focus:ring-primary/20" />
            </label>
            <label className="text-sm font-semibold">{t('team_temporary_password')}
              <input required minLength={6} type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="clay-inset mt-1.5 h-11 w-full rounded-lg border-0 px-3 outline-none focus:ring-2 focus:ring-primary/20" />
            </label>
            <div className="flex justify-end sm:col-span-3">
              <Button type="submit" size="sm" disabled={busy}><Plus size={15} aria-hidden="true" />{t('owner_add_manager')}</Button>
            </div>
          </form>
          {managers.length ? (
            <ul className="divide-y divide-border">
              {managers.map((manager) => (
                <li key={manager.id} className="flex flex-wrap items-center gap-3 py-3">
                  <Avatar staffId={manager.id} name={manager.name} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{manager.name} <span className="font-mono text-xs text-muted-foreground">{manager.id}</span></p>
                    <p className={`text-xs font-semibold ${manager.active ? 'text-success' : 'text-muted-foreground'}`}>{t(manager.active ? 'owner_manager_active' : 'owner_manager_inactive')}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t('owner_no_managers')}</p>
          )}
        </>
      )}
      {error && <p role="alert" className="text-sm font-semibold text-primary">{error}</p>}
    </section>
  )
}

function temporaryPassword(staffId) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%_-'
  const bytes = new Uint8Array(24)
  while (true) {
    crypto.getRandomValues(bytes)
    const value = [...bytes].map((byte) => alphabet[byte % alphabet.length]).join('')
    if (!passwordProblem(value, staffId)) return value
  }
}

function StaffCredentials() {
  const { t } = useLang()
  const session = getSession()
  const canManage = session?.roles?.some((role) => role === 'manager' || role === 'owner')
  const [people, setPeople] = useState([])
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [issued, setIssued] = useState(null)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    if (!backendOn || !canManage) return
    fetchTeam().then(setPeople).catch((err) => setError(err.message))
  }, [canManage])

  const copy = async (value, kind) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(kind)
      window.setTimeout(() => setCopied(''), 1800)
    } catch {
      setError(t('team_copy_failed'))
    }
  }

  const reset = async (person) => {
    setBusyId(person.id)
    setError('')
    setIssued(null)
    const password = temporaryPassword(person.id)
    try {
      const updated = await updateTeamMember(person.id, { password })
      setPeople(updated)
      setIssued({ id: person.id, name: person.name, password })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId('')
    }
  }

  if (!backendOn || !canManage) return null

  return (
    <section className="clay space-y-3 p-4 sm:p-5">
      <div>
        <h2 className="font-bold">{t('team_credentials_title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('team_credentials_desc')}</p>
      </div>
      {issued && (
        <div className="rounded-xl border border-success/30 bg-success-soft p-4" role="status">
          <p className="font-semibold">{t('team_temp_issued')} {issued.name}</p>
          <p className="mt-2 text-sm">{t('team_staff_id')}: <strong className="font-mono">{issued.id}</strong></p>
          <p className="mt-1 break-all font-mono text-lg font-bold">{issued.password}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('team_temp_instructions')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => copy(`${issued.id}\n${issued.password}`, 'credentials')}>
              <Copy size={15} aria-hidden="true" /> {copied === 'credentials' ? t('team_copied') : t('team_copy_credentials')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setIssued(null)}>{t('team_done')}</Button>
          </div>
        </div>
      )}
      {people.length ? people.map((person) => (
        <div key={person.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3">
          <Avatar staffId={person.id} name={person.name} size={40} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{person.name}</p>
            <p className="font-mono text-sm text-muted-foreground">{person.id}</p>
          </div>
          <Button size="sm" variant="secondary" disabled={busyId === person.id} onClick={() => copy(person.id, person.id)}>
            <Copy size={15} aria-hidden="true" /> {copied === person.id ? t('team_copied') : t('team_copy_id')}
          </Button>
          <Button size="sm" variant="secondary" disabled={busyId === person.id || !person.active} onClick={() => reset(person)}>
            {busyId === person.id ? <RefreshCw size={15} className="animate-spin" aria-hidden="true" /> : <KeyRound size={15} aria-hidden="true" />}
            {t('team_reset_password')}
          </Button>
        </div>
      )) : <p className="text-sm text-muted-foreground">{error || t('team_credentials_empty')}</p>}
      {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
    </section>
  )
}

function AccountProtection() {
  const session = getSession()
  const isOwner = session?.roles?.includes('owner')
  const canManage = isOwner || session?.roles?.includes('manager')
  const [people, setPeople] = useState([])
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState(null)
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setPeople(await fetchTeam())
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }, [])

  useEffect(() => {
    if (backendOn && canManage) load()
  }, [canManage, load])

  if (!backendOn || !canManage) return null

  const open = (person, action) => {
    setDialog({ person, action })
    setReason('')
    setConfirmed(false)
    setError('')
  }
  const close = () => !busy && setDialog(null)
  const submit = async (event) => {
    event.preventDefault()
    if (!dialog) return
    if (dialog.action !== 'activate' && reason.trim().length < 8) {
      setError('Give a clear reason of at least 8 characters.')
      return
    }
    if (dialog.action === 'delete' && !confirmed) {
      setError('Confirm that you understand this permanent action.')
      return
    }
    setBusy(true)
    setError('')
    try {
      setPeople(await staffAccountAction(dialog.person.id, dialog.action, reason.trim(), confirmed))
      setDialog(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const manageable = people.filter((person) => person.id !== session.id && !person.roles?.includes('owner'))
  return (
    <section className="clay space-y-4 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-danger-soft text-danger"><ShieldAlert size={19} aria-hidden="true" /></span>
        <div>
          <h2 className="font-bold">Account protection</h2>
          <p className="text-sm text-muted-foreground">Deactivate a staff account with a recorded reason. Owners may permanently delete manager sign-ins.</p>
        </div>
      </div>
      {manageable.length ? (
        <div className="grid gap-2">
          {manageable.map((person) => {
            const isManager = person.roles?.includes('manager')
            const mayDelete = !isManager || isOwner
            return (
              <div key={person.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3">
                <Avatar staffId={person.id} name={person.name} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{person.name} <span className="font-mono text-xs text-muted-foreground">{person.id}</span></p>
                  <p className="text-xs text-muted-foreground">{person.roles?.join(', ') || 'staff'} · {person.active ? 'Active' : 'Deactivated'}</p>
                </div>
                {person.active ? (
                  <Button size="sm" variant="secondary" onClick={() => open(person, 'deactivate')}><Ban size={15} aria-hidden="true" />Deactivate</Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => open(person, 'activate')}>Activate</Button>
                )}
                {mayDelete && <Button size="sm" variant="danger" onClick={() => open(person, 'delete')}><Trash2 size={15} aria-hidden="true" />Delete account</Button>}
              </div>
            )
          })}
        </div>
      ) : <p className="text-sm text-muted-foreground">There are no other accounts you can manage.</p>}
      {error && !dialog && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}

      {dialog && (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-foreground/45 p-4" role="dialog" aria-modal="true" aria-labelledby="account-action-title">
          <form onSubmit={submit} className="w-full max-w-lg rounded-2xl border border-border bg-background p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="account-action-title" className="text-lg font-bold">
                  {dialog.action === 'delete' ? 'Permanently delete account?' : dialog.action === 'deactivate' ? 'Deactivate account?' : 'Activate account?'}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground"><strong>{dialog.person.name}</strong> · {dialog.person.id}</p>
              </div>
              <button type="button" onClick={close} aria-label="Close" className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><X size={19} /></button>
            </div>
            {dialog.action === 'delete' ? (
              <p className="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-danger">This removes the person’s sign-in and recovery email permanently. Their historical operational records remain for audit purposes.</p>
            ) : dialog.action === 'deactivate' ? (
              <p className="mt-4 text-sm text-muted-foreground">They will be signed out and cannot use this account until it is activated again.</p>
            ) : <p className="mt-4 text-sm text-muted-foreground">This allows the person to sign in again.</p>}
            {dialog.action !== 'activate' && (
              <label className="mt-4 block text-sm font-semibold">Why is this happening?
                <textarea required minLength={8} value={reason} onChange={(event) => setReason(event.target.value)} className="clay-inset mt-1.5 min-h-24 w-full rounded-xl border-0 p-3 outline-none focus:ring-2 focus:ring-primary/20" placeholder="Explain the decision for the account record." />
              </label>
            )}
            {dialog.action === 'delete' && (
              <label className="mt-3 flex items-start gap-2 text-sm font-semibold"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1 h-4 w-4" />I understand this cannot be undone.</label>
            )}
            {error && <p role="alert" className="mt-3 text-sm font-semibold text-danger">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
              <Button type="submit" variant={dialog.action === 'delete' ? 'danger-solid' : 'primary'} disabled={busy}>{busy ? 'Saving…' : dialog.action === 'delete' ? 'Delete permanently' : dialog.action === 'deactivate' ? 'Deactivate account' : 'Activate account'}</Button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}

// Each kitchen worker with the kinds of work they do; tap a chip to give or take it away
export function StationAssign() {
  const { t, pick } = useLang()
  const { stations: assigned, toggleStation, setWorkerStations, settings, updateSetting } = useStore()
  const { stations, categories } = settings
  const uncovered = stations.filter((st) => !kitchenStaff.some((k) => (!(assigned[k.id] ?? []).length && !k.roles.includes('barista')) || stationsFor(k, assigned, stations, categories).includes(st.id)))
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [nameAm, setNameAm] = useState('')
  const [categoryIds, setCategoryIds] = useState([])
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [choosingWorker, setChoosingWorker] = useState({})

  const addStation = (event) => {
    event.preventDefault()
    const label = name.trim()
    if (!label) return setError(t('inv_err_name'))
    if (!categoryIds.length) return setError(t('kw_station_category_required'))

    const baseId = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'station'
    let id = baseId
    let suffix = 2
    while (stations.some((station) => station.id === id)) id = `${baseId}-${suffix++}`
    updateSetting('stations', [...stations, {
      id,
      name: { en: label, am: nameAm.trim() || label },
      categories: categoryIds,
    }])
    setName('')
    setNameAm('')
    setCategoryIds([])
    setError('')
    setSuccess(true)
    setAdding(false)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{t('kw_hint')}</p>
        <Button type="button" size="sm" variant="secondary" onClick={() => (setAdding((value) => !value), setError(''), setSuccess(false))}>
          <Plus size={16} aria-hidden="true" /> {t('kw_add_station')}
        </Button>
      </div>
      {success && <p role="status" className="rounded-lg border border-success/25 bg-success-soft px-3 py-2 text-sm font-semibold text-success">{t('kw_station_added')}</p>}
      {adding && (
        <form onSubmit={addStation} className="clay grid gap-3 p-4 sm:grid-cols-2">
          <label className="text-sm font-semibold">
            {t('menu_name_en')}
            <input autoFocus required value={name} onChange={(event) => (setName(event.target.value), setError(''))} className="clay-inset mt-1.5 h-11 w-full rounded-xl border-0 px-3 outline-none focus:ring-2 focus:ring-primary/20" />
          </label>
          <label className="text-sm font-semibold">
            {t('menu_name_am')}
            <input lang="am" value={nameAm} onChange={(event) => setNameAm(event.target.value)} className="clay-inset mt-1.5 h-11 w-full rounded-xl border-0 px-3 outline-none focus:ring-2 focus:ring-primary/20" />
          </label>
          <fieldset className="sm:col-span-2">
            <legend className="text-sm font-semibold">{t('kw_station_categories')}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {categories.map((category) => {
                const checked = categoryIds.includes(category.id)
                return (
                  <label key={category.id} className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium ${checked ? 'border-primary bg-success-soft text-success' : 'border-border bg-card text-foreground'}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setCategoryIds((current) => checked ? current.filter((id) => id !== category.id) : [...current, category.id])}
                      className="h-4 w-4 accent-[var(--color-primary)]"
                    />
                    {pick(category.name)}
                  </label>
                )
              })}
            </div>
          </fieldset>
          {error && <p role="alert" className="text-sm font-semibold text-primary sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="secondary" onClick={() => (setAdding(false), setError(''))}>{t('qr_cancel')}</Button>
            <Button type="submit"><Plus size={16} aria-hidden="true" /> {t('add')}</Button>
          </div>
        </form>
      )}
      {kitchenStaff.map((k) => {
        const saved = assigned[k.id] ?? []
        const defaultsToAll = !saved.length && !k.roles.includes('barista')
        const configuredAllWork = defaultsToAll || (stations.length > 0 && stations.every((station) => saved.includes(station.id)))
        const choosing = Boolean(choosingWorker[k.id])
        const allWork = configuredAllWork && !choosing
        const mine = configuredAllWork ? stations.map((station) => station.id) : stationsFor(k, assigned, stations, categories)
        const chooseTypes = () => {
          if (configuredAllWork) {
            const initialSelection = k.roles.includes('barista')
              ? stationsFor(k, assigned, stations, categories)
              : stations.slice(0, 1).map((station) => station.id)
            setWorkerStations(k.id, initialSelection)
          }
          setChoosingWorker((current) => ({ ...current, [k.id]: true }))
        }
        return (
          <div key={k.id} className="clay p-4">
            <div className="flex items-center gap-3">
              <Avatar staffId={k.id} name={k.name} size={44} />
              <div className="min-w-0">
                <p className="font-bold">
                  {k.name} <span className="font-mono text-xs text-muted-foreground">{k.id}</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  {k.roles.includes('barista') && `${t('role_barista')} · `}
                  {allWork ? t('kw_all_work') : `${mine.length} / ${stations.length} ${t('kw_types')}`}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" aria-pressed={allWork} onClick={() => { setChoosingWorker((current) => ({ ...current, [k.id]: false })); setWorkerStations(k.id, stations.map((station) => station.id)) }} className={`min-h-10 rounded-xl border px-3 text-sm font-bold ${allWork ? 'border-primary bg-primary text-white' : 'border-border bg-card text-foreground'}`}>
                {t('kw_all_work')}
              </button>
              <button type="button" aria-pressed={choosing || !allWork} onClick={chooseTypes} className={`min-h-10 rounded-xl border px-3 text-sm font-bold ${choosing || !allWork ? 'border-primary bg-primary text-white' : 'border-border bg-card text-foreground'}`}>
                {t('kw_choose_types')}
              </button>
            </div>
            {(choosing || !allWork) && <div className="mt-3 flex flex-wrap gap-2">
              {stations.map((st) => {
                const on = mine.includes(st.id)
                return (
                  <button
                    key={st.id}
                    role="switch"
                    aria-checked={on}
                    disabled={on && mine.length === 1}
                    onClick={() => toggleStation(k.id, st.id, mine)}
                    className={`flex min-h-11 items-center gap-2 rounded-full border-2 px-4 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                      on ? 'border-success bg-success-soft text-success' : 'cursor-pointer border-dashed border-border text-muted-foreground hover:border-foreground/30'
                    }`}
                  >
                    {on ? <Check size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
                    {pick(st.name)}
                  </button>
                )
              })}
            </div>}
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
  const { assignments, tables, setTableWaiter } = useStore()
  const others = demoStaffIds.filter((s) => !s.roles.includes('waiter') && !kitchenStaff.includes(s))
  const sortedTables = [...tables].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  const assignedWaiter = (tableId) => Object.keys(assignments).find((id) => assignments[id]?.includes(tableId)) ?? ''

  return (
    <div className="space-y-8">
      <PageHeader
        sticky
        title={t('f_staff_t')}
        desc={t('team_sub')}
        stats={[
          { label: t('role_waiter'), value: waiters.length, icon: Users },
          { label: t('role_kitchen'), value: kitchenStaff.length, icon: ChefHat },
          { label: t('unassigned'), value: tables.filter((x) => !Object.values(assignments).some((l) => l.includes(x.id))).length, icon: LayoutGrid },
        ]}
      />

      <ManagerAccess />
      <StaffCredentials />
      <AccountProtection />

      <section>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-lg font-bold">{t('role_waiter')}</h2>
          <p className="text-sm text-muted-foreground">{t('assign_simple_hint')}</p>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {sortedTables.map((table) => (
            <label key={table.id} className="clay flex items-center justify-between gap-3 p-3">
              <span className="font-semibold">{t('menu_table')} {table.name}</span>
              <select
                aria-label={`Waiter for table ${table.name}`}
                value={assignedWaiter(table.id)}
                onChange={(event) => setTableWaiter(table.id, event.target.value)}
                className="clay-inset min-h-11 min-w-0 max-w-44 rounded-xl border-0 px-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">{t('assign_unassigned')}</option>
                {waiters.map((waiter) => <option key={waiter.id} value={waiter.id}>{waiter.name}</option>)}
              </select>
            </label>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-lg font-bold">
          {t('role_kitchen')} · {t('role_barista')}
        </h2>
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
      </section>
    </div>
  )
}
