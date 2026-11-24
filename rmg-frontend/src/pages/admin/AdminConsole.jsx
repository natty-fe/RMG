import { useCallback, useEffect, useState } from 'react'
import { Activity, CircleCheck, CircleUserRound, Image as ImageIcon, LogOut, Megaphone, MessageSquareWarning, Plus, Store, Trash2, TriangleAlert, Users, X } from 'lucide-react'
import { Button, LangToggle, Logo } from '../../components/ui'
import { PinPicker, PlacesMap } from '../../components/Maps'
import CalendarDatePicker from '../../components/CalendarDatePicker'
import { useLang } from '../../lib/i18n'
import { backendOn, usesSupabase } from '../../lib/odoo'
import { formatDateTime } from '../../lib/dates'
import { reportStatus } from '../../lib/report-status'
import * as api from '../../lib/platform'

const INPUT = 'clay-inset h-12 w-full rounded-2xl border-0 px-3 outline-none focus:ring-4 focus:ring-primary/15'
const label = 'block text-sm font-semibold'

function AdminFooter() {
  return <footer className="mt-auto border-t border-border px-4 py-4 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} RMG. All rights reserved.</footer>
}

// Loads something now, and again every so often so the screen stays live
function useLive(load, ms = 15000) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const refresh = useCallback(() => load().then((d) => (setData(d), setError('')), (e) => setError(e.message)), [load])
  useEffect(() => {
    refresh()
    if (!ms) return
    const id = setInterval(refresh, ms)
    return () => clearInterval(id)
  }, [refresh, ms])
  return { data, setData, error, setError, refresh }
}

const Oops = ({ text }) =>
  text ? (
    <p role="alert" className="mb-3 rounded-xl bg-danger-soft p-3 text-sm font-semibold text-primary">
      {text}
    </p>
  ) : null

function SignIn({ onDone }) {
  const { t } = useLang()
  const [id, setId] = useState('')
  const [password, setPassword] = useState('')
  const [challenge, setChallenge] = useState(null)
  const [code, setCode] = useState('')
  const [securityAnswer, setSecurityAnswer] = useState('')
  const [securityQuestion, setSecurityQuestion] = useState('first_pet')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      if (!challenge) {
        const result = await api.beginConsoleSignIn(id, password)
        if (result.person) onDone(result.person)
        else if (result.challengeId) setChallenge(result)
        else setError(t('staff_wrong'))
      } else {
        const person = await api.completeConsoleSignIn({
          challenge_id: challenge.challengeId,
          staff_id: id,
          password,
          code,
          security_answer: securityAnswer,
          ...(challenge.needsSetup && { security_question: securityQuestion }),
        })
        onDone(person)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="staff flex min-h-dvh flex-col">
      <header className="glass sticky top-0 z-40 rounded-none border-x-0 border-t-0"><div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6"><Logo to="/" /><LangToggle /></div></header>
      <main className="grid flex-1 place-items-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm">
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">{t('adm_signin')}</h1>
        <p className="mt-1 text-muted-foreground">{t('adm_signin_d')}</p>
        <label className={`${label} mt-5`}>
          {t('staff_id')}
          <input required pattern="[A-Za-z]{1,3}-[0-9]{3,6}" title="Use a staff ID such as P-1001." value={id} onChange={(e) => (setId(e.target.value), setError(''))} autoComplete="username" autoCapitalize="characters" className={`${INPUT} mt-1 uppercase`} />
        </label>
        {backendOn && (
          <label className={`${label} mt-3`}>
            {t('staff_password')}
            <input required type="password" value={password} onChange={(e) => (setPassword(e.target.value), setError(''))} autoComplete="current-password" className={`${INPUT} mt-1`} />
          </label>
        )}
        {challenge && <>
          <p className="mt-4 rounded-xl bg-muted p-3 text-sm">Enter the six-digit code sent to <strong>{challenge.emailHint}</strong>.</p>
          <label className={`${label} mt-3`}>Email code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className={`${INPUT} mt-1`} /></label>
          <label className={`${label} mt-3`}>{challenge.needsSetup ? 'Choose a security question' : 'Security question'}
            {challenge.needsSetup ? <select value={securityQuestion} onChange={(e) => setSecurityQuestion(e.target.value)} className={`${INPUT} mt-1`}>{Object.entries(api.PLATFORM_SECURITY_QUESTIONS).map(([key, question]) => <option key={key} value={key}>{question}</option>)}</select> : <p className="mt-1 rounded-xl bg-muted p-3 text-sm">{challenge.question}</p>}
          </label>
          <label className={`${label} mt-3`}>Your answer<input required autoComplete="off" value={securityAnswer} onChange={(e) => setSecurityAnswer(e.target.value)} className={`${INPUT} mt-1`} /></label>
        </>}
        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold text-primary">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="mt-4 w-full" disabled={!id.trim() || busy || (backendOn && !password) || (challenge && (code.length !== 6 || !securityAnswer.trim()))}>
          {busy ? 'Please wait…' : challenge ? 'Verify and sign in' : t('staff_signin')}
        </Button>
        {challenge && <button type="button" className="mt-3 w-full text-sm underline" onClick={() => { setChallenge(null); setCode(''); setSecurityAnswer(''); setError('') }}>Start over</button>}
        {!backendOn && <p className="mt-4 rounded-lg border border-border p-3 text-sm text-muted-foreground">{t('adm_demo_ids')}</p>}
      </form>
      </main>
      <AdminFooter />
    </div>
  )
}

function Reply({ report, onDone }) {
  const { t } = useLang()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const send = async (status) => {
    try {
      await api.replyReport(report.id, text.trim(), status)
      setText('')
      onDone()
    } catch (e) {
      setError(e.message)
    }
  }
  return (
    <div className="mt-3 space-y-2">
      <input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder={t('adm_reply')} aria-label={t('adm_reply')} className={INPUT} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => send('in_progress')}>
          {t('adm_working')}
        </Button>
        <Button size="sm" onClick={() => send('resolved')}>
          {t('adm_resolve')}
        </Button>
      </div>
      <Oops text={error} />
    </div>
  )
}

function Reports() {
  const { t, lang } = useLang()
  const { data, error, refresh } = useLive(api.consoleReports)
  const [show, setShow] = useState('open')
  const list = (data ?? []).filter((r) => (show === 'open' ? r.status !== 'resolved' : r.status === 'resolved'))
  return (
    <>
      <Oops text={error} />
      <div role="group" className="mb-3 flex gap-2">
        {[['open', t('adm_open')], ['resolved', t('adm_resolved')]].map(([key, text]) => (
          <Button key={key} size="sm" variant={show === key ? 'primary' : 'secondary'} aria-pressed={show === key} onClick={() => setShow(key)}>
            {text}
          </Button>
        ))}
      </div>
      {data && list.length === 0 && <p className="py-10 text-center text-muted-foreground">{t('rep_none')}</p>}
      <ul className="space-y-3">
        {list.map((r) => (
          <li key={r.id} className="clay p-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <b>{r.branch}</b>
              <span className="text-muted-foreground">
                {t(r.kind === 'complaint' ? 'adm_complaint' : 'adm_issue')} · {t(`rep_from_${r.source}`)}
                {r.forwardedBy && ` · ${t('adm_sent_by')} ${r.forwardedBy}`}
              </span>
              <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-bold ${reportStatus[r.status]}`}>{t(`rep_status_${r.status}`)}</span>
            </div>
            <p className="mt-2">{r.text}</p>
            {r.note && <p className="mt-1 text-sm text-muted-foreground">{r.note}</p>}
            <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(r.forwardedAt ?? r.at, lang)}</p>
            {r.reply && (
              <p className="mt-2 rounded-xl bg-info-soft p-3 text-sm text-info">
                <b>{r.repliedBy}:</b> {r.reply}
              </p>
            )}
            {r.status !== 'resolved' && <Reply report={r} onDone={refresh} />}
          </li>
        ))}
      </ul>
    </>
  )
}

const newRestaurant = { name: '', key: '', tables: 10, address: '', area: { en: '' }, cuisine: { en: '' }, lat: null, lng: null, ownerId: '', ownerName: '', ownerPassword: '' }

function AddRestaurant({ onDone, onCancel }) {
  const { t } = useLang()
  const [form, setForm] = useState(newRestaurant)
  const [error, setError] = useState('')
  const set = (change) => setForm((f) => ({ ...f, ...change }))
  const name = (value) => set({ name: value, key: value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) })
  const submit = async (e) => {
    e.preventDefault()
    try {
      onDone(await api.addRestaurant(form))
    } catch (err) {
      setError(err.message)
    }
  }
  return (
    <form onSubmit={submit} className="clay mb-4 space-y-3 p-4">
      <h2 className="font-bold">{t('adm_add_restaurant')}</h2>
      <label className={label}>
        {t('adm_r_name')}
        <input required value={form.name} onChange={(e) => name(e.target.value)} className={`${INPUT} mt-1`} />
      </label>
      <label className={label}>
        {t('adm_r_key')}
        <input required value={form.key} onChange={(e) => set({ key: e.target.value })} className={`${INPUT} mt-1`} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          {t('set_area')}
          <input value={form.area.en} onChange={(e) => set({ area: { en: e.target.value } })} className={`${INPUT} mt-1`} />
        </label>
        <label className={label}>
          {t('set_cuisine')}
          <input value={form.cuisine.en} onChange={(e) => set({ cuisine: { en: e.target.value } })} className={`${INPUT} mt-1`} />
        </label>
      </div>
      <label className={label}>
        {t('set_address')}
        <input value={form.address} onChange={(e) => set({ address: e.target.value })} className={`${INPUT} mt-1`} />
      </label>
      <div>
        <p className={label}>{t('adm_r_pin')}</p>
        <PinPicker value={form} onChange={set} className="mt-1 h-64" />
      </div>
      {backendOn && (
        <>
          <label className={label}>
            {t('adm_r_tables')}
            <input type="number" min={1} max={200} value={form.tables} onChange={(e) => set({ tables: e.target.value })} className={`${INPUT} mt-1`} />
          </label>
          <h3 className="pt-1 font-bold">{t('adm_r_owner')}</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={label}>
              {t('staff_id')}
              <input required placeholder="O-1001" value={form.ownerId} onChange={(e) => set({ ownerId: e.target.value })} autoComplete="off" className={`${INPUT} mt-1 uppercase`} />
            </label>
            <label className={label}>
              {t('adm_person')}
              <input required value={form.ownerName} onChange={(e) => set({ ownerName: e.target.value })} autoComplete="off" className={`${INPUT} mt-1`} />
            </label>
            <label className={label}>
              {t('staff_password')}
              <input required type="password" value={form.ownerPassword} onChange={(e) => set({ ownerPassword: e.target.value })} autoComplete="new-password" className={`${INPUT} mt-1`} />
            </label>
          </div>
        </>
      )}
      <Oops text={error} />
      <div className="flex gap-2">
        <Button variant="secondary" type="button" onClick={onCancel}>
          {t('qr_cancel')}
        </Button>
        <Button type="submit">{t('adm_add_restaurant')}</Button>
      </div>
    </form>
  )
}

function Restaurants({ isAdmin }) {
  const { t, pick } = useLang()
  const { data, setData, error, setError } = useLive(api.consoleRestaurants, 30000)
  const [adding, setAdding] = useState(false)
  const toggle = async (r) => {
    try {
      setData(await api.setListed(r.id, !r.listed))
    } catch (e) {
      setError(e.message)
    }
  }
  const places = (data ?? []).map((r) => ({ id: r.id, label: pick(r.name), lat: r.lat, lng: r.lng }))
  return (
    <>
      <Oops text={error} />
      {isAdmin && !adding && (
        <Button className="mb-3" onClick={() => setAdding(true)}>
          <Plus size={17} aria-hidden="true" /> {t('adm_add_restaurant')}
        </Button>
      )}
      {adding && <AddRestaurant onDone={(list) => (setData(list), setAdding(false))} onCancel={() => setAdding(false)} />}
      {data && <PlacesMap places={places} className="mb-4 h-64" />}
      <ul className="space-y-2">
        {data?.map((r) => (
          <li key={r.id} className="clay flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-bold">{pick(r.name)}</p>
              <p className="text-sm text-muted-foreground">{r.address || pick(r.area) || r.id}</p>
              {!r.lat && <p className="text-sm font-semibold text-warning">{t('adm_no_pin')}</p>}
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${r.listed ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground'}`}>{t(r.listed ? 'adm_listed' : 'adm_hidden')}</span>
            <Button size="sm" variant="secondary" onClick={() => toggle(r)}>
              {t(r.listed ? 'adm_hide' : 'adm_show')}
            </Button>
          </li>
        ))}
      </ul>
    </>
  )
}

const blankAd = { title: { en: '', am: '' }, body: { en: '', am: '' }, link: '', live: true, start: '', stop: '', image: null }
const readFile = (file) => import('../../lib/image').then(({ toWebp }) => toWebp(file, 1600, 0.78))

function AdForm({ editing, onDone, onCancel }) {
  const { t, lang } = useLang()
  const [ad, setAd] = useState({ ...blankAd, ...editing, start: editing?.start ?? '', stop: editing?.stop ?? '' })
  const [error, setError] = useState('')
  const set = (change) => setAd((a) => ({ ...a, ...change }))
  const words = (key, lang, value) => set({ [key]: { ...ad[key], [lang]: value } })
  return (
    <form
      className="clay mb-4 space-y-3 p-4"
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          onDone(await api.saveAd(ad))
        } catch (err) {
          setError(err.message)
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          {t('adm_ad_title')}
          <input required value={ad.title.en} onChange={(e) => words('title', 'en', e.target.value)} className={`${INPUT} mt-1`} />
        </label>
        <label className={label}>
          {t('adm_ad_title_am')}
          <input value={ad.title.am ?? ''} onChange={(e) => words('title', 'am', e.target.value)} className={`${INPUT} mt-1`} />
        </label>
        <label className={label}>
          {t('adm_ad_body')}
          <input value={ad.body?.en ?? ''} onChange={(e) => words('body', 'en', e.target.value)} className={`${INPUT} mt-1`} />
        </label>
        <label className={label}>
          {t('adm_ad_body_am')}
          <input value={ad.body?.am ?? ''} onChange={(e) => words('body', 'am', e.target.value)} className={`${INPUT} mt-1`} />
        </label>
      </div>
      <label className={label}>
        {t('adm_ad_link')}
        <input value={ad.link} onChange={(e) => set({ link: e.target.value })} placeholder="/restaurants/…" className={`${INPUT} mt-1`} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          {t('adm_ad_start')}
          <CalendarDatePicker value={ad.start} onChange={(start) => set({ start })} lang={lang} className={`${INPUT} mt-1`} />
        </label>
        <label className={label}>
          {t('adm_ad_stop')}
          <CalendarDatePicker value={ad.stop} onChange={(stop) => set({ stop })} lang={lang} className={`${INPUT} mt-1`} />
        </label>
      </div>
      <label className={label}>
        {t('adm_ad_image')}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            if (file.size > 2 * 1024 * 1024) return setError(t('adm_ad_big'))
            setError('')
            set({ image: await readFile(file) })
          }}
          className="mt-1 block w-full text-sm"
        />
      </label>
      {ad.image && <img loading="lazy" decoding="async" src={ad.image} alt="" className="h-28 rounded-xl object-cover" />}
      <label className="flex min-h-11 items-center gap-2 font-semibold">
        <input type="checkbox" checked={ad.live} onChange={(e) => set({ live: e.target.checked })} className="h-4 w-4 accent-[var(--color-primary)]" /> {t('adm_ad_live')}
      </label>
      <Oops text={error} />
      <div className="flex gap-2">
        <Button variant="secondary" type="button" onClick={onCancel}>
          {t('qr_cancel')}
        </Button>
        <Button type="submit">{t('adm_ad_save')}</Button>
      </div>
    </form>
  )
}

function Ads() {
  const { t, pick } = useLang()
  const { data, setData, error, setError } = useLive(api.consoleAds, 0)
  const [editing, setEditing] = useState(null) // an advert, or {} for a new one
  return (
    <>
      <Oops text={error} />
      {!editing && (
        <Button className="mb-3" onClick={() => setEditing({})}>
          <Plus size={17} aria-hidden="true" /> {t('adm_ad_new')}
        </Button>
      )}
      {editing && <AdForm editing={editing} onDone={(list) => (setData(list), setEditing(null))} onCancel={() => setEditing(null)} />}
      {data?.length === 0 && !editing && <p className="py-10 text-center text-muted-foreground">{t('adm_ad_none')}</p>}
      <ul className="space-y-2">
        {data?.map((ad) => (
          <li key={ad.id} className="clay flex items-center gap-3 p-3">
            <span className="grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-muted-foreground">{ad.image ? <img loading="lazy" decoding="async" src={ad.image} alt="" className="h-full w-full object-cover" /> : <ImageIcon size={20} aria-hidden="true" />}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{pick(ad.title)}</p>
              <p className="text-sm text-muted-foreground">{t(ad.live ? 'adm_ad_on' : 'adm_ad_off')}{ad.stop && ` · ${t('adm_ad_until')} ${ad.stop}`}</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setEditing(ad)}>
              {t('menu_edit')}
            </Button>
            <button
              onClick={() => api.deleteAd(ad.id).then(setData, (e) => setError(e.message))}
              aria-label={`${t('remove')} ${pick(ad.title)}`}
              className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl text-muted-foreground hover:bg-muted"
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function Team({ me }) {
  const { t } = useLang()
  const { data, setData, error, setError } = useLive(api.consoleTeam, 0)
  return (
    <>
      <Oops text={error} />
      <ul className="mb-4 space-y-2">
        {data?.map((p) => (
          <li key={p.id} className="clay flex items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-bold">{p.name}</p>
              <p className="font-mono text-xs text-muted-foreground">{p.id}</p>
            </div>
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold">{t(`adm_role_${p.role}`)}</span>
            {p.id !== me.id && (
              <button onClick={() => api.removeTeam(p.id).then(setData, (e) => setError(e.message))} aria-label={`${t('remove')} ${p.name}`} className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl text-muted-foreground hover:bg-muted">
                <Trash2 size={16} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {backendOn && <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">Create administrator and moderator accounts from the project terminal with <code>npm.cmd run make -- admin</code> or <code>npm.cmd run make -- moderator</code>.</p>}
    </>
  )
}

function AdminPasswordChange() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (event) => {
    event.preventDefault()
    setError(''); setMessage('')
    if (next.length < 12 || next.length > 72) return setError('Use a new password between 12 and 72 characters.')
    if (next !== confirm) return setError('The new passwords do not match.')
    setBusy(true)
    try {
      await api.platformAuthAction({ action: 'change_password', current_password: current, new_password: next })
      setCurrent(''); setNext(''); setConfirm(''); setMessage('Password updated.')
    } catch (reason) { setError(reason.message) } finally { setBusy(false) }
  }
  if (!usesSupabase) return null
  return <form onSubmit={submit} className="mt-5 space-y-3 border-t border-border pt-4">
    <h3 className="font-bold">Change password</h3>
    <label className={label}>Current password<input required type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={`${INPUT} mt-1`} /></label>
    <label className={label}>New password<input required type="password" autoComplete="new-password" minLength={12} maxLength={72} value={next} onChange={(e) => setNext(e.target.value)} className={`${INPUT} mt-1`} /></label>
    <label className={label}>Confirm new password<input required type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={`${INPUT} mt-1`} /></label>
    {error && <Oops text={error} />}{message && <p role="status" className="text-sm font-semibold text-success">{message}</p>}
    <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Update password'}</Button>
  </form>
}

const levels = { ok: ['text-success', 'bg-success-soft'], warn: ['text-warning', 'bg-warning-soft'], bad: ['text-primary', 'bg-danger-soft'] }

function duration(seconds) {
  const hours = Math.floor(seconds / 3600)
  return hours >= 24 ? `${Math.floor(hours / 24)} d ${hours % 24} h` : `${hours} h ${Math.floor((seconds % 3600) / 60)} m`
}

function Health() {
  const { t, lang } = useLang()
  const { data, error } = useLive(backendOn ? api.serverHealth : async () => null, 10000)
  if (!backendOn) return <p className="py-10 text-center text-muted-foreground">{t('adm_health_demo')}</p>
  if (!data) return <Oops text={error} />
  const rows = [
    [t('adm_h_uptime'), duration(data.server.uptimeSeconds)],
    [t('adm_h_version'), data.server.odoo],
    [t('adm_h_workers'), data.server.workers],
    [t('adm_h_cpus'), data.server.cpus],
    [t('adm_h_load'), data.server.load ?? '—'],
    [t('adm_h_db'), `${data.server.databaseMb} MB`],
    [t('adm_h_disk'), `${data.server.diskFreeGb} GB`],
    [t('adm_h_memory'), `${data.server.memoryFreeGb} GB`],
  ]
  const activity = [
    [t('adm_a_restaurants'), data.activity.restaurants],
    [t('adm_a_orders'), data.activity.ordersToday],
    [t('adm_a_paid'), data.activity.paidToday],
    [t('adm_a_open'), data.activity.openBills],
  ]
  return (
    <>
      <Oops text={error} />
      <p className="mb-3 text-sm text-muted-foreground">
        {t('adm_h_updated')} {formatDateTime(data.at, lang)}
      </p>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {data.checks.map((c) => {
          const [text, soft] = levels[c.status]
          const Icon = c.status === 'ok' ? CircleCheck : TriangleAlert
          return (
            <div key={c.id} className="clay p-4">
              <dt className="flex items-center gap-2 text-sm font-semibold">
                <span className={`grid h-7 w-7 place-items-center rounded-full ${soft} ${text}`}>
                  <Icon size={15} aria-hidden="true" />
                </span>
                {t(`adm_c_${c.id}`)}
              </dt>
              <dd className="tabular mt-2 text-2xl font-semibold">{c.value}</dd>
              <dd className={`text-xs font-bold ${text}`}>{t(`adm_l_${c.status}`)}</dd>
            </div>
          )
        })}
      </dl>
      <h2 className="mt-6 font-bold">{t('adm_h_activity')}</h2>
      <dl className="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {activity.map(([name, value]) => (
          <div key={name} className="clay p-4">
            <dt className="text-sm text-muted-foreground">{name}</dt>
            <dd className="tabular mt-1 text-2xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <h2 className="mt-6 font-bold">{t('adm_h_server')}</h2>
      <dl className="clay mt-2 divide-y divide-border p-4 text-sm">
        {rows.map(([name, value]) => (
          <div key={name} className="flex justify-between py-2">
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="tabular font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

export default function AdminConsole() {
  const { t } = useLang()
  const [person, setPerson] = useState(api.consoleSession)
  const [accountOpen, setAccountOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [confirmingSignOut, setConfirmingSignOut] = useState(false)
  const isAdmin = person?.role === 'admin'
  const tabs = [
    ['reports', t('adm_t_reports'), MessageSquareWarning],
    ['restaurants', t('adm_t_restaurants'), Store],
    ...(isAdmin
      ? [
          ['ads', t('adm_t_ads'), Megaphone],
          ['team', t('adm_t_team'), Users],
          ['health', t('adm_t_health'), Activity],
        ]
      : []),
  ]
  const [tab, setTab] = useState('reports')
  if (!person) return <SignIn onDone={setPerson} />

  return (
    <div className="staff min-h-dvh">
      <header className="glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-3">
          <Logo to="/" compact />
          <span className="rounded-lg bg-muted px-2.5 py-1 text-xs font-bold">{t(`adm_role_${person.role}`)}</span>
          <span className="ml-auto" />
          <LangToggle />
          <div className="relative">
            <button onClick={() => (setAccountOpen(!accountOpen), setConfirmingSignOut(false))} aria-label={t('profile')} aria-expanded={accountOpen} className="flex h-11 cursor-pointer items-center gap-2 rounded-lg px-2 text-muted-foreground hover:bg-muted hover:text-foreground">
              <CircleUserRound size={19} aria-hidden="true" /><span className="hidden text-sm font-semibold sm:inline">{person.name}</span>
            </button>
            {accountOpen && (
              <div className="absolute right-0 top-12 z-50 w-64 rounded-xl border border-border bg-white p-3 shadow-lg">
                {confirmingSignOut ? (
                  <div role="alert">
                    <p className="px-1 text-sm font-semibold">{t('signout_question')}</p>
                    <div className="mt-3 flex gap-2">
                      <button onClick={() => setConfirmingSignOut(false)} className="min-h-10 flex-1 cursor-pointer rounded-lg border border-border font-semibold hover:bg-muted">{t('action_cancel')}</button>
                      <button onClick={() => { api.consoleSignOut(); setPerson(null) }} className="min-h-10 flex-1 cursor-pointer rounded-lg bg-red-700 px-2 font-semibold text-white transition-colors hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2">{t('signout_action')}</button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <button onClick={() => (setAccountOpen(false), setProfileOpen(true))} className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold hover:bg-muted"><CircleUserRound size={17} />{t('profile')}</button>
                    <button onClick={() => setConfirmingSignOut(true)} className="flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 hover:text-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"><LogOut size={17} />{t('staff_signout')}</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        <nav aria-label={t('adm_t_nav')} className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 pb-2">
          {tabs.map(([key, text, Icon]) => (
            <button key={key} onClick={() => setTab(key)} aria-current={tab === key ? 'page' : undefined} className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-semibold ${tab === key ? 'bg-foreground text-white' : 'text-muted-foreground hover:bg-muted'}`}>
              <Icon size={16} aria-hidden="true" /> {text}
            </button>
          ))}
        </nav>
      </header>
      {profileOpen && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && setProfileOpen(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="admin-profile-title" className="w-full max-w-md rounded-xl border border-border bg-white p-5 text-foreground shadow-xl">
            <div className="flex items-start justify-between gap-4"><div><h2 id="admin-profile-title" className="text-xl font-bold">{t('profile')}</h2><p className="mt-1 text-sm text-muted-foreground">{person.name} · {person.id}</p></div><button onClick={() => setProfileOpen(false)} aria-label={t('fp_close')} className="grid h-10 w-10 cursor-pointer place-items-center rounded-lg hover:bg-muted"><X size={18} /></button></div>
            <div className="mt-5 flex justify-between rounded-lg border border-border px-3 py-3 text-sm"><span className="text-muted-foreground">{t('profile_role')}</span><span className="font-semibold">{t(`adm_role_${person.role}`)}</span></div>
            <AdminPasswordChange />
          </section>
        </div>
      )}
      <main className="mx-auto max-w-5xl px-4 py-5">
        {tab === 'reports' && <Reports />}
        {tab === 'restaurants' && <Restaurants isAdmin={isAdmin} />}
        {tab === 'ads' && <Ads />}
        {tab === 'team' && <Team me={person} />}
        {tab === 'health' && <Health />}
      </main>
      <AdminFooter />
    </div>
  )
}
