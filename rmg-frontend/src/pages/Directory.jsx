import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { LocateFixed, Map as MapIcon, Search } from 'lucide-react'
import { Logo, LangToggle } from '../components/ui'
import RestaurantCard from '../components/RestaurantCard'
import GuestAccountMenu from '../components/GuestAccountMenu'
import PublicFooter from '../components/PublicFooter'
import { useLang } from '../lib/i18n'
import { demoRestaurantId, liveRestaurant } from '../lib/data'
import { demoDirectory } from '../lib/platform'
import { PlacesMap } from '../components/Maps'
import { backendOn } from '../lib/odoo'
import { useStore } from '../lib/store'

// As the crow flies: a guide for choosing, not a route
function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

export default function Directory() {
  const { t, pick } = useLang()
  const navigate = useNavigate()
  const [showMap, setShowMap] = useState(false)
  const [me, setMe] = useState(null) // where the guest is, once they ask for what's near
  const [nearError, setNearError] = useState(false)
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '') // a search started on the home page
  const [filter, setFilter] = useState('all')

  const query = q.trim().toLowerCase()
  const matchesText = (pair) => Object.values(pair).some((s) => s.toLowerCase().includes(query))
  const { menu, branches, loadBranches } = useStore()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  useEffect(() => void loadBranches(), [])
  const restaurants = backendOn ? branches.map(liveRestaurant) : demoDirectory()
  // Only the restaurant that is online has its menu here, so only it can match a dish
  const servesDish = (r) => query && !backendOn && r.id === demoRestaurantId && menu.some((m) => m.available && matchesText(m.name))
  const away = (r) => (me && r.lat && r.lng ? distanceKm(me, r) : null)
  const list = restaurants.filter((r) => {
    if (filter === 'takeaway' && !r.takeaway) return false
    if (!query) return true
    return matchesText(r.name) || matchesText(r.cuisine) || servesDish(r)
  })
  if (me) list.sort((a, b) => (away(a) ?? Infinity) - (away(b) ?? Infinity))
  const findMe = () => {
    setNearError(false)
    navigator.geolocation?.getCurrentPosition((p) => {
      setMe({ lat: p.coords.latitude, lng: p.coords.longitude })
      setShowMap(true)
    }, () => setNearError(true))
    if (!navigator.geolocation) setNearError(true)
  }

  return (
    <div className="guest min-h-dvh">
      <header className="glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-2"><LangToggle /><GuestAccountMenu /></div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">{t('dir_title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('dir_sub')}</p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <label className="relative flex-1">
            <span className="sr-only">{t('dir_search')}</span>
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('dir_search')}
              className="clay-inset h-12 w-full rounded-2xl border-0 pl-11 pr-4 outline-none focus:ring-4 focus:ring-primary/15"
            />
          </label>
          <div role="group" aria-label={t('menu_mode')} className="flex flex-wrap gap-2">
            {[
              ['all', t('menu_all')],
              ['takeaway', t('dir_takeaway')],
            ].map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                aria-pressed={filter === key}
                className={`h-12 cursor-pointer rounded-xl border px-4 font-semibold transition-colors duration-200 ${
                  filter === key ? 'border-foreground bg-foreground text-white' : 'border-border bg-card hover:bg-muted'
                }`}
              >
                {label}
              </button>
            ))}
            <button onClick={() => setShowMap(!showMap)} aria-pressed={showMap} className={`flex h-12 cursor-pointer items-center gap-1.5 rounded-xl border px-4 font-semibold ${showMap ? 'border-foreground bg-foreground text-white' : 'border-border bg-card hover:bg-muted'}`}>
              <MapIcon size={16} aria-hidden="true" /> {t('map_show')}
            </button>
            <button onClick={findMe} aria-pressed={Boolean(me)} className={`flex h-12 cursor-pointer items-center gap-1.5 rounded-xl border px-4 font-semibold ${me ? 'border-foreground bg-foreground text-white' : 'border-border bg-card hover:bg-muted'}`}>
              <LocateFixed size={16} aria-hidden="true" /> {t('map_near')}
            </button>
          </div>
        </div>
        {nearError && (
          <p role="alert" className="mt-3 text-sm font-semibold text-primary">
            {t('map_near_fail')}
          </p>
        )}
        {showMap && <PlacesMap className="mt-5 h-80" me={me} places={list.map((r) => ({ id: r.id, label: pick(r.name), lat: r.lat, lng: r.lng }))} onSelect={(id) => navigate(`/restaurants/${id}`)} />}

        <motion.ul layout className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {list.map((r) => (
              <motion.li
                key={r.id}
                layout
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
              >
                <RestaurantCard r={r} km={away(r)} />
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
        {list.length === 0 && <p className="mt-10 text-center text-muted-foreground">{t('dir_empty')}</p>}
      </main>
      <PublicFooter />
    </div>
  )
}
