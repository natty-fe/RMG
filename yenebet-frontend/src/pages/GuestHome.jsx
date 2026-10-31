import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, QrCode, Search, ShoppingBag, Store, UtensilsCrossed } from 'lucide-react'
import { Logo, LangToggle, Button } from '../components/ui'
import { Tibeb } from '../components/Mesob'
import RestaurantCard from '../components/RestaurantCard'
import AdBanner from '../components/AdBanner'
import { demoDirectory } from '../lib/platform'
import { useLang } from '../lib/i18n'
import { useStore } from '../lib/store'
import { backendOn } from '../lib/odoo'
import { demoRestaurantId, liveRestaurant } from '../lib/data'
import platter from '../assets/guest/platter.webp'
import burgerPizza from '../assets/guest/burger-pizza.webp'
import coffee from '../assets/guest/coffee.webp'
import mojito from '../assets/guest/mojito.webp'
import caramel from '../assets/guest/caramel.webp'

const SHOWN = 6
const STEPS = [
  [Store, 'home_step1'],
  [UtensilsCrossed, 'home_step2'],
  [ShoppingBag, 'home_step3'],
]

const CRAVINGS = [
  [platter, 'home_crave_ethiopian'],
  [burgerPizza, 'home_crave_fast'],
  [coffee, 'home_crave_coffee'],
  [mojito, 'home_crave_fresh'],
  [caramel, 'home_crave_iced'],
]

// One drink drifting gently, each at its own pace
function Floating({ src, className, delay = 0, alt = '' }) {
  return (
    <motion.img
      src={src}
      alt={alt}
      loading="eager"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: [0, -9, 0] }}
      transition={{ opacity: { duration: 0.6, delay }, y: { duration: 5, delay, repeat: Infinity, ease: 'easeInOut' } }}
      className={`absolute drop-shadow-[0_18px_22px_rgb(43_10_10/0.28)] ${className}`}
    />
  )
}

// The table: a shared Ethiopian platter, slowly turning, with something to drink beside it
function Spread() {
  const { t } = useLang()
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[21rem] sm:max-w-md lg:max-w-lg">
      <div className="absolute inset-[3%] rounded-full bg-[radial-gradient(circle,#fde68a_0,transparent_70%)] opacity-70" aria-hidden="true" />
      <motion.img
        src={platter}
        alt={t('home_photo_alt')}
        initial={{ opacity: 0, scale: 0.88 }}
        animate={{ opacity: 1, scale: 1, rotate: 360 }}
        transition={{ opacity: { duration: 0.7 }, scale: { duration: 0.7 }, rotate: { duration: 160, ease: 'linear', repeat: Infinity } }}
        className="absolute inset-[9%] h-[82%] w-[82%] rounded-full object-contain drop-shadow-[0_24px_30px_rgb(43_10_10/0.3)]"
      />
      <Floating src={coffee} delay={0.25} className="-left-[3%] top-[3%] w-[36%]" />
      <Floating src={mojito} delay={0.45} className="-right-[1%] top-[28%] w-[24%]" />
      <Floating src={caramel} delay={0.65} className="bottom-0 left-[1%] w-[21%]" />
    </div>
  )
}

// For someone at home: find a restaurant, order, and pick it up
export default function GuestHome() {
  const { t } = useLang()
  const navigate = useNavigate()
  const { branches, branchesAt, loadBranches } = useStore()
  const [query, setQuery] = useState('')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  useEffect(() => void loadBranches(), [])

  const all = backendOn ? branches.map(liveRestaurant) : demoDirectory()
  const ordering = (r) => r.open && r.takeaway && (backendOn || r.id === demoRestaurantId)
  // Those taking orders come first
  const list = [...all].sort((a, b) => ordering(b) - ordering(a)).slice(0, SHOWN)
  const search = (e) => {
    e.preventDefault()
    navigate(`/restaurants${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`)
  }

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <LangToggle />
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-8 px-4 pb-14 pt-6 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:pb-20 lg:pt-10">
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <h1 className="text-balance font-display text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">{t('home_title')}</h1>
            <p className="mt-4 max-w-lg text-lg text-muted-foreground">{t('home_sub')}</p>
            <form onSubmit={search} role="search" className="mt-7 flex max-w-lg flex-col gap-2 sm:flex-row">
              <label className="relative flex-1">
                <span className="sr-only">{t('dir_search')}</span>
                <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('dir_search')}
                  className="clay-inset h-14 w-full rounded-2xl border-0 pl-11 pr-4 outline-none focus:ring-4 focus:ring-primary/15"
                />
              </label>
              <Button type="submit" size="lg">
                {t('home_find')} <ArrowRight size={18} aria-hidden="true" />
              </Button>
            </form>
          </motion.div>
          <Spread />
        </section>

        <AdBanner />

        <section className="overflow-hidden bg-[#2b0a0a] py-12 text-white">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="font-display text-3xl font-bold">{t('home_crave')}</h2>
            <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {CRAVINGS.map(([src, key]) => (
                <li key={key} className="last:col-span-2 sm:last:col-span-1">
                  <Link to="/restaurants" className="group flex h-full flex-col items-center rounded-3xl bg-white/5 p-4 text-center transition-colors hover:bg-white/10">
                    <img src={src} alt="" loading="lazy" className="h-32 w-full object-contain drop-shadow-xl transition-transform duration-300 group-hover:scale-105" />
                    <span className="mt-3 font-semibold">{t(key)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <Tibeb />

        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 className="font-display text-3xl font-bold">{t('home_open')}</h2>
          {backendOn && !branchesAt ? (
            <p role="status" className="mt-6 text-muted-foreground">
              {t('loading')}
            </p>
          ) : list.length === 0 ? (
            <p className="mt-6 text-muted-foreground">{t('home_empty')}</p>
          ) : (
            <ul className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((r) => (
                <li key={r.id}>
                  <RestaurantCard r={r} />
                </li>
              ))}
            </ul>
          )}
          {all.length > 0 && (
            <div className="mt-8 text-center">
              <Button as={Link} to="/restaurants" variant="secondary">
                {t('home_all')} <ArrowRight size={18} aria-hidden="true" />
              </Button>
            </div>
          )}
        </section>

        <section className="bg-muted py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="font-display text-3xl font-bold">{t('home_steps')}</h2>
            <ol className="mt-7 grid gap-6 md:grid-cols-3">
              {STEPS.map(([Icon, key], i) => (
                <li key={key} className="flex gap-4">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary text-on-primary" aria-hidden="true">
                    <Icon size={22} />
                  </span>
                  <div>
                    <h3 className="font-bold">
                      {i + 1}. {t(`${key}_t`)}
                    </h3>
                    <p className="mt-1 text-muted-foreground">{t(`${key}_d`)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-10 sm:px-6">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent" aria-hidden="true">
            <QrCode size={22} />
          </span>
          <p>
            <b className="block">{t('home_table_t')}</b>
            <span className="text-muted-foreground">{t('home_table_d')}</span>
          </p>
        </section>
      </main>

      <footer className="bg-card">
        <Tibeb />
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm sm:px-6">
          <span className="text-muted-foreground">{t('home_footer')}</span>
          <Link to="/staff" className="inline-flex min-h-11 items-center font-semibold hover:text-primary">
            {t('nav_staff')}
          </Link>
        </div>
      </footer>
    </div>
  )
}
