import { Link } from 'react-router-dom'
import { ShoppingBag, MapPin, Navigation } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { photo, photoOf } from '../lib/data'

export default function RestaurantCard({ r, km }) {
  const { t, pick } = useLang()
  return (
    <Link
      to={`/restaurants/${r.id}`}
      className={`group block overflow-hidden rounded-2xl border border-border bg-white text-foreground shadow-sm transition duration-200 hover:-translate-y-1 hover:border-primary/35 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${!r.open ? 'opacity-75' : ''}`}
    >
      <div className={`relative flex h-44 items-end overflow-hidden bg-gradient-to-br ${r.tone}`}>
        <img src={r.cover ?? photo(photoOf(r.id), 900)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" aria-hidden="true" />
        <span className="relative p-4 font-display text-2xl font-bold text-white drop-shadow">{pick(r.name)}</span>
        <span className={`absolute right-3 top-3 rounded-full px-2.5 py-1 text-xs font-bold ${r.open ? 'bg-white text-success' : 'bg-black/60 text-white'}`}>{r.open ? t('dir_open') : t('dir_closed')}</span>
      </div>
      <div className="flex min-w-0 flex-col p-5">
        <h3 className="font-display text-xl font-bold leading-tight">{pick(r.name)}</h3>
        {pick(r.cuisine) && <p className="mt-2 font-medium text-foreground/85">{pick(r.cuisine)}</p>}
        {pick(r.area) && <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin size={14} aria-hidden="true" /> {pick(r.area)}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {km != null && <span className="flex items-center gap-1 font-semibold"><Navigation size={14} aria-hidden="true" /> {km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`}</span>}
          {r.takeaway && <span className="flex items-center gap-1 text-muted-foreground"><ShoppingBag size={15} aria-hidden="true" /> {t('dir_takeaway')}</span>}
        </div>
      </div>
    </Link>
  )
}
