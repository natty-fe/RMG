import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Activity, ArrowLeft, CircleCheck, Image as ImageIcon, LogOut, Megaphone, MessageSquareWarning, Plus, Store, Trash2, TriangleAlert, Users } from 'lucide-react'
import { Button, LangToggle, Logo } from '../../components/ui'
import { PinPicker, PlacesMap } from '../../components/Maps'
import { useLang } from '../../lib/i18n'
import { backendOn } from '../../lib/odoo'
import { formatDateTime } from '../../lib/dates'
import { reportStatus } from '../staff/Issues'
import * as api from '../../lib/platform'

const INPUT = 'clay-inset h-12 w-full rounded-2xl border-0 px-3 outline-none focus:ring-4 focus:ring-primary/15'
const label = 'block text-sm font-semibold'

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
  const [error, setError] = useState('')
  const submit = async (e) => {
    e.preventDefault()
    try {
      const person = await api.consoleSignIn(id, password)
      if (person) onDone(person)
      else setError(t('staff_wrong'))
    } catch (err) {
      setError(err.message)
    }
  }
  return (
    <div className="staff grid min-h-dvh place-items-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm">
        <Logo />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">{t('adm_signin')}</h1>
        <p className="mt-1 text-muted-foreground">{t('adm_signin_d')}</p>
        <label className={`${label} mt-5`}>
          {t('staff_id')}
          <input value={id} onChange={(e) => (setId(e.target.value), setError(''))} autoComplete="username" autoCapitalize="characters" className={`${INPUT} mt-1 uppercase`} />
        </label>
        {backendOn && (
          <label className={`${label} mt-3`}>
            {t('staff_password')}
            <input type="password" value={password} onChange={(e) => (setPassword(e.target.value), setError(''))} autoComplete="current-password" className={`${INPUT} mt-1`} />
          </label>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold text-primary">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="mt-4 w-full" disabled={!id.trim()}>
          {t('staff_signin')}
        </Button>
        {!backendOn && <p className="mt-4 rounded-lg border border-border p-3 text-sm text-muted-foreground">{t('adm_demo_ids')}</p>}
      </form>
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
const readFile = (file) =>
  new Promise((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(reader.result)
    reader.onerror = fail
    reader.readAsDataURL(file)
  })

function AdForm({ editing, onDone, onCancel }) {
  const { t } = useLang()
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
          <input type="date" value={ad.start} onChange={(e) => set({ start: e.target.value })} className={`${INPUT} mt-1`} />
        </label>
        <label className={label}>
          {t('adm_ad_stop')}
          <input type="date" value={ad.stop} onChange={(e) => set({ stop: e.target.value })} className={`${INPUT} mt-1`} />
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
      {ad.image && <img src={ad.image} alt="" className="h-28 rounded-xl object-cover" />}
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
            <span className="grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-muted-foreground">{ad.image ? <img src={ad.image} alt="" className="h-full w-full object-cover" /> : <ImageIcon size={20} aria-hidden="true" />}</span>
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
  const [form, setForm] = useState({ id: '', name: '', role: 'moderator', password: '' })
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
      <form
        className="clay grid gap-3 p-4 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            setData(await api.addTeam(form))
            setForm({ id: '', name: '', role: 'moderator', password: '' })
          } catch (err) {
            setError(err.message)
          }
        }}
      >
        <h2 className="font-bold sm:col-span-2">{t('adm_team_add')}</h2>
        <label className={label}>
          {t('staff_id')}
          <input required placeholder="P-1001" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} autoComplete="off" className={`${INPUT} mt-1 uppercase`} />
        </label>
        <label className={label}>
          {t('adm_person')}
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="off" className={`${INPUT} mt-1`} />
        </label>
        <label className={label}>
          {t('adm_role')}
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={`${INPUT} mt-1`}>
            <option value="moderator">{t('adm_role_moderator')}</option>
            <option value="admin">{t('adm_role_admin')}</option>
          </select>
        </label>
        {backendOn && (
          <label className={label}>
            {t('staff_password')}
            <input required type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" className={`${INPUT} mt-1`} />
          </label>
        )}
        <Button type="submit" className="sm:col-span-2">
          {t('adm_team_add')}
        </Button>
      </form>
    </>
  )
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
  const navigate = useNavigate()
  const [person, setPerson] = useState(api.consoleSession)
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
      <header className="sticky top-0 z-40 border-b border-border bg-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-3">
          <Logo compact />
          <span className="rounded-lg bg-muted px-2.5 py-1 text-xs font-bold">{t(`adm_role_${person.role}`)}</span>
          <span className="ml-auto" />
          <LangToggle />
          <button
            onClick={() => {
              api.consoleSignOut()
              setPerson(null)
            }}
            aria-label={t('staff_signout')}
            title={t('staff_signout')}
            className="grid h-11 w-11 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted"
          >
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>
        <nav aria-label={t('adm_t_nav')} className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 pb-2">
          {tabs.map(([key, text, Icon]) => (
            <button key={key} onClick={() => setTab(key)} aria-current={tab === key ? 'page' : undefined} className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-semibold ${tab === key ? 'bg-foreground text-white' : 'text-muted-foreground hover:bg-muted'}`}>
              <Icon size={16} aria-hidden="true" /> {text}
            </button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-5">
        {tab === 'reports' && <Reports />}
        {tab === 'restaurants' && <Restaurants isAdmin={isAdmin} />}
        {tab === 'ads' && <Ads />}
        {tab === 'team' && <Team me={person} />}
        {tab === 'health' && <Health />}
        <Button variant="ghost" className="mt-6" onClick={() => navigate('/')}>
          <ArrowLeft size={16} aria-hidden="true" /> {t('adm_customer_page')}
        </Button>
      </main>
    </div>
  )
}
