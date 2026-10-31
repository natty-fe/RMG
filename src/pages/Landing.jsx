import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  motion, AnimatePresence, animate, useAnimate, useInView, useMotionValueEvent, useReducedMotion, useScroll,
} from 'framer-motion'
import {
  QrCode, ChefHat, SplitSquareHorizontal, Wallet, Building2, Calculator, Boxes, BarChart3,
  ArrowRight, Check, Menu as MenuIcon, X, CircleCheck, Store, Smartphone, Users, Plus, ShoppingBag, Utensils,
  BookOpen, Gift, WifiOff, Languages,
} from 'lucide-react'
import { Logo, LangToggle, Button, StatusBadge } from '../components/ui'
import Dish from '../components/FoodArt'
import { useLang, formatETB } from '../lib/i18n'
import { menu, findRestaurant, categories, photo, photos, dishPhoto } from '../lib/data'

const ease = [0.22, 1, 0.36, 1]
const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease } },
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
    "<svg xmlns='http://www.w3.org/2000/svg' width='24' height='12'><rect width='24' height='12' fill='%232b0a0a'/><path d='M0 6 L6 0 L12 6 L6 12Z' fill='%23b91c1c'/><path d='M12 6 L18 0 L24 6 L18 12Z' fill='%23ca8a04'/><circle cx='6' cy='6' r='1.6' fill='%2316a34a'/><circle cx='18' cy='6' r='1.6' fill='%2316a34a'/></svg>"
  return <div aria-hidden="true" className={`h-3 w-full ${className}`} style={{ backgroundImage: `url("data:image/svg+xml,${svg}")`, backgroundSize: '24px 12px' }} />
}

function Counter({ to }) {
  const ref = useRef(null)
  // Counts up again each time the numbers scroll back into view
  const inView = useInView(ref, { amount: 0.3 })
  const reduce = useReducedMotion()
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!inView) return setN(0)
    if (reduce) return setN(to)
    const c = animate(0, to, { duration: 1.2, ease, onUpdate: (v) => setN(Math.round(v)) })
    return () => c.stop()
  }, [inView, to, reduce])
  return <span ref={ref}>{n}</span>
}

// Cycles through a list on an interval; holds still under reduced motion
function useCycle(length, ms) {
  const reduce = useReducedMotion()
  const [i, setI] = useState(0)
  useEffect(() => {
    if (reduce) return
    const id = setInterval(() => setI((x) => (x + 1) % length), ms)
    return () => clearInterval(id)
  }, [length, ms, reduce])
  return i
}

function Nav() {
  const { t } = useLang()
  const [open, setOpen] = useState(false)
  const links = [
    ['#how', t('story_title')],
    ['#taste', t('nav_dishes')],
    ['#features', t('nav_features')],
    ['#plans', t('nav_pricing')],
  ]
  return (
    <header className="sticky top-0 z-40 glass rounded-none border-x-0 border-t-0">
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <div className="hidden items-center gap-5 lg:flex">
          {links.map(([href, label]) => (
            <a key={href} href={href} onClick={jump} className="text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">
              {label}
            </a>
          ))}
          <LangToggle />
          <Button as={Link} to="/staff" variant="secondary" size="sm">
            {t('nav_staff')}
          </Button>
        </div>
        <button
          className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl hover:bg-muted lg:hidden"
          onClick={() => setOpen(!open)}
          aria-label="Menu"
          aria-expanded={open}
        >
          {open ? <X size={22} /> : <MenuIcon size={22} />}
        </button>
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
              <Link to="/restaurants" className="block rounded-lg px-3 py-3 font-semibold hover:bg-muted">
                {t('nav_directory')}
              </Link>
              <Link to="/staff" className="block rounded-lg px-3 py-3 font-semibold hover:bg-muted">
                {t('nav_staff')}
              </Link>
              <LangToggle className="mt-2" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

/* ---------------- Hero ---------------- */

function HeroVisual() {
  const { t, lang } = useLang()
  const events = [
    [QrCode, t('live_new_order'), 'bg-warning-soft text-warning'],
    [ChefHat, t('live_accepted'), 'bg-info-soft text-info'],
    [Utensils, t('live_preparing'), 'bg-accent-soft text-accent'],
    [CircleCheck, t('live_settled'), 'bg-success-soft text-success'],
  ]
  const i = useCycle(events.length, 2400)
  const [Icon, text, tone] = events[i]

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[460px]">
      <div className="absolute inset-8 -z-10 rounded-full bg-gradient-to-br from-primary/25 via-accent/20 to-transparent blur-3xl" aria-hidden="true" />

      <motion.div
        initial={{ opacity: 0, scale: 0.9, rotate: -4 }}
        animate={{ opacity: 1, scale: 1, rotate: -3 }}
        transition={{ duration: 0.9, ease }}
        className="absolute inset-[6%] overflow-hidden rounded-[2.5rem] shadow-2xl ring-8 ring-white"
      >
        {/* A slow drift keeps the photo alive without distracting */}
        <motion.img
          src={photo(photos.sharedPlate, 900)}
          alt={t('hero_photo_alt')}
          className="h-full w-full object-cover"
          animate={{ scale: [1, 1.08, 1] }}
          transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
        />
      </motion.div>

      <motion.div
        className="absolute -right-2 top-2 w-[26%]"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: [0, -10, 0] }}
        transition={{ opacity: { delay: 0.5 }, y: { duration: 4, repeat: Infinity, ease: 'easeInOut' } }}
      >
        <img src={photo(photos.jebena, 400)} alt="" className="aspect-square w-full rounded-full object-cover shadow-xl ring-4 ring-white" />
      </motion.div>
      <motion.div
        className="absolute -left-2 bottom-6 w-[24%]"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: [0, 10, 0] }}
        transition={{ opacity: { delay: 0.7 }, y: { duration: 5, repeat: Infinity, ease: 'easeInOut' } }}
      >
        <img src={photo(photos.juices, 400)} alt="" className="aspect-square w-full rounded-full object-cover shadow-xl ring-4 ring-white" />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, x: -20 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 0.6 }}
        className="absolute left-0 top-[10%] flex items-center gap-2 clay px-3 py-2 shadow-lg"
      >
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-foreground text-white">
          <QrCode size={16} aria-hidden="true" />
        </span>
        <span className="text-sm font-bold">
          {t('menu_table')} 4 <span className="block text-xs font-semibold text-muted-foreground">Habesha Kitchen</span>
        </span>
      </motion.div>

      {/* Live order feed */}
      <div className="absolute -bottom-2 right-0 w-[min(250px,70%)]" aria-live="polite">
        <AnimatePresence mode="wait">
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, transition: { duration: 0.18 } }}
            transition={{ duration: 0.35, ease }}
            className="flex items-center gap-3 clay p-3 shadow-xl"
          >
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone}`}>
              <Icon size={18} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold">{text}</span>
              <span className="tabular text-xs text-muted-foreground">{formatETB(1400, lang)}</span>
            </span>
          </motion.div>
        </AnimatePresence>
        <div className="mt-2 flex justify-end gap-1.5" aria-hidden="true">
          {events.map((_, k) => (
            <span key={k} className={`h-1.5 rounded-full transition-all duration-300 ${k === i ? 'w-5 bg-primary' : 'w-1.5 bg-border'}`} />
          ))}
        </div>
      </div>
    </div>
  )
}

function RotatingWord() {
  const { t } = useLang()
  const words = [t('menu_dinein'), t('dir_takeaway')]
  const icons = [Utensils, ShoppingBag]
  const i = useCycle(words.length, 2000)
  const Icon = icons[i]
  return (
    <span className="relative inline-flex h-9 min-w-36 items-center overflow-hidden rounded-full bg-foreground px-3 align-middle text-white">
      <AnimatePresence mode="wait">
        <motion.span
          key={i}
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -20, opacity: 0 }}
          transition={{ duration: 0.3, ease }}
          className="flex items-center gap-1.5 text-sm font-bold"
        >
          <Icon size={15} aria-hidden="true" /> {words[i]}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

function Hero() {
  const { t } = useLang()
  return (
    <section className="relative overflow-hidden">
      <motion.div
        aria-hidden="true"
        className="absolute -left-40 -top-40 -z-10 h-[28rem] w-[28rem] rounded-full bg-accent/15 blur-3xl"
        animate={{ x: [0, 40, 0], y: [0, 30, 0] }}
        transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
      />
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 pt-12 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-16">
        <motion.div variants={stagger} initial="hidden" animate="show">
          <motion.p variants={fadeUp} className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-3.5 py-1.5 text-sm font-bold text-accent">
            <span className="flex gap-0.5" aria-hidden="true">
              <span className="h-2.5 w-1.5 rounded-sm bg-green-600" />
              <span className="h-2.5 w-1.5 rounded-sm bg-yellow-400" />
              <span className="h-2.5 w-1.5 rounded-sm bg-red-600" />
            </span>
            {t('hero_badge')}
          </motion.p>
          <motion.h1 variants={fadeUp} className="mt-5 font-display text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
            {t('hero_title')}
          </motion.h1>
          <motion.p variants={fadeUp} className="mt-5 flex flex-wrap items-center gap-2 text-lg font-semibold">
            {t('hero_built_for')} <RotatingWord />
          </motion.p>
          <motion.p variants={fadeUp} className="mt-4 max-w-xl text-lg text-muted-foreground">
            {t('hero_sub')}
          </motion.p>
          <motion.div variants={fadeUp} className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button as="a" href="#plans" onClick={jump} size="lg">
              {t('cta_register')} <ArrowRight size={18} aria-hidden="true" />
            </Button>
            <Button as={Link} to="/restaurants" variant="secondary" size="lg">
              {t('cta_order')}
            </Button>
          </motion.div>
          <motion.dl variants={fadeUp} className="mt-10 grid max-w-lg grid-cols-2 gap-5 sm:grid-cols-4">
            {[
              [3, t('hero_stat_1')],
              [3, t('hero_stat_2')],
              [2, t('hero_stat_3')],
              [5, t('stat_roles')],
            ].map(([n, label]) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="tabular font-display text-3xl font-bold text-primary">
                  <Counter to={n} />
                </dd>
              </div>
            ))}
          </motion.dl>
        </motion.div>
        <HeroVisual />
      </div>
      <Tibeb />
    </section>
  )
}

/* ---------------- Who it's for ---------------- */

function Sides() {
  const { t } = useLang()
  const sides = [
    [Store, 'owner', 'border-t-primary', 'bg-primary'],
    [Users, 'staff', 'border-t-accent', 'bg-accent'],
    [Smartphone, 'guest', 'border-t-success', 'bg-success'],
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
          {sides.map(([Icon, key, border, bg]) => (
            <motion.article
              key={key}
              variants={fadeUp}
              whileHover={{ y: -6 }}
              transition={{ type: 'spring', stiffness: 300, damping: 22 }}
              className={`rounded-3xl border border-t-4 border-border bg-card p-7 shadow-sm ${border}`}
            >
              <span className={`grid h-14 w-14 place-items-center rounded-2xl text-white ${bg}`}>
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
    <svg viewBox={`-1 -1 ${size + 2} ${size + 2}`} className="h-full w-full" fill="#2b0a0a" aria-hidden="true">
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
      <div className="bg-gradient-to-br from-red-700 to-amber-600 px-4 pb-4 pt-6 text-white">
        <p className="font-display text-lg font-bold">Habesha Kitchen</p>
        <p className="text-xs text-white/80">
          {t('menu_table')} 4 · {lang === 'am' ? 'አማርኛ' : 'English'}
        </p>
      </div>
      <ul className="flex-1 space-y-2 p-3">
        {items.map(([kind, item], i) => (
          <motion.li
            key={item.id}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.12 }}
            className="flex items-center gap-2.5 clay-sm p-2"
          >
            <Dish kind={kind} label={pick(item.name)} className="h-11 w-11 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{pick(item.name)}</span>
              <span className="tabular text-xs text-primary">{formatETB(item.price, lang)}</span>
            </span>
            <motion.span
              animate={i < added ? { scale: [1, 1.3, 1], backgroundColor: '#15803d' } : {}}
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
    <div className="relative mx-auto h-[400px] w-[210px] shrink-0 rounded-[2.4rem] border-[7px] border-foreground bg-foreground shadow-2xl sm:h-[500px] sm:w-[260px]">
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
  useMotionValueEvent(scrollYProgress, 'change', (v) => setStep(Math.min(3, Math.max(0, Math.floor(v * 4)))))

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
    <div className="mx-auto max-w-6xl px-4 pt-24 sm:px-6">
      <h2 className="font-display text-3xl font-bold sm:text-4xl">{t('story_title')}</h2>
      <p className="mt-3 text-lg text-white/70">{t('story_sub')}</p>
    </div>
  )

  // Without scroll effects, show every step in reading order
  if (reduce) {
    return (
      <section id="how" className="scroll-mt-16 bg-foreground pb-24 text-white">
        {heading}
        <ol className="mx-auto mt-12 grid max-w-6xl gap-12 px-4 sm:px-6 md:grid-cols-2">
          {steps.map(([Icon, title, desc, Screen], i) => (
            <li key={title} className="flex flex-col items-center gap-6 text-center">
              <Phone>
                <Screen />
              </Phone>
              <div>
                <p className="font-display text-sm font-bold text-accent">0{i + 1}</p>
                <h3 className="text-xl font-bold">{title}</h3>
                <p className="mt-1 text-white/70">{desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    )
  }

  const Screen = steps[step][3]
  return (
    <section id="how" className="scroll-mt-16 bg-foreground text-white">
      {heading}
      <div ref={ref} className="relative h-[400vh]">
        <div className="sticky top-16 flex h-[calc(100dvh-4rem)] items-center">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-6 px-4 sm:px-6 md:grid-cols-[1fr_auto] md:gap-16">
            <div>
              <div className="h-1 overflow-hidden rounded-full bg-white/10">
                <motion.div className="h-full origin-left rounded-full bg-primary" style={{ scaleX: scrollYProgress }} />
              </div>
              <ol className="mt-4 space-y-1 md:mt-6 md:space-y-2">
                {steps.map(([Icon, title, desc], i) => {
                  const active = i === step
                  return (
                    <li key={title}>
                      <button
                        onClick={() => goTo(i)}
                        aria-current={active ? 'step' : undefined}
                        className={`flex w-full cursor-pointer gap-4 rounded-2xl p-3 text-left transition-colors duration-300 md:p-4 ${active ? 'bg-white/10' : 'hover:bg-white/5'}`}
                      >
                        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl transition-colors duration-300 md:h-12 md:w-12 ${active ? 'bg-primary text-white' : 'bg-white/10 text-white/60'}`}>
                          <Icon size={20} aria-hidden="true" />
                        </span>
                        <span>
                          <span className={`block font-bold transition-colors md:text-lg ${active ? 'text-white' : 'text-white/55'}`}>
                            <span className="mr-2 text-accent">0{i + 1}</span>
                            {title}
                          </span>
                          <AnimatePresence initial={false}>
                            {active && (
                              <motion.span
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: 'auto', opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.3, ease }}
                                className="block overflow-hidden text-sm text-white/70 md:text-base"
                              >
                                <span className="block pt-1">{desc}</span>
                              </motion.span>
                            )}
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
                <motion.div
                  key={step}
                  className="h-full"
                  initial={{ opacity: 0, x: 40 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -40, transition: { duration: 0.15 } }}
                  transition={{ duration: 0.35, ease }}
                >
                  <Screen />
                </motion.div>
              </AnimatePresence>
            </Phone>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ---------------- A taste of the menu ---------------- */

const featured = [
  ['doro', 'doro-wat', 'habesha-kitchen'],
  ['beyaynetu', 'beyaynetu', 'habesha-kitchen'],
  ['tibs', 'special-tibs', 'lalibela-grill'],
  ['kitfo', 'kitfo', 'habesha-kitchen'],
  ['buna', 'buna', 'piassa-cafe'],
  ['spris', 'spris', 'piassa-cafe'],
]

function Marquee() {
  const { lang } = useLang()
  const names = menu.map((m) => (lang === 'am' ? `${m.name.am} · ${m.name.en}` : `${m.name.en} · ${m.name.am}`))
  return (
    <div className="overflow-hidden border-y border-white/10 py-4" aria-hidden="true">
      <motion.div className="flex w-max gap-10" animate={{ x: ['0%', '-50%'] }} transition={{ duration: 40, repeat: Infinity, ease: 'linear' }}>
        {[...names, ...names].map((n, i) => (
          <span key={i} className="flex items-center gap-10 whitespace-nowrap font-display text-xl font-bold text-white/70">
            {n} <span className="h-2 w-2 rotate-45 bg-amber-400" />
          </span>
        ))}
      </motion.div>
    </div>
  )
}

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
    <article ref={card} className="flex h-full flex-col rounded-3xl bg-[#2b211e] shadow-xl">
      <div className="h-52 rounded-t-3xl rounded-bl-[3rem] bg-black/20">
        <div ref={frame} style={{ opacity: 0 }} className="relative z-30 h-full overflow-hidden rounded-t-3xl rounded-bl-[3rem] bg-[#3a2c28] shadow-[0_18px_30px_-12px_rgb(0_0_0/0.6)]">
          <img src={src} alt={alt} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110" />
        </div>
      </div>
      {children}
    </article>
  )
}

// Dark, food-forward showcase with menu filter tabs; full menus live inside each restaurant
function Taste() {
  const { t, pick, lang } = useLang()
  const [cat, setCat] = useState('all')
  const dishes = featured.map(([kind, itemId, restaurantId]) => ({ kind, item: menu.find((m) => m.id === itemId), restaurant: findRestaurant(restaurantId) }))
  const tabs = [{ id: 'all', name: { en: t('menu_all'), am: t('menu_all') } }, ...categories.filter((c) => dishes.some((d) => d.item.category === c.id))]
  const shown = cat === 'all' ? dishes : dishes.filter((d) => d.item.category === cat)

  return (
    <section id="taste" className="scroll-mt-16 overflow-x-clip bg-[#1f1715] text-white">
      <Tibeb />
      <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <motion.div initial="hidden" whileInView="show" viewport={{ once: false, amount: 0.2 }} variants={stagger} className="mx-auto max-w-2xl text-center">
          <motion.h2 variants={fadeUp} className="font-display text-3xl font-bold sm:text-5xl">
            {t('taste_title')}
          </motion.h2>
          <motion.p variants={fadeUp} className="mt-3 text-lg text-white/70">
            {t('taste_sub')}
          </motion.p>
        </motion.div>

        <div role="tablist" className="mt-10 flex flex-wrap justify-center gap-2">
          {tabs.map((c) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={cat === c.id}
              onClick={() => setCat(c.id)}
              className={`relative min-h-11 cursor-pointer rounded-full px-5 font-bold transition-colors ${cat === c.id ? 'text-[#1f1715]' : 'text-white/80 hover:text-white'}`}
            >
              {cat === c.id && <motion.span layoutId="taste-pill" className="absolute inset-0 rounded-full bg-amber-400" transition={{ type: 'spring', stiffness: 400, damping: 30 }} />}
              <span className="relative">{pick(c.name)}</span>
            </button>
          ))}
        </div>

        <motion.ul layout className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {shown.map(({ kind, item, restaurant }, i) => (
              <motion.li
                key={item.id}
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.15 } }}
                transition={{ duration: 0.35, ease }}
              >
                <Link to={`/restaurants/${restaurant.id}`} className="group block h-full">
                  <SlideCard index={i} photo={photo(dishPhoto[item.id], 640)} alt={pick(item.name)}>
                    <div className="flex flex-1 flex-col p-6">
                      <h3 className="font-display text-xl font-bold">{pick(item.name)}</h3>
                      <p className="mt-1.5 line-clamp-2 text-sm text-white/65">{pick(item.desc)}</p>
                      <p className="mt-2 text-xs font-semibold text-white/50">
                        {t('taste_at')} {pick(restaurant.name)}
                      </p>
                      <div className="mt-auto flex items-center justify-between pt-4">
                        <span className="tabular text-lg font-bold text-amber-400">{formatETB(item.price, lang)}</span>
                        <span className="grid h-11 w-11 place-items-center rounded-full bg-amber-400 text-[#1f1715] transition-transform duration-200 group-hover:scale-110" aria-hidden="true">
                          <ArrowRight size={18} />
                        </span>
                      </div>
                    </div>
                  </SlideCard>
                </Link>
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>

        <div className="mt-12 text-center">
          <Button as={Link} to="/restaurants" size="lg" className="!bg-amber-400 !text-[#1f1715] hover:!bg-amber-300">
            {t('taste_cta')} <ArrowRight size={18} aria-hidden="true" />
          </Button>
        </div>
      </div>
      <Marquee />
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
  const [active, setActive] = useState('floor')
  const [CurrentIcon, , currentTone] = platformApps.find(([, key]) => key === active)

  return (
    <section id="features" className="scroll-mt-16 py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <motion.div initial="hidden" whileInView="show" viewport={{ once: false, amount: 0.2 }} variants={stagger} className="mx-auto max-w-2xl text-center">
          <motion.h2 variants={fadeUp} className="font-display text-3xl font-bold sm:text-5xl">
            {t('apps_grid_title')}
          </motion.h2>
          <motion.p variants={fadeUp} className="mt-4 text-lg text-muted-foreground">
            {t('apps_grid_sub')}
          </motion.p>
        </motion.div>

        <div className="mt-14 grid items-start gap-8 lg:grid-cols-[1.5fr_1fr]">
          <motion.ul
            initial="hidden"
            whileInView="show"
            viewport={{ once: false, amount: 0.2, margin: '-60px' }}
            variants={{ hidden: {}, show: { transition: { staggerChildren: 0.04 } } }}
            className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-5"
            aria-label={t('apps_grid_hint')}
          >
            {platformApps.map(([Icon, key, tone]) => (
              <motion.li key={key} variants={{ hidden: { opacity: 0, scale: 0.6 }, show: { opacity: 1, scale: 1 } }} transition={{ type: 'spring', stiffness: 300, damping: 20 }}>
                <button onClick={() => setActive(key)} aria-pressed={active === key} className="group flex w-full cursor-pointer flex-col items-center gap-2 rounded-2xl p-2 text-center">
                  <span
                    className={`grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-md transition-all duration-200 group-hover:-translate-y-1 group-hover:shadow-lg ${tone} ${
                      active === key ? 'ring-4 ring-foreground/15 ring-offset-2 ring-offset-background' : ''
                    }`}
                  >
                    <Icon size={28} aria-hidden="true" />
                  </span>
                  <span className={`text-xs font-bold leading-tight sm:text-sm ${active === key ? 'text-foreground' : 'text-muted-foreground'}`}>{t(`f_${key}_t`)}</span>
                </button>
              </motion.li>
            ))}
          </motion.ul>

          <div className="lg:sticky lg:top-24" aria-live="polite">
            <AnimatePresence mode="wait">
              <motion.article
                key={active}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10, transition: { duration: 0.15 } }}
                transition={{ duration: 0.3, ease }}
                className="relative overflow-hidden clay rounded-[1.75rem] p-8 shadow-lg"
              >
                <div className={`absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gradient-to-br opacity-15 ${currentTone}`} aria-hidden="true" />
                <span className={`grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br text-white ${currentTone}`}>
                  <CurrentIcon size={26} aria-hidden="true" />
                </span>
                <h3 className="mt-5 font-display text-2xl font-bold">{t(`f_${active}_t`)}</h3>
                <p className="mt-2 text-lg text-muted-foreground">{t(`f_${active}_d`)}</p>
                <p className="mt-6 text-sm font-semibold text-muted-foreground">{t('apps_grid_hint')}</p>
              </motion.article>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  )
}


function Plans() {
  const { t, lang } = useLang()
  const plans = [
    { key: 'starter', features: { en: ['1 branch', 'QR table ordering', 'Kitchen queue', 'Cash payments & receipts', 'Basic reports'], am: ['1 ቅርንጫፍ', 'የQR ጠረጴዛ ትዕዛዝ', 'የወጥ ቤት ወረፋ', 'የጥሬ ገንዘብ ክፍያ እና ደረሰኝ', 'መሰረታዊ ሪፖርቶች'] } },
    { key: 'growth', popular: true, features: { en: ['Everything in Starter', 'Directory listing for takeaway', 'Bill splitting', 'Digital payments', 'Cashier shifts'], am: ['በጀማሪ ያሉት ሁሉ', 'ለይዞ መሄድ በማውጫ መመዝገብ', 'ሂሳብ መከፋፈል', 'ዲጂታል ክፍያ', 'የገንዘብ ተቀባይ ፈረቃ'] } },
    { key: 'multi', features: { en: ['Everything in Growth', 'Multiple branches', 'Branch comparison reports', 'Inventory & expenses', 'Refund approvals & audit trail'], am: ['በእድገት ያሉት ሁሉ', 'ብዙ ቅርንጫፎች', 'የቅርንጫፍ ንጽጽር ሪፖርት', 'ክምችት እና ወጪ', 'የተመላሽ ፈቃድ እና የኦዲት መዝገብ'] } },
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
              <Button variant={p.popular ? 'primary' : 'secondary'} className="mt-8 w-full">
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
    <section className="relative overflow-hidden bg-gradient-to-br from-red-800 via-primary to-amber-700 text-white">
      <motion.div
        aria-hidden="true"
        className="absolute -right-24 -top-24 w-[26rem] opacity-90 sm:-right-10"
        animate={{ rotate: 360 }}
        transition={{ duration: 120, repeat: Infinity, ease: 'linear' }}
      >
        <Dish kind="doro" label="" className="w-full drop-shadow-2xl" />
      </motion.div>
      <div className="relative mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <motion.div initial="hidden" whileInView="show" viewport={{ once: false, amount: 0.2 }} variants={stagger} className="max-w-xl">
          <motion.h2 variants={fadeUp} className="font-display text-3xl font-bold sm:text-5xl">
            {t('cta_title')}
          </motion.h2>
          <motion.p variants={fadeUp} className="mt-4 text-lg text-white/85">
            {t('cta_sub')}
          </motion.p>
          <motion.div variants={fadeUp} className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button as="a" href="#plans" onClick={jump} variant="dark" size="lg">
              {t('cta_register')} <ArrowRight size={18} aria-hidden="true" />
            </Button>
            <Button as={Link} to="/restaurants" variant="secondary" size="lg">
              {t('cta_order')}
            </Button>
          </motion.div>
        </motion.div>
      </div>
    </section>
  )
}

function Footer() {
  const { t } = useLang()
  return (
    <footer className="bg-card">
      <Tibeb />
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-10 sm:flex-row sm:items-center sm:px-6">
        <div>
          <Logo />
          <p className="mt-2 text-sm text-muted-foreground">{t('footer_tag')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-5 text-sm font-semibold">
          <Link to="/restaurants" className="inline-flex min-h-11 items-center hover:text-primary">{t('nav_directory')}</Link>
          <Link to="/staff" className="inline-flex min-h-11 items-center hover:text-primary">{t('nav_staff')}</Link>
          <LangToggle />
        </div>
      </div>
    </footer>
  )
}

export default function Landing() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Sides />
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
