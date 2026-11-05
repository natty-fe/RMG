import { Link } from 'react-router-dom'
import { ArrowUpRight, ShoppingBag, MapPin, Navigation } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { photo, photoOf } from '../lib/data'

// Phones get a photo sized for a phone; the file builds carry one copy of each photo, so no set there
function cover(r) {
  if (r.cover) return { src: r.cover }
  const id = photoOf(r.id)
  const src = photo(id, 900)
  if (!src.startsWith('https://images.unsplash.com/')) return { src }
  if (src === photo(id, 480)) return { src }
  return { src, srcSet: [480, 720, 900].map((w) => `${photo(id, w)} ${w}w`).join(', '), sizes: '(min-width: 1024px) 22rem, (min-width: 640px) 50vw, 100vw' }
}

export default function RestaurantCard({ r, km }) {
  const { t, pick } = useLang()
  return (
    <Link
      to={`/restaurants/${r.id}`}
      className={`restaurant-card group flex h-full flex-col overflow-hidden rounded-[1.4rem] border border-border bg-white text-foreground shadow-sm transition duration-300 hover:-translate-y-1 hover:border-primary/35 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${!r.open ? 'opacity-85' : ''}`}
    >
      <div className={`restaurant-card-cover relative flex min-h-56 flex-1 items-end overflow-hidden bg-gradient-to-br ${r.tone}`}>
        <img {...cover(r)} alt="" loading="lazy" decoding="async" className="restaurant-card-cover-image absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
        <div className="restaurant-card-shade absolute inset-0" aria-hidden="true" />
        <span className="restaurant-card-image-frame pointer-events-none absolute inset-3 rounded-[1.1rem] border border-white/35" aria-hidden="true" />
        <span className={`restaurant-card-status ${r.open ? 'restaurant-card-status-open' : 'restaurant-card-status-closed'} absolute left-6 top-6 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md ${r.open ? 'bg-white/95 text-success' : 'bg-black/65 text-white'}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${r.open ? 'bg-success' : 'bg-white/80'}`} aria-hidden="true" />
          {r.open ? t('dir_open') : t('dir_closed')}
        </span>
        <span className="relative max-w-[90%] px-6 pb-6 font-display text-2xl font-bold leading-tight text-white drop-shadow sm:text-[1.7rem]">{pick(r.name)}</span>
      </div>
      <div className="restaurant-card-details flex min-w-0 flex-col p-5 sm:p-6">
        {pick(r.cuisine) && <p className="font-semibold leading-snug text-foreground/85">{pick(r.cuisine)}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          {pick(r.area) && <span className="flex items-center gap-1.5"><MapPin size={15} aria-hidden="true" /> {pick(r.area)}</span>}
          {km != null && <span className="flex items-center gap-1.5 font-semibold text-foreground"><Navigation size={14} aria-hidden="true" /> {km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`}</span>}
        </div>
        <div className="mt-5 flex items-center justify-between border-t border-border/70 pt-4">
          {r.takeaway
            ? <span className="restaurant-card-takeaway inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold"><ShoppingBag size={14} aria-hidden="true" /> {t('dir_takeaway')}</span>
            : <span aria-hidden="true" />}
          <span className="restaurant-card-action inline-flex items-center gap-2 text-sm font-bold text-primary">
            {t('home_all')}
            <span className="grid h-9 w-9 place-items-center rounded-full bg-primary text-white transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-0.5">
              <ArrowUpRight size={17} aria-hidden="true" />
            </span>
          </span>
        </div>
      </div>
    </Link>
  )
}
