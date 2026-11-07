import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Check, ChevronDown, Clock3, Menu, MousePointer2, QrCode, Search, ShoppingBag, Store, UtensilsCrossed } from 'lucide-react'
import { Logo, LangToggle, Button } from '../components/ui'
import RestaurantMenu from '../components/RestaurantMenu'
import GuestAccountMenu from '../components/GuestAccountMenu'
import AdBanner from '../components/AdBanner'
import PublicFooter from '../components/PublicFooter'
import GuestThemeToggle, { useGuestTheme } from '../components/GuestThemeToggle'
import { demoDirectory } from '../lib/platform'
import { useLang, formatETB } from '../lib/i18n'
import { useStore } from '../lib/store'
import { backendOn } from '../lib/odoo'
import { demoRestaurantId, liveRestaurant, seedMenu, photo, photoOf, restaurants } from '../lib/data'
import { prefetch } from '../routes/prefetch'
import platter from '../assets/guest/platter.webp'
import burgerPizza from '../assets/guest/burger-pizza.webp'
import coffee from '../assets/guest/coffee.webp'
import mojito from '../assets/guest/mojito.webp'
import caramel from '../assets/guest/caramel.webp'

const SHOWN = 6
// What the "how it works" pictures show: the demo restaurant and two of its dishes
const DEMO_PLACE = restaurants.find((r) => r.id === demoRestaurantId)
const STEP_DISHES = seedMenu().filter((d) => d.photo && ['doro-wat', 'special-tibs'].includes(d.id))
// What the hero's caption names under the platter
const HERO_DISH = { name: { en: 'Special Kitfo', am: 'ስፔሻል ክትፎ' }, price: 1800 }
const TRUST = ['home_trust_account', 'home_trust_pickup', 'home_trust_lang']
const STEPS = [
  [Store, 'home_step1'],
  [UtensilsCrossed, 'home_step2'],
  [ShoppingBag, 'home_step3'],
]

const FOOD_STORIES = [
  [burgerPizza, 'home_crave_fast', 'home_story_fast'],
  [coffee, 'home_crave_coffee', 'home_story_coffee'],
  [mojito, 'home_crave_fresh', 'home_story_fresh'],
  [caramel, 'home_crave_iced', 'home_story_iced'],
  ...seedMenu()
    .filter((item) => ['doro-wat', 'special-tibs', 'beyaynetu', 'shiro', 'spris'].includes(item.id) && item.photo)
    .map((item) => [item.photo, item.name, item.desc]),
]

// One thing to eat or drink: its photo, its name and a line about it. Cut-out product shots sit on a
// soft tint; dish photos fill the card.
function FoodTile({ item, index, big }) {
  const { t, pick } = useLang()
  const reduce = useReducedMotion()
  const [src, titleContent, descriptionContent] = item
  const product = typeof titleContent === 'string'
  const title = product ? t(titleContent) : pick(titleContent)
  const description = typeof descriptionContent === 'string' ? t(descriptionContent) : pick(descriptionContent)
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 18 }}
      whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: reduce ? 0 : 0.45, delay: reduce ? 0 : (index % 4) * 0.07, ease: [0.22, 1, 0.36, 1] }}
      className={`min-w-0 ${big ? 'sm:col-span-2 lg:row-span-2' : ''}`}
    >
      <Link
        to="/restaurants"
        className="food-tile group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors duration-150 hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className={`relative block min-h-0 flex-1 overflow-hidden ${big ? 'min-h-64 lg:min-h-0' : 'min-h-40 lg:min-h-0'} ${product ? 'food-tile-tint bg-[#eaf1ec]' : 'bg-muted'}`}>
          <img
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            className={`absolute inset-0 h-full w-full ${product ? 'object-contain p-5' : 'object-cover'}`}
          />
        </span>
        <span className="flex items-end justify-between gap-3 p-4 sm:p-5">
          <span className="min-w-0">
            <span className={`block font-display font-semibold leading-tight text-foreground ${big ? 'text-2xl sm:text-3xl' : 'text-lg'}`}>{title}</span>
            <span className={`mt-1 text-sm leading-snug text-muted-foreground ${big ? 'line-clamp-2 max-w-md' : 'line-clamp-1'}`}>{description}</span>
          </span>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted text-foreground transition-colors group-hover:bg-primary group-hover:text-white">
            <ArrowRight size={16} aria-hidden="true" />
          </span>
        </span>
      </Link>
    </motion.li>
  )
}

// What guests can order, at a glance: one big favourite and the rest around it
function FoodExperience() {
  const { t } = useLang()
  return (
    <section id="food-experience" aria-labelledby="food-heading" className="bg-background py-14 sm:py-18 lg:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h2 id="food-heading" className="font-display text-3xl font-semibold sm:text-4xl">{t('home_food_title')}</h2>
            <p className="mt-3 text-lg text-muted-foreground">{t('home_food_sub')}</p>
          </div>
          <Link to="/restaurants" className="featured-accent inline-flex min-h-11 items-center gap-2 rounded-xl px-1 font-semibold text-primary hover:underline">
            {t('home_see_all')} <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:auto-rows-[16.5rem] lg:grid-cols-4 lg:gap-5">
          {FOOD_STORIES.map((item, index) => (
            <FoodTile key={index} item={item} index={index} big={index === 0} />
          ))}
        </ul>
      </div>
    </section>
  )
}

// Small moving pictures of each step, drawn from the app itself: a restaurant being picked, dishes
// going into the basket, an order getting ready. They loop while on screen and stay still for anyone
// who asks for less motion.
function StepPicture({ step, play }) {
  const { t, pick, lang } = useLang()
  const frame = 'relative flex h-40 items-center justify-center overflow-hidden rounded-2xl border border-border bg-background p-4'
  // Keyframes that loop every few seconds, or nothing at all when the picture should rest
  const loop = (animate, times, duration = 4) => (play ? { animate, transition: { duration, times, repeat: Infinity, ease: 'easeInOut' } } : {})

  if (step === 0)
    return (
      <div className={frame} aria-hidden="true">
        <div className="absolute right-6 top-7 h-20 w-16 rotate-6 rounded-xl border border-dashed border-border bg-card/60" />
        <motion.div {...loop({ y: [0, -6, 0, 0], rotate: [-3, -2, -3, -3], scale: [1, 1, 0.97, 1] }, [0, 0.35, 0.5, 1], 3.2)} className="relative w-44 -rotate-3 overflow-hidden rounded-xl border border-border bg-card shadow-md">
          <img loading="lazy" decoding="async" src={photo(photoOf(demoRestaurantId), 480)} alt="" className="h-16 w-full object-cover" />
          <div className="space-y-1.5 p-2.5">
            <p className="truncate text-xs font-bold text-foreground">{pick(DEMO_PLACE.name)}</p>
            <p className="flex items-center gap-1 text-[10px] font-semibold text-success">
              <motion.span {...loop({ scale: [1, 1.6, 1], opacity: [1, 0.5, 1] }, [0, 0.5, 1], 1.6)} className="h-1.5 w-1.5 rounded-full bg-success" /> {t('dir_open')}
            </p>
          </div>
        </motion.div>
        {/* A finger tapping the restaurant (only while the picture moves) */}
        {play && (
        <motion.span {...loop({ x: [46, 0, 0, 46], y: [40, 4, 4, 40], opacity: [0, 1, 1, 0] }, [0, 0.35, 0.6, 1], 3.2)} className="absolute left-1/2 top-1/2 text-foreground">
          <motion.span {...loop({ scale: [0, 0, 1.8, 1.8], opacity: [0, 0, 0.45, 0] }, [0, 0.42, 0.55, 0.7], 3.2)} className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-primary" />
          <MousePointer2 size={22} className="relative fill-white drop-shadow" />
        </motion.span>
        )}
      </div>
    )

  if (step === 1)
    return (
      <div className={frame} aria-hidden="true">
        <div className="w-52 space-y-2 rounded-xl border border-border bg-card p-3 shadow-md">
          {STEP_DISHES.map((d, i) => (
            <motion.div key={d.id} {...loop({ opacity: [0, 0, 1, 1, 0], x: [-14, -14, 0, 0, 0] }, [0, 0.1 + i * 0.18, 0.22 + i * 0.18, 0.9, 1])} className="flex items-center gap-2">
              <img loading="lazy" decoding="async" src={d.photo} alt="" className="h-8 w-8 rounded-lg object-cover" />
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">{pick(d.name)}</span>
              <span className="step-accent tabular text-[11px] font-bold text-primary">{formatETB(d.price, lang)}</span>
            </motion.div>
          ))}
          <motion.div {...loop({ scale: [1, 1, 0.93, 1.03, 1, 1] }, [0, 0.6, 0.66, 0.72, 0.78, 1])} className="mt-1 flex h-8 items-center justify-center gap-1.5 rounded-lg bg-primary text-[11px] font-bold text-white">
            <ShoppingBag size={13} /> {t('home_step_send')}
          </motion.div>
        </div>
      </div>
    )

  return (
    <div className={frame} aria-hidden="true">
      <div className="w-48 rounded-xl border border-border bg-card p-3 text-center shadow-md">
        <motion.span {...loop({ scale: [0.4, 0.4, 1.15, 1, 1, 0.4], opacity: [0, 0, 1, 1, 1, 0] }, [0, 0.55, 0.64, 0.7, 0.92, 1])} className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-primary text-white">
          <Check size={20} strokeWidth={2.5} />
        </motion.span>
        <motion.p {...loop({ opacity: [0, 0, 1, 1, 0] }, [0, 0.62, 0.7, 0.92, 1])} className="mt-2 text-xs font-bold text-foreground">
          {t('home_card_ready')}
        </motion.p>
        {/* The order moving along: accepted, cooking, ready, collected */}
        <div className="mt-2.5 flex gap-1">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <motion.span {...loop({ scaleX: [0, 0, 1, 1, 0] }, [0, i * 0.13, i * 0.13 + 0.12, 0.92, 1])} className="block h-full origin-left rounded-full bg-primary" />
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

function CustomerJourney() {
  const { t } = useLang()
  const reduce = useReducedMotion()
  const steps = useRef(null)
  // The pictures show each step as a still from the app; nothing loops
  const play = false
  return (
    <section id="how-it-works" className="border-y border-border bg-background py-14 sm:py-18 lg:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="font-display text-3xl font-semibold sm:text-4xl">{t('home_steps')}</h2>
          <p className="mt-3 text-lg text-muted-foreground">{t('home_easy_title')}</p>
        </div>
        {/* Three steps side by side, with an arrow from one to the next */}
        <ol ref={steps} className="mt-10 grid gap-5 lg:grid-cols-3 lg:gap-6">
          {STEPS.map(([, key], index) => (
            <motion.li
              key={key}
              initial={reduce ? false : { opacity: 0, y: 16 }}
              whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: reduce ? 0 : 0.35, delay: reduce ? 0 : index * 0.05, ease: [0.22, 1, 0.36, 1] }}
              className="relative"
            >
              <article className="flex h-full flex-col rounded-2xl border border-border bg-card p-3">
                <StepPicture step={index} play={play} />
                <div className="flex items-baseline gap-3 px-2 pb-2 pt-4">
                  <span className="tabular w-5 shrink-0 font-mono text-sm text-muted-foreground"><span className="sr-only">{t('home_step_n')} </span>{index + 1}</span>
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-semibold text-foreground">{t(`${key}_t`)}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t(`${key}_d`)}</p>
                  </div>
                </div>
              </article>
            </motion.li>
          ))}
        </ol>
      </div>
    </section>
  )
}

// For someone at home: find a restaurant, order, and pick it up
export default function GuestHome() {
  const [darkTheme, toggleTheme] = useGuestTheme()
  const { t, pick, lang } = useLang()
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const { branches, branchesAt, loadBranches, menu } = useStore()
  const [query, setQuery] = useState('')
  const [expandedBenefit, setExpandedBenefit] = useState(null)
  const searchInput = useRef(null)
  const benefits = [
    [Store, 'home_benefit1'],
    [UtensilsCrossed, 'home_benefit2'],
    [ShoppingBag, 'home_benefit3'],
    [Clock3, 'home_benefit4'],
    [QrCode, 'home_table'],
  ]
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  useEffect(() => void loadBranches(), [])
  // Most guests go on to the directory or a restaurant's menu
  useEffect(() => prefetch(() => import('./Directory'), () => import('./RestaurantOrder')), [])

  const all = backendOn ? branches.map(liveRestaurant) : demoDirectory()
  const ordering = (r) => r.open && r.takeaway && (backendOn || r.id === demoRestaurantId)
  // Those taking orders come first
  const list = [...all].sort((a, b) => ordering(b) - ordering(a)).slice(0, SHOWN)
  // A taste of the demo restaurant's menu for its card: dishes with photos that can be ordered
  const dishes = menu.filter((d) => d.available !== false && d.photo)
  const search = (e) => {
    e.preventDefault()
    navigate(`/restaurants${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''}`)
  }

  return (
    <div className={`guest min-h-dvh ${darkTheme ? 'guest-dark' : ''}`}>
      <header className="glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="relative mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
          <span className="guest-home-logo"><Logo /></span>
          <nav aria-label={t('home_main_nav')} className="absolute left-1/2 hidden -translate-x-1/2 items-center justify-center gap-1 lg:flex">
            <a href="#restaurants-nearby" className="rounded-lg px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-white/70 hover:text-primary">{t('nav_restaurants')}</a>
            <a href="#food-experience" className="rounded-lg px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-white/70 hover:text-primary">{t('nav_menus')}</a>
            <a href="#how-it-works" className="rounded-lg px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-white/70 hover:text-primary">{t('home_steps')}</a>
          </nav>
          <div className="guest-home-controls flex items-center gap-2">
            <button
              type="button"
              aria-label={t('dir_search')}
              onClick={() => {
                searchInput.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
                searchInput.current?.focus({ preventScroll: true })
              }}
              className="guest-home-search-trigger guest-nav-link inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 text-sm font-semibold text-foreground transition-colors hover:bg-white/70 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-3"
            >
              <Search size={18} aria-hidden="true" />
            </button>
            <details className="relative lg:hidden">
              <summary aria-label={t('home_main_nav')} className="guest-menu-toggle grid h-11 w-11 cursor-pointer list-none place-items-center rounded-lg border border-border bg-white/60 text-foreground hover:bg-white [&::-webkit-details-marker]:hidden">
                <Menu size={19} aria-hidden="true" />
              </summary>
              <nav aria-label={t('home_main_nav')} className="guest-mobile-nav absolute right-0 top-full z-[60] mt-2 flex min-w-48 flex-col rounded-xl border border-border bg-white p-1.5 text-foreground shadow-lg">
                <a href="#restaurants-nearby" className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold hover:bg-muted">{t('nav_restaurants')}</a>
                <a href="#food-experience" className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold hover:bg-muted">{t('nav_menus')}</a>
                <a href="#how-it-works" className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold hover:bg-muted">{t('home_steps')}</a>
              </nav>
            </details>
            <GuestThemeToggle dark={darkTheme} onToggle={toggleTheme} />
            <LangToggle className="guest-home-language" />
            <GuestAccountMenu />
            <Button as={Link} to="/restaurants" size="sm" className="guest-home-start max-[430px]:h-10 max-[430px]:w-10 max-[430px]:px-0">
              <span className="max-[430px]:sr-only">{t('home_get_started')}</span>
              <ArrowRight size={17} aria-hidden="true" className="hidden max-[430px]:block" />
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* The hero: what RMG does and the search on a calm background, the food as a whole plate beside it */}
        <section className="guest-hero relative isolate overflow-hidden bg-background">
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(rgb(23_63_53/0.08)_1px,transparent_1.5px)] [background-size:22px_22px]" />
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-14 pt-10 sm:px-6 sm:pt-14 lg:min-h-[min(44rem,calc(100svh-4rem))] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-14 lg:py-16">
            <motion.div initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduce ? 0 : 0.4 }} className="min-w-0">
              <h1 className="max-w-[15ch] text-balance font-display text-[clamp(2.4rem,4.6vw,4.25rem)] font-semibold leading-[1.05] tracking-[-0.03em] text-foreground">{t('home_title')}</h1>
              <p className="mt-5 max-w-[34rem] text-lg leading-relaxed text-muted-foreground">{t('home_sub')}</p>
              <form onSubmit={search} role="search" className="mt-8 flex w-full min-w-0 max-w-[36rem] flex-col gap-3 sm:flex-row sm:items-stretch">
                <label className="relative min-w-0 flex-1">
                  <span className="sr-only">{t('dir_search')}</span>
                  <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <input
                    ref={searchInput}
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('dir_search')}
                    className="guest-home-search h-14 w-full min-w-0 rounded-xl border border-border bg-card pl-11 pr-4 text-base text-foreground shadow-sm outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                </label>
                <Button type="submit" size="lg" className="w-full rounded-xl sm:w-auto sm:min-w-44">
                  {t('home_find')} <ArrowRight size={18} aria-hidden="true" />
                </Button>
              </form>
              <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
                {TRUST.map((key) => (
                  <li key={key} className="inline-flex items-center gap-2">
                    <Check size={16} aria-hidden="true" />
                    {t(key)}
                  </li>
                ))}
              </ul>
            </motion.div>

            {/* The platter, whole, as the one picture on the page; under it, what it is and what it costs */}
            <figure className="mx-auto w-full max-w-[22rem] sm:max-w-[30rem] lg:max-w-[34rem]">
              <motion.img
                src={platter}
                alt=""
                width={760}
                height={756}
                fetchPriority="high"
                loading="eager"
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduce ? 0 : 0.4, ease: [0.22, 1, 0.36, 1] }}
                className="aspect-square w-full rounded-full object-cover shadow-[0_24px_48px_-24px_rgb(12_24_20/0.35)]"
              />
              {HERO_DISH && (
                <figcaption className="mt-5 flex items-center justify-center gap-3 text-sm">
                  <span className="font-semibold text-foreground">{pick(HERO_DISH.name)}</span>
                  <span className="hero-accent tabular text-primary">{formatETB(HERO_DISH.price, lang)}</span>
                  <span className="inline-flex items-center gap-1 text-muted-foreground"><Clock3 size={14} aria-hidden="true" /> {t('home_card_time')}</span>
                </figcaption>
              )}
            </figure>
          </div>
        </section>

        <section id="restaurants-nearby" className="border-y border-border bg-background py-12 sm:py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4 sm:mb-9">
              <div className="max-w-2xl">
                <h2 className="font-display text-3xl font-semibold leading-tight sm:text-4xl">{t('home_open')}</h2>
                <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">{t('home_restaurants_sub')}</p>
              </div>
              <Link to="/restaurants" className="featured-accent inline-flex min-h-11 items-center gap-2 rounded-xl px-1 font-semibold text-primary hover:underline">
                {t('home_see_all')} <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </div>
            {backendOn && !branchesAt ? (
              <p role="status" className="rounded-xl border border-border bg-white p-5 text-muted-foreground">{t('loading')}</p>
            ) : list.length === 0 ? (
              <p className="rounded-xl border border-border bg-white p-5 text-muted-foreground">{t('home_empty')}</p>
            ) : (
              <RestaurantMenu list={list} dishesFor={(r) => (r.id === demoRestaurantId ? dishes : [])} />
            )}
          </div>
        </section>

        <AdBanner />

        <section className="border-y border-border bg-background py-14 text-foreground sm:py-16">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-16">
            <div className="max-w-md">
              <h2 className="font-display text-3xl font-semibold leading-tight sm:text-4xl">{t('home_benefits_title')}</h2>
              <p className="mt-3 text-lg text-muted-foreground">{t('home_benefits_sub')}</p>
            </div>
            <ul className="divide-y divide-border border-y border-border">
              {benefits.map(([Icon, key], i) => {
                const isExpanded = expandedBenefit === i
                return (
                  <li key={key}>
                    <button type="button" aria-expanded={isExpanded} aria-controls={`guest-benefit-detail-${i}`} onClick={() => setExpandedBenefit(isExpanded ? null : i)} className="flex w-full cursor-pointer items-start gap-4 py-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                      <Icon size={18} strokeWidth={1.75} className="mt-1 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-display text-lg font-semibold">{t(`${key}_t`)}</span>
                        <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{t(`${key}_d`)}</span>
                      </span>
                      <span className="sr-only">{isExpanded ? t('home_benefit_less') : t('home_benefit_more')}</span>
                      <ChevronDown size={18} className={`mt-1 shrink-0 text-muted-foreground transition-transform duration-150 ${isExpanded ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </button>
                    <AnimatePresence initial={false}>
                      {isExpanded && <motion.p id={`guest-benefit-detail-${i}`} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }} className="-mt-2 pb-5 pl-[2.125rem] pr-8 text-sm leading-relaxed text-muted-foreground">
                        {t(`${key}_more`)}
                      </motion.p>}
                    </AnimatePresence>
                  </li>
                )
              })}
            </ul>
          </div>
        </section>

        <CustomerJourney />

        <FoodExperience />


      </main>

      <PublicFooter />
    </div>
  )
}
