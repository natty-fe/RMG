import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  motion, AnimatePresence, useAnimate, useInView, useMotionValueEvent, useReducedMotion, useScroll,
} from 'framer-motion'
import {
  QrCode, ChefHat, SplitSquareHorizontal, Wallet, Building2, Calculator, Boxes, BarChart3,
  ArrowRight, Check, Menu as MenuIcon, X, CircleCheck, Store, Smartphone, Users, Plus, ShoppingBag, Utensils,
  ArrowUpRight, Mail, Send, Camera, Music2,
  BookOpen, Gift, WifiOff, Languages,
} from 'lucide-react'
import { Logo, LangToggle, Button, StatusBadge } from './components/ui'
import { useLang, formatETB } from './lib/i18n'
import { menu } from './lib/data'
import restaurantSeating720 from './assets/restaurant/restaurant-seating-720.webp'
import restaurantSeating1440 from './assets/restaurant/restaurant-seating-1440.webp'
import restaurantInterior720 from './assets/restaurant/restaurant-interior-720.webp'
import restaurantInterior1440 from './assets/restaurant/restaurant-interior-1440.webp'
import restaurantLights720 from './assets/restaurant/restaurant-lights-720.webp'
import restaurantLights1440 from './assets/restaurant/restaurant-lights-1440.webp'
import restaurantRoof720 from './assets/restaurant/restaurant-roof-720.webp'
import restaurantRoof1440 from './assets/restaurant/restaurant-roof-1440.webp'
import coffeeService720 from './assets/restaurant/coffee-service-720.webp'
import coffeeService1440 from './assets/restaurant/coffee-service-1440.webp'

// WebP at a phone width and a laptop width; the single-file page carries only the smaller one
const shot = (small, large) => (import.meta.env.MODE === 'file' ? { src: small } : { src: large, srcSet: `${small} 720w, ${large} 1440w` })
const restaurantPhotos = [
  shot(restaurantSeating720, restaurantSeating1440),
  shot(restaurantInterior720, restaurantInterior1440),
  shot(restaurantLights720, restaurantLights1440),
  shot(restaurantRoof720, restaurantRoof1440),
  shot(coffeeService720, coffeeService1440),
]

const ease = [0.22, 1, 0.36, 1]
const fadeUp = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.22, ease } },
}
const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.08 } } }

// Scroll to an in-page section without touching the URL hash (the router may own it)
function jump(e) {
  e.preventDefault()
  document.querySelector(e.currentTarget.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth' })
}

// Ethiopian tibeb-style woven border used between sections
function Tibeb({ className = '' }) {
  const svg =
    "<svg xmlns='http://www.w3.org/2000/svg' width='24' height='12'><rect width='24' height='12' fill='%23102f29'/><path d='M0 6 L6 0 L12 6 L6 12Z' fill='%23173f35'/><path d='M12 6 L18 0 L24 6 L18 12Z' fill='%23c68b42'/><circle cx='6' cy='6' r='1.6' fill='%2327845a'/><circle cx='18' cy='6' r='1.6' fill='%2327845a'/></svg>"
  return <div aria-hidden="true" className={`h-3 w-full ${className}`} style={{ backgroundImage: `url("data:image/svg+xml,${svg}")`, backgroundSize: '24px 12px' }} />
}

function Nav() {
  const { t } = useLang()
  const [open, setOpen] = useState(false)
  const navRef = useRef(null)
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event) => { if (!navRef.current?.contains(event.target)) setOpen(false) }
    const onKeyDown = (event) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  const links = [
    ['#how', t('story_title')],
    ['#taste', t('nav_dishes')],
    ['#features', t('nav_features')],
    ['#plans', t('nav_pricing')],
  ]
  return (
    <header ref={navRef} className="sticky top-0 z-40 glass rounded-none border-x-0 border-t-0 pt-[env(safe-area-inset-top)]">
      <nav className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
        <Logo compact />
        <div className="hidden items-center gap-5 lg:flex">
          {links.map(([href, label]) => (
            <a key={href} href={href} onClick={jump} className="text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">
              {label}
            </a>
          ))}
          <LangToggle />
          <Button as={Link} to="/register" size="sm">
            {t('cta_get_started')}
          </Button>
        </div>
        <div className="flex items-center gap-2 lg:hidden">
          <LangToggle />
          <Button as={Link} to="/register" size="sm" className="max-[380px]:h-11 max-[380px]:w-11 max-[380px]:px-0">
            <span className="max-[380px]:sr-only">{t('cta_get_started')}</span>
            <ArrowRight size={17} aria-hidden="true" className="hidden max-[380px]:block" />
          </Button>
          <button
            className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl hover:bg-muted"
            onClick={() => setOpen(!open)}
            aria-label="Menu"
            aria-expanded={open}
          >
            {open ? <X size={22} /> : <MenuIcon size={22} />}
          </button>
        </div>
      </nav>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-border bg-background lg:hidden"
          >
            <div className="space-y-1 px-4 py-4">
              {links.map(([href, label]) => (
                <a
                  key={href}
                  href={href}
                  onClick={(e) => {
                    jump(e)
                    setOpen(false)
                  }}
                  className="block rounded-lg px-3 py-3 font-semibold hover:bg-muted"
                >
                  {label}
                </a>
              ))}
              <Link to="/register" className="block rounded-lg px-3 py-3 font-semibold hover:bg-muted">
                {t('cta_get_started')}
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

/* ---------------- Hero ---------------- */

function Hero() {
  const { t } = useLang()
  return (
    <section className="marketing-hero relative isolate overflow-hidden border-b border-border text-white">
      <img {...restaurantPhotos[0]} sizes="100vw" alt="" aria-hidden="true" fetchPriority="high" className="absolute inset-0 -z-20 h-full w-full object-cover object-[center_56%]" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/55 to-black/20" />
      <div className="mx-auto flex min-h-[min(760px,calc(100svh-4rem))] max-w-6xl items-center px-4 py-16 sm:px-6 lg:py-20">
        <div className="max-w-2xl">
          <p className="inline-flex items-center rounded-full border border-white/30 bg-black/25 px-3.5 py-1.5 text-sm font-semibold text-white backdrop-blur-sm">
            {t('hero_badge')}
          </p>
          <h1 className="mt-5 max-w-[16ch] text-balance font-display text-4xl font-bold leading-[1.04] tracking-tight sm:text-5xl lg:text-7xl">
            {t('hero_title')}
          </h1>
          <p className="mt-5 max-w-xl text-lg text-white/85 sm:text-xl">
            {t('hero_sub')}
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button as={Link} to="/register" size="lg" className="!bg-accent !text-foreground hover:!bg-white">
              {t('cta_register')} <ArrowRight size={18} aria-hidden="true" />
            </Button>
            <Button as="a" href="#how" onClick={jump} variant="secondary" size="lg" className="!border-white/50 !bg-white/10 !text-white hover:!bg-white/20">
              {t('story_title')}
            </Button>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-white/85">
            {[t('f_qr_t'), t('f_kitchen_t'), t('f_reports_t')].map((item) => <li key={item}>{item}</li>)}
          </ul>
        </div>
      </div>
    </section>
  )
}

/* ---------------- Who it's for ---------------- */

function Sides() {
  const { t } = useLang()
  const sides = [
    [Store, 'owner'],
    [Users, 'staff'],
    [Smartphone, 'guest'],
  ]
  return (
    <section className="py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <motion.div initial="hidden" whileInView="show" viewport={{ once: false, amount: 0.2, margin: '-80px' }} variants={stagger} className="max-w-2xl">
          <motion.h2 variants={fadeUp} className="font-display text-3xl font-bold sm:text-4xl">
            {t('sides_title')}
          </motion.h2>
          <motion.p variants={fadeUp} className="mt-3 text-lg text-muted-foreground">
            {t('sides_sub')}
          </motion.p>
        </motion.div>
        <motion.div
          initial="hidden"
          whileInView="show"
          viewport={{ once: false, amount: 0.2, margin: '-80px' }}
          variants={stagger}
          className="mt-12 grid gap-5 md:grid-cols-3"
        >
          {sides.map(([Icon, key]) => (
            <motion.article
              key={key}
              variants={fadeUp}
              whileHover={{ y: -6 }}
              transition={{ type: 'spring', stiffness: 300, damping: 22 }}
              className="rounded-xl border border-border bg-card p-6"
            >
              <span className="grid h-12 w-12 place-items-center rounded-lg bg-primary text-white">
                <Icon size={26} aria-hidden="true" />
              </span>
              <h3 className="mt-5 font-display text-2xl font-bold">{t(`side_${key}_t`)}</h3>
              <p className="mt-2 text-muted-foreground">{t(`side_${key}_d`)}</p>
            </motion.article>
          ))}
        </motion.div>
      </div>
    </section>
  )
}

/* ---------------- Live platform journey ---------------- */

function PlatformJourney() {
  const { t } = useLang()
  const reduce = useReducedMotion()
  const [active, setActive] = useState(0)
  const timeline = useRef(null)
  const { scrollYProgress } = useScroll({ target: timeline, offset: ['start 68%', 'end 32%'] })
  const steps = [
    [BookOpen, 'f_menu_t', 'f_menu_d'],
    [QrCode, 'f_qr_t', 'f_qr_d'],
    [ChefHat, 'f_kitchen_t', 'f_kitchen_d'],
    [Wallet, 'f_pay_t', 'f_pay_d'],
    [BarChart3, 'f_reports_t', 'f_reports_d'],
  ]
  useMotionValueEvent(scrollYProgress, 'change', (value) => {
    const next = Math.min(steps.length - 1, Math.floor(value * steps.length))
    setActive((current) => current === next ? current : next)
  })

  return (
    <section className="relative overflow-hidden border-y border-border bg-card py-16 sm:py-20">
      <div aria-hidden="true" className="pointer-events-none absolute -right-36 top-32 h-80 w-80 rounded-full bg-accent/10 blur-3xl" />
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-bold uppercase tracking-[0.14em] text-accent">{t('hero_badge')}</p>
          <h2 className="mt-3 font-display text-3xl font-bold sm:text-4xl">{t('flow_title')}</h2>
          <p className="mt-3 text-lg text-muted-foreground">{t('flow_sub')}</p>
        </div>

        <div ref={timeline} className="relative mt-8 max-w-4xl">
          <div className="absolute bottom-[10%] left-6 top-[10%] w-1 -translate-x-1/2 overflow-hidden rounded-full bg-muted sm:left-8" aria-hidden="true">
            <motion.div className="h-full w-full origin-top rounded-full bg-gradient-to-b from-primary via-primary to-accent" style={{ scaleY: scrollYProgress }} transition={{ duration: reduce ? 0 : 0.15 }} />
          </div>
          <ol className="relative">
            {steps.map(([Icon, titleKey, detailKey], index) => (
              <motion.li key={titleKey} initial={reduce ? false : { opacity: 0, y: 24 }} whileInView={reduce ? undefined : { opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: reduce ? 0 : 0.45 }} aria-current={index === active ? 'step' : undefined} className="relative grid min-h-[25vh] grid-cols-[3rem_minmax(0,1fr)] items-center gap-4 py-5 sm:min-h-[26vh] sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-6">
                <motion.span animate={{ scale: index === active && !reduce ? 1.12 : 1, backgroundColor: index <= active ? 'var(--color-primary)' : 'var(--color-muted)' }} transition={{ duration: reduce ? 0 : 0.3 }} className={`z-10 grid h-12 w-12 place-items-center rounded-full border-4 border-card shadow-lg sm:h-14 sm:w-14 ${index <= active ? 'text-white' : 'text-muted-foreground'}`}>
                  <Icon size={20} aria-hidden="true" />
                </motion.span>
                <motion.article animate={{ borderColor: index === active ? 'var(--color-primary)' : 'var(--color-border)', y: index === active && !reduce ? -3 : 0, boxShadow: index === active ? '0 18px 45px -28px rgb(23 63 53 / .4)' : '0 3px 12px -8px rgb(37 43 41 / .12)' }} transition={{ duration: reduce ? 0 : 0.3 }} className="rounded-2xl border bg-background p-4 sm:p-5">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-accent">0{index + 1}</p>
                  <h3 className="mt-1 font-display text-lg font-bold sm:text-xl">{t(titleKey)}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">{t(detailKey)}</p>
                </motion.article>
              </motion.li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}

/* ---------------- How it works (scroll story) ---------------- */

function FakeQR() {
  const size = 21
  let s = 7
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647
  const finder = (x, y) => (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7)
  const cells = []
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (finder(x, y)) continue
      if (rand() > 0.52) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />)
    }
  const eye = (x, y) => (
    <g key={`${x}${y}`}>
      <rect x={x} y={y} width="7" height="7" />
      <rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" />
      <rect x={x + 2} y={y + 2} width="3" height="3" />
    </g>
  )
  return (
    <svg viewBox={`-1 -1 ${size + 2} ${size + 2}`} className="h-full w-full" fill="#173f35" aria-hidden="true">
      <rect x="-1" y="-1" width={size + 2} height={size + 2} fill="#fff" />
      {cells}
      {[eye(0, 0), eye(size - 7, 0), eye(0, size - 7)]}
    </svg>
  )
}

function ScreenScan() {
  const { t } = useLang()
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5 bg-foreground p-6 text-white">
      <div className="relative aspect-square w-[78%] rounded-2xl bg-white p-3">
        <FakeQR />
        <motion.div
          className="absolute inset-x-2 h-1 rounded-full bg-primary shadow-[0_0_16px_4px_rgba(185,28,28,0.6)]"
          animate={{ top: ['8%', '90%', '8%'] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
        />
        {['left-0 top-0 border-l-4 border-t-4', 'right-0 top-0 border-r-4 border-t-4', 'bottom-0 left-0 border-b-4 border-l-4', 'bottom-0 right-0 border-b-4 border-r-4'].map((c) => (
          <span key={c} className={`absolute h-6 w-6 rounded-sm border-accent ${c}`} />
        ))}
      </div>
      <div className="text-center">
        <p className="font-bold">Habesha Kitchen</p>
        <p className="text-sm text-white/70">
          {t('menu_table')} 4 · {t('menu_dinein')}
        </p>
      </div>
    </div>
  )
}

function ScreenOrder() {
  const { pick, lang, t } = useLang()
  const items = [
    ['doro', menu.find((m) => m.id === 'doro-wat')],
    ['tibs', menu.find((m) => m.id === 'special-tibs')],
    ['buna', menu.find((m) => m.id === 'buna')],
  ]
  const [added, setAdded] = useState(0)
  useEffect(() => {
    if (added >= items.length) return
    const id = setTimeout(() => setAdded((n) => n + 1), 900)
    return () => clearTimeout(id)
  }, [added, items.length])

  return (
    <div className="flex h-full flex-col bg-background">
      <div className="bg-gradient-to-br from-primary to-primary-hover px-4 pb-4 pt-6 text-white">
        <p className="font-display text-lg font-bold">Habesha Kitchen</p>
        <p className="text-xs text-white/80">
          {t('menu_table')} 4 · {lang === 'am' ? 'አማርኛ' : 'English'}
        </p>
      </div>
      <ul className="flex-1 space-y-2 p-3">
        {items.map(([, item], i) => (
          <motion.li
            key={item.id}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.12 }}
            className="flex items-center gap-2.5 rounded-xl border border-border bg-white p-2"
          >
            <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Store size={21} /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{pick(item.name)}</span>
              <span className="tabular text-xs text-primary">{formatETB(item.price, lang)}</span>
            </span>
            <motion.span
              animate={i < added ? { scale: [1, 1.3, 1], backgroundColor: '#27845a' } : {}}
              className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-white"
            >
              {i < added ? <Check size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
            </motion.span>
          </motion.li>
        ))}
      </ul>
      <div className="p-3">
        <div className="flex items-center justify-between rounded-xl bg-primary px-3 py-2.5 text-sm font-bold text-white">
          <span className="flex items-center gap-2">
            <motion.span key={added} initial={{ scale: 1.6 }} animate={{ scale: 1 }} className="grid h-6 min-w-6 place-items-center rounded-full bg-white/25 px-1.5">
              {added}
            </motion.span>
            {t('cart_view')}
          </span>
          <span className="tabular">{formatETB(items.slice(0, added).reduce((s, [, m]) => s + m.price, 0), lang)}</span>
        </div>
      </div>
    </div>
  )
}

function ScreenKitchen() {
  const { t, lang } = useLang()
  const flow = ['pending', 'accepted', 'preparing', 'ready']
  const [k, setK] = useState(0)
  useEffect(() => {
    if (k >= flow.length - 1) return
    const id = setTimeout(() => setK((n) => n + 1), 1100)
    return () => clearTimeout(id)
  }, [k, flow.length])

  return (
    <div className="flex h-full flex-col bg-stone-900 p-4 text-white">
      <p className="flex items-center gap-2 font-bold">
        <ChefHat size={18} aria-hidden="true" /> {t('k_title')}
      </p>
      <motion.div layout className="mt-4 rounded-2xl bg-white p-4 text-foreground">
        <div className="flex items-start justify-between">
          <div>
            <p className="font-extrabold">A-1042</p>
            <p className="text-xs font-semibold text-muted-foreground">{t('menu_table')} 4</p>
          </div>
          <AnimatePresence mode="wait">
            <motion.span key={k} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
              <StatusBadge status={flow[k]} />
            </motion.span>
          </AnimatePresence>
        </div>
        <ul className="mt-3 space-y-1 border-t border-border pt-3 text-sm">
          <li><b className="text-primary">1×</b> {lang === 'am' ? 'ዶሮ ወጥ' : 'Doro Wat'}</li>
          <li><b className="text-primary">1×</b> {lang === 'am' ? 'ስፔሻል ጥብስ' : 'Special Tibs'}</li>
          <li><b className="text-primary">1×</b> {lang === 'am' ? 'ቡና' : 'Buna (coffee)'}</li>
        </ul>
        <motion.div
          className={`mt-4 rounded-xl py-2.5 text-center text-sm font-bold text-white ${k === 0 ? 'bg-success' : k === 3 ? 'bg-stone-400' : 'bg-foreground'}`}
          animate={k === 0 ? { scale: [1, 1.04, 1] } : { scale: 1 }}
          transition={{ duration: 0.8, repeat: k === 0 ? Infinity : 0 }}
        >
          {[t('k_accept'), t('k_start'), t('k_mark_ready'), t('status_ready')][k]}
        </motion.div>
      </motion.div>
      <div className="mt-auto grid grid-cols-4 gap-1.5" aria-hidden="true">
        {flow.map((s, n) => (
          <span key={s} className={`h-1.5 rounded-full transition-colors duration-300 ${n <= k ? 'bg-success' : 'bg-white/15'}`} />
        ))}
      </div>
    </div>
  )
}

function ScreenPay() {
  const { t, lang } = useLang()
  const [paid, setPaid] = useState(0)
  useEffect(() => {
    if (paid >= 3) return
    const id = setTimeout(() => setPaid((n) => n + 1), 900)
    return () => clearTimeout(id)
  }, [paid])

  return (
    <div className="flex h-full flex-col bg-background p-4">
      <p className="font-bold">{t('c_split_equal')} · 3</p>
      <p className="tabular font-display text-2xl font-bold">{formatETB(1095, lang)}</p>
      <ul className="mt-4 space-y-2">
        {[0, 1, 2].map((n) => (
          <li key={n} className={`flex items-center justify-between rounded-xl border p-2.5 text-sm transition-colors duration-300 ${n < paid ? 'border-success/40 bg-success-soft/50' : 'border-border bg-card'}`}>
            <span className="flex items-center gap-2 font-semibold">
              {n < paid ? <CircleCheck size={16} className="text-success" aria-hidden="true" /> : <span className="h-4 w-4 rounded-full border-2 border-border" />}
              {t('c_payer')} {n + 1}
            </span>
            <span className="tabular font-bold">{formatETB(365, lang)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
        <motion.div className="h-full origin-left rounded-full bg-success" animate={{ scaleX: paid / 3 }} transition={{ duration: 0.4 }} />
      </div>
      <AnimatePresence>
        {paid === 3 && (
          <motion.p
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 400, damping: 15 }}
            className="mx-auto mt-auto flex items-center gap-2 rounded-full bg-success px-4 py-2 font-bold text-white"
          >
            <CircleCheck size={18} aria-hidden="true" /> {t('c_settled')}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}

function Phone({ children }) {
  return (
    <div className="relative mx-auto h-[min(68dvh,400px)] w-[min(56vw,210px)] shrink-0 rounded-[2.4rem] border-[7px] border-foreground bg-foreground shadow-2xl sm:h-[min(70dvh,500px)] sm:w-[min(32vw,260px)]">
      <span className="absolute left-1/2 top-1.5 z-10 h-4 w-20 -translate-x-1/2 rounded-full bg-foreground" aria-hidden="true" />
      <div className="h-full w-full overflow-hidden rounded-[1.9rem] bg-card">{children}</div>
    </div>
  )
}

function Story() {
  const { t } = useLang()
  const reduce = useReducedMotion()
  const ref = useRef(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const [step, setStep] = useState(0)
  useMotionValueEvent(scrollYProgress, 'change', (value) => {
    const next = Math.min(3, Math.max(0, Math.floor(value * 4)))
    // The scroll value changes on every frame; only rerender when the active story changes.
    setStep((current) => current === next ? current : next)
  })

  const steps = [
    [QrCode, t('flow_1_t'), t('flow_1_d'), ScreenScan],
    [Smartphone, t('story_order_t'), t('story_order_d'), ScreenOrder],
    [ChefHat, t('flow_2_t'), t('flow_2_d'), ScreenKitchen],
    [SplitSquareHorizontal, t('flow_3_t'), t('flow_3_d'), ScreenPay],
  ]

  const goTo = (i) => {
    const el = ref.current
    const top = el.getBoundingClientRect().top + window.scrollY
    const travel = el.offsetHeight - window.innerHeight
    window.scrollTo({ top: top + (travel * (i + 0.5)) / 4, behavior: 'smooth' })
  }

  const heading = (
    <div className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 sm:pt-20 md:pt-24">
      <h2 className="font-display text-3xl font-bold sm:text-4xl">{t('story_title')}</h2>
      <p className="mt-3 text-lg text-white/70">{t('story_sub')}</p>
    </div>
  )

  if (reduce) {
    return (
      <section id="how" className="scroll-mt-16 bg-foreground pb-20 text-white">
        {heading}
        <ol className="mx-auto mt-10 grid max-w-6xl gap-10 px-4 sm:px-6 md:grid-cols-2">
          {steps.map(([Icon, title, desc, Screen], i) => (
            <li key={title} className="flex flex-col items-center gap-5 text-center">
              <Phone><Screen /></Phone>
              <div><p className="font-display text-sm font-bold text-accent">0{i + 1}</p><h3 className="text-xl font-bold">{title}</h3><p className="mt-1 text-white/70">{desc}</p></div>
            </li>
          ))}
        </ol>
      </section>
    )
  }

  const Screen = steps[step][3]
  return (
    <div id="how" className="scroll-mt-16">
      <section className="bg-foreground pb-16 text-white md:hidden">
        {heading}
        <ol className="mx-auto mt-8 grid max-w-2xl gap-3 px-4 sm:px-6">
          {steps.map(([Icon, title, desc], index) => (
            <motion.li key={title} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.4, delay: index * 0.05 }} className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.06] p-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary text-white"><Icon size={19} aria-hidden="true" /></span>
              <span><span className="block text-xs font-bold text-accent">0{index + 1}</span><span className="mt-0.5 block font-bold">{title}</span><span className="mt-1 block text-sm leading-relaxed text-white/70">{desc}</span></span>
            </motion.li>
          ))}
        </ol>
      </section>

      <section className="hidden bg-foreground text-white md:block">
        {heading}
        <div ref={ref} className="relative h-[400vh]">
          <div className="sticky top-16 flex h-[calc(100dvh-4rem)] items-center py-3">
            <div className="mx-auto grid w-full max-w-6xl items-center gap-6 px-4 sm:px-6 md:grid-cols-[minmax(0,1fr)_auto] md:gap-8 lg:gap-16">
              <div className="min-w-0">
                <div className="h-1 overflow-hidden rounded-full bg-white/10">
                  <motion.div className="h-full origin-left rounded-full bg-primary" style={{ scaleX: scrollYProgress }} />
                </div>
                <ol className="mt-4 space-y-1 md:mt-6 md:space-y-2">
                  {steps.map(([Icon, title, desc], i) => {
                    const active = i === step
                    return (
                      <li key={title}>
                        <button onClick={() => goTo(i)} aria-current={active ? 'step' : undefined} className={`flex w-full cursor-pointer gap-3 rounded-2xl p-3 text-left transition-colors duration-300 sm:gap-4 md:p-4 ${active ? 'bg-white/10' : 'hover:bg-white/5'}`}>
                          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl transition-colors duration-300 md:h-12 md:w-12 ${active ? 'bg-primary text-white' : 'bg-white/10 text-white/60'}`}><Icon size={20} aria-hidden="true" /></span>
                          <span className="min-w-0">
                            <span className={`block font-bold transition-colors md:text-lg ${active ? 'text-white' : 'text-white/55'}`}><span className="mr-2 text-accent">0{i + 1}</span>{title}</span>
                            <AnimatePresence initial={false}>
                              {active && <motion.span initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} className="block overflow-hidden text-sm text-white/70 md:text-base"><span className="block pt-1">{desc}</span></motion.span>}
                            </AnimatePresence>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ol>
              </div>
              <Phone>
                <AnimatePresence mode="wait">
                  <motion.div key={step} className="h-full" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40, transition: { duration: 0.15 } }} transition={{ duration: 0.35, ease }}>
                    <Screen />
                  </motion.div>
                </AnimatePresence>
              </Phone>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
/* ---------------- Restaurant owner showcase ---------------- */

// Photos slide in from the sides of the screen into their cards: cards on the left come from the left edge,
// cards on the right from the right edge, middle ones take turns. The card (which never moves) watches the
// scroll, so it replays every time the card comes back into view without flickering.
const slideDelays = [0, 0.12, 0.24]
function SlideCard({ index, photo: src, alt, children }) {
  const card = useRef(null)
  const [frame, run] = useAnimate()
  const inView = useInView(card, { amount: 0.4 })
  const reduce = useReducedMotion()

  useEffect(() => {
    const el = frame.current
    if (reduce) return void run(el, { opacity: 1, x: 0, rotate: 0 }, { duration: 0 })
    if (!inView) return void run(el, { opacity: 0 }, { duration: 0 })
    const r = card.current.getBoundingClientRect()
    const mid = r.left + r.width / 2 - window.innerWidth / 2
    const fromLeft = Math.abs(mid) < r.width / 4 ? index % 2 === 0 : mid < 0
    // Start just past the edge of the screen on that side
    const x = fromLeft ? -(r.right + 40) : window.innerWidth - r.left + 40
    const delay = slideDelays[index % slideDelays.length]
    run(el, { x, rotate: fromLeft ? -6 : 6, opacity: 1 }, { duration: 0 })
    run(el, { x: 0, rotate: 0 }, { type: 'spring', stiffness: 140, damping: 19, mass: 1, delay })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, reduce])

  return (
    <article ref={card} className="flex h-full flex-col rounded-3xl bg-[#173f35] shadow-xl">
      <div className="h-52 rounded-t-3xl rounded-bl-[3rem] bg-black/20">
        <div ref={frame} style={{ opacity: 0 }} className="relative z-30 h-full overflow-hidden rounded-t-3xl rounded-bl-[3rem] bg-[#245d4d] shadow-[0_18px_30px_-12px_rgb(0_0_0/0.6)]">
          <img src={src} alt={alt} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110" />
        </div>
      </div>
      {children}
    </article>
  )
}

function Taste() {
  const { t } = useLang()
  const features = [
    { title: 'side_owner_t', desc: 'side_owner_d', image: restaurantPhotos[1], alt: 'Warm restaurant interior with a service counter' },
    { title: 'side_staff_t', desc: 'side_staff_d', image: restaurantPhotos[2], alt: 'Restaurant dining room prepared for service' },
    { title: 'side_guest_t', desc: 'side_guest_d', image: restaurantPhotos[4], alt: 'Restaurant hospitality and coffee service' },
  ]

  return (
    <section id="taste" className="scroll-mt-16 overflow-x-clip bg-muted">
      <Tibeb />
      <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <motion.div initial="hidden" whileInView="show" viewport={{ once: false, amount: 0.2 }} variants={stagger} className="mx-auto max-w-2xl text-center">
          <motion.h2 variants={fadeUp} className="font-display text-3xl font-bold sm:text-5xl">
            {t('taste_title')}
          </motion.h2>
          <motion.p variants={fadeUp} className="mt-3 text-lg text-muted-foreground">
            {t('taste_sub')}
          </motion.p>
        </motion.div>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {features.map((feature, i) => (
            <motion.article key={feature.title} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.2 }} variants={fadeUp} className="group overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
              <div className="h-56 overflow-hidden sm:h-64">
                <img {...feature.image} sizes="(min-width: 768px) 33vw, 100vw" alt={feature.alt} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
              </div>
              <div className="p-6">
                <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">0{i + 1} · {t('hero_badge')}</p>
                <h3 className="mt-3 font-display text-2xl font-bold">{t(feature.title)}</h3>
                <p className="mt-2 text-muted-foreground">{t(feature.desc)}</p>
              </div>
            </motion.article>
          ))}
        </div>

        <div className="mt-12 text-center">
          <Button as={Link} to="/register" size="lg">
            {t('cta_register')} <ArrowRight size={18} aria-hidden="true" />
          </Button>
        </div>
      </div>
    </section>
  )
}

/* ---------------- Apps grid, plans, CTA ---------------- */

const platformApps = [
  [Utensils, 'floor', 'from-red-600 to-red-800'],
  [QrCode, 'qr', 'from-rose-500 to-pink-700'],
  [ChefHat, 'kitchen', 'from-amber-500 to-orange-600'],
  [SplitSquareHorizontal, 'split', 'from-orange-500 to-red-600'],
  [Wallet, 'pay', 'from-emerald-500 to-green-700'],
  [ShoppingBag, 'takeaway', 'from-violet-500 to-purple-700'],
  [Building2, 'branch', 'from-sky-500 to-blue-700'],
  [Calculator, 'shift', 'from-lime-600 to-green-700'],
  [Boxes, 'inventory', 'from-stone-500 to-stone-700'],
  [BarChart3, 'reports', 'from-indigo-500 to-indigo-700'],
  [BookOpen, 'menu', 'from-fuchsia-500 to-pink-700'],
  [Users, 'staff', 'from-teal-500 to-cyan-700'],
  [Gift, 'loyalty', 'from-pink-500 to-rose-600'],
  [WifiOff, 'offline', 'from-slate-500 to-slate-700'],
  [Languages, 'lang', 'from-yellow-500 to-amber-600'],
]

// Odoo-style grid of every app on the platform; tapping one explains it alongside
function AppsGrid() {
  const { t } = useLang()
  const reduce = useReducedMotion()
  const icons = new Map(platformApps.map(([Icon, key]) => [key, Icon]))
  const groups = [
    { Icon: Store, title: 'side_owner_t', description: 'side_owner_d', apps: ['branch', 'shift', 'inventory', 'reports'] },
    { Icon: Users, title: 'side_staff_t', description: 'side_staff_d', apps: ['floor', 'kitchen', 'staff', 'offline'] },
    { Icon: Smartphone, title: 'side_guest_t', description: 'side_guest_d', apps: ['qr', 'menu', 'takeaway', 'split', 'pay', 'loyalty', 'lang'] },
  ]

  return (
    <section id="features" className="scroll-mt-16 py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <motion.div initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.2 }} variants={stagger} className="mx-auto max-w-2xl text-center">
          <motion.h2 variants={fadeUp} className="font-display text-3xl font-bold sm:text-5xl">{t('apps_grid_title')}</motion.h2>
          <motion.p variants={fadeUp} className="mt-4 text-lg text-muted-foreground">{t('apps_grid_sub')}</motion.p>
        </motion.div>

        <div className="mt-12 space-y-12">
          {groups.map(({ Icon: GroupIcon, title, description, apps }) => (
            <motion.section key={title} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.12 }} variants={stagger}>
              <motion.div variants={fadeUp} className="mb-5 flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-white"><GroupIcon size={21} aria-hidden="true" /></span>
                <div><h3 className="font-display text-xl font-bold sm:text-2xl">{t(title)}</h3><p className="mt-1 max-w-3xl text-sm text-muted-foreground sm:text-base">{t(description)}</p></div>
              </motion.div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {apps.map((key, index) => {
                  const Icon = icons.get(key)
                  return (
                    <motion.article key={key} variants={fadeUp} whileHover={reduce ? undefined : { y: -4 }} transition={{ duration: reduce ? 0 : 0.2 }} className="h-full rounded-xl border border-border bg-card p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5">
                      <span className={`grid h-10 w-10 place-items-center rounded-lg ${index % 3 === 1 ? 'bg-accent-soft text-accent' : 'bg-primary/10 text-primary'}`}><Icon size={19} aria-hidden="true" /></span>
                      <h4 className="mt-3 font-bold">{t(`f_${key}_t`)}</h4>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t(`f_${key}_d`)}</p>
                    </motion.article>
                  )
                })}
              </div>
            </motion.section>
          ))}
        </div>

        <div className="mt-14 text-center">
          <Button as={Link} to="/register" size="lg">{t('cta_register')} <ArrowRight size={18} aria-hidden="true" /></Button>
        </div>
      </div>
    </section>
  )
}
function Plans() {
  const { t, lang } = useLang()
  const plans = [
    { key: 'starter', features: { en: ['1 branch', 'QR table ordering', 'Kitchen queue', 'Cash payments & receipts', 'Basic reports'], am: ['1 ቅርንጫፍ', 'የQR ጠረጴዛ ትዕዛዝ', 'የወጥ ቤት ወረፋ', 'የጥሬ ገንዘብ ክፍያ እና ደረሰኝ', 'መሰረታዊ ሪፖርቶች'], om: ['Damee 1', 'Ajaja gabatee QR', 'Tarree kushinaa', 'Kaffaltii maallaqaa fi nagahee', 'Gabaasa bu’uuraa'] } },
    { key: 'growth', popular: true, features: { en: ['Everything in Starter', 'Directory listing for takeaway', 'Bill splitting', 'Digital payments', 'Cashier shifts'], am: ['በጀማሪ ያሉት ሁሉ', 'ለይዞ መሄድ በማውጫ መመዝገብ', 'ሂሳብ መከፋፈል', 'ዲጂታል ክፍያ', 'የገንዘብ ተቀባይ ፈረቃ'], om: ['Waan Jalqabaa keessa jiru hunda', 'Fudhatanii deemuuf tarree keessatti galmaa’uu', 'Herrega qooduu', 'Kaffaltii dijitaalaa', 'Shiftii kaasheeraa'] } },
    { key: 'multi', features: { en: ['Everything in Growth', 'Multiple branches', 'Branch comparison reports', 'Inventory & purchasing', 'Refund approvals & audit trail'], am: ['በእድገት ያሉት ሁሉ', 'ብዙ ቅርንጫፎች', 'የቅርንጫፍ ንጽጽር ሪፖርት', 'ክምችት እና ግዢ', 'የተመላሽ ፈቃድ እና የኦዲት መዝገብ'], om: ['Waan Guddina keessa jiru hunda', 'Dameewwan hedduu', 'Gabaasa dameewwan walbira qabu', 'Kuusaa fi bittaa', 'Eeyyama deebii fi galmee odiitii'] } },
  ]
  return (
    <section id="plans" className="scroll-mt-16 bg-muted py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="text-center">
          <h2 className="font-display text-3xl font-bold sm:text-4xl">{t('plans_title')}</h2>
          <p className="mx-auto mt-3 max-w-xl text-lg text-muted-foreground">{t('plans_sub')}</p>
        </div>
        <motion.div initial="hidden" whileInView="show" viewport={{ once: false, amount: 0.2 }} variants={stagger} className="mt-12 grid gap-5 lg:grid-cols-3">
          {plans.map((p) => (
            <motion.article
              key={p.key}
              variants={fadeUp}
              className={`relative flex flex-col rounded-3xl border p-7 ${p.popular ? 'border-primary bg-card shadow-xl ring-1 ring-primary lg:-translate-y-3' : 'border-border bg-card'}`}
            >
              {p.popular && <span className="absolute -top-3 left-7 rounded-full bg-primary px-3 py-1 text-xs font-bold text-white">{t('plan_popular')}</span>}
              <h3 className="font-display text-2xl font-bold">{t(`plan_${p.key}`)}</h3>
              <p className="mt-1 text-muted-foreground">{t(`plan_${p.key}_d`)}</p>
              <p className="mt-6 text-lg font-bold text-accent">{t('plan_price_tbd')}</p>
              <ul className="mt-6 flex-1 space-y-3">
                {p.features[lang].map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <Check size={18} className="mt-0.5 shrink-0 text-success" aria-hidden="true" /> {f}
                  </li>
                ))}
              </ul>
              <Button as={Link} to="/register" variant={p.popular ? 'primary' : 'secondary'} className="mt-8 w-full">
                {t('plan_choose')}
              </Button>
            </motion.article>
          ))}
        </motion.div>
      </div>
    </section>
  )
}

function FinalCta() {
  const { t } = useLang()
  return (
    <section className="relative isolate overflow-hidden text-white">
      <img {...restaurantPhotos[3]} sizes="100vw" alt="" aria-hidden="true" loading="lazy" decoding="async" className="absolute inset-0 -z-20 h-full w-full object-cover object-[center_58%]" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-primary/80" />
      <div className="relative mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <motion.div initial="hidden" whileInView="show" viewport={{ once: false, amount: 0.2 }} variants={stagger} className="max-w-xl">
          <motion.h2 variants={fadeUp} className="font-display text-3xl font-bold sm:text-5xl">
            {t('cta_title')}
          </motion.h2>
          <motion.p variants={fadeUp} className="mt-4 text-lg text-white/85">
            {t('cta_sub')}
          </motion.p>
          <motion.div variants={fadeUp} className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button as={Link} to="/register" variant="dark" size="lg">
              {t('cta_register')} <ArrowRight size={18} aria-hidden="true" />
            </Button>
          </motion.div>
        </motion.div>
      </div>
    </section>
  )
}

function Footer() {
  const { t } = useLang()
  const email = import.meta.env.VITE_RMG_CONTACT_EMAIL
  const telegram = import.meta.env.VITE_RMG_TELEGRAM_URL
  const instagram = import.meta.env.VITE_RMG_INSTAGRAM_URL
  const tiktok = import.meta.env.VITE_RMG_TIKTOK_URL
  return (
    <footer className="site-footer rounded-none border-x-0 border-b-0">
      <Tibeb />
      <div className="mx-auto max-w-6xl px-4 pb-10 pt-14 sm:px-6 sm:pb-12 sm:pt-16">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.25fr_.8fr_1fr_1fr] lg:gap-12">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-6 text-muted-foreground">{t('footer_tag')}</p>
            <p className="mt-4 max-w-xs text-sm leading-6 text-muted-foreground">{t('footer_mission')}</p>
          </div>
          <nav aria-label={t('footer_nav')} className="flex flex-col items-start gap-1">
            <h2 className="mb-2 text-sm font-bold uppercase tracking-[.12em] text-accent">{t('footer_explore')}</h2>
            <Link to="/register" className="inline-flex min-h-10 items-center text-sm hover:text-accent">{t('cta_register')}</Link>
            <Link to="/help" className="inline-flex min-h-10 items-center text-sm hover:text-accent">{t('footer_help')}</Link>
            <Link to="/terms" className="inline-flex min-h-10 items-center text-sm hover:text-accent">{t('footer_terms')}</Link>
            <Link to="/privacy" className="inline-flex min-h-10 items-center text-sm hover:text-accent">{t('footer_privacy')}</Link>
          </nav>
          <div>
            <h2 className="mb-3 text-sm font-bold uppercase tracking-[.12em] text-accent">{t('footer_contact')}</h2>
            <p className="mb-4 text-sm leading-6 text-muted-foreground">{t('footer_contact_sub')}</p>
            <div className="flex flex-col gap-2">
              <a href={email ? `mailto:${email}` : '/help'} className="inline-flex min-h-11 items-center gap-3 rounded-xl border border-white/10 bg-white/[.04] px-3 text-sm hover:border-accent/50 hover:bg-white/[.08]">
                <Mail size={17} className="text-accent" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{email || t('footer_email_support')}</span><ArrowUpRight size={15} aria-hidden="true" />
              </a>
              <a href={telegram || '/help'} target={telegram ? '_blank' : undefined} rel={telegram ? 'noreferrer' : undefined} className="inline-flex min-h-11 items-center gap-3 rounded-xl border border-white/10 bg-white/[.04] px-3 text-sm hover:border-accent/50 hover:bg-white/[.08]">
                <Send size={17} className="text-accent" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{telegram ? t('footer_telegram') : t('footer_telegram_support')}</span><ArrowUpRight size={15} aria-hidden="true" />
              </a>
            </div>
          </div>
          <div>
            <h2 className="mb-3 text-sm font-bold uppercase tracking-[.12em] text-accent">{t('footer_follow')}</h2>
            <p className="mb-4 text-sm leading-6 text-muted-foreground">{t('footer_follow_sub')}</p>
            <div className="flex flex-wrap gap-2">
              {[[Camera, 'Instagram', instagram], [Music2, 'TikTok', tiktok]].map(([Icon, label, href]) => href ? <a key={label} href={href} target="_blank" rel="noreferrer" aria-label={label} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[.04] px-3 text-sm font-semibold hover:border-accent/50 hover:bg-white/[.08]"><Icon size={17} className="text-accent" aria-hidden="true" />{label}<ArrowUpRight size={14} aria-hidden="true" /></a> : <span key={label} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[.04] px-3 text-sm text-muted-foreground"><Icon size={17} className="text-accent" aria-hidden="true" />{label}</span>)}
            </div>
            <div className="mt-5"><LangToggle /></div>
          </div>
        </div>
      </div>
      <div className="border-t border-white/10 px-4 py-4 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} {t('footer_rights')}</div>
    </footer>
  )
}

export default function Landing() {
  // Most owners go on to register: fetch that page's code once this one has settled
  useEffect(() => {
    if (navigator.connection?.saveData) return undefined
    const id = setTimeout(() => import('./Register').catch(() => null), 2500)
    return () => clearTimeout(id)
  }, [])
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Sides />
        <PlatformJourney />
        <Story />
        <Taste />
        <AppsGrid />
        <Plans />
        <FinalCta />
      </main>
      <Footer />
    </>
  )
}
