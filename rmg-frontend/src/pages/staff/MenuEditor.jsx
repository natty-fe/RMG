import { useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, Pencil, Trash2, X, Camera, AlertTriangle, Info } from 'lucide-react'
import { Button } from '../../components/ui'
import Dish, { DishPlate } from '../../components/FoodArt'
import { useLang, formatETB } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { artKinds } from '../../lib/data'
import { dishOut } from '../../lib/stock'
import { toSquareWebp } from '../../lib/image'

const field = 'clay-inset h-12 w-full rounded-2xl border-0 px-4 outline-none focus:ring-4 focus:ring-primary/15'
const small = 'clay-inset h-11 w-full min-w-0 rounded-xl border-0 px-3 text-sm outline-none focus:ring-4 focus:ring-primary/15'
const newId = (prefix) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const normalizeDishName = (value) => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

function dishNameDistance(a, b) {
  const rows = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0))
  for (let i = 0; i <= a.length; i++) rows[i][0] = i
  for (let j = 0; j <= b.length; j++) rows[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1)
      }
    }
  }
  return rows[a.length][b.length]
}

function findLikelyDuplicate(dish, menu) {
  let closest = null
  for (const existing of menu) {
    if (dish.id && existing.id === dish.id) continue
    for (const language of ['en', 'am']) {
      const nextName = normalizeDishName(dish.name?.[language])
      const existingName = normalizeDishName(existing.name?.[language])
      if (!nextName || !existingName) continue
      const length = Math.max(nextName.length, existingName.length)
      const distance = dishNameDistance(nextName, existingName)
      const allowedDistance = length >= 10 ? 2 : 1
      if (distance === 0 || (length >= 4 && distance <= allowedDistance)) {
        if (!closest || distance < closest.distance) closest = { dish: existing, distance }
      }
    }
  }
  return closest?.dish ?? null
}

function Switch({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className="grid h-11 w-16 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
      <span className={`relative h-8 w-14 rounded-full border border-black/10 transition-colors duration-150 ${checked ? 'bg-success' : 'bg-stone-300'}`}>
        <motion.span className="absolute top-1 h-6 w-6 rounded-full bg-white shadow-sm" animate={{ left: checked ? 28 : 4 }} transition={{ type: 'tween', duration: 0.14, ease: 'easeOut' }} />
      </span>
    </button>
  )
}

function Section({ title, hint, children, onAdd, addLabel }) {
  return (
    <section className="clay p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold">{title}</h3>
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        </div>
        {onAdd && (
          <Button type="button" size="sm" variant="secondary" onClick={onAdd} className="shrink-0">
            <Plus size={15} aria-hidden="true" /> {addLabel}
          </Button>
        )}
      </div>
      <div className="mt-3 space-y-2">{children}</div>
    </section>
  )
}

const RemoveRow = ({ onClick, label }) => (
  <button type="button" onClick={onClick} aria-label={label} className="clay-sm clay-press grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl text-muted-foreground">
    <X size={16} />
  </button>
)

const blankDish = () => ({
  id: null,
  name: { en: '', am: '' },
  desc: { en: '', am: '' },
  story: { en: '', am: '' },
  price: '',
  category: '',
  available: true,
  art: null,
  photo: null,
  gallery: [], // up to two more photos guests can swipe through
  recipe: [],
  upgrades: [],
  options: null,
})

// Full editor for one dish; works on a copy and saves it in one go
function DishEditor({ editing, onClose, menu, onEditExisting }) {
  const { t, pick, lang } = useLang()
  const { ingredients, saveDish, settings: { categories } } = useStore()
  const [d, setD] = useState(() => structuredClone(editing ?? { ...blankDish(), category: categories[0]?.id ?? '' }))
  const [error, setError] = useState('')
  const [duplicateDish, setDuplicateDish] = useState(null)
  const fileRef = useRef(null)
  const moreRef = useRef(null)
  const gallery = d.gallery ?? []
  const set = (patch) => {
    setDuplicateDish(null)
    setD((x) => ({ ...x, ...patch }))
  }
  const setIn = (key, i, patch) => setD((x) => ({ ...x, [key]: x[key].map((row, n) => (n === i ? { ...row, ...patch } : row)) }))
  const drop = (key, i) => setD((x) => ({ ...x, [key]: x[key].filter((_, n) => n !== i) }))
  const choices = d.options?.choices ?? []
  const setChoice = (i, patch) => set({ options: { ...d.options, choices: choices.map((c, n) => (n === i ? { ...c, ...patch } : c)) } })

  const saveDishRecord = () => {
    setDuplicateDish(null)
    const price = Number(d.price)
    const fill = (pair) => ({ en: pair.en.trim(), am: pair.am.trim() || pair.en.trim() })
    const recipe = d.recipe.filter((r, i) => r.ing && d.recipe.findIndex((x) => x.ing === r.ing) === i)
    saveDish({
      ...d,
      id: d.id ?? newId(d.name.en.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20) || 'dish'),
      name: fill(d.name),
      desc: fill(d.desc),
      story: fill(d.story ?? { en: '', am: '' }),
      price,
      recipe,
      upgrades: d.upgrades.map((u) => ({ ...u, name: fill(u.name), price: Number(u.price) || 0, ing: u.ing || null })),
      options: choices.length ? { label: fill(d.options.label), choices: choices.map((c) => ({ ...c, name: fill(c.name), price: Number(c.price) || 0 })) } : null,
    })
    onClose()
  }

  const save = (e) => {
    e.preventDefault()
    const price = Number(d.price)
    if (!d.name.en.trim()) return setError(t('menu_err_name'))
    if (!(price >= 0) || d.price === '') return setError(t('menu_err_price'))
    if (d.upgrades.some((u) => !u.name.en.trim()) || choices.some((c) => !c.name.en.trim())) return setError(t('menu_err_rows'))
    if (!d.id) {
      const match = findLikelyDuplicate(d, menu)
      if (match) return setDuplicateDish(match)
    }
    saveDishRecord()
  }

  return (
    <motion.div className="fixed inset-0 z-50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0 bg-black/30" onClick={onClose} aria-hidden="true" />
      <motion.form
        onSubmit={save}
        noValidate
        role="dialog"
        aria-label={editing ? pick(editing.name) : t('menu_add_dish')}
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', damping: 32, stiffness: 320 }}
        className="glass-strong absolute inset-y-0 right-0 flex w-full flex-col rounded-none sm:w-[560px]"
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/70 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5">
          <h2 className="font-display text-xl font-bold sm:text-2xl">{editing ? `${t('edit')} · ${pick(editing.name)}` : t('menu_add_dish')}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="clay-sm grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full">
            <X size={20} />
          </button>
        </div>

        {duplicateDish && (
          <section role="alert" aria-live="assertive" className="mx-4 mt-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 sm:mx-5">
            <div className="flex items-start gap-3">
              <AlertTriangle size={20} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
              <div className="min-w-0">
                <h3 className="font-bold">{t('menu_duplicate_title')}</h3>
                <p className="mt-1 text-sm">{t('menu_duplicate_desc')}</p>
                <p className="mt-2 rounded-lg bg-white/70 px-3 py-2 text-sm font-semibold">{pick(duplicateDish.name)}</p>
              </div>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Button type="button" variant="secondary" onClick={() => onEditExisting(duplicateDish)}>{t('menu_duplicate_edit')}</Button>
              <Button type="button" onClick={saveDishRecord}>{t('menu_duplicate_add')}</Button>
            </div>
          </section>
        )}

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {/* Live preview: the dish exactly as guests will see it on the menu, updated as the manager types */}
          <section aria-label={t('menu_preview')}>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">{t('menu_preview')}</p>
            <div className="pl-3">
              <div className="group clay relative flex min-h-24 items-center gap-4 py-3 pl-[6.5rem] pr-4 sm:pl-[7.5rem]">
                <motion.span
                  key={d.photo ?? d.art ?? 'none'}
                  initial={{ scale: 0.6, rotate: -20, opacity: 0 }}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 16 }}
                  className="absolute -left-4 top-1/2 h-28 w-28 -translate-y-1/2 sm:-left-5 sm:h-32 sm:w-32"
                >
                  <DishPlate item={d} dim={!d.available} cycle className="h-full w-full" />
                </motion.span>
                <div className="min-w-0 flex-1">
                  <p className={`font-bold ${pick(d.name) ? '' : 'text-muted-foreground'}`}>{pick(d.name) || d.name.en || t('menu_name_en')}</p>
                  {(pick(d.desc) || d.desc.en) && <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{pick(d.desc) || d.desc.en}</p>}
                  <p className="tabular mt-1.5 font-bold text-primary">{formatETB(Number(d.price) || 0, lang)}</p>
                </div>
                <span className="clay-btn grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary text-white" aria-hidden="true">
                  <Plus size={20} />
                </span>
              </div>
            </div>
          </section>

          {/* Picture: a photo, or one of the illustrations */}
          <section className="clay flex flex-col items-center gap-4 p-5 sm:flex-row">
            <div className="w-full min-w-0">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (file) set({ photo: await toSquareWebp(file, 480) })
                  e.target.value = ''
                }}
              />
              <input
                ref={moreRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (file) set({ gallery: [...gallery, await toSquareWebp(file, 480)].slice(0, 2) })
                  e.target.value = ''
                }}
              />
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={() => fileRef.current.click()}>
                  <Camera size={15} aria-hidden="true" /> {d.photo ? t('set_photo_change') : t('set_photo_add')}
                </Button>
                {d.photo && (
                  // The next photo, if any, takes the main spot
                  <Button type="button" size="sm" variant="ghost" onClick={() => set({ photo: gallery[0] ?? null, gallery: gallery.slice(1) })}>
                    <Trash2 size={15} aria-hidden="true" /> {t('set_photo_remove')}
                  </Button>
                )}
              </div>
              {d.photo && (
                <div className="mt-4">
                  <p className="text-sm font-bold">{t('menu_more_photos')}</p>
                  <p className="text-xs text-muted-foreground">{t('menu_more_photos_d')}</p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    <AnimatePresence initial={false}>
                      {gallery.map((g, i) => (
                        <motion.li key={g} layout initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} className="relative">
                          <img loading="lazy" decoding="async" src={g} alt="" className="h-16 w-16 rounded-xl object-cover shadow-md" />
                          <button
                            type="button"
                            onClick={() => set({ gallery: gallery.filter((_, j) => j !== i) })}
                            aria-label={`${t('remove')} ${i + 2}`}
                            className="absolute -right-2 -top-2 grid h-7 w-7 cursor-pointer place-items-center rounded-full bg-foreground text-white shadow"
                          >
                            <X size={14} aria-hidden="true" />
                          </button>
                        </motion.li>
                      ))}
                    </AnimatePresence>
                    {gallery.length < 2 && (
                      <li>
                        <button
                          type="button"
                          onClick={() => moreRef.current.click()}
                          aria-label={t('menu_more_photos')}
                          className="grid h-16 w-16 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-border text-muted-foreground hover:border-primary hover:text-primary"
                        >
                          <Plus size={20} aria-hidden="true" />
                        </button>
                      </li>
                    )}
                  </ul>
                </div>
              )}
              {!d.photo && (
                <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('menu_art')}>
                  {artKinds.map((k) => (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={d.art === k}
                      aria-label={k}
                      onClick={() => set({ art: k })}
                      className={`grid h-11 w-11 cursor-pointer place-items-center rounded-full ${d.art === k ? 'ring-2 ring-primary ring-offset-2' : 'clay-sm'}`}
                    >
                      <Dish kind={k} label="" className="w-9" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="clay grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
            <label className="block">
              <span className="text-sm font-bold">{t('menu_name_en')}</span>
              <input value={d.name.en} onChange={(e) => (set({ name: { ...d.name, en: e.target.value } }), setError(''))} className={`${field} mt-1.5`} />
            </label>
            <label className="block">
              <span className="text-sm font-bold">{t('menu_name_am')}</span>
              <input value={d.name.am} lang="am" onChange={(e) => set({ name: { ...d.name, am: e.target.value } })} className={`${field} mt-1.5`} />
            </label>
            <label className="block">
              <span className="text-sm font-bold">{t('menu_desc_en')}</span>
              <textarea rows={2} value={d.desc.en} onChange={(e) => set({ desc: { ...d.desc, en: e.target.value } })} className="clay-inset mt-1.5 w-full rounded-2xl border-0 p-3 outline-none focus:ring-4 focus:ring-primary/15" />
            </label>
            <label className="block">
              <span className="text-sm font-bold">{t('menu_desc_am')}</span>
              <textarea rows={2} lang="am" value={d.desc.am} onChange={(e) => set({ desc: { ...d.desc, am: e.target.value } })} className="clay-inset mt-1.5 w-full rounded-2xl border-0 p-3 outline-none focus:ring-4 focus:ring-primary/15" />
            </label>
            <label className="block">
              <span className="text-sm font-bold">{t('menu_story_en')}</span>
              <textarea rows={4} value={d.story?.en ?? ''} onChange={(e) => set({ story: { ...d.story, en: e.target.value } })} className="clay-inset mt-1.5 w-full rounded-2xl border-0 p-3 outline-none focus:ring-4 focus:ring-primary/15" />
            </label>
            <label className="block">
              <span className="text-sm font-bold">{t('menu_story_am')}</span>
              <textarea rows={4} lang="am" value={d.story?.am ?? ''} onChange={(e) => set({ story: { ...d.story, am: e.target.value } })} className="clay-inset mt-1.5 w-full rounded-2xl border-0 p-3 outline-none focus:ring-4 focus:ring-primary/15" />
            </label>
            <label className="block">
              <span className="text-sm font-bold">{t('menu_price')} (ETB)</span>
              <input type="number" inputMode="decimal" min={0} value={d.price} onChange={(e) => (set({ price: e.target.value }), setError(''))} className={`${field} tabular mt-1.5`} />
            </label>
            <div className="flex items-end justify-between gap-3">
              <span className="pb-3 text-sm font-bold">{t('menu_available')}</span>
              <Switch checked={d.available} onChange={(v) => set({ available: v })} label={t('menu_available')} />
            </div>
            <div className="sm:col-span-2">
              <span className="text-sm font-bold">{t('menu_category')}</span>
              <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup" aria-label={t('menu_category')}>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={d.category === c.id}
                    onClick={() => set({ category: c.id })}
                    className={`min-h-11 cursor-pointer rounded-full px-4 text-sm font-bold ${d.category === c.id ? 'clay-btn bg-foreground text-white' : 'clay-sm clay-press rounded-full'}`}
                  >
                    {pick(c.name)}
                  </button>
                ))}
              </div>
            </div>
            <p className="flex gap-2 text-xs text-muted-foreground sm:col-span-2">
              <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> {t('menu_price_note')}
            </p>
          </section>

          <Section
            title={t('menu_ingredients')}
            hint={t('menu_ingredients_d')}
            addLabel={t('menu_add_row')}
            onAdd={() => set({ recipe: [...d.recipe, { ing: ingredients.find((i) => !d.recipe.some((r) => r.ing === i.id))?.id ?? '', optional: false }] })}
          >
            {d.recipe.length === 0 && <p className="text-sm text-muted-foreground">{t('menu_none_yet')}</p>}
            {d.recipe.map((r, i) => (
              <div key={i} className="flex items-center gap-2">
                <select value={r.ing} onChange={(e) => setIn('recipe', i, { ing: e.target.value })} aria-label={t('menu_ingredients')} className={`${small} flex-1 cursor-pointer`}>
                  {ingredients.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {pick(ing.name)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  role="switch"
                  aria-checked={r.optional}
                  onClick={() => setIn('recipe', i, { optional: !r.optional })}
                  className={`min-h-11 shrink-0 cursor-pointer rounded-xl px-3 text-xs font-bold ${r.optional ? 'clay-sm clay-press text-info' : 'clay-btn bg-foreground text-white'}`}
                >
                  {r.optional ? t('menu_optional') : t('menu_core')}
                </button>
                <RemoveRow onClick={() => drop('recipe', i)} label={t('remove')} />
              </div>
            ))}
          </Section>

          <Section
            title={t('item_upgrades')}
            hint={t('menu_extras_d')}
            addLabel={t('menu_add_row')}
            onAdd={() => set({ upgrades: [...d.upgrades, { id: newId('x'), name: { en: '', am: '' }, price: 0, ing: null }] })}
          >
            {d.upgrades.length === 0 && <p className="text-sm text-muted-foreground">{t('menu_none_yet')}</p>}
            {d.upgrades.map((u, i) => (
              <div key={u.id} className="clay-inset grid grid-cols-2 gap-2 rounded-2xl p-2 sm:grid-cols-[1fr_1fr_88px_auto]">
                <input value={u.name.en} placeholder={t('menu_name_en')} aria-label={t('menu_name_en')} onChange={(e) => setIn('upgrades', i, { name: { ...u.name, en: e.target.value } })} className={`${small} bg-white/70`} />
                <input value={u.name.am} lang="am" placeholder={t('menu_name_am')} aria-label={t('menu_name_am')} onChange={(e) => setIn('upgrades', i, { name: { ...u.name, am: e.target.value } })} className={`${small} bg-white/70`} />
                <input type="number" inputMode="decimal" value={u.price} aria-label={t('menu_price')} onChange={(e) => setIn('upgrades', i, { price: e.target.value })} className={`${small} tabular bg-white/70`} />
                <div className="flex gap-2">
                  <select value={u.ing ?? ''} onChange={(e) => setIn('upgrades', i, { ing: e.target.value || null })} aria-label={t('menu_uses')} className={`${small} flex-1 cursor-pointer bg-white/70`}>
                    <option value="">{t('menu_uses_none')}</option>
                    {ingredients.map((ing) => (
                      <option key={ing.id} value={ing.id}>
                        {pick(ing.name)}
                      </option>
                    ))}
                  </select>
                  <RemoveRow onClick={() => drop('upgrades', i)} label={t('remove')} />
                </div>
              </div>
            ))}
          </Section>

          <Section
            title={t('menu_choices')}
            hint={t('menu_choices_d')}
            addLabel={t('menu_add_row')}
            onAdd={() =>
              set({
                options: {
                  label: d.options?.label ?? { en: '', am: '' },
                  choices: [...choices, { id: newId('c'), name: { en: '', am: '' }, price: 0, dish: null }],
                },
              })
            }
          >
            {choices.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('menu_none_yet')}</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                <input value={d.options.label.en} placeholder={t('menu_choice_q_en')} aria-label={t('menu_choice_q_en')} onChange={(e) => set({ options: { ...d.options, label: { ...d.options.label, en: e.target.value } } })} className={small} />
                <input value={d.options.label.am} lang="am" placeholder={t('menu_choice_q_am')} aria-label={t('menu_choice_q_am')} onChange={(e) => set({ options: { ...d.options, label: { ...d.options.label, am: e.target.value } } })} className={small} />
              </div>
            )}
            {choices.map((c, i) => (
              <div key={c.id} className="clay-inset grid grid-cols-[1fr_1fr] gap-2 rounded-2xl p-2 sm:grid-cols-[1fr_1fr_88px_auto]">
                <input value={c.name.en} placeholder={t('menu_name_en')} aria-label={t('menu_name_en')} onChange={(e) => setChoice(i, { name: { ...c.name, en: e.target.value } })} className={`${small} bg-white/70`} />
                <input value={c.name.am} lang="am" placeholder={t('menu_name_am')} aria-label={t('menu_name_am')} onChange={(e) => setChoice(i, { name: { ...c.name, am: e.target.value } })} className={`${small} bg-white/70`} />
                <input type="number" inputMode="decimal" value={c.price} aria-label={t('menu_price_change')} title={t('menu_price_change')} onChange={(e) => setChoice(i, { price: e.target.value })} className={`${small} tabular bg-white/70`} />
                <RemoveRow onClick={() => set({ options: { ...d.options, choices: choices.filter((_, n) => n !== i) } })} label={t('remove')} />
              </div>
            ))}
          </Section>
        </div>

        <div className="border-t border-white/70 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4">
          {error && (
            <p role="alert" className="mb-2 flex gap-2 rounded-xl bg-danger-soft p-3 text-sm font-semibold text-primary">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
              {t('qr_cancel')}
            </Button>
            <Button type="submit" className="flex-[2]">
              {editing ? t('item_save') : t('menu_add_dish')}
            </Button>
          </div>
        </div>
      </motion.form>
    </motion.div>
  )
}

export default function MenuEditor() {
  const { t, pick, lang } = useLang()
  const { menu, stock, saveDish, deleteDish, settings: { categories } } = useStore()
  const [cat, setCat] = useState('all')
  const [editing, setEditing] = useState(null) // a dish, 'new', or null
  const [confirm, setConfirm] = useState(null)
  const shown = cat === 'all' ? menu : menu.filter((m) => m.category === cat)

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" role="group" aria-label={t('menu_category')}>
          {[{ id: 'all', name: { en: t('menu_all'), am: t('menu_all') } }, ...categories].map((c) => (
            <button
              key={c.id}
              onClick={() => setCat(c.id)}
              aria-pressed={cat === c.id}
              className={`min-h-11 shrink-0 cursor-pointer rounded-full border px-4 text-sm font-bold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${cat === c.id ? 'border-primary bg-primary text-white shadow-sm' : 'border-border bg-white text-muted-foreground hover:border-primary/40 hover:bg-muted hover:text-foreground'}`}
            >
              {pick(c.name)} <span className="tabular opacity-70">{c.id === 'all' ? menu.length : menu.filter((m) => m.category === c.id).length}</span>
            </button>
          ))}
        </div>
        <Button onClick={() => setEditing('new')} className="rounded-xl shadow-sm hover:-translate-y-0.5 hover:shadow-md">
          <Plus size={17} aria-hidden="true" /> {t('menu_add_dish')}
        </Button>
      </div>

      <ul className="mt-5 grid gap-4 lg:grid-cols-2">
        <AnimatePresence initial={false}>
          {shown.map((d) => {
            const out = dishOut(menu, stock, d.id)
            return (
              <motion.li
                key={d.id}
                layout
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0, transition: { duration: 0.16, ease: 'easeOut' } }}
                exit={{ opacity: 0, y: -3, transition: { duration: 0.12, ease: 'easeIn' } }}
                transition={{ layout: { duration: 0.16, ease: 'easeOut' } }}
                className="group clay p-3 sm:p-4"
              >
                <div className="flex items-center gap-3">
                  <DishPlate item={d} dim={!d.available} className="-my-3 -ml-1 h-20 w-20 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{pick(d.name)}</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {pick(categories.find((c) => c.id === d.category)?.name ?? { en: d.category, am: d.category })} · <span className="tabular">{formatETB(d.price, lang)}</span>
                    </p>
                    {out && (
                      <p className="mt-0.5 flex items-center gap-1 text-xs font-bold text-warning">
                        <AlertTriangle size={13} aria-hidden="true" /> {t('stock_out')}
                      </p>
                    )}
                  </div>
                  <Switch checked={d.available} onChange={(v) => saveDish({ ...d, available: v })} label={`${t('menu_available')} · ${pick(d.name)}`} />
                </div>
                {confirm === d.id ? (
                  <div className="mt-3 rounded-2xl bg-muted p-3">
                    <p className="text-sm font-semibold">{t('menu_delete_q')}</p>
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" variant="secondary" className="flex-1" onClick={() => setConfirm(null)}>
                        {t('qr_cancel')}
                      </Button>
                      <Button size="sm" variant="danger-solid" className="flex-1 rounded-xl" onClick={() => (deleteDish(d.id), setConfirm(null))}>
                        <Trash2 size={15} aria-hidden="true" /> {t('remove')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button size="sm" variant="secondary" className="rounded-xl shadow-none hover:shadow-sm" onClick={() => setEditing(d)}>
                      <Pencil size={15} aria-hidden="true" /> {t('edit')}
                    </Button>
                    <Button size="sm" variant="danger" className="rounded-xl" onClick={() => setConfirm(d.id)}>
                      <Trash2 size={15} aria-hidden="true" /> {t('remove')}
                    </Button>
                  </div>
                )}
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>

      <AnimatePresence>{editing && <DishEditor key={editing === 'new' ? 'new' : editing.id} editing={editing === 'new' ? null : editing} menu={menu} onEditExisting={(dish) => setEditing(dish)} onClose={() => setEditing(null)} />}</AnimatePresence>
    </div>
  )
}
