import { useEffect, useState } from 'react'
import { ImagePlus, MapPin, Plus, Save, Trash2 } from 'lucide-react'
import { Button } from '../../components/ui'
import { PinPicker } from '../../components/Maps'
import { useLang } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { myPlace, saveMyPlace } from '../../lib/platform'
import { photo, photoOf } from '../../lib/data'
import { shrinkImage } from '../../lib/images'

const INPUT = 'clay-inset h-11 min-w-0 flex-1 rounded-xl border-0 px-3 text-sm outline-none focus:ring-4 focus:ring-primary/15'
const newId = (name, list) => {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'item'
  return list.some((x) => x.id === base) ? `${base}-${list.length + 1}` : base
}

function Card({ title, desc, children }) {
  return (
    <section className="clay p-4 sm:p-5">
      <h2 className="font-bold">{title}</h2>
      {desc && <p className="mt-0.5 text-sm text-muted-foreground">{desc}</p>}
      <div className="mt-3 space-y-2">{children}</div>
    </section>
  )
}

function RowEnd({ onRemove, label }) {
  return (
    <button type="button" onClick={onRemove} aria-label={label} className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl text-muted-foreground hover:bg-muted">
      <Trash2 size={16} aria-hidden="true" />
    </button>
  )
}

// A list a manager edits. It saves when a row is left, so typing doesn't send half a word.
function useList(key) {
  const { settings, updateSetting } = useStore()
  const [rows, setRows] = useState(settings[key])
  useEffect(() => setRows(settings[key]), [settings, key])
  const edit = (i, change) => setRows((r) => r.map((x, n) => (n === i ? { ...x, ...change } : x)))
  const replace = (next) => setRows(next)
  const save = (next = rows) => {
    setRows(next)
    if (next.length && JSON.stringify(next) !== JSON.stringify(settings[key])) updateSetting(key, next)
  }
  return { rows, edit, replace, save }
}

function Categories() {
  const { t } = useLang()
  const { rows, edit, save } = useList('categories')
  return (
    <Card title={t('set_categories')} desc={t('set_categories_d')}>
      {rows.map((c, i) => (
        <div key={c.id} className="flex flex-wrap items-center gap-2" onBlur={() => save()}>
          <input aria-label={t('menu_name_en')} value={c.name.en} onChange={(e) => edit(i, { name: { ...c.name, en: e.target.value } })} className={INPUT} />
          <input aria-label={t('menu_name_am')} value={c.name.am ?? ''} onChange={(e) => edit(i, { name: { ...c.name, am: e.target.value } })} className={INPUT} />
          <label className="flex min-h-11 items-center gap-1.5 text-sm">
            <input type="checkbox" checked={Boolean(c.drink)} onChange={(e) => save(rows.map((x, n) => (n === i ? { ...x, drink: e.target.checked } : x)))} className="h-4 w-4 accent-[var(--color-primary)]" /> {t('set_is_drink')}
          </label>
          {rows.length > 1 && <RowEnd label={t('remove')} onRemove={() => save(rows.filter((_, n) => n !== i))} />}
        </div>
      ))}
      <AddRow placeholder={t('set_add_category')} onAdd={(name) => save([...rows, { id: newId(name, rows), name: { en: name, am: name }, drink: false }])} />
    </Card>
  )
}

function Stations() {
  const { t, pick } = useLang()
  const { settings } = useStore()
  const { rows, edit, save } = useList('stations')
  return (
    <Card title={t('set_stations')} desc={t('set_stations_d')}>
      {rows.map((s, i) => (
        <div key={s.id} className="rounded-xl bg-muted/50 p-2" onBlur={() => save()}>
          <div className="flex items-center gap-2">
            <input aria-label={t('menu_name_en')} value={s.name.en} onChange={(e) => edit(i, { name: { ...s.name, en: e.target.value } })} className={INPUT} />
            <input aria-label={t('menu_name_am')} value={s.name.am ?? ''} onChange={(e) => edit(i, { name: { ...s.name, am: e.target.value } })} className={INPUT} />
            {rows.length > 1 && <RowEnd label={t('remove')} onRemove={() => save(rows.filter((_, n) => n !== i))} />}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3">
            {settings.categories.map((c) => (
              <label key={c.id} className="flex min-h-9 items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={s.categories.includes(c.id)}
                  onChange={(e) => save(rows.map((x, n) => (n === i ? { ...x, categories: e.target.checked ? [...x.categories, c.id] : x.categories.filter((k) => k !== c.id) } : x)))}
                  className="h-4 w-4 accent-[var(--color-primary)]"
                />
                {pick(c.name)}
              </label>
            ))}
          </div>
        </div>
      ))}
      <AddRow placeholder={t('set_add_station')} onAdd={(name) => save([...rows, { id: newId(name, rows), name: { en: name, am: name }, categories: [] }])} />
    </Card>
  )
}

function Providers() {
  const { t } = useLang()
  const { settings } = useStore()
  const { rows, edit, replace, save } = useList('providers')
  const [saved, setSaved] = useState(false)
  const dirty = JSON.stringify(rows) !== JSON.stringify(settings.providers ?? [])
  return (
    <Card title={t('set_providers')} desc={t('set_providers_d')}>
      {rows.map((p, i) => (
        <div key={p.id} className="rounded-xl bg-muted/50 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label={t('set_provider_name')} value={p.name} onChange={(e) => { edit(i, { name: e.target.value }); setSaved(false) }} className={INPUT} />
            {rows.length > 1 && <RowEnd label={t('remove')} onRemove={() => { replace(rows.filter((_, n) => n !== i)); setSaved(false) }} />}
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="text-xs font-semibold text-muted-foreground">{t('set_provider_account')}
              <input value={p.account ?? ''} onChange={(e) => { edit(i, { account: e.target.value }); setSaved(false) }} placeholder={t('set_provider_account')} className={`${INPUT} mt-1 w-full`} />
            </label>
            <label className="text-xs font-semibold text-muted-foreground">{t('set_provider_holder')} <span className="font-normal">({t('schedule_optional')})</span>
              <input value={p.accountHolder ?? ''} onChange={(e) => { edit(i, { accountHolder: e.target.value }); setSaved(false) }} placeholder={t('set_provider_holder')} className={`${INPUT} mt-1 w-full`} />
            </label>
            <label className="text-xs font-semibold text-muted-foreground sm:col-span-2">{t('set_provider_instruction')} <span className="font-normal">({t('schedule_optional')})</span>
              <textarea value={p.paymentInstruction ?? ''} onChange={(e) => { edit(i, { paymentInstruction: e.target.value }); setSaved(false) }} maxLength={300} rows={2} placeholder={t('set_provider_instruction')} className="clay-inset mt-1 w-full resize-y rounded-xl border-0 px-3 py-2 text-sm font-normal text-foreground outline-none focus:ring-4 focus:ring-primary/15" />
            </label>
          </div>
        </div>
      ))}
      <AddRow placeholder={t('set_add_provider')} onAdd={(name) => { replace([...rows, { id: newId(name, rows), name, account: '', accountHolder: '', paymentInstruction: '' }]); setSaved(false) }} />
      <div className="flex items-center gap-3 pt-1">
        <Button type="button" size="sm" onClick={() => { save(rows); setSaved(true) }} disabled={!dirty}>
          <Save size={15} aria-hidden="true" />{t('set_provider_save')}
        </Button>
        {saved && !dirty && <span role="status" className="text-sm font-semibold text-success">{t('set_place_saved')}</span>}
      </div>
    </Card>
  )
}

function AddRow({ placeholder, onAdd }) {
  const { t } = useLang()
  const [name, setName] = useState('')
  return (
    <form
      className="flex gap-2 pt-1"
      onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return
        onAdd(name.trim())
        setName('')
      }}
    >
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} aria-label={placeholder} className={INPUT} />
      <Button size="sm" variant="secondary" type="submit" disabled={!name.trim()}>
        <Plus size={15} aria-hidden="true" /> {t('add')}
      </Button>
    </form>
  )
}

function Limits() {
  const { t } = useLang()
  const { settings, updateSetting } = useStore()
  const fields = [
    ['lateMinutes', t('set_late'), 240],
    ['undoMinutes', t('set_undo'), 120],
    ['maxWaiting', t('set_max_waiting'), 50],
    ['maxQty', t('set_max_qty'), 500],
  ]
  return (
    <Card title={t('set_limits')}>
      {fields.map(([key, label, max]) => (
        <label key={key} className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold">{label}</span>
          <input type="number" inputMode="numeric" min={1} max={max} value={settings[key]} onChange={(e) => updateSetting(key, Math.max(1, Math.min(max, Number(e.target.value) || 1)))} className="tabular clay-inset h-11 w-20 rounded-xl border-0 px-2 text-center font-semibold outline-none focus:ring-4 focus:ring-primary/15" />
        </label>
      ))}
    </Card>
  )
}

function PhotoPicker({ label, desc, value, fallback, maxSide, square, onChange, onError }) {
  const { t } = useLang()
  const pick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      onChange(await shrinkImage(file, maxSide))
    } catch {
      onError()
    }
  }
  const shown = value || fallback
  return (
    <div className="flex items-center gap-3">
      <div className={`grid shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-sm font-bold text-muted-foreground ${square ? 'h-16 w-16' : 'h-16 w-28'}`}>
        {shown ? <img src={shown} alt="" className="h-full w-full object-cover" /> : fallback === null && <ImagePlus size={20} aria-hidden="true" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{label}</p>
        <p className="text-xs text-muted-foreground">{desc}</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-semibold hover:bg-muted focus-within:ring-4 focus-within:ring-primary/15">
            <ImagePlus size={15} aria-hidden="true" /> {value ? t('set_brand_change') : t('set_brand_upload')}
            <input type="file" accept="image/*" onChange={pick} className="sr-only" />
          </label>
          {value && (
            <button type="button" onClick={() => onChange(null)} className="min-h-9 cursor-pointer rounded-lg px-3 text-sm text-muted-foreground hover:bg-muted">
              {t('set_brand_reset')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// The restaurant's name, cover photo and logo, as guests see them
function Brand() {
  const { t } = useLang()
  const [place, setPlace] = useState(null)
  const [state, setState] = useState(null)
  useEffect(() => {
    myPlace().then(setPlace, (e) => setState(e.message))
  }, [])
  if (!place) return null
  const set = (change) => {
    setPlace({ ...place, ...change })
    setState(null)
  }
  const save = async () => {
    if (!place.name?.en?.trim()) return setState(t('set_brand_need_name'))
    try {
      const name = { en: place.name.en.trim(), am: place.name.am?.trim() || place.name.en.trim() }
      await saveMyPlace({ name, cover: place.cover ?? null, logo: place.logo ?? null })
      setState('saved')
      window.dispatchEvent(new Event('gebeta-session'))
    } catch (e) {
      setState(e.message)
    }
  }
  return (
    <Card title={t('set_brand')} desc={t('set_brand_d')}>
      <div className="flex flex-wrap gap-2">
        <input value={place.name?.en ?? ''} onChange={(e) => set({ name: { ...place.name, en: e.target.value } })} placeholder={t('set_brand_name_en')} aria-label={t('set_brand_name_en')} className={INPUT} />
        <input value={place.name?.am ?? ''} onChange={(e) => set({ name: { ...place.name, am: e.target.value } })} placeholder={t('set_brand_name_am')} aria-label={t('set_brand_name_am')} className={INPUT} />
      </div>
      <PhotoPicker label={t('set_brand_cover')} desc={t('set_brand_cover_d')} value={place.cover} fallback={photo(photoOf(place.id), 480)} maxSide={1600} onChange={(cover) => set({ cover })} onError={() => setState(t('set_brand_bad'))} />
      <PhotoPicker label={t('set_brand_logo')} desc={t('set_brand_logo_d')} value={place.logo} fallback={null} maxSide={400} square onChange={(logo) => set({ logo })} onError={() => setState(t('set_brand_bad'))} />
      <div className="flex items-center gap-3 pt-1">
        <Button size="sm" onClick={save}>
          <Save size={15} aria-hidden="true" /> {t('set_brand_save')}
        </Button>
        {state && <p role="status" className="text-sm font-semibold">{state === 'saved' ? t('set_place_saved') : state}</p>}
      </div>
    </Card>
  )
}

// Where the restaurant is, for the map guests see
function Place() {
  const { t } = useLang()
  const [place, setPlace] = useState(null)
  const [state, setState] = useState(null)
  useEffect(() => {
    myPlace().then(setPlace, (e) => setState(e.message))
  }, [])
  if (!place) return state ? <p role="alert">{state}</p> : null
  const set = (change) => {
    setPlace({ ...place, ...change })
    setState(null)
  }
  const save = async () => {
    try {
      await saveMyPlace({ area: place.area, cuisine: place.cuisine, address: place.address, lat: place.lat, lng: place.lng })
      setState('saved')
    } catch (e) {
      setState(e.message)
    }
  }
  return (
    <Card title={t('set_place')} desc={t('set_place_d')}>
      <PinPicker value={place} onChange={set} />
      <input value={place.address ?? ''} onChange={(e) => set({ address: e.target.value })} placeholder={t('set_address')} aria-label={t('set_address')} className={`${INPUT} w-full`} />
      <div className="flex gap-2">
        <input value={place.area?.en ?? ''} onChange={(e) => set({ area: { ...place.area, en: e.target.value } })} placeholder={t('set_area')} aria-label={t('set_area')} className={INPUT} />
        <input value={place.cuisine?.en ?? ''} onChange={(e) => set({ cuisine: { ...place.cuisine, en: e.target.value } })} placeholder={t('set_cuisine')} aria-label={t('set_cuisine')} className={INPUT} />
      </div>
      <div className="flex items-center gap-3">
        <Button size="sm" onClick={save}>
          <MapPin size={15} aria-hidden="true" /> {t('set_place_save')}
        </Button>
        {state && <p role="status" className="text-sm font-semibold">{state === 'saved' ? t('set_place_saved') : state}</p>}
      </div>
    </Card>
  )
}

export function RestaurantProfile() {
  return <><Brand /><Place /></>
}

export default function BranchSetup() {
  return (
    <>
      <Categories />
      <Stations />
      <Providers />
      <Limits />
    </>
  )
}
