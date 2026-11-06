import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { ArrowRight, Clock3, MapPin, ShoppingBag, Store } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { photo, photoOf } from '../lib/data'

// The cuisine a restaurant is sorted under: the first part of "Ethiopian · Traditional"
const sectionOf = (cuisine) => (cuisine ?? '').split('·')[0].trim()
// Initials for the restaurant's badge, when it has no logo of its own
const initials = (name) =>
  name
    .replace(/\(.*?\)/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')

// One restaurant as its own storefront: a big cover photo, its badge, where it is, a taste of its menu
function RestaurantProfile({ r, dishes }) {
  const { t, pick } = useLang()
  const more = Math.max(0, dishes.length - 3)
  return (
    <article className="restaurant-profile group relative flex h-full flex-col overflow-hidden rounded-[1.5rem] border border-border bg-card shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl">
      <div className="relative aspect-[16/10] overflow-hidden">
        <img src={r.cover || photo(photoOf(r.id), 900)} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
        <span className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-transparent" aria-hidden="true" />
        <span className={`absolute left-4 top-4 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold backdrop-blur-md ${r.open ? 'bg-white/95 text-success' : 'bg-black/65 text-white'}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${r.open ? 'bg-success' : 'bg-white/80'}`} aria-hidden="true" />
          {r.open ? t('dir_open') : t('dir_closed')}
        </span>
        {pick(r.cuisine) && <span className="absolute bottom-4 right-4 rounded-full bg-black/45 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md">{pick(r.cuisine)}</span>}
      </div>

      <div className="relative flex flex-1 flex-col px-5 pb-5">
        {/* The restaurant's badge, sitting on the edge of its cover like an account picture */}
        <span className="restaurant-badge -mt-8 grid h-16 w-16 place-items-center rounded-2xl border-4 border-card bg-primary font-display text-xl font-bold text-white shadow-md" aria-hidden="true">
          {initials(r.name.en ?? pick(r.name))}
        </span>
        <h3 className="mt-3 font-display text-xl font-bold leading-tight text-foreground">
          {/* The whole card opens the restaurant */}
          <Link to={`/restaurants/${r.id}`} className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none">
            {pick(r.name)}
          </Link>
        </h3>
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {pick(r.area) && (
            <span className="inline-flex items-center gap-1">
              <MapPin size={14} aria-hidden="true" /> {pick(r.area)}
            </span>
          )}
          {r.takeaway && (
            <span className="inline-flex items-center gap-1">
              <ShoppingBag size={14} aria-hidden="true" /> {t('dir_takeaway')}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Clock3 size={14} aria-hidden="true" /> {t('home_card_time')}
          </span>
        </p>

        {dishes.length > 0 && (
          <div className="mt-5">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t('home_from_menu')}</p>
            <div className="mt-2 flex gap-2">
              {dishes.slice(0, 3).map((d) => (
                <img key={d.id} src={d.photo} alt={pick(d.name)} title={pick(d.name)} loading="lazy" className="h-16 w-16 rounded-xl object-cover sm:h-[4.5rem] sm:w-[4.5rem]" />
              ))}
              {more > 0 && <span className="grid h-16 w-16 place-items-center rounded-xl bg-muted text-sm font-bold text-foreground sm:h-[4.5rem] sm:w-[4.5rem]">+{more}</span>}
            </div>
          </div>
        )}

        <div className="mt-auto pt-5">
          <span className="restaurant-profile-cta flex min-h-11 items-center justify-between gap-2 rounded-xl bg-muted px-4 text-sm font-semibold text-foreground transition-colors group-hover:bg-primary group-hover:text-white">
            {t('home_view_place')} <ArrowRight size={17} aria-hidden="true" className="transition-transform group-hover:translate-x-1" />
          </span>
        </div>
      </div>
    </article>
  )
}

// A place kept for a restaurant still to join, the same size as a real one
function ComingSoon() {
  const { t } = useLang()
  return (
    <div className="flex h-full min-h-[22rem] flex-col items-center justify-center gap-3 rounded-[1.5rem] border-2 border-dashed border-border bg-card/40 p-8 text-center">
      <span className="grid h-16 w-16 place-items-center rounded-2xl bg-muted text-muted-foreground">
        <Store size={28} aria-hidden="true" />
      </span>
      <p className="font-display text-lg font-bold text-foreground">{t('home_soon')}</p>
      <p className="max-w-[16rem] text-sm text-muted-foreground">{t('home_soon_sub')}</p>
    </div>
  )
}

// The home page's restaurants: a cuisine to pick, then each restaurant as its own storefront card.
// While few are listed, empty places fill the row so new restaurants have room.
export default function RestaurantMenu({ list, dishesFor = () => [], places = 3 }) {
  const { t, pick } = useLang()
  const reduce = useReducedMotion()
  const [section, setSection] = useState('all')
  const sections = [...new Map(list.filter((r) => sectionOf(r.cuisine?.en)).map((r) => [sectionOf(r.cuisine.en), sectionOf(pick(r.cuisine))])).entries()]
  const shown = section === 'all' ? list : list.filter((r) => sectionOf(r.cuisine?.en) === section)
  const empty = section === 'all' ? Math.max(0, places - shown.length) : 0

  return (
    <div>
      {sections.length > 0 && (
        <div role="group" aria-label={t('home_cuisines')} className="mb-6 flex flex-wrap gap-2">
          {[['all', t('home_cuisine_all')], ...sections].map(([key, label]) => {
            const on = section === key
            const n = key === 'all' ? list.length : list.filter((r) => sectionOf(r.cuisine?.en) === key).length
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSection(key)}
                className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors ${on ? 'border-primary bg-primary text-white' : 'border-border bg-card text-foreground hover:border-primary/40'}`}
              >
                {label}
                <span className={`tabular text-xs ${on ? 'text-white/80' : 'text-muted-foreground'}`}>{n}</span>
              </button>
            )
          })}
        </div>
      )}
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((r, i) => (
          <motion.li
            key={r.id}
            initial={reduce ? false : { opacity: 0, y: 20 }}
            whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.45, delay: (i % 3) * 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="min-w-0"
          >
            <RestaurantProfile r={r} dishes={dishesFor(r)} />
          </motion.li>
        ))}
        {Array.from({ length: empty }, (_, i) => (
          <li key={`soon-${i}`} aria-hidden={i > 0} className={`min-w-0 ${i > 0 ? 'max-sm:hidden' : ''} ${i > 1 ? 'sm:max-lg:hidden' : ''}`}>
            <ComingSoon />
          </li>
        ))}
      </ul>
    </div>
  )
}
