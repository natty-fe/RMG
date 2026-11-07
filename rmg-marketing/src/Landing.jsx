import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import {
  QrCode, ChefHat, Wallet, Boxes, BarChart3, ArrowRight, Check, Menu as MenuIcon, X, CircleCheck,
  Users, Plus, ShoppingBag, Utensils, ArrowUpRight, Mail, Send, Camera, Music2, TrendingUp, BellRing,
  Sparkles, BookOpen, WifiOff, Languages, Calculator, Tablet, Video, Bot, CalendarDays, ChevronDown,
  LayoutDashboard, Receipt, TriangleAlert, Clock, RotateCcw, ShieldCheck,
} from 'lucide-react'
import { Logo, LangToggle, Button } from './components/ui'
import { useLang, formatETB, strings } from './lib/i18n'
import { menu } from './lib/data'
import restaurantInterior720 from './assets/restaurant/restaurant-interior-720.webp'
import restaurantInterior1440 from './assets/restaurant/restaurant-interior-1440.webp'
import restaurantRoof720 from './assets/restaurant/restaurant-roof-720.webp'
import restaurantRoof1440 from './assets/restaurant/restaurant-roof-1440.webp'

// WebP at a phone width and a laptop width; the page built for disk carries only the smaller one
const shot = (small, large) => (import.meta.env.MODE === 'file' ? { src: small } : { src: large, srcSet: `${small} 720w, ${large} 1440w` })
const photos = {
  interior: shot(restaurantInterior720, restaurantInterior1440),
  roof: shot(restaurantRoof720, restaurantRoof1440),
}

// The brand's deep green, used for the dark bands of the page
const DEEP = 'bg-[#102f29]'
// The gold call to action used on dark bands
const GOLD_CTA = '!border-accent !bg-accent !text-[#1c1408] hover:!bg-[#d49b52]'
const GHOST_ON_DARK = '!border-white/30 !bg-transparent !text-white hover:!bg-white/10'

// Scroll to an in-page section without touching the URL hash (the router may own it)
function jump(e) {
  e.preventDefault()
  const hash = e.currentTarget.getAttribute('href')
  // Sections are built as they near the screen; ask the target to build now, then scroll to it
  window.dispatchEvent(new CustomEvent('rmg-jump', { detail: hash.slice(1) }))
  requestAnimationFrame(() => document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' }))
}

const dish = (id) => menu.find((m) => m.id === id)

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

// Builds a section only when the visitor scrolls near it, so the first screen loads fast and each
// later section's code, pictures and animations arrive just before they're needed. Until then a
// block of the same rough height keeps the page length (and in-page links) steady.
function LazySection({ id, minHeight = 600, className = '', children }) {
  const ref = useRef(null)
  const [show, setShow] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (show) return undefined
    const el = ref.current
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setShow(true)
        io.disconnect()
      }
    }, { rootMargin: '600px 0px' })
    io.observe(el)
    // An in-page link aimed at this section builds it straight away
    const onHash = (e) => {
      if (e.detail === id) setShow(true)
    }
    window.addEventListener('rmg-jump', onHash)
    return () => {
      io.disconnect()
      window.removeEventListener('rmg-jump', onHash)
    }
  }, [show, id])
  return (
    <div ref={ref} id={id} className={`scroll-mt-16 ${className}`} style={show ? undefined : { minHeight }}>
      {show ? children : null}
    </div>
  )
}

// Faint grid and soft brand-coloured light, for the dark bands
function Backdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-[linear-gradient(rgb(255_255_255/0.045)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.045)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_at_center,black_35%,transparent_80%)]" />
      <div className="absolute -right-40 -top-40 h-[34rem] w-[34rem] rounded-full bg-[#c68b42]/20 blur-[120px]" />
      <div className="absolute -bottom-48 -left-40 h-[36rem] w-[36rem] rounded-full bg-[#2c6b55]/30 blur-[130px]" />
    </div>
  )
}

// Ethiopian tibeb-style woven border used above the footer
function Tibeb({ className = '' }) {
  const svg =
    "<svg xmlns='http://www.w3.org/2000/svg' width='24' height='12'><rect width='24' height='12' fill='%23102f29'/><path d='M0 6 L6 0 L12 6 L6 12Z' fill='%23173f35'/><path d='M12 6 L18 0 L24 6 L18 12Z' fill='%23c68b42'/><circle cx='6' cy='6' r='1.6' fill='%2327845a'/><circle cx='18' cy='6' r='1.6' fill='%2327845a'/></svg>"
  return <div aria-hidden="true" className={`h-3 w-full ${className}`} style={{ backgroundImage: `url("data:image/svg+xml,${svg}")`, backgroundSize: '24px 12px' }} />
}

function Eyebrow({ children, dark = false }) {
  return <p className={`text-xs font-bold uppercase tracking-[0.16em] ${dark ? 'text-[#e8c48f]' : 'text-[#8a5a1f]'}`}>{children}</p>
}

function SectionHead({ eyebrow, title, sub, dark = false, className = '', align = 'center' }) {
  return (
    <Reveal className={`${align === 'center' ? 'mx-auto max-w-2xl text-center' : 'max-w-xl'} ${className}`}>
      {eyebrow && <Eyebrow dark={dark}>{eyebrow}</Eyebrow>}
      <h2 className="mt-3 text-balance font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {sub && <p className={`mt-4 text-lg ${dark ? 'text-white/75' : 'text-[#5d655f]'}`}>{sub}</p>}
    </Reveal>
  )
}

// A tick-led list used in several sections
function Ticks({ items, dark = false, className = '' }) {
  return (
    <ul className={`space-y-2.5 ${className}`}>
      {items.map((item) => (
        <li key={item} className={`flex items-start gap-2.5 text-sm ${dark ? 'text-white/85' : 'text-foreground'}`}>
          <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${dark ? 'bg-[#e8c48f]/20 text-[#e8c48f]' : 'bg-success-soft text-success'}`}>
            <Check size={12} strokeWidth={3} aria-hidden="true" />
          </span>
          {item}
        </li>
      ))}
    </ul>
  )
}

/* ---------------- Navigation ---------------- */

function Nav() {
  const { t } = useLang()
  const [open, setOpen] = useState(false)
  // Once the hero's own buttons have scrolled away, the bar offers registration on phones too
  const [scrolled, setScrolled] = useState(false)
  const navRef = useRef(null)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 520)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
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
    ['#why', t('nav_why')],
    ['#tour', t('nav_tour')],
    ['#features', t('nav_features')],
    ['#plans', t('nav_pricing')],
    ['#faq', t('nav_faq')],
  ]
  return (
    <header ref={navRef} className={`sticky top-0 z-40 border-b bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-md transition-colors ${scrolled ? 'border-[#cfd8d3]' : 'border-border'}`}>
      <a href="#main" className="sr-only rounded-lg bg-primary px-4 py-2 font-semibold text-white focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50">
        {t('skip_content')}
      </a>
      <nav className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
        <Logo />
        <div className="hidden items-center gap-6 lg:flex">
          {links.map(([href, label]) => (
            <a key={href} href={href} onClick={jump} className="rounded-md text-sm font-semibold text-[#4f5752] transition-colors hover:text-primary">
              {label}
            </a>
          ))}
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          <LangToggle />
          <Button as={Link} to="/register" size="sm">
            {t('cta_get_started')} <ArrowRight size={15} aria-hidden="true" />
          </Button>
        </div>
        <div className="flex items-center gap-1.5 lg:hidden">
          {scrolled && (
            <Button as={Link} to="/register" size="sm" className="!px-3">
              {t('nav_register_short')}
            </Button>
          )}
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
                {t('cta_register')} <ArrowRight size={17} aria-hidden="true" />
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
  const tile = { free: 'border-success/30 bg-success-soft text-success', busy: 'border-accent/50 bg-accent/15 text-[#7a4f18]', ready: 'border-primary/40 bg-primary text-white' }
  return (
    <div className="relative">
      {/* A soft gold halo behind the screen */}
      <div aria-hidden="true" className="absolute -inset-6 -z-10 rounded-[2rem] bg-gradient-to-br from-[#c68b42]/30 via-transparent to-[#2c6b55]/40 blur-2xl" />
      <div className="overflow-hidden rounded-2xl border border-white/20 bg-[#f4f6f5] text-foreground ring-1 ring-white/10">
        <div className="flex items-center gap-2 border-b border-border bg-white px-4 py-2.5">
          <span className="flex gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-[#e5e7eb]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#e5e7eb]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#e5e7eb]" />
          </span>
          <span className="ml-2 text-xs font-semibold text-[#5d655f]">RMG · {t('mk_dashboard')}</span>
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
            <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" /> {t('mk_live')}
          </span>
        </div>
        <div className="space-y-3 p-4">
          <div className="grid grid-cols-3 gap-2.5">
            {[
              [TrendingUp, t('mk_sales'), formatETB(12480, lang), 'bg-accent/15 text-[#7a4f18]'],
              [ShoppingBag, t('mk_orders'), '64', 'bg-[#e8eee9] text-primary'],
              [Utensils, t('mk_tables'), '5 / 8', 'bg-success-soft text-success'],
            ].map(([Icon, label, value, tint]) => (
              <div key={label} className="min-w-0 rounded-xl border border-border bg-white p-2.5">
                <span className={`grid h-7 w-7 place-items-center rounded-full ${tint}`}>
                  <Icon size={14} aria-hidden="true" />
                </span>
                <p className="mt-1.5 truncate text-[10px] text-[#5d655f]">{label}</p>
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
          {/* The assistant's morning note, as the manager sees it */}
          <div className="flex items-start gap-2.5 rounded-xl border border-accent/40 bg-[#fbf6ee] p-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent/20 text-[#7a4f18]">
              <Sparkles size={14} aria-hidden="true" />
            </span>
            <p className="min-w-0 text-[11px] leading-snug">
              <b className="block">{t('mk_ai_t')}</b>
              <span className="text-[#5d655f]">{t('mk_ai_d')}</span>
            </p>
          </div>
        </div>
      </div>
      {/* A guest's order arriving from their phone. Shown at once with the rest of the hero: nothing pops in after the page appears */}
      <div className="absolute -bottom-24 left-4 w-60 rounded-2xl border border-border bg-white p-3 text-foreground sm:-left-8">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#e8eee9] text-primary">
            <BellRing size={16} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold">
              {t('mk_new_order')} · {t('menu_table')} 4
            </p>
            <p className="truncate text-[11px] text-[#5d655f]">2× Doro Wat · 1× Buna</p>
          </div>
        </div>
        <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-success-soft px-2 py-1 text-[11px] font-semibold text-success">
          <CircleCheck size={13} aria-hidden="true" /> {t('mk_to_kitchen')}
        </p>
      </div>
    </div>
  )
}

function Hero() {
  const { t } = useLang()
  return (
    <section className="relative isolate overflow-hidden bg-[#0b231e] text-white">
      <Backdrop />
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-24 pt-12 sm:px-6 sm:pt-14 lg:grid-cols-[1.05fr_1fr] lg:pb-28 lg:pt-20">
        <div>
          <h1 className="max-w-[16ch] text-balance bg-gradient-to-br from-white via-white to-[#e8c48f] bg-clip-text font-display text-[2.6rem] font-bold leading-[1.05] tracking-tight text-transparent sm:text-5xl lg:text-6xl">{t('hero_title')}</h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/80">{t('hero_sub')}</p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Button as={Link} to="/register" size="lg" className={GOLD_CTA}>
              {t('cta_register')} <ArrowRight size={18} aria-hidden="true" />
            </Button>
            <Button as="a" href="#tour" onClick={jump} variant="secondary" size="lg" className={GHOST_ON_DARK}>
              {t('hero_cta_how')}
            </Button>
          </div>
          <ul className="mt-8 flex flex-col gap-2.5 text-sm text-white/85 sm:flex-row sm:flex-wrap sm:gap-x-6">
            {['hero_note_1', 'hero_note_2', 'hero_note_3'].map((key) => (
              <li key={key} className="inline-flex items-center gap-2">
                <Check size={16} strokeWidth={3} className="shrink-0 text-[#e8c48f]" aria-hidden="true" /> {t(key)}
              </li>
            ))}
          </ul>
        </div>
        <div className="mx-auto mb-20 w-full max-w-lg lg:mx-0">
          <DashboardPreview />
        </div>
      </div>
    </section>
  )
}

/* ---------------- What RMG is built to do ---------------- */

function Outcomes() {
  const { t } = useLang()
  const facts = [1, 2, 3, 4]
  const cards = [
    {
      key: 'money',
      Icon: Wallet,
      visual: (
        <div className="flex h-16 items-end gap-1.5" aria-hidden="true">
          {[30, 42, 38, 55, 50, 68, 84].map((h, i, a) => (
            <span key={i} className={`flex-1 rounded-t-md ${i === a.length - 1 ? 'bg-accent' : 'bg-[#dfe7e2]'}`} style={{ height: `${h}%` }} />
          ))}
        </div>
      ),
    },
    {
      key: 'waste',
      Icon: Boxes,
      visual: (
        <div className="space-y-2" aria-hidden="true">
          {[[82, false], [64, false], [16, true]].map(([w, low], i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#eef1ef]">
                <span className={`block h-full rounded-full ${low ? 'bg-accent' : 'bg-[#2c6b55]'}`} style={{ width: `${w}%` }} />
              </span>
              {low ? <TriangleAlert size={15} className="text-[#8a5a1f]" /> : <span className="w-[15px]" />}
            </div>
          ))}
        </div>
      ),
    },
    {
      key: 'orders',
      Icon: ChefHat,
      visual: (
        <p className="flex items-center gap-2 rounded-xl border border-success/30 bg-success-soft px-3 py-2.5 text-xs font-semibold text-success">
          <CircleCheck size={15} aria-hidden="true" /> {t('mk_to_kitchen')}
        </p>
      ),
    },
  ]
  return (
    <section className="bg-white py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Plain facts about the product, not claims about other restaurants */}
        <Reveal as="dl" className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border lg:grid-cols-4">
          {facts.map((n) => (
            <div key={n} className="bg-white px-5 py-6 sm:px-6">
              <dt className="sr-only">{t(`fact_${n}_l`)}</dt>
              <dd>
                <span className="block font-display text-3xl font-bold tracking-tight text-primary sm:text-4xl">{t(`fact_${n}_v`)}</span>
                <span className="mt-1 block text-sm text-[#5d655f]">{t(`fact_${n}_l`)}</span>
              </dd>
            </div>
          ))}
        </Reveal>

        <SectionHead eyebrow={t('out_eyebrow')} title={t('out_title')} sub={t('out_sub')} className="mt-20" />
        <ul className="mt-12 grid gap-5 md:grid-cols-3">
          {cards.map(({ key, Icon, visual }, i) => (
            <Reveal as="li" key={key} delay={i * 0.06} className="flex flex-col rounded-2xl border border-border bg-[#fafbfa] p-6">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary text-white">
                  <Icon size={19} aria-hidden="true" />
                </span>
                <p className="text-sm font-bold uppercase tracking-[0.12em] text-[#8a5a1f]">{t(`out_${key}_t`)}</p>
              </div>
              <h3 className="mt-5 font-display text-xl font-bold">{t(`out_${key}_k`)}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-[#5d655f]">{t(`out_${key}_d`)}</p>
              <div className="mt-6 rounded-xl border border-border bg-white p-4">{visual}</div>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  )
}

/* ---------------- The old way against RMG ---------------- */

function OldVsNew() {
  const { t } = useLang()
  const rows = ['paper', 'wrong', 'cash', 'stock', 'blind', 'menu']
  return (
    <section className="bg-[#f4f6f5] py-20 sm:py-28">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <SectionHead eyebrow={t('old_eyebrow')} title={t('old_title')} sub={t('old_sub')} />
        <Reveal className="mt-12 overflow-hidden rounded-2xl border border-border bg-white">
          <div className="hidden grid-cols-[9rem_1fr_1fr] border-b border-border bg-[#fafbfa] text-xs font-bold uppercase tracking-[0.14em] md:grid">
            <span className="px-5 py-3" />
            <p className="flex items-center gap-2 px-5 py-3 text-[#5d655f]">
              <X size={14} aria-hidden="true" /> {t('old_label')}
            </p>
            <p className="flex items-center gap-2 bg-primary px-5 py-3 text-white">
              <Check size={14} strokeWidth={3} aria-hidden="true" /> {t('new_label')}
            </p>
          </div>
          <ul className="divide-y divide-border">
            {rows.map((key) => (
              <li key={key} className="grid md:grid-cols-[9rem_1fr_1fr]">
                <p className="px-5 pt-5 text-sm font-bold text-primary md:py-5">{t(`row_${key}`)}</p>
                <p className="flex items-start gap-3 px-5 pt-3 text-sm text-[#5d655f] md:py-5">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#eceeed] text-[#6b716d]">
                    <X size={12} strokeWidth={3} aria-hidden="true" />
                  </span>
                  <span>
                    <span className="sr-only">{t('old_label')}: </span>
                    {t(`old_${key}`)}
                  </span>
                </p>
                <p className="flex items-start gap-3 px-5 pb-5 pt-3 text-sm font-medium text-foreground md:bg-[#f3f7f5] md:py-5">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary text-white">
                    <Check size={12} strokeWidth={3} aria-hidden="true" />
                  </span>
                  <span>
                    <span className="sr-only">{t('new_label')}: </span>
                    {t(`new_${key}`)}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal className="mt-8 flex flex-col items-center gap-4 text-center sm:flex-row sm:justify-center">
          <p className="font-display text-lg font-bold text-primary">{t('old_sum')}</p>
          <Button as={Link} to="/register" size="sm">
            {t('cta_register')} <ArrowRight size={15} aria-hidden="true" />
          </Button>
        </Reveal>
      </div>
    </section>
  )
}

/* ---------------- The product, one screen at a time ---------------- */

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

function Phone({ children }) {
  return (
    <div className="relative mx-auto h-[400px] w-[220px] shrink-0 rounded-[2.2rem] border-[6px] border-[#1d2522] bg-[#1d2522]">
      <span className="absolute left-1/2 top-1.5 z-10 h-3.5 w-16 -translate-x-1/2 rounded-full bg-[#1d2522]" aria-hidden="true" />
      {/* The screens set their own colours; this keeps them from inheriting the dark band's white text */}
      <div className="h-full w-full overflow-hidden rounded-[1.75rem] bg-white text-left text-foreground">{children}</div>
    </div>
  )
}

// A browser-style frame around a product screen
function Frame({ title, right, children }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#f4f6f5] text-left text-foreground">
      <div className="flex items-center gap-2 border-b border-border bg-white px-4 py-2.5">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-[#e5e7eb]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#e5e7eb]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#e5e7eb]" />
        </span>
        <span className="ml-1 truncate text-xs font-semibold text-[#5d655f]">RMG · {title}</span>
        <span className="ml-auto shrink-0">{right}</span>
      </div>
      {children}
    </div>
  )
}

function DashMock() {
  const { t, lang, pick } = useLang()
  const hours = [12, 18, 34, 58, 72, 46, 30, 26, 40, 64, 80, 52]
  const methods = [[t('pay_cash'), 6490], ['telebirr', 4120], ['CBE Birr', 1870]]
  const total = methods.reduce((s, [, v]) => s + v, 0)
  const best = [['doro-wat', 21], ['special-tibs', 17], ['buna', 38]]
  return (
    <Frame
      title={t('mk_dashboard')}
      right={
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e8eee9] px-2.5 py-1 text-[10px] font-semibold text-primary">
          <CalendarDays size={12} aria-hidden="true" /> {t('mk_et_date')}
        </span>
      }
    >
      <div className="grid gap-3 p-4 sm:grid-cols-[1.4fr_1fr]">
        <div className="space-y-3">
          <div className="grid grid-cols-[1.5fr_1fr_1fr] gap-2.5">
            {[[t('mk_sales'), formatETB(total, lang)], [t('mk_orders'), '64'], [t('mk_tables'), '5 / 8']].map(([label, value]) => (
              <div key={label} className="min-w-0 rounded-xl border border-border bg-white p-2.5">
                <p className="truncate text-[10px] text-[#5d655f]">{label}</p>
                <p className="tabular mt-0.5 truncate text-xs font-bold">{value}</p>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-border bg-white p-3">
            <p className="text-[11px] font-semibold">{t('mk_sales')}</p>
            <div className="mt-3 flex h-28 items-end gap-1" aria-hidden="true">
              {hours.map((h, i) => (
                <span key={i} className={`flex-1 rounded-t ${i === 10 ? 'bg-accent' : 'bg-[#2c6b55]/80'}`} style={{ height: `${h}%` }} />
              ))}
            </div>
            <div className="mt-1 flex justify-between text-[9px] text-[#5d655f]" aria-hidden="true">
              <span>8:00</span>
              <span>14:00</span>
              <span>19:00</span>
            </div>
          </div>
        </div>
        <div className="space-y-3">
          <div className="rounded-xl border border-border bg-white p-3">
            <p className="text-[11px] font-semibold">{t('pay_by_method')}</p>
            <ul className="mt-2.5 space-y-2.5">
              {methods.map(([label, value], i) => (
                <li key={label} className="text-[11px]">
                  <span className="flex justify-between gap-2">
                    <span className="font-semibold">{label}</span>
                    <span className="tabular text-[#5d655f]">{formatETB(value, lang)}</span>
                  </span>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[#eef1ef]">
                    <span className={`block h-full rounded-full ${['bg-primary', 'bg-accent', 'bg-[#2c6b55]'][i]}`} style={{ width: `${(value / total) * 100}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-border bg-white p-3">
            <p className="text-[11px] font-semibold">{t('mk_best')}</p>
            <ol className="mt-2 space-y-1.5">
              {best.map(([id, n], i) => (
                <li key={id} className="flex items-center gap-2 text-[11px]">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#e8eee9] text-[10px] font-bold text-primary">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{pick(dish(id)?.name)}</span>
                  <span className="tabular font-bold">{n}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </Frame>
  )
}

// The kitchen board: visitors can press Accept and Finished to move the tickets along
function KitchenMock() {
  const { t, pick } = useLang()
  const start = () => [
    { id: 'A-1044', table: 2, time: '12:41', items: [[2, 'doro-wat']], note: true, stage: 0 },
    { id: 'A-1043', table: 7, time: '12:39', items: [[1, 'special-tibs'], [2, 'buna']], stage: 0 },
    { id: 'A-1042', table: 4, time: '12:34', items: [[1, 'doro-wat'], [1, 'buna']], stage: 1 },
    { id: 'A-1041', table: 5, time: '12:30', items: [[3, 'buna']], stage: 2 },
  ]
  const [tickets, setTickets] = useState(start)
  const move = (id) => setTickets((all) => all.map((k) => (k.id === id ? { ...k, stage: k.stage + 1 } : k)))
  const columns = [
    ['kds_new', 'border-accent/60', 'bg-accent/15 text-[#7a4f18]'],
    ['kds_cooking', 'border-primary/40', 'bg-[#e8eee9] text-primary'],
    ['kds_done', 'border-success/40', 'bg-success-soft text-success'],
  ]
  const allDone = tickets.every((k) => k.stage === 2)
  return (
    <Frame
      title={t('tour_kitchen_t')}
      right={
        allDone ? (
          <button type="button" onClick={() => setTickets(start())} className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-border px-2 text-[11px] font-semibold text-primary hover:bg-muted">
            <RotateCcw size={12} aria-hidden="true" /> {t('kds_reset')}
          </button>
        ) : (
          <span className="text-[11px] font-semibold text-[#8a5a1f]">{t('tour_kitchen_try')}</span>
        )
      }
    >
      <div className="grid gap-3 p-4 sm:grid-cols-3">
        {columns.map(([label, border, chip], stage) => {
          const list = tickets.filter((k) => k.stage === stage)
          return (
            <div key={label} className="min-w-0 rounded-xl bg-[#e9edeb] p-2.5">
              <p className="flex items-center justify-between px-1 text-[11px] font-bold">
                {t(label)}
                <span className={`rounded-full px-2 py-0.5 text-[10px] ${chip}`}>{list.length}</span>
              </p>
              <ul className="mt-2 space-y-2" aria-live="polite">
                {list.length === 0 && <li className="rounded-lg border border-dashed border-[#c9d1cc] p-3 text-center text-[11px] text-[#5d655f]">{t('kds_empty')}</li>}
                {list.map((k) => (
                  <li key={k.id} className={`rounded-lg border-l-4 bg-white p-2.5 ${border}`}>
                    <p className="flex items-center justify-between text-[11px]">
                      <b>{k.id} · {t('menu_table')} {k.table}</b>
                      <span className="inline-flex items-center gap-1 text-[#5d655f]">
                        <Clock size={10} aria-hidden="true" /> {k.time}
                      </span>
                    </p>
                    <ul className="mt-1.5 space-y-0.5 text-[11px]">
                      {k.items.map(([n, id]) => (
                        <li key={id}>
                          <b className="text-primary">{n}×</b> {pick(dish(id)?.name)}
                        </li>
                      ))}
                    </ul>
                    {k.note && <p className="mt-1.5 rounded bg-[#fbf6ee] px-1.5 py-0.5 text-[10px] font-semibold text-[#7a4f18]">{t('kds_note')}</p>}
                    {stage < 2 ? (
                      <button
                        type="button"
                        onClick={() => move(k.id)}
                        className={`mt-2 min-h-9 w-full cursor-pointer rounded-md text-[11px] font-bold text-white transition-colors ${stage === 0 ? 'bg-primary hover:bg-primary-hover' : 'bg-success hover:brightness-110'}`}
                      >
                        {stage === 0 ? t('kds_accept') : t('kds_finish')}
                      </button>
                    ) : (
                      <p className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-success">
                        <CircleCheck size={12} aria-hidden="true" /> {t('kds_done')}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    </Frame>
  )
}

function ScreenOrder() {
  const { pick, lang, t } = useLang()
  const reduce = useReducedMotion()
  const items = ['doro-wat', 'special-tibs', 'buna'].map(dish).filter(Boolean)
  const [added, setAdded] = useState(reduce ? items.length : 0)
  useEffect(() => {
    if (added >= items.length) return undefined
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
              <span className="tabular block whitespace-nowrap text-[11px] text-[#5d655f]">{formatETB(item.price, lang)}</span>
            </span>
            <span className={`grid h-7 w-7 place-items-center rounded-lg text-white transition-colors ${i < added ? 'bg-success' : 'bg-primary'}`}>
              {i < added ? <Check size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
            </span>
          </li>
        ))}
      </ul>
      <div className="p-3">
        <div className="flex items-center justify-between gap-2 whitespace-nowrap rounded-xl bg-primary px-3 py-2.5 text-xs font-bold text-white">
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

function QrMock() {
  const { t } = useLang()
  return (
    <div className="flex items-center justify-center gap-6 py-2">
      <div className="hidden w-44 shrink-0 rounded-2xl bg-white p-4 text-center text-foreground sm:block">
        <p className="text-xs font-bold text-primary">Habesha Kitchen</p>
        <div className="mx-auto mt-3 w-32">
          <FakeQR />
        </div>
        <p className="mt-3 font-display text-lg font-bold">{t('menu_table')} 4</p>
        <p className="mt-1 text-[11px] leading-snug text-[#5d655f]">{t('join_card')}</p>
      </div>
      <ArrowRight size={22} className="hidden shrink-0 text-[#e8c48f] sm:block" aria-hidden="true" />
      <Phone>
        <ScreenOrder />
      </Phone>
    </div>
  )
}

function ScreenPay() {
  const { t, lang } = useLang()
  const reduce = useReducedMotion()
  const methods = [t('pay_cash'), 'telebirr', 'CBE Birr']
  const [paid, setPaid] = useState(reduce ? 3 : 0)
  useEffect(() => {
    if (paid >= 3) return undefined
    const id = setTimeout(() => setPaid((n) => n + 1), 900)
    return () => clearTimeout(id)
  }, [paid])

  return (
    <div className="flex h-full flex-col bg-[#f4f6f5] p-3 pt-7">
      <p className="text-xs font-semibold text-[#5d655f]">
        {t('menu_table')} 4 · {t('c_split_equal')} · 3
      </p>
      <p className="tabular font-display text-xl font-bold">{formatETB(1095, lang)}</p>
      <ul className="mt-3 space-y-2">
        {[0, 1, 2].map((n) => (
          <li key={n} className={`rounded-xl border p-2 text-xs transition-colors duration-300 ${n < paid ? 'border-success/40 bg-success-soft' : 'border-border bg-white'}`}>
            <span className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-semibold">
                {n < paid ? <CircleCheck size={14} className="text-success" aria-hidden="true" /> : <span className="h-3.5 w-3.5 rounded-full border-2 border-border" />}
                {t('c_payer')} {n + 1}
              </span>
              <span className="tabular font-bold">{formatETB(365, lang)}</span>
            </span>
            <span className="mt-1 block pl-[22px] text-[10px] font-semibold text-[#5d655f]">{methods[n]}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-border">
        <motion.div className="h-full origin-left rounded-full bg-success" initial={false} animate={{ scaleX: paid / 3 }} transition={{ duration: 0.4 }} />
      </div>
      {paid === 3 && (
        <p className="mx-auto mt-auto flex items-center gap-1.5 rounded-full bg-success px-3 py-1.5 text-xs font-bold text-white">
          <CircleCheck size={14} aria-hidden="true" /> {t('c_settled')}
        </p>
      )}
    </div>
  )
}

function PayMock() {
  const { t, lang } = useLang()
  const rows = [[t('pay_cash'), 6490], ['telebirr', 4120], ['CBE Birr', 1870]]
  return (
    <div className="flex items-center justify-center gap-6 py-2">
      <Phone>
        <ScreenPay />
      </Phone>
      <div className="hidden w-52 shrink-0 rounded-2xl bg-white p-4 text-foreground sm:block">
        <p className="flex items-center gap-2 text-xs font-bold text-primary">
          <Receipt size={14} aria-hidden="true" /> {t('tour_pay_2')}
        </p>
        <ul className="mt-3 space-y-2 text-xs">
          {rows.map(([label, v]) => (
            <li key={label} className="flex justify-between gap-2">
              <span>{label}</span>
              <span className="tabular font-semibold">{formatETB(v, lang)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between gap-2 border-t border-border pt-2.5 text-xs font-bold">
          <span>Σ</span>
          <span className="tabular">{formatETB(12480, lang)}</span>
        </p>
        <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-success-soft px-2 py-1.5 text-[11px] font-semibold text-success">
          <CircleCheck size={13} aria-hidden="true" /> {t('c_settled')}
        </p>
      </div>
    </div>
  )
}

// The manager's assistant. Its own language switch shows it answering in each language.
function AiMock() {
  const { lang } = useLang()
  const [chatLang, setChatLang] = useState(lang)
  useEffect(() => setChatLang(lang), [lang])
  const c = (key) => strings[chatLang][key] ?? strings.en[key]
  return (
    <Frame
      title={c('tour_ai_t')}
      right={
        <span className="flex gap-1" role="group" aria-label={c('set_language')}>
          {[['en', 'EN'], ['am', 'አማ'], ['om', 'OM']].map(([code, label]) => (
            <button
              key={code}
              type="button"
              aria-pressed={chatLang === code}
              onClick={() => setChatLang(code)}
              className="min-h-8 min-w-9 cursor-pointer rounded-lg border border-border px-2 text-[11px] font-bold text-[#4f5752] hover:bg-muted"
            >
              {label}
            </button>
          ))}
        </span>
      }
    >
      <div lang={chatLang} className="space-y-3 p-4">
        <p className="ml-auto max-w-[80%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2.5 text-sm text-white">{c('ai_q')}</p>
        <div className="flex max-w-[90%] items-start gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent/20 text-[#7a4f18]">
            <Bot size={16} aria-hidden="true" />
          </span>
          <div className="space-y-2">
            <p className="rounded-2xl rounded-tl-md border border-border bg-white px-3.5 py-2.5 text-sm">{c('ai_a_brief')}</p>
            <p className="flex items-start gap-2 rounded-2xl border border-accent/40 bg-[#fbf6ee] px-3.5 py-2.5 text-sm">
              <TriangleAlert size={15} className="mt-0.5 shrink-0 text-[#8a5a1f]" aria-hidden="true" />
              {c('ai_a_stock')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-border bg-white px-3 py-2.5 text-sm text-[#5d655f]" aria-hidden="true">
          <Sparkles size={15} className="shrink-0 text-accent" />
          <span className="truncate">{c('ai_input')}</span>
          <span className="ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary text-white">
            <Send size={13} />
          </span>
        </div>
      </div>
    </Frame>
  )
}

function Tour() {
  const { t } = useLang()
  const [tab, setTab] = useState(0)
  const uid = useId()
  const tabs = [
    { key: 'dash', Icon: LayoutDashboard, Mock: DashMock },
    { key: 'kitchen', Icon: ChefHat, Mock: KitchenMock },
    { key: 'qr', Icon: QrCode, Mock: QrMock },
    { key: 'pay', Icon: Wallet, Mock: PayMock },
    { key: 'ai', Icon: Sparkles, Mock: AiMock },
  ]
  const current = tabs[tab]
  // Arrow keys, Home and End move between the tabs, as for any tab list
  const onKey = (e) => {
    const last = tabs.length - 1
    const next = { ArrowRight: tab === last ? 0 : tab + 1, ArrowLeft: tab === 0 ? last : tab - 1, Home: 0, End: last }[e.key]
    if (next === undefined) return
    e.preventDefault()
    setTab(next)
    document.getElementById(`${uid}-tab-${next}`)?.focus()
  }
  return (
    <section className="relative isolate overflow-hidden bg-[#0b231e] py-20 text-white sm:py-28">
      <Backdrop />
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHead eyebrow={t('tour_eyebrow')} title={t('tour_title')} sub={t('tour_sub')} dark />

        <div className="mt-10">
          <div role="tablist" aria-label={t('tour_title')} onKeyDown={onKey} className="mx-auto flex max-w-full flex-wrap justify-center gap-1.5 rounded-2xl lg:w-max lg:flex-nowrap border border-white/10 bg-white/[0.05] p-1.5">
            {tabs.map(({ key, Icon }, i) => (
              <button
                key={key}
                id={`${uid}-tab-${i}`}
                role="tab"
                type="button"
                aria-selected={tab === i}
                aria-controls={`${uid}-panel`}
                tabIndex={tab === i ? 0 : -1}
                onClick={() => setTab(i)}
                className="tour-tab inline-flex min-h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-transparent px-4 text-sm font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white"
              >
                <Icon size={16} aria-hidden="true" /> {t(`tour_${key}_t`)}
              </button>
            ))}
          </div>
        </div>

        <div id={`${uid}-panel`} role="tabpanel" aria-labelledby={`${uid}-tab-${tab}`} tabIndex={0} className="mt-10 rounded-3xl focus-visible:outline-offset-4">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={current.key}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25 }}
              className="grid items-center gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)] lg:gap-14"
            >
              <div>
                <span className="grid h-12 w-12 place-items-center rounded-xl border border-[#c68b42]/40 bg-[#c68b42]/15 text-[#e8c48f]">
                  <current.Icon size={22} aria-hidden="true" />
                </span>
                <h3 className="mt-5 font-display text-2xl font-bold sm:text-3xl">{t(`tour_${current.key}_t`)}</h3>
                <p className="mt-3 text-white/80">{t(`tour_${current.key}_d`)}</p>
                <Ticks dark className="mt-6" items={[1, 2, 3].map((n) => t(`tour_${current.key}_${n}`))} />
              </div>
              <div className="min-h-[26rem] min-w-0">
                <current.Mock />
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  )
}

/* ---------------- Everything included, at a glance ---------------- */

function FeatureGrid() {
  const { t } = useLang()
  const items = [
    ['qr', QrCode], ['tablet', Tablet], ['kitchen', ChefHat], ['pay', Wallet],
    ['stock', Boxes], ['reports', BarChart3], ['roles', Users], ['camera', Video],
    ['ai', Bot, true], ['cal', CalendarDays], ['offline', WifiOff], ['lang', Languages],
  ]
  return (
    <section className="bg-white py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHead eyebrow={t('feat_eyebrow')} title={t('feat_title')} sub={t('feat_sub')} />
        <ul className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {items.map(([key, Icon, isNew]) => (
            <li key={key} className="flex gap-4 bg-white p-5 transition-colors hover:bg-[#fafbfa] sm:block sm:p-6">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e8eee9] text-primary">
                <Icon size={19} aria-hidden="true" />
              </span>
              <div className="min-w-0 sm:mt-4">
                <h3 className="flex flex-wrap items-center gap-2 font-semibold">
                  {t(`g_${key}_t`)}
                  {isNew && <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#7a4f18]">{t('tag_new')}</span>}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#5d655f]">{t(`g_${key}_d`)}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/* ---------------- Getting started, and what joining includes ---------------- */

function Start() {
  const { t } = useLang()
  const included = [
    [BookOpen, 1], [QrCode, 2], [Users, 3], [BarChart3, 4],
    [Calculator, 5], [WifiOff, 6], [Send, 7], [Sparkles, 8],
  ]
  return (
    <section className="bg-[#f4f6f5] py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHead eyebrow={t('start_eyebrow')} title={t('start_title')} sub={t('start_sub')} />
        <ol className="relative mt-14 grid gap-5 md:grid-cols-3">
          {/* The thread joining the three steps on wide screens */}
          <span aria-hidden="true" className="absolute left-[16%] right-[16%] top-7 hidden h-px bg-[#c68b42]/40 md:block" />
          {[1, 2, 3].map((n, i) => (
            <Reveal as="li" key={n} delay={i * 0.06} className="relative rounded-2xl border border-border bg-white p-6 text-center">
              <span className="relative mx-auto grid h-14 w-14 place-items-center rounded-full border-4 border-[#f4f6f5] bg-primary font-display text-xl font-bold text-white">{n}</span>
              <h3 className="mt-4 font-display text-lg font-bold">{t(`start_${n}_t`)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5d655f]">{t(`start_${n}_d`)}</p>
            </Reveal>
          ))}
        </ol>

        <div className="mt-16 grid items-center gap-10 lg:grid-cols-[1.2fr_0.8fr]">
          <div>
            <Reveal>
              <h3 className="font-display text-2xl font-bold">{t('join_title')}</h3>
              <p className="mt-2 text-[#5d655f]">{t('join_sub')}</p>
            </Reveal>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2">
              {included.map(([Icon, n], i) => (
                <Reveal as="li" key={n} delay={i * 0.03} className="flex items-start gap-3 rounded-2xl border border-border bg-white p-4">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#e8eee9] text-primary">
                    <Icon size={16} aria-hidden="true" />
                  </span>
                  <span className="pt-1.5 text-sm font-medium">{t(`join_${n}`)}</span>
                </Reveal>
              ))}
            </ul>
          </div>
          {/* A table's QR card, as a guest would see it */}
          <Reveal className="relative isolate mx-auto w-full max-w-sm overflow-hidden rounded-3xl bg-[#0b231e] p-8 text-center text-white">
            <Backdrop />
            <p className="text-sm font-semibold text-[#e8c48f]">Habesha Kitchen</p>
            <div className="mx-auto mt-5 w-44 rounded-2xl bg-white p-3">
              <FakeQR />
            </div>
            <p className="mt-5 font-display text-2xl font-bold">{t('menu_table')} 4</p>
            <p className="mt-1 text-sm text-white/75">{t('join_card')}</p>
            <Button as={Link} to="/register" className={`mt-7 w-full ${GOLD_CTA}`}>
              {t('cta_register')} <ArrowRight size={17} aria-hidden="true" />
            </Button>
          </Reveal>
        </div>
      </div>
    </section>
  )
}

/* ---------------- Plans ---------------- */

function Plans() {
  const { t, lang } = useLang()
  const plans = [
    { key: 'starter', features: { en: ['1 branch', 'QR table ordering', 'Kitchen queue', 'Cash payments & receipts', 'Basic reports'], am: ['1 ቅርንጫፍ', 'የQR ጠረጴዛ ትዕዛዝ', 'የወጥ ቤት ወረፋ', 'የጥሬ ገንዘብ ክፍያ እና ደረሰኝ', 'መሰረታዊ ሪፖርቶች'], om: ['Damee 1', 'Ajaja gabatee QR', 'Tarree kushinaa', 'Kaffaltii maallaqaa fi nagahee', 'Gabaasa bu’uuraa'] } },
    { key: 'growth', popular: true, features: { en: ['Everything in Starter', 'Directory listing for takeaway', 'Bill splitting', 'Digital payments', 'Cashier shifts'], am: ['በጀማሪ ያሉት ሁሉ', 'ለይዞ መሄድ በማውጫ መመዝገብ', 'ሂሳብ መከፋፈል', 'ዲጂታል ክፍያ', 'የገንዘብ ተቀባይ ፈረቃ'], om: ['Waan Jalqabaa keessa jiru hunda', 'Fudhatanii deemuuf tarree keessatti galmaa’uu', 'Herrega qooduu', 'Kaffaltii dijitaalaa', 'Shiftii kaasheeraa'] } },
    { key: 'multi', features: { en: ['Everything in Growth', 'Multiple branches', 'Branch comparison reports', 'Inventory & purchasing', 'Refund approvals & audit trail'], am: ['በእድገት ያሉት ሁሉ', 'ብዙ ቅርንጫፎች', 'የቅርንጫፍ ንጽጽር ሪፖርት', 'ክምችት እና ግዢ', 'የተመላሽ ፈቃድ እና የኦዲት መዝገብ'], om: ['Waan Guddina keessa jiru hunda', 'Dameewwan hedduu', 'Gabaasa dameewwan walbira qabu', 'Kuusaa fi bittaa', 'Eeyyama deebii fi galmee odiitii'] } },
  ]
  return (
    <section className="bg-white py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHead eyebrow={t('nav_pricing')} title={t('plans_title')} sub={t('plans_sub')} />
        <div className="mt-12 grid items-stretch gap-5 lg:grid-cols-3">
          {plans.map((p, i) => (
            <Reveal key={p.key} delay={i * 0.06} as="article" className={`relative flex h-full flex-col rounded-2xl border p-7 ${p.popular ? 'border-primary bg-[#f3f7f5] ring-1 ring-primary' : 'border-border bg-white'}`}>
              {p.popular && <span className="absolute -top-3 left-7 rounded-full bg-primary px-3 py-1 text-xs font-bold text-white">{t('plan_popular')}</span>}
              <h3 className="font-display text-xl font-bold">{t(`plan_${p.key}`)}</h3>
              <p className="mt-1 text-sm text-[#5d655f]">{t(`plan_${p.key}_d`)}</p>
              <p className="mt-6 rounded-xl bg-accent/10 px-3 py-2 text-sm font-semibold text-[#7a4f18]">{t('plan_price_tbd')}</p>
              <Ticks className="mt-6 flex-1" items={p.features[lang] ?? p.features.en} />
              <Button as={Link} to="/register" variant={p.popular ? 'primary' : 'secondary'} className="mt-8 w-full">
                {t('plan_choose')}
              </Button>
            </Reveal>
          ))}
        </div>
        <p className="mt-8 text-center text-sm text-[#5d655f]">
          <ShieldCheck size={16} className="mr-1.5 inline-block align-[-3px] text-success" aria-hidden="true" />
          {t('plans_note')}
        </p>
      </div>
    </section>
  )
}

/* ---------------- Owners' questions ---------------- */

function Faq() {
  const { t } = useLang()
  const uid = useId()
  const keys = ['cost', 'net', 'setup', 'train', 'data', 'pay', 'app', 'device']
  const [open, setOpen] = useState(0)
  return (
    <section className="bg-[#f4f6f5] py-20 sm:py-28">
      <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div>
          <SectionHead align="left" eyebrow={t('faq_eyebrow')} title={t('faq_title')} sub={t('faq_sub')} />
          <Reveal className="mt-8">
            <Button as={Link} to="/register">
              {t('cta_register')} <ArrowRight size={17} aria-hidden="true" />
            </Button>
          </Reveal>
          <Reveal className="relative mt-10 hidden aspect-[4/3] overflow-hidden rounded-2xl lg:block">
            <img {...photos.interior} sizes="(min-width: 1024px) 30vw, 100vw" alt="Warm restaurant interior with a service counter" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
          </Reveal>
        </div>
        <ul className="divide-y divide-border self-start rounded-2xl border border-border bg-white">
          {keys.map((key, i) => {
            const isOpen = open === i
            return (
              <li key={key}>
                <h3>
                  <button
                    type="button"
                    id={`${uid}-q-${key}`}
                    aria-expanded={isOpen}
                    aria-controls={`${uid}-a-${key}`}
                    onClick={() => setOpen(isOpen ? -1 : i)}
                    className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-4 rounded-2xl px-5 py-4 text-left font-semibold transition-colors hover:text-primary sm:px-6"
                  >
                    {t(`faq_${key}_q`)}
                    <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-[#8a5a1f] transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                </h3>
                <div
                  id={`${uid}-a-${key}`}
                  role="region"
                  aria-labelledby={`${uid}-q-${key}`}
                  className={`grid transition-[grid-template-rows,visibility] duration-300 ease-out ${isOpen ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]'}`}
                >
                  <div className="overflow-hidden">
                    <p className="px-5 pb-5 text-[#4f5752] sm:px-6">{t(`faq_${key}_a`)}</p>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

/* ---------------- The closing call ---------------- */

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
            <p className="mt-4 text-lg text-white/80">{t('cta_sub')}</p>
            <ul className="mt-6 flex flex-col gap-2 text-sm text-white/85 sm:flex-row sm:flex-wrap sm:gap-x-6">
              {['hero_note_1', 'hero_note_2', 'hero_note_3'].map((key) => (
                <li key={key} className="inline-flex items-center gap-2">
                  <Check size={15} strokeWidth={3} className="shrink-0 text-[#e8c48f]" aria-hidden="true" /> {t(key)}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button as={Link} to="/register" size="lg" className={`!px-5 sm:!px-7 ${GOLD_CTA}`}>
              {t('cta_register')} <ArrowRight size={18} aria-hidden="true" />
            </Button>
            <Button as="a" href="#tour" onClick={jump} variant="secondary" size="lg" className={GHOST_ON_DARK}>
              {t('hero_cta_how')}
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
      <main id="main" tabIndex={-1} className="outline-none">
        <Hero />
        {/* Everything below the first screen is built as the visitor scrolls towards it */}
        <LazySection id="gains" minHeight={1000}>
          <Outcomes />
        </LazySection>
        <LazySection id="why" minHeight={1000}>
          <OldVsNew />
        </LazySection>
        <LazySection id="tour" minHeight={900}>
          <Tour />
        </LazySection>
        <LazySection id="features" minHeight={900}>
          <FeatureGrid />
        </LazySection>
        <LazySection id="start" minHeight={1100}>
          <Start />
        </LazySection>
        <LazySection id="plans" minHeight={900}>
          <Plans />
        </LazySection>
        <LazySection id="faq" minHeight={900}>
          <Faq />
        </LazySection>
        <LazySection minHeight={400}>
          <FinalCta />
        </LazySection>
      </main>
      <Footer />
    </>
  )
}
