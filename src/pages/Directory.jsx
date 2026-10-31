import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Search, Star, Clock, ShoppingBag, MapPin } from 'lucide-react'
import { Logo, LangToggle } from '../components/ui'
import { useLang } from '../lib/i18n'
import { restaurants, photo, restaurantPhoto, demoRestaurantId } from '../lib/data'
import { useStore } from '../lib/store'

export default function Directory() {
  const { t, pick } = useLang()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')

  const query = q.trim().toLowerCase()
  const matchesText = (pair) => Object.values(pair).some((s) => s.toLowerCase().includes(query))
  const { menu } = useStore()
  // Only the restaurant that is online has its menu here, so only it can match a dish
  const servesDish = (r) => query && r.id === demoRestaurantId && menu.some((m) => m.available && matchesText(m.name))
  const list = restaurants.filter((r) => {
    if (filter === 'takeaway' && !r.takeaway) return false
    if (!query) return true
    return matchesText(r.name) || matchesText(r.cuisine) || servesDish(r)
  })

  return (
    <div className="min-h-dvh">
      <header className="glass rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <LangToggle />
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
          <div role="group" aria-label={t('menu_mode')} className="flex gap-2">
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
          </div>
        </div>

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
                <Link
                  to={`/restaurants/${r.id}`}
                  className={`group block cursor-pointer overflow-hidden clay transition-shadow duration-200 hover:shadow-lg ${
                    !r.open ? 'opacity-70' : ''
                  }`}
                >
                  <div className={`relative flex h-44 items-end overflow-hidden bg-gradient-to-br p-4 ${r.tone}`}>
                    {restaurantPhoto[r.id] && <img src={photo(restaurantPhoto[r.id], 700)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" aria-hidden="true" />
                    <span className="relative font-display text-2xl font-bold text-white drop-shadow">{pick(r.name)}</span>
                    <span
                      className={`absolute right-3 top-3 rounded-full px-2.5 py-1 text-xs font-bold ${
                        r.open ? 'bg-white text-success' : 'bg-black/60 text-white'
                      }`}
                    >
                      {r.open ? t('dir_open') : t('dir_closed')}
                    </span>
                  </div>
                  <div className="p-4">
                    <p className="font-semibold">{pick(r.cuisine)}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                      <MapPin size={14} aria-hidden="true" /> {pick(r.area)}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                      <span className="flex items-center gap-1 font-semibold">
                        <Star size={15} className="fill-accent text-accent" aria-hidden="true" /> {r.rating}
                      </span>
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <Clock size={15} aria-hidden="true" /> {r.eta} {t('minutes')}
                      </span>
                      {r.takeaway && (
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <ShoppingBag size={15} aria-hidden="true" /> {t('dir_takeaway')}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
        {list.length === 0 && <p className="mt-10 text-center text-muted-foreground">{t('dir_empty')}</p>}
      </main>
    </div>
  )
}
