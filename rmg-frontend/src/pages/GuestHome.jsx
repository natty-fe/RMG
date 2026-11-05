import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'framer-motion'
import { ArrowDown, ArrowRight, Check, Clock3, Menu, QrCode, Search, ShoppingBag, Store, UtensilsCrossed } from 'lucide-react'
import { Logo, LangToggle, Button } from '../components/ui'
import RestaurantCard from '../components/RestaurantCard'
import GuestAccountMenu from '../components/GuestAccountMenu'
import AdBanner from '../components/AdBanner'
import PublicFooter from '../components/PublicFooter'
import GuestThemeToggle, { useGuestTheme } from '../components/GuestThemeToggle'
import { demoDirectory } from '../lib/platform'
import { useLang } from '../lib/i18n'
import { useStore } from '../lib/store'
import { backendOn } from '../lib/odoo'
import { demoRestaurantId, liveRestaurant, seedMenu } from '../lib/data'
import { prefetch } from '../routes/prefetch'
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

const FOOD_STORIES = [
  [burgerPizza, 'home_crave_fast', 'home_story_fast'],
  [coffee, 'home_crave_coffee', 'home_story_coffee'],
  [mojito, 'home_crave_fresh', 'home_story_fresh'],
  [caramel, 'home_crave_iced', 'home_story_iced'],
  ...seedMenu()
    .filter((item) => ['doro-wat', 'special-tibs', 'beyaynetu', 'shiro', 'spris'].includes(item.id) && item.photo)
    .map((item) => [item.photo, item.name, item.desc]),
]

function JourneyVisual({ Icon }) {
  return (
    <div className="grid aspect-square w-[4.5rem] shrink-0 place-items-center rounded-xl border border-border bg-background sm:w-20" aria-hidden="true">
      <span className="grid h-10 w-10 place-items-center rounded-lg bg-primary text-white sm:h-12 sm:w-12">
        <Icon size={22} />
      </span>
    </div>
  )
}

function FoodMoment({ item, index, t, pick }) {
  const reduce = useReducedMotion()
  const moment = useRef(null)
  const { scrollYProgress } = useScroll({ target: moment, offset: ['start end', 'end start'] })
  // The card turns into view, then rests front-facing while its photo is in focus.
  const settle = [0, 0.94, 0.98, 1]
  const rotateY = useTransform(scrollYProgress, settle, [reduce ? -35 : -125, 0, 0, 0])
  const rotateX = useTransform(scrollYProgress, settle, [reduce ? -6 : -12, 0, 0, 0])
  const x = useTransform(scrollYProgress, settle, [reduce ? 0 : -28, 0, 0, 0])
  const rotateZ = useTransform(scrollYProgress, settle, [reduce ? -7 : -14, 0, 0, 0])
  const scale = useTransform(scrollYProgress, settle, [reduce ? 1 : 0.88, 1, 1, 1])
  const [src, titleContent, descriptionContent] = item
  const title = typeof titleContent === 'string' ? t(titleContent) : pick(titleContent)
  const description = typeof descriptionContent === 'string' ? t(descriptionContent) : pick(descriptionContent)
  return (
    <section ref={moment} className="border-b border-border bg-background py-7 sm:py-9" aria-label={title}>
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 sm:px-6 sm:gap-5">
        <div className="w-full max-w-3xl">
          <p className="text-sm font-bold uppercase tracking-[0.14em] text-accent">{String(index + 1).padStart(2, '0')} · {t('home_story_heading')}</p>
          <h3 className="mt-3 text-balance font-display text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">{title}</h3>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-muted-foreground sm:text-lg">{description}</p>
        </div>
        <div className="food-image-scene w-full">
          <motion.div style={{ x, rotateX, rotateY, rotateZ, scale, transformStyle: 'preserve-3d' }} className="food-image-card">
            <Link to="/restaurants" aria-label={t('home_all')} title={t('home_all')} className="food-image-face food-image-front">
              <img src={src} alt={title} loading="lazy" decoding="async" />
            </Link>
            <div className="food-image-face food-image-back" aria-hidden="true" />
          </motion.div>
        </div>
      </div>
    </section>
  )
}

function FoodExperience() {
  const { t, pick } = useLang()
  return (
    <section id="food-experience" aria-label={t('nav_menus')}>
      <div className="mx-auto max-w-6xl px-4 pb-2 pt-12 sm:px-6 sm:pt-16">
        <p className="text-sm font-bold uppercase tracking-[0.14em] text-accent">{t('home_story_heading')}</p>
      </div>
      {FOOD_STORIES.map((item, index) => <FoodMoment key={item[0]} item={item} index={index} t={t} pick={pick} />)}
    </section>
  )
}

function CustomerJourney() {
  const { t } = useLang()
  const reduce = useReducedMotion()
  const timeline = useRef(null)
  const [active, setActive] = useState(0)
  const { scrollYProgress } = useScroll({ target: timeline, offset: ['start 65%', 'end 35%'] })
  useMotionValueEvent(scrollYProgress, 'change', (value) => {
    const next = Math.min(STEPS.length - 1, Math.floor(value * STEPS.length))
    setActive((current) => current === next ? current : next)
  })
  return (
    <section id="how-it-works" className="border-y border-border bg-background py-14 sm:py-18 lg:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-sm font-bold uppercase tracking-[0.16em] text-accent">{t('home_easy_title')}</p>
          <h2 className="mt-3 font-display text-3xl font-bold sm:text-4xl">{t('home_steps')}</h2>
          <p className="mt-3 text-lg text-muted-foreground">{t('home_benefits_sub')}</p>
        </div>
        <div ref={timeline} className="relative mt-8 max-w-4xl pl-1 lg:mt-10">
          <div className="absolute bottom-8 left-6 top-8 w-[3px] -translate-x-1/2 overflow-hidden rounded-full bg-primary/15" aria-hidden="true">
            <motion.div className="h-full w-full origin-top rounded-full bg-primary" style={{ scaleY: scrollYProgress }} />
          </div>
          <ol className="relative space-y-4">
            {STEPS.map(([Icon, key], index) => (
              <motion.li key={key} initial={reduce ? false : { opacity: 0, y: 12 }} whileInView={reduce ? undefined : { opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.25 }} transition={{ duration: reduce ? 0 : 0.25 }} aria-current={active === index ? 'step' : undefined} className="grid min-h-40 grid-cols-[3rem_minmax(0,1fr)] items-center gap-4 sm:min-h-44 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-6">
                <motion.span animate={{ backgroundColor: index <= active ? 'var(--color-primary)' : 'var(--color-card)', color: index <= active ? '#fff' : 'var(--color-muted-foreground)' }} transition={{ duration: reduce ? 0 : 0.2 }} className="z-10 grid h-12 w-12 place-items-center rounded-full border-4 border-background shadow-sm sm:h-14 sm:w-14"><Icon size={20} aria-hidden="true" /></motion.span>
                <motion.article animate={{ borderColor: active === index ? 'var(--color-primary)' : 'var(--color-border)' }} transition={{ duration: reduce ? 0 : 0.2 }} className="grid min-h-36 grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-3 rounded-xl border bg-white p-4 sm:min-h-40 sm:grid-cols-[minmax(0,1fr)_5rem] sm:gap-5 sm:p-5">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-[0.12em] text-accent">0{index + 1}</p>
                    <h3 className="mt-1 font-display text-xl font-bold">{t(`${key}_t`)}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">{t(`${key}_d`)}</p>
                  </div>
                  <JourneyVisual Icon={Icon} />
                </motion.article>
              </motion.li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}

// For someone at home: find a restaurant, order, and pick it up
export default function GuestHome() {
  const [darkTheme, toggleTheme] = useGuestTheme()
  const { t } = useLang()
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const { branches, branchesAt, loadBranches } = useStore()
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
        <section className="relative isolate flex min-h-[min(46rem,calc(100svh-4rem))] items-center overflow-hidden bg-primary max-[640px]:min-h-[min(42rem,calc(100svh-4rem))]">
          <motion.img
            src={platter}
            alt=""
            aria-hidden="true"
            width={760}
            height={756}
            fetchPriority="high"
            loading="eager"
            initial={reduce ? false : { scale: 1.035 }}
            animate={{ scale: 1 }}
            transition={{ duration: reduce ? 0 : 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 -z-20 h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(12,24,20,0.84)_0%,rgba(12,24,20,0.68)_38%,rgba(12,24,20,0.3)_68%,rgba(12,24,20,0.08)_100%)] max-md:bg-[linear-gradient(90deg,rgba(12,24,20,0.78)_0%,rgba(12,24,20,0.58)_58%,rgba(12,24,20,0.24)_100%)]" aria-hidden="true" />
          <motion.div initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduce ? 0 : 0.35 }} className="mx-auto w-full min-w-0 max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:py-20">
            <div className="max-w-3xl">
              <h1 className="max-w-[14ch] text-balance font-display text-[clamp(2.6rem,4.5vw,4.75rem)] font-bold leading-[1.06] tracking-[-0.035em] text-white">{t('home_title')}</h1>
              <p className="mt-5 max-w-[38rem] text-lg leading-relaxed text-white/90 sm:text-xl">{t('home_sub')}</p>
            </div>
            <form onSubmit={search} role="search" className="mt-7 flex w-full min-w-0 max-w-[42rem] flex-col gap-3 sm:flex-row sm:items-stretch">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">{t('dir_search')}</span>
                <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <input
                  ref={searchInput}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('dir_search')}
                  className="guest-home-search h-14 w-full min-w-0 rounded-xl border border-border bg-white pl-11 pr-4 text-base text-foreground shadow-sm outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
              </label>
              <Button type="submit" size="lg" className="w-full rounded-xl sm:w-auto sm:min-w-44">
                {t('home_find')} <ArrowRight size={18} aria-hidden="true" />
              </Button>
            </form>
          </motion.div>
        </section>

        <section id="restaurants-nearby" className="border-y border-border bg-background py-12 sm:py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-7 max-w-2xl sm:mb-9">
              <h2 className="mt-2 font-display text-3xl font-bold leading-tight sm:text-4xl">{t('home_open')}</h2>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">{t('home_restaurants_sub')}</p>
            </div>
            {backendOn && !branchesAt ? (
              <p role="status" className="rounded-xl border border-border bg-white p-5 text-muted-foreground">{t('loading')}</p>
            ) : list.length === 0 ? (
              <p className="rounded-xl border border-border bg-white p-5 text-muted-foreground">{t('home_empty')}</p>
            ) : (
              <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((r) => (
                  <li key={r.id} className="min-w-0"><RestaurantCard r={r} /></li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <AdBanner />

        <section className="border-y border-border bg-background py-14 text-foreground sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="mt-3 font-display text-3xl font-bold leading-tight sm:text-4xl">{t('home_benefits_title')}</h2>
              <p className="mt-3 text-lg text-muted-foreground">{t('home_benefits_sub')}</p>
            </div>
            <ol className="mt-8 grid max-w-5xl gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {benefits.map(([Icon, key], i) => {
                const isExpanded = expandedBenefit === i
                return (
                  <li key={key} className="min-w-0">
                    <article className="h-full rounded-xl border border-border bg-white p-5 sm:p-6">
                      <span className="grid h-10 w-10 place-items-center rounded-lg bg-primary text-white"><Icon size={20} aria-hidden="true" /></span>
                      <p className="mt-4 text-xs font-bold uppercase tracking-[0.12em] text-primary">0{i + 1} · {t('home_benefit_label')}</p>
                      <h3 className="mt-1 font-display text-lg font-bold sm:text-xl">{t(`${key}_t`)}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(`${key}_d`)}</p>
                      <button type="button" aria-expanded={isExpanded} aria-controls={`guest-benefit-detail-${i}`} onClick={() => setExpandedBenefit(isExpanded ? null : i)} className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">{isExpanded ? t('home_benefit_less') : t('home_benefit_more')}<ArrowDown size={15} aria-hidden="true" /></button>
                      <AnimatePresence initial={false}>
                        {isExpanded && <motion.div id={`guest-benefit-detail-${i}`} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: reduce ? 0 : 0.18 }} className="overflow-hidden">
                          <p className="mt-3 border-t border-border pt-3 text-sm leading-relaxed text-muted-foreground">{t(`${key}_more`)}</p>
                        </motion.div>}
                      </AnimatePresence>
                    </article>
                  </li>
                )
              })}
            </ol>
            <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 rounded-xl border border-border bg-white px-4 py-4 text-sm text-foreground sm:px-5">
              <span className="inline-flex items-center gap-2"><Check size={16} className="text-success" aria-hidden="true" />{t('home_easy_sub')}</span>
              <span className="inline-flex items-center gap-2"><Check size={16} className="text-success" aria-hidden="true" />{t('home_benefit4_t')}</span>
            </div>
          </div>
        </section>

        <CustomerJourney />

        <FoodExperience />

        {all.length > 0 && (
          <section className="mx-auto max-w-6xl px-4 pb-10 pt-6 sm:px-6">
            <Link to="/restaurants" className="group flex min-h-20 items-center justify-between rounded-xl border border-border bg-white px-5 py-4 text-foreground shadow-sm transition-colors hover:border-primary/40 hover:bg-muted sm:px-6">
              <span className="font-display text-lg font-bold sm:text-xl">{t('home_all')}</span>
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-primary text-white transition-transform group-hover:translate-x-1"><ArrowRight size={19} aria-hidden="true" /></span>
            </Link>
          </section>
        )}

      </main>

      <PublicFooter />
    </div>
  )
}
