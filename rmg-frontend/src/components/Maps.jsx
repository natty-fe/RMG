import { lazy, Suspense } from 'react'
import { MapPin, Navigation } from 'lucide-react'
import { useLang } from '../lib/i18n'

// The map library is large, so it loads only on pages that show a map
const Places = lazy(() => import('./Map').then((m) => ({ default: m.PlacesMap })))
const Picker = lazy(() => import('./Map').then((m) => ({ default: m.PinPicker })))
const Blank = ({ className = 'h-64' }) => <div className={`w-full rounded-2xl bg-muted ${className}`} />

export const PlacesMap = (props) => (
  <Suspense fallback={<Blank className={props.className} />}>
    <Places {...props} />
  </Suspense>
)

export const PinPicker = (props) => (
  <Suspense fallback={<Blank className={props.className} />}>
    <Picker {...props} />
  </Suspense>
)

export const directionsTo = (place) => `https://www.openstreetmap.org/directions?to=${place.lat}%2C${place.lng}`

// Where a restaurant is: its address, a small map and directions
export function WhereToFind({ restaurant, className = '' }) {
  const { t, pick } = useLang()
  const label = typeof restaurant.name === 'string' ? restaurant.name : pick(restaurant.name)
  if (!restaurant.lat || !restaurant.lng) return null
  return (
    <section className={`clay overflow-hidden p-3 text-left ${className}`} aria-label={t('map_where')}>
      <PlacesMap places={[{ id: restaurant.id, label, lat: restaurant.lat, lng: restaurant.lng }]} className="h-44" />
      <div className="mt-3 flex items-center justify-between gap-3 px-1">
        <p className="flex min-w-0 items-start gap-1.5 text-sm">
          <MapPin size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
          <span>{restaurant.address || pick(restaurant.area)}</span>
        </p>
        <a href={directionsTo(restaurant)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-bold text-primary">
          <Navigation size={15} aria-hidden="true" /> {t('map_directions')}
        </a>
      </div>
    </section>
  )
}
