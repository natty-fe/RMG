import { Link } from 'react-router-dom'
import { ShoppingBag, MapPin, Navigation } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { photo, photoOf } from '../lib/data'

export default function RestaurantCard({ r, km }) {
  const { t, pick } = useLang()
  return (
    <Link to={`/restaurants/${r.id}`} className={`group block cursor-pointer overflow-hidden clay transition-shadow duration-200 hover:shadow-lg ${!r.open ? 'opacity-70' : ''}`}>
      <div className={`relative flex h-44 items-end overflow-hidden bg-gradient-to-br p-4 ${r.tone}`}>
        <img src={r.cover ?? photo(photoOf(r.id), 700)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" aria-hidden="true" />
        <span className="relative font-display text-2xl font-bold text-white drop-shadow">{pick(r.name)}</span>
        <span className={`absolute right-3 top-3 rounded-full px-2.5 py-1 text-xs font-bold ${r.open ? 'bg-white text-success' : 'bg-black/60 text-white'}`}>{r.open ? t('dir_open') : t('dir_closed')}</span>
      </div>
      <div className="p-4">
        {pick(r.cuisine) && <p className="font-semibold">{pick(r.cuisine)}</p>}
        {pick(r.area) && (
          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
            <MapPin size={14} aria-hidden="true" /> {pick(r.area)}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {km != null && (
            <span className="flex items-center gap-1 font-semibold">
              <Navigation size={14} aria-hidden="true" /> {km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`}
            </span>
          )}
          {r.takeaway && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <ShoppingBag size={15} aria-hidden="true" /> {t('dir_takeaway')}
            </span>
          )}
        </div>
      </div>
    </Link>
  )
}
