import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import {
  QrCode, ChefHat, SplitSquareHorizontal, Wallet, Building2, Calculator, Boxes, BarChart3,
  ArrowRight, Check, Menu as MenuIcon, X, CircleCheck, Store, Smartphone, Users, Plus, ShoppingBag, Utensils,
  ArrowUpRight, Mail, Send, Camera, Music2, TrendingUp, BellRing,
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

// WebP at a phone width and a laptop width; the page built for disk carries only the smaller one
const shot = (small, large) => (import.meta.env.MODE === 'file' ? { src: small } : { src: large, srcSet: `${small} 720w, ${large} 1440w` })
const photos = {
  seating: shot(restaurantSeating720, restaurantSeating1440),
  interior: shot(restaurantInterior720, restaurantInterior1440),
  lights: shot(restaurantLights720, restaurantLights1440),
  roof: shot(restaurantRoof720, restaurantRoof1440),
  coffee: shot(coffeeService720, coffeeService1440),
}

// The brand's deep green, used for the dark bands of the page
const DEEP = 'bg-[#102f29]'

// Scroll to an in-page section without touching the URL hash (the router may own it)
function jump(e) {
  e.preventDefault()
  document.querySelector(e.currentTarget.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth' })
}

// Fades a block in once, the first time it scrolls into view. Content never hides again, and it
// shows straight away for anyone who prefers less motion.
function Reveal({ children, className = '', delay = 0, as = 'div' }) {
  const reduce = useReducedMotion()
  const Tag = motion[as]
  return (
    <Tag
      initial={reduce ? false : { opacity: 0, y: 14 }}
      whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </Tag>
  )
}

// Ethiopian tibeb-style woven border used between sections
function Tibeb({ className = '' }) {
  const svg =
    "<svg xmlns='http://www.w3.org/2000/svg' width='24' height='12'><rect width='24' height='12' fill='%23102f29'/><path d='M0 6 L6 0 L12 6 L6 12Z' fill='%23173f35'/><path d='M12 6 L18 0 L24 6 L18 12Z' fill='%23c68b42'/><circle cx='6' cy='6' r='1.6' fill='%2327845a'/><circle cx='18' cy='6' r='1.6' fill='%2327845a'/></svg>"
  return <div aria-hidden="true" className={`h-3 w-full ${className}`} style={{ backgroundImage: `url("data:image/svg+xml,${svg}")`, backgroundSize: '24px 12px' }} />
}

function SectionHead({ eyebrow, title, sub, dark = false, className = '' }) {
  return (
    <Reveal className={`mx-auto max-w-2xl text-center ${className}`}>
      {eyebrow && <p className="text-xs font-bold uppercase tracking-[0.16em] text-accent">{eyebrow}</p>}
      <h2 className="mt-3 text-balance font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {sub && <p className={`mt-4 text-lg ${dark ? 'text-white/70' : 'text-muted-foreground'}`}>{sub}</p>}
    </Reveal>
  )
}

/* ---------------- Navigation ---------------- */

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
    ['#features', t('nav_features')],
    ['#how', t('story_title')],
    ['#plans', t('nav_pricing')],
  ]
  return (
    <header ref={navRef} className="sticky top-0 z-40 border-b border-border bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <nav className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
        <Logo />
        <div className="hidden items-center gap-7 lg:flex">
          {links.map(([href, label]) => (
            <a key={href} href={href} onClick={jump} className="text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">
              {label}
            </a>
          ))}
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          <LangToggle />
          <Button as={Link} to="/register" size="sm">
            {t('cta_get_started')}
          </Button>
        </div>
        <div className="flex items-center gap-2 lg:hidden">
          <LangToggle />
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
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-t border-border bg-white lg:hidden">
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
              <Button as={Link} to="/register" className="mt-2 w-full">
                {t('cta_get_started')}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

/* ---------------- Hero ---------------- */

// A still picture of the manager's dashboard, drawn in HTML so it stays sharp and translated
function DashboardPreview() {
  const { t, lang } = useLang()
  const sales = [18, 26, 22, 38, 31, 46, 58, 52, 64]
  const line = sales.map((v, i) => `${i ? 'L' : 'M'}${(i / (sales.length - 1)) * 100},${100 - v}`).join(' ')
  const tables = ['free', 'busy', 'busy', 'free', 'ready', 'busy', 'free', 'busy']
  const tile = { free: 'border-success/30 bg-success-soft text-success', busy: 'border-accent/50 bg-accent/15 text-[#7a4f18]', ready: 'border-info/30 bg-info-soft text-info' }
  return (
    <div className="relative">
      <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#f4f6f5] text-foreground shadow-[0_30px_80px_-30px_rgb(0_0_0/0.6)]">
        <div className="flex items-center gap-2 border-b border-border bg-white px-4 py-2.5">
          <span className="flex gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-[#e5e7eb]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#e5e7eb]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#e5e7eb]" />
          </span>
          <span className="ml-2 text-xs font-semibold text-muted-foreground">RMG · {t('mk_dashboard')}</span>
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
            <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" /> {t('mk_live')}
          </span>
        </div>
        <div className="space-y-3 p-4">
          <div className="grid grid-cols-3 gap-2.5">
            {[
              [TrendingUp, t('mk_sales'), formatETB(12480, lang), 'bg-accent/15 text-[#7a4f18]'],
              [ShoppingBag, t('mk_orders'), '64', 'bg-[#e8eee9] text-primary'],
              [Utensils, t('mk_tables'), '5 / 8', 'bg-info-soft text-info'],
            ].map(([Icon, label, value, tint]) => (
              <div key={label} className="min-w-0 rounded-xl border border-border bg-white p-2.5">
                <span className={`grid h-7 w-7 place-items-center rounded-full ${tint}`}>
                  <Icon size={14} aria-hidden="true" />
                </span>
                <p className="mt-1.5 truncate text-[10px] text-muted-foreground">{label}</p>
                <p className="tabular truncate text-[11px] font-bold sm:text-sm">{value}</p>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-[1.5fr_1fr] gap-2.5">
            <div className="rounded-xl border border-border bg-white p-3">
              <p className="text-[11px] font-semibold">{t('mk_sales')}</p>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="mt-2 h-20 w-full" aria-hidden="true">
                <defs>
                  <linearGradient id="hero-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#c68b42" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#c68b42" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d={`${line} L100,100 L0,100 Z`} fill="url(#hero-fill)" />
                <path d={line} fill="none" stroke="#c68b42" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="rounded-xl border border-border bg-white p-3">
              <p className="text-[11px] font-semibold">{t('mk_tables')}</p>
              <ul className="mt-2 grid grid-cols-4 gap-1.5" aria-hidden="true">
                {tables.map((s, i) => (
                  <li key={i} className={`grid h-6 place-items-center rounded-md border text-[9px] font-bold ${tile[s]}`}>
                    T{i + 1}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
      {/* A guest's order arriving from their phone */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.6, duration: 0.5 }}
        className="absolute -bottom-16 left-4 w-60 rounded-2xl border border-border bg-white p-3 text-foreground shadow-[0_20px_50px_-20px_rgb(0_0_0/0.55)] sm:-left-8"
      >
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#e8eee9] text-primary">
            <BellRing size={16} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold">
              {t('mk_new_order')} · {t('menu_table')} 4
            </p>
            <p className="truncate text-[11px] text-muted-foreground">2× Doro Wat · 1× Buna</p>
          </div>
        </div>
        <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-success-soft px-2 py-1 text-[11px] font-semibold text-success">
          <CircleCheck size={13} aria-hidden="true" /> {t('mk_to_kitchen')}
        </p>
      </motion.div>
    </div>
  )
}

function Hero() {
  const { t } = useLang()
  return (
    <section className={`relative isolate overflow-hidden ${DEEP} text-white`}>
      <img {...photos.seating} sizes="100vw" alt="" aria-hidden="true" fetchPriority="high" className="absolute inset-0 -z-20 h-full w-full object-cover object-[center_56%] opacity-30" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-[#102f29] via-[#102f29]/92 to-[#102f29]/70" />
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pb-28 lg:pt-20">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-3.5 py-1.5 text-sm font-semibold text-white/90">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" /> {t('hero_badge')}
          </p>
          <h1 className="mt-6 max-w-[17ch] text-balance font-display text-4xl font-bold leading-[1.06] tracking-tight sm:text-5xl lg:text-6xl">{t('hero_title')}</h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/75">{t('hero_sub')}</p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Button as={Link} to="/register" size="lg" className="!bg-accent !text-[#1c1408] hover:!bg-[#d49b52]">
              {t('cta_register')} <ArrowRight size={18} aria-hidden="true" />
            </Button>
            <Button as="a" href="#how" onClick={jump} variant="secondary" size="lg" className="!border-white/30 !bg-transparent !text-white hover:!bg-white/10">
              {t('story_title')}
            </Button>
          </div>
          <ul className="mt-9 grid gap-2.5 text-sm text-white/80 sm:grid-cols-3">
            {[t('f_qr_t'), t('f_lang_t'), t('f_offline_t')].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <Check size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" /> {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="mx-auto mb-16 w-full max-w-lg lg:mx-0">
          <DashboardPreview />
        </div>
      </div>
    </section>
  )
}

/* ---------------- Features, by who uses them ---------------- */

const featureIcons = {
  floor: Utensils, qr: QrCode, kitchen: ChefHat, split: SplitSquareHorizontal, pay: Wallet, takeaway: ShoppingBag, branch: Building2,
  shift: Calculator, inventory: Boxes, reports: BarChart3, menu: BookOpen, staff: Users, loyalty: Gift, offline: WifiOff, lang: Languages,
}

function Features() {
  const { t } = useLang()
  const [tab, setTab] = useState(0)
  const groups = [
    { key: 'owner', Icon: Store, photo: photos.interior, alt: 'Warm restaurant interior with a service counter', apps: ['branch', 'reports', 'inventory', 'shift'] },
    { key: 'staff', Icon: Users, photo: photos.lights, alt: 'Restaurant dining room prepared for service', apps: ['floor', 'kitchen', 'staff', 'offline'] },
    { key: 'guest', Icon: Smartphone, photo: photos.coffee, alt: 'Restaurant hospitality and coffee service', apps: ['qr', 'menu', 'split', 'pay', 'takeaway', 'lang'] },
  ]
  const group = groups[tab]
  // Arrow keys move between the tabs, as for any tab list
  const onKey = (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (tab + step + groups.length) % groups.length
    setTab(next)
    document.getElementById(`feature-tab-${groups[next].key}`)?.focus()
  }
  return (
    <section id="features" className="scroll-mt-16 bg-white py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHead eyebrow={t('nav_features')} title={t('apps_grid_title')} sub={t('apps_grid_sub')} />

        <div role="tablist" aria-label={t('nav_features')} onKeyDown={onKey} className="mx-auto mt-10 flex w-fit max-w-full flex-wrap justify-center gap-1 rounded-2xl border border-border bg-[#f4f6f5] p-1">
          {groups.map((g, i) => (
            <button
              key={g.key}
              id={`feature-tab-${g.key}`}
              role="tab"
              aria-selected={tab === i}
              aria-controls="feature-panel"
              tabIndex={tab === i ? 0 : -1}
              onClick={() => setTab(i)}
              className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors ${tab === i ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <g.Icon size={16} aria-hidden="true" /> {t(`side_${g.key}_t`)}
            </button>
          ))}
        </div>

        <div id="feature-panel" role="tabpanel" aria-labelledby={`feature-tab-${group.key}`} className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.5fr)]">
          <AnimatePresence mode="wait">
            <motion.figure key={group.key} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="relative isolate min-h-72 overflow-hidden rounded-2xl">
              <img {...group.photo} sizes="(min-width: 1024px) 40vw, 100vw" alt={group.alt} loading="lazy" decoding="async" className="absolute inset-0 -z-10 h-full w-full object-cover" />
              <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-[#102f29] via-[#102f29]/40 to-transparent" />
              <figcaption className="flex h-full flex-col justify-end p-6 text-white">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-white/15 backdrop-blur-sm">
                  <group.Icon size={20} aria-hidden="true" />
                </span>
                <p className="mt-4 font-display text-2xl font-bold">{t(`side_${group.key}_t`)}</p>
                <p className="mt-2 text-white/80">{t(`side_${group.key}_d`)}</p>
              </figcaption>
            </motion.figure>
          </AnimatePresence>
          <ul className="grid content-start gap-3 sm:grid-cols-2">
            {group.apps.map((key, i) => {
              const Icon = featureIcons[key]
              return (
                <motion.li key={`${group.key}-${key}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.25 }} className="rounded-2xl border border-border bg-white p-5 transition-colors hover:border-[#cbd2dc]">
                  <span className={`grid h-10 w-10 place-items-center rounded-full ${i % 2 ? 'bg-accent/15 text-[#7a4f18]' : 'bg-[#e8eee9] text-primary'}`}>
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 font-semibold">{t(`f_${key}_t`)}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t(`f_${key}_d`)}</p>
                </motion.li>
              )
            })}
          </ul>
        </div>
      </div>
    </section>
  )
}

/* ---------------- How it works: four phone screens ---------------- */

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
    <div className={`flex h-full flex-col items-center justify-center gap-5 ${DEEP} p-6 text-white`}>
      <div className="relative aspect-square w-[78%] rounded-2xl bg-white p-3">
        <FakeQR />
        <motion.div
          className="absolute inset-x-2 h-1 rounded-full bg-accent shadow-[0_0_14px_3px_rgba(198,139,66,0.55)]"
          animate={{ top: ['8%', '90%', '8%'] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
        />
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
  const items = ['doro-wat', 'special-tibs', 'buna'].map((id) => menu.find((m) => m.id === id)).filter(Boolean)
  const [added, setAdded] = useState(0)
  useEffect(() => {
    if (added >= items.length) return
    const id = setTimeout(() => setAdded((n) => n + 1), 900)
    return () => clearTimeout(id)
  }, [added, items.length])

  return (
    <div className="flex h-full flex-col bg-[#f4f6f5]">
      <div className="bg-primary px-4 pb-4 pt-7 text-white">
        <p className="font-display text-base font-bold">Habesha Kitchen</p>
        <p className="text-xs text-white/80">
          {t('menu_table')} 4 · {lang === 'am' ? 'አማርኛ' : lang === 'om' ? 'Afaan Oromoo' : 'English'}
        </p>
      </div>
      <ul className="flex-1 space-y-2 p-3">
        {items.map((item, i) => (
          <li key={item.id} className="flex items-center gap-2.5 rounded-xl border border-border bg-white p-2">
            <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#e8eee9] text-primary">
              <Utensils size={14} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-bold">{pick(item.name)}</span>
              <span className="tabular block whitespace-nowrap text-[11px] text-muted-foreground">{formatETB(item.price, lang)}</span>
            </span>
            <span className={`grid h-7 w-7 place-items-center rounded-lg text-white transition-colors ${i < added ? 'bg-success' : 'bg-primary'}`}>
              {i < added ? <Check size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
            </span>
          </li>
        ))}
      </ul>
      <div className="p-3">
        <div className="flex items-center justify-between rounded-xl bg-primary px-3 py-2.5 text-xs font-bold text-white">
          <span className="flex items-center gap-2">
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-white/25 px-1">{added}</span>
            {t('cart_view')}
          </span>
          <span className="tabular">{formatETB(items.slice(0, added).reduce((s, m) => s + m.price, 0), lang)}</span>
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
    <div className="flex h-full flex-col bg-[#f4f6f5] p-3 pt-7">
      <p className="flex items-center gap-2 text-sm font-bold">
        <ChefHat size={16} aria-hidden="true" /> {t('k_title')}
      </p>
      <div className="mt-3 rounded-xl border border-border bg-white p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-sm font-bold">A-1042</p>
            <p className="text-[11px] text-muted-foreground">{t('menu_table')} 4</p>
          </div>
          <StatusBadge status={flow[k]} />
        </div>
        <ul className="mt-3 space-y-1 border-t border-border pt-3 text-xs">
          <li><b className="text-primary">1×</b> {lang === 'am' ? 'ዶሮ ወጥ' : 'Doro Wat'}</li>
          <li><b className="text-primary">1×</b> {lang === 'am' ? 'ስፔሻል ጥብስ' : 'Special Tibs'}</li>
          <li><b className="text-primary">1×</b> {lang === 'am' ? 'ቡና' : 'Buna (coffee)'}</li>
        </ul>
        <p className={`mt-3 rounded-lg py-2 text-center text-xs font-bold text-white ${k === 3 ? 'bg-success' : 'bg-primary'}`}>
          {[t('k_accept'), t('k_start'), t('k_mark_ready'), t('status_ready')][k]}
        </p>
      </div>
      <div className="mt-auto grid grid-cols-4 gap-1.5" aria-hidden="true">
        {flow.map((s, n) => (
          <span key={s} className={`h-1.5 rounded-full transition-colors duration-300 ${n <= k ? 'bg-success' : 'bg-border'}`} />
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
    <div className="flex h-full flex-col bg-[#f4f6f5] p-3 pt-7">
      <p className="text-xs font-semibold text-muted-foreground">{t('c_split_equal')} · 3</p>
      <p className="tabular font-display text-xl font-bold">{formatETB(1095, lang)}</p>
      <ul className="mt-3 space-y-2">
        {[0, 1, 2].map((n) => (
          <li key={n} className={`flex items-center justify-between rounded-xl border p-2 text-xs transition-colors duration-300 ${n < paid ? 'border-success/40 bg-success-soft' : 'border-border bg-white'}`}>
            <span className="flex items-center gap-2 font-semibold">
              {n < paid ? <CircleCheck size={14} className="text-success" aria-hidden="true" /> : <span className="h-3.5 w-3.5 rounded-full border-2 border-border" />}
              {t('c_payer')} {n + 1}
            </span>
            <span className="tabular font-bold">{formatETB(365, lang)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-border">
        <motion.div className="h-full origin-left rounded-full bg-success" animate={{ scaleX: paid / 3 }} transition={{ duration: 0.4 }} />
      </div>
      {paid === 3 && (
        <p className="mx-auto mt-auto flex items-center gap-1.5 rounded-full bg-success px-3 py-1.5 text-xs font-bold text-white">
          <CircleCheck size={14} aria-hidden="true" /> {t('c_settled')}
        </p>
      )}
    </div>
  )
}

function Phone({ children }) {
  return (
    <div className="relative mx-auto h-[390px] w-[220px] shrink-0 rounded-[2.2rem] border-[6px] border-[#1d2522] bg-[#1d2522] shadow-[0_25px_60px_-25px_rgb(0_0_0/0.7)]">
      <span className="absolute left-1/2 top-1.5 z-10 h-3.5 w-16 -translate-x-1/2 rounded-full bg-[#1d2522]" aria-hidden="true" />
      {/* The screens set their own colours; this keeps them from inheriting the dark band's white text */}
      <div className="h-full w-full overflow-hidden rounded-[1.75rem] bg-white text-left text-foreground">{children}</div>
    </div>
  )
}

function HowItWorks() {
  const { t } = useLang()
  const steps = [
    [t('flow_1_t'), t('flow_1_d'), ScreenScan],
    [t('story_order_t'), t('story_order_d'), ScreenOrder],
    [t('flow_2_t'), t('flow_2_d'), ScreenKitchen],
    [t('flow_3_t'), t('flow_3_d'), ScreenPay],
  ]
  return (
    <section id="how" className={`scroll-mt-16 ${DEEP} py-20 text-white sm:py-28`}>
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHead eyebrow={t('story_title')} title={t('flow_title')} sub={t('story_sub')} dark />
        <ol className="mt-14 grid gap-12 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {steps.map(([title, desc, Screen], i) => (
            <Reveal as="li" key={title} delay={i * 0.06} className="flex flex-col items-center text-center">
              <Phone>
                <Screen />
              </Phone>
              <p className="mt-7 grid h-8 w-8 place-items-center rounded-full bg-accent text-sm font-bold text-[#1c1408]">{i + 1}</p>
              <h3 className="mt-3 text-lg font-semibold">{title}</h3>
              <p className="mt-2 max-w-xs text-sm leading-relaxed text-white/70">{desc}</p>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  )
}

/* ---------------- Plans and the closing call ---------------- */

function Plans() {
  const { t, lang } = useLang()
  const plans = [
    { key: 'starter', features: { en: ['1 branch', 'QR table ordering', 'Kitchen queue', 'Cash payments & receipts', 'Basic reports'], am: ['1 ቅርንጫፍ', 'የQR ጠረጴዛ ትዕዛዝ', 'የወጥ ቤት ወረፋ', 'የጥሬ ገንዘብ ክፍያ እና ደረሰኝ', 'መሰረታዊ ሪፖርቶች'], om: ['Damee 1', 'Ajaja gabatee QR', 'Tarree kushinaa', 'Kaffaltii maallaqaa fi nagahee', 'Gabaasa bu’uuraa'] } },
    { key: 'growth', popular: true, features: { en: ['Everything in Starter', 'Directory listing for takeaway', 'Bill splitting', 'Digital payments', 'Cashier shifts'], am: ['በጀማሪ ያሉት ሁሉ', 'ለይዞ መሄድ በማውጫ መመዝገብ', 'ሂሳብ መከፋፈል', 'ዲጂታል ክፍያ', 'የገንዘብ ተቀባይ ፈረቃ'], om: ['Waan Jalqabaa keessa jiru hunda', 'Fudhatanii deemuuf tarree keessatti galmaa’uu', 'Herrega qooduu', 'Kaffaltii dijitaalaa', 'Shiftii kaasheeraa'] } },
    { key: 'multi', features: { en: ['Everything in Growth', 'Multiple branches', 'Branch comparison reports', 'Inventory & purchasing', 'Refund approvals & audit trail'], am: ['በእድገት ያሉት ሁሉ', 'ብዙ ቅርንጫፎች', 'የቅርንጫፍ ንጽጽር ሪፖርት', 'ክምችት እና ግዢ', 'የተመላሽ ፈቃድ እና የኦዲት መዝገብ'], om: ['Waan Guddina keessa jiru hunda', 'Dameewwan hedduu', 'Gabaasa dameewwan walbira qabu', 'Kuusaa fi bittaa', 'Eeyyama deebii fi galmee odiitii'] } },
  ]
  return (
    <section id="plans" className="scroll-mt-16 bg-[#f4f6f5] py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHead eyebrow={t('nav_pricing')} title={t('plans_title')} sub={t('plans_sub')} />
        <div className="mt-12 grid items-start gap-5 lg:grid-cols-3">
          {plans.map((p, i) => (
            <Reveal key={p.key} delay={i * 0.06} as="article" className={`relative flex h-full flex-col rounded-2xl border bg-white p-7 ${p.popular ? 'border-primary ring-1 ring-primary' : 'border-border'}`}>
              {p.popular && <span className="absolute -top-3 left-7 rounded-full bg-primary px-3 py-1 text-xs font-bold text-white">{t('plan_popular')}</span>}
              <h3 className="font-display text-xl font-bold">{t(`plan_${p.key}`)}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t(`plan_${p.key}_d`)}</p>
              <p className="mt-6 rounded-xl bg-accent/10 px-3 py-2 text-sm font-semibold text-[#7a4f18]">{t('plan_price_tbd')}</p>
              <ul className="mt-6 flex-1 space-y-3 text-sm">
                {p.features[lang].map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-success-soft text-success">
                      <Check size={12} aria-hidden="true" />
                    </span>
                    {f}
                  </li>
                ))}
              </ul>
              <Button as={Link} to="/register" variant={p.popular ? 'primary' : 'secondary'} className="mt-8 w-full">
                {t('plan_choose')}
              </Button>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

function FinalCta() {
  const { t } = useLang()
  return (
    <section className="bg-[#f4f6f5] px-4 pb-20 sm:px-6 sm:pb-28">
      <Reveal className={`relative isolate mx-auto max-w-6xl overflow-hidden rounded-3xl ${DEEP} px-6 py-14 text-white sm:px-14 sm:py-16`}>
        <img {...photos.roof} sizes="(min-width: 1152px) 1152px, 100vw" alt="" aria-hidden="true" loading="lazy" decoding="async" className="absolute inset-0 -z-20 h-full w-full object-cover opacity-25" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-[#102f29] via-[#102f29]/90 to-[#102f29]/60" />
        <div className="grid items-center gap-8 lg:grid-cols-[1fr_auto]">
          <div className="max-w-xl">
            <h2 className="text-balance font-display text-3xl font-bold tracking-tight sm:text-4xl">{t('cta_title')}</h2>
            <p className="mt-4 text-lg text-white/75">{t('cta_sub')}</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button as={Link} to="/register" size="lg" className="!bg-accent !text-[#1c1408] hover:!bg-[#d49b52]">
              {t('cta_register')} <ArrowRight size={18} aria-hidden="true" />
            </Button>
            <Button as="a" href="#how" onClick={jump} variant="secondary" size="lg" className="!border-white/30 !bg-transparent !text-white hover:!bg-white/10">
              {t('story_title')}
            </Button>
          </div>
        </div>
      </Reveal>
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
              <a href={telegram || '/help'} className="inline-flex min-h-11 items-center gap-3 rounded-xl border border-white/10 bg-white/[.04] px-3 text-sm hover:border-accent/50 hover:bg-white/[.08]">
                <Send size={17} className="text-accent" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{telegram ? t('footer_telegram') : t('footer_telegram_support')}</span><ArrowUpRight size={15} aria-hidden="true" />
              </a>
            </div>
          </div>
          <div>
            <h2 className="mb-3 text-sm font-bold uppercase tracking-[.12em] text-accent">{t('footer_follow')}</h2>
            <p className="mb-4 text-sm leading-6 text-muted-foreground">{t('footer_follow_sub')}</p>
            <div className="flex flex-wrap gap-2">
              {[[Camera, 'Instagram', instagram], [Music2, 'TikTok', tiktok]].map(([Icon, label, href]) => href ? <a key={label} href={href} aria-label={label} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[.04] px-3 text-sm font-semibold hover:border-accent/50 hover:bg-white/[.08]"><Icon size={17} className="text-accent" aria-hidden="true" />{label}<ArrowUpRight size={14} aria-hidden="true" /></a> : <span key={label} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[.04] px-3 text-sm text-muted-foreground"><Icon size={17} className="text-accent" aria-hidden="true" />{label}</span>)}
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
        <Features />
        <HowItWorks />
        <Plans />
        <FinalCta />
      </main>
      <Footer />
    </>
  )
}
