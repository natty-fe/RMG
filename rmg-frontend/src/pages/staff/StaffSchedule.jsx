import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarDays, Clock3, Plus, RefreshCw, X } from 'lucide-react'
import Avatar from '../../components/Avatar'
import { PageHeader } from '../../components/StaffChrome'
import { Button } from '../../components/ui'
import { useLang } from '../../lib/i18n'
import { backendOn, fetchTeam, staffSchedule } from '../../lib/odoo'
import { formatDateTime } from '../../lib/dates'

const roles = ['waiter', 'kitchen', 'barista', 'cashier']
const localInput = (date) => {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return shifted.toISOString().slice(0, 16)
}

export default function StaffSchedule() {
  const { t, lang } = useLang()
  const [people, setPeople] = useState([])
  const [schedules, setSchedules] = useState([])
  const [role, setRole] = useState('waiter')
  const [staffId, setStaffId] = useState('')
  const [replacesStaffId, setReplacesStaffId] = useState('')
  const [startsAt, setStartsAt] = useState(() => localInput(new Date(Date.now() + 60 * 60 * 1000)))
  const [endsAt, setEndsAt] = useState(() => localInput(new Date(Date.now() + 5 * 60 * 60 * 1000)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const candidates = useMemo(() => people.filter((person) => person.active !== false && person.roles?.includes(role)), [people, role])
  const load = useCallback(async () => {
    const [team, result] = await Promise.all([fetchTeam(), staffSchedule('list')])
    setPeople(team)
    setSchedules(result.schedules ?? [])
    setStaffId((current) => current && team.some((person) => String(person.id) === current && person.roles?.includes(role)) ? current : '')
  }, [role])
  useEffect(() => { load().catch((failure) => setError(failure.message || t('schedule_load_error'))) }, [load, t])
  useEffect(() => { setReplacesStaffId('') }, [role, staffId])

  const save = async (event) => {
    event.preventDefault()
    setBusy(true); setError(''); setNotice('')
    try {
      const start = new Date(startsAt), end = new Date(endsAt)
      if (!staffId || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) throw new Error(t('schedule_invalid_time'))
      await staffSchedule('create', { staffId, replacesStaffId: replacesStaffId || null,
        role, startsAt: start.toISOString(), endsAt: end.toISOString() })
      setNotice(t('schedule_saved'))
      await load()
    } catch (failure) { setError(failure.message || t('schedule_save_error')) }
    finally { setBusy(false) }
  }
  const cancel = async (id) => {
    setBusy(true); setError(''); setNotice('')
    try { await staffSchedule('cancel', { id }); setNotice(t('schedule_cancelled')); await load() }
    catch (failure) { setError(failure.message || t('schedule_save_error')) }
    finally { setBusy(false) }
  }
  const visible = schedules.filter((item) => item.state === 'scheduled')

  return <div className="space-y-5">
    <PageHeader title={t('schedule_title')} desc={t('schedule_desc')} />
    {!backendOn ? <p className="clay p-4 text-sm text-muted-foreground">{t('schedule_backend_required')}</p> : <>
      <section className="clay p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Plus size={19} />{t('schedule_add')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('schedule_hint')}</p>
        <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm font-semibold">{t('schedule_role')}
            <select value={role} onChange={(event) => setRole(event.target.value)} className="clay-inset mt-1.5 min-h-11 w-full rounded-lg border-0 px-3">
              {roles.map((item) => <option key={item} value={item}>{t(`role_${item}`)}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">{t('schedule_staff')}
            <select required value={staffId} onChange={(event) => setStaffId(event.target.value)} className="clay-inset mt-1.5 min-h-11 w-full rounded-lg border-0 px-3">
              <option value="">{t('schedule_choose_staff')}</option>
              {candidates.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">{t('schedule_replaces')} <span className="font-normal text-muted-foreground">({t('schedule_optional')})</span>
            <select value={replacesStaffId} onChange={(event) => setReplacesStaffId(event.target.value)} className="clay-inset mt-1.5 min-h-11 w-full rounded-lg border-0 px-3">
              <option value="">{t('schedule_no_replacement')}</option>
              {candidates.filter((person) => String(person.id) !== staffId).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">{t('schedule_starts')}
            <input required type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} className="clay-inset mt-1.5 min-h-11 w-full rounded-lg border-0 px-3" />
          </label>
          <label className="text-sm font-semibold">{t('schedule_ends')}
            <input required type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} className="clay-inset mt-1.5 min-h-11 w-full rounded-lg border-0 px-3" />
          </label>
          <div className="flex items-end"><Button type="submit" disabled={busy || candidates.length === 0} className="min-h-11 w-full"><CalendarDays size={16} />{busy ? t('schedule_saving') : t('schedule_create')}</Button></div>
        </form>
        {error && <p role="alert" className="mt-3 rounded-lg bg-danger-soft p-3 text-sm font-semibold text-primary">{error}</p>}
        {notice && <p role="status" className="mt-3 rounded-lg bg-success-soft p-3 text-sm font-semibold text-success">{notice}</p>}
        {candidates.length === 0 && <p className="mt-3 text-sm text-muted-foreground">{t('schedule_no_staff_role')}</p>}
      </section>
      <section className="clay p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold">{t('schedule_upcoming')}</h2><p className="text-sm text-muted-foreground">{t('schedule_upcoming_hint')}</p></div><button type="button" aria-label={t('schedule_refresh')} onClick={() => load().catch((failure) => setError(failure.message))} className="grid h-10 w-10 place-items-center rounded-lg border border-border"><RefreshCw size={16} /></button></div>
        {visible.length ? <ul className="mt-3 divide-y divide-border">{visible.map((item) => <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
          <Avatar staffId={item.staffId} name={item.staffName} size={40} />
          <div className="min-w-0 flex-1"><p className="font-semibold">{item.staffName} <span className="font-normal text-muted-foreground">· {t(`role_${item.role}`)}</span></p>
            <p className="text-sm text-muted-foreground">{formatDateTime(item.startsAt, lang)} – {formatDateTime(item.endsAt, lang)}</p>
            {item.replacesName && <p className="text-xs font-medium text-primary">{t('schedule_replaces_person', { name: item.replacesName })}</p>}
          </div>
          <button type="button" disabled={busy} onClick={() => cancel(item.id)} className="flex min-h-10 items-center gap-1 rounded-lg border border-border px-3 text-sm font-semibold text-muted-foreground disabled:opacity-50"><X size={15} />{t('schedule_cancel')}</button>
        </li>)}</ul> : <p className="mt-4 rounded-lg bg-muted p-3 text-sm text-muted-foreground">{t('schedule_empty')}</p>}
      </section>
      <p className="flex items-start gap-2 text-xs text-muted-foreground"><Clock3 size={15} className="mt-0.5 shrink-0" />{t('schedule_session_note')}</p>
    </>}
  </div>
}
