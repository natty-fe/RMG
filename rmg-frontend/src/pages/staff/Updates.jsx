import { useState } from 'react'
import { BadgePercent, CalendarClock, Eye, EyeOff, ImagePlus, Megaphone, Newspaper, Send, Sparkles, Trash2, UtensilsCrossed, X } from 'lucide-react'
import { PageHeader } from '../../components/StaffChrome'
import { useLang } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { shrinkImage } from '../../lib/images'
import { isLive } from '../../lib/posts'
import { PostCard } from '../../components/GuestUpdates'
import CalendarDatePicker from '../../components/CalendarDatePicker'
import { dateToISO } from '../../lib/dates'

const KIND_ICON = { offer: BadgePercent, dish: UtensilsCrossed, news: Newspaper }
const FIELD = 'clay-inset mt-1 h-11 w-full rounded-xl border-0 px-3 text-sm outline-none focus:ring-4 focus:ring-primary/15'
const blank = () => ({ kind: 'offer', title: '', body: '', percent: '', dishId: '', until: '', photo: null })

function Composer({ onPublish }) {
  const { t, pick, lang } = useLang()
  const { menu } = useStore()
  const [draft, setDraft] = useState(blank)
  const [problem, setProblem] = useState(null)
  const set = (change) => {
    setDraft((d) => ({ ...d, ...change }))
    setProblem(null)
  }
  const dishes = menu.filter((d) => !d.archived)
  const photoPick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      set({ photo: await shrinkImage(file, 1200) })
    } catch {
      setProblem(t('set_brand_bad'))
    }
  }
  const publish = (e) => {
    e.preventDefault()
    const title = draft.title.trim()
    if (!title) return setProblem(t('up_need_title'))
    const percent = draft.kind === 'offer' && draft.percent !== '' ? Math.round(Number(draft.percent)) : null
    if (percent !== null && !(percent >= 1 && percent <= 90)) return setProblem(t('up_bad_percent'))
    onPublish({
      id: `post-${Date.now().toString(36)}`,
      kind: draft.kind,
      title: title.slice(0, 80),
      body: draft.body.trim().slice(0, 400),
      percent,
      dishId: draft.dishId || null,
      until: draft.until || null,
      photo: draft.photo,
      hidden: false,
      at: Date.now(),
    })
    setDraft(blank())
  }
  const preview = { ...draft, id: 'preview', title: draft.title || t('up_title_hint'), percent: draft.kind === 'offer' && draft.percent ? Number(draft.percent) : null, at: Date.now() }

  return (
    <section className="clay p-4 sm:p-5">
      <h2 className="flex items-center gap-2 font-bold">
        <Megaphone size={18} className="text-primary" aria-hidden="true" /> {t('up_new')}
      </h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{t('up_new_d')}</p>
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <form onSubmit={publish} className="space-y-3">
          <div role="radiogroup" aria-label={t('up_kind')} className="flex flex-wrap gap-2">
            {['offer', 'dish', 'news'].map((k) => {
              const Icon = KIND_ICON[k]
              return (
                <button key={k} type="button" role="radio" aria-checked={draft.kind === k} onClick={() => set({ kind: k })} className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition-colors ${draft.kind === k ? 'border-primary bg-primary text-white' : 'border-border bg-white hover:bg-muted'}`}>
                  <Icon size={16} aria-hidden="true" /> {t(`up_kind_${k}`)}
                </button>
              )
            })}
          </div>
          <label className="block text-sm font-semibold">
            {t('up_title')}
            <input value={draft.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} placeholder={t(`up_title_ph_${draft.kind}`)} className={FIELD} />
          </label>
          <label className="block text-sm font-semibold">
            {t('up_body')}
            <textarea value={draft.body} maxLength={400} rows={3} onChange={(e) => set({ body: e.target.value })} placeholder={t('up_body_ph')} className={`${FIELD} h-auto py-2.5`} />
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            {draft.kind === 'offer' && (
              <label className="block text-sm font-semibold">
                {t('up_percent')}
                <input type="number" inputMode="numeric" min={1} max={90} value={draft.percent} onChange={(e) => set({ percent: e.target.value })} placeholder="15" className={FIELD} />
              </label>
            )}
            <label className="block text-sm font-semibold">
              {t('up_dish')}
              <select value={draft.dishId} onChange={(e) => set({ dishId: e.target.value })} className={`${FIELD} cursor-pointer`}>
                <option value="">{t('up_dish_none')}</option>
                {dishes.map((d) => (
                  <option key={d.id} value={d.id}>
                    {pick(d.name)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              {t('up_until')}
              <CalendarDatePicker value={draft.until || dateToISO(new Date())} onChange={(until) => set({ until })} lang={lang} className="mt-1 w-full justify-between" />
              {draft.until && <button type="button" onClick={() => set({ until: '' })} className="mt-1 text-xs font-semibold text-muted-foreground underline">{t('remove')}</button>}
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-white px-3 text-sm font-semibold hover:bg-muted focus-within:ring-4 focus-within:ring-primary/15">
              <ImagePlus size={16} aria-hidden="true" /> {draft.photo ? t('set_brand_change') : t('up_photo')}
              <input type="file" accept="image/*" onChange={photoPick} className="sr-only" />
            </label>
            {draft.photo && (
              <button type="button" onClick={() => set({ photo: null })} className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-xl px-3 text-sm text-muted-foreground hover:bg-muted">
                <X size={15} aria-hidden="true" /> {t('remove')}
              </button>
            )}
          </div>
          {draft.kind === 'offer' && <p className="text-xs text-muted-foreground">{t('up_offer_note')}</p>}
          {problem && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {problem}
            </p>
          )}
          <button type="submit" className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover">
            <Send size={16} aria-hidden="true" /> {t('up_publish')}
          </button>
        </form>
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <Eye size={14} aria-hidden="true" /> {t('up_preview')}
          </p>
          <PostCard post={preview} />
        </div>
      </div>
    </section>
  )
}

// The manager's updates for guests: offers and discounts, new dishes and news
export default function Updates() {
  const { t } = useLang()
  const { settings, updateSetting } = useStore()
  const posts = [...(settings.posts ?? [])].sort((a, b) => b.at - a.at)
  const save = (next) => updateSetting('posts', next)
  const live = posts.filter((p) => isLive(p)).length

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('up_title_page')}
        desc={t('up_desc')}
        stats={[
          { label: t('up_live'), value: live, icon: Sparkles },
          { label: t('up_all'), value: posts.length, icon: Megaphone },
        ]}
      />
      <Composer onPublish={(post) => save([post, ...(settings.posts ?? [])])} />
      <section className="clay p-4 sm:p-5">
        <h2 className="font-bold">{t('up_published')}</h2>
        {posts.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t('up_none')}</p>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {posts.map((p) => {
              const on = isLive(p)
              return (
                <li key={p.id} className={on ? '' : 'opacity-60'}>
                  <PostCard post={p} />
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold ${on ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground'}`}>
                      {on ? t('up_state_live') : p.hidden ? t('up_state_hidden') : t('up_state_ended')}
                    </span>
                    {p.until && (
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <CalendarClock size={13} aria-hidden="true" /> {t('up_until_short')} {p.until}
                      </span>
                    )}
                    <span className="flex-1" />
                    <button type="button" onClick={() => save(posts.map((x) => (x.id === p.id ? { ...x, hidden: !x.hidden } : x)))} className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg px-2 font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">
                      {p.hidden ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />} {t(p.hidden ? 'up_show' : 'up_hide')}
                    </button>
                    <button type="button" onClick={() => save(posts.filter((x) => x.id !== p.id))} className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg px-2 font-semibold text-muted-foreground hover:bg-danger-soft hover:text-danger">
                      <Trash2 size={14} aria-hidden="true" /> {t('remove')}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
