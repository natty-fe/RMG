import { lazy, Suspense, useId, useState } from 'react'
import { ChevronDown, ChevronUp, MapPin, Navigation } from 'lucide-react'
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

// Google Maps routes best in Ethiopia, needs no key for a link, and opens the Maps app on phones
export const directionsTo = (place) => `https://www.google.com/maps/dir/?api=1&destination=${place.lat}%2C${place.lng}`

// Restaurant name (or `children` in its place) with an optional map and directions
export function WhereToFind({ restaurant, className = '', darkTheme = false, children }) {
  const { t, pick } = useLang()
  const [mapOpen, setMapOpen] = useState(false)
  const [satellite, setSatellite] = useState(false)
  const mapId = useId()
  const label = typeof restaurant.name === 'string' ? restaurant.name : pick(restaurant.name)
  const mapStyle = satellite ? 'satellite' : darkTheme ? 'dark' : 'standard'
  if (!restaurant.lat || !restaurant.lng) return null
  return (
    <section className={`text-left ${className}`} aria-label={t('map_where')}>
      <div className="flex min-h-11 items-center justify-between gap-3">
        {children ?? <h2 className="truncate font-semibold">{label}</h2>}
        <button
          type="button"
          aria-expanded={mapOpen}
          aria-controls={mapId}
          onClick={() => setMapOpen((open) => !open)}
          className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-semibold text-primary hover:bg-muted"
        >
          <MapPin size={16} aria-hidden="true" />
          {t(mapOpen ? 'map_hide' : 'map_show')}
          {mapOpen ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
        </button>
      </div>
      {mapOpen && (
        <div id={mapId} className="mt-2 rounded-xl border border-border p-3">
          <div className="mb-2 flex justify-end gap-2" role="group" aria-label={t('map_style')}>
            {[
              ['standard', t('map_standard')],
              ['satellite', t('map_satellite')],
            ].map(([style, label]) => (
              <button
                key={style}
                type="button"
                aria-pressed={style === 'satellite' ? satellite : !satellite}
                onClick={() => setSatellite(style === 'satellite')}
                className={`min-h-9 rounded-lg border px-3 text-sm font-semibold transition-colors ${
                  mapStyle === style
                    ? 'border-primary bg-primary text-white'
                    : 'border-border bg-card text-foreground hover:bg-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <PlacesMap places={[{ id: restaurant.id, label, lat: restaurant.lat, lng: restaurant.lng }]} className="h-44" mapStyle={mapStyle} />
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="flex min-w-0 items-start gap-1.5 text-sm">
              <MapPin size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
              <span>{restaurant.address || pick(restaurant.area)}</span>
            </p>
            <a href={directionsTo(restaurant)} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-bold text-success hover:text-primary">
              <Navigation size={15} aria-hidden="true" /> {t('map_directions')}
            </a>
          </div>
        </div>
      )}
    </section>
  )
}
