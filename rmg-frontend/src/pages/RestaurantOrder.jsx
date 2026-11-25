import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence, useMotionValue, useTransform } from 'framer-motion'
import { MessageSquareWarning, ArrowLeft, ArrowRight, Plus, Minus, ShoppingBag, ClipboardList, X, CircleCheck, Clock, ChefHat, AlertTriangle, Utensils, Bell, BellRing, Receipt, Smartphone, Check, Copy, Trash2, Search, Info, KeyRound, MapPin, ConciergeBell, QrCode, UserRound, UsersRound, SlidersHorizontal, ChevronDown, Printer } from 'lucide-react'
import GuestUpdates from '../components/GuestUpdates'
import { UpdatesBell } from '../components/GuestHeaderMenus'
import { LangToggle, Button, StatusBadge, Logo, Skeleton } from '../components/ui'
import GuestAccountMenu from '../components/GuestAccountMenu'
import PublicFooter from '../components/PublicFooter'
import { customerSession } from '../lib/customer-account'
import { useLang, formatETB } from '../lib/i18n'
import { formatDateTime } from '../lib/dates'
import { useCart, CartProvider, moveCart } from '../lib/cart'
import { useDialog } from '../lib/useDialog'
import { VisitExpired, TableCode, TableConfirm, TableRating } from './TableWelcome'
import ReportDialog from '../components/ReportDialog'
import { WhereToFind } from '../components/Maps'
import { demoDirectory, guestReport } from '../lib/platform'
import { backendOn, checkTableStatus, forgetVisit, joinTable, rememberVisit, setGuestScope, visitFor } from '../lib/odoo'
import Avatar from '../components/Avatar'
import { staffName } from '../lib/session'
import { useStore, billDue, billTax, confirmedPaid, pendingPaid, fromCents, toCents, myPayments } from '../lib/store'
import { liveRestaurant, demoRestaurantId, photo, photoOf, defaultCategories, additionalCategories } from '../lib/data'
import { parsePaymentReference } from '../lib/paymentReference'
import { shortages, plateNeeds, inStock, dishOut, ingredientName } from '../lib/stock'
import { DishImage } from '../components/FoodArt'
import PhotoCarousel from '../components/PhotoCarousel'
import GuestThemeToggle, { useGuestTheme } from '../components/GuestThemeToggle'

// Show VAT-inclusive amounts to guests while keeping the unchanged base prices for the server.
const guestVatRate = (tax) => tax?.vatRegistered ? Number(tax.vatRate) || Number(tax.taxRate) || 0 : 0

const guestPrice = (amount, tax) => {
  const value = Number(amount) || 0
  const rate = guestVatRate(tax)
  if (!rate || tax?.pricesIncludeVat) return value
  return Math.round(value * (1 + rate / 100) * 100) / 100
}

function GuestVatNote({ tax, className = '' }) {
  const { t } = useLang()
  const rate = guestVatRate(tax)
  if (!(rate > 0)) return null
  return <p className={`text-xs leading-5 text-muted-foreground ${className}`}>{t('guest_vat_included').replace('{rate}', String(rate))}{Number(tax.serviceCharge) > 0 ? ` ${t('guest_service_charge_separate')}` : ''}</p>
}

// The panel, mounted only while open, so focus moves into it and goes back to what opened it
function SheetPanel({ onClose, label, children, footer, hero, expandOnScroll, panelClassName = '' }) {
  const { t } = useLang()
  const ref = useDialog(onClose)
  const contentRef = useRef(null)
  const lastTouchY = useRef(0)
  const resizeSheet = expandOnScroll && !window.matchMedia('(max-width: 639px)').matches
  // Dish customization is the guest's active ordering screen. Start it at the
  // full CSS dynamic viewport on phones; JS viewport measurements can leave a
  // gap in iOS Safari when its browser chrome changes the visible height.
  const minHeight = window.innerHeight * 0.82
  const maxHeight = window.innerHeight
  const sheetHeight = useMotionValue(minHeight)
  const heroVisibleStop = useTransform(sheetHeight, [minHeight, maxHeight], [100, 24])
  const heroOpacity = useTransform(sheetHeight, [minHeight, maxHeight], [1, 0.38])
  const moveSheet = (delta) => {
    if (!delta) return
    const content = contentRef.current
    let height = sheetHeight.get()
    let remaining = delta

    if (remaining > 0) {
      const growth = Math.min(remaining, maxHeight - height)
      height += growth
      remaining -= growth
      if (remaining && content) content.scrollTop += remaining
    } else if (content) {
      content.scrollTop = Math.max(0, content.scrollTop + remaining)
    }

    sheetHeight.set(Math.min(maxHeight, Math.max(minHeight, height)))
  }
  return (
    <motion.div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      initial={{ y: 40, opacity: 0 }}
      animate={{ y: 0, opacity: 1, transition: { type: 'spring', damping: 28, stiffness: 320 } }}
      exit={{ y: 40, opacity: 0, transition: { duration: 0.15 } }}
      style={resizeSheet ? { height: sheetHeight } : undefined}
      className={`glass-strong relative flex w-full flex-col overflow-hidden sm:max-w-lg sm:rounded-[2rem] ${panelClassName} ${
        expandOnScroll ? 'h-dvh max-h-dvh rounded-t-[2rem]' : 'max-h-[92dvh] rounded-t-[2rem]'
      }`}
    >
      {hero && (
        <div
          className="item-sheet-hero item-sheet-food-hero absolute inset-x-0 top-0 z-10 h-40 sm:h-64"
          style={{ '--hero-visible-stop': heroVisibleStop, opacity: heroOpacity }}
        >
          {hero}
        </div>
      )}
      <button onClick={onClose} aria-label={t('fp_close')} className="clay-sm absolute right-4 top-4 z-20 grid h-11 w-11 cursor-pointer place-items-center rounded-full">
        <X size={20} />
      </button>
      <div
        ref={contentRef}
        className={`item-sheet-content relative min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 ${hero ? 'pt-[calc(10rem+1.5rem)] sm:pt-[calc(16rem+1.5rem)]' : ''}`}
        style={resizeSheet ? { touchAction: 'none' } : undefined}
        onWheel={(event) => {
          if (!resizeSheet) return
          event.preventDefault()
          moveSheet(event.deltaY)
        }}
        onTouchStart={(event) => { lastTouchY.current = event.touches[0].clientY }}
        onTouchMove={(event) => {
          if (!resizeSheet) return
          const touchY = event.touches[0].clientY
          const delta = lastTouchY.current - touchY
          lastTouchY.current = touchY
          if (delta) {
            event.preventDefault()
            moveSheet(delta)
          }
        }}
      >
        {children}
      </div>
      {footer && <div className="border-t border-white/70 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>}
    </motion.div>
  )
}

function Sheet({ open, onClose, label, children, footer, hero, expandOnScroll = false, panelClassName = '' }) {
  useLayoutEffect(() => {
    if (!open || !window.matchMedia('(max-width: 639px)').matches) return undefined

    const scrollY = window.scrollY
    const scrollX = window.scrollX
    const body = document.body
    const root = document.documentElement
    const previousStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
    }
    const previousScrollBehavior = root.style.scrollBehavior

    body.style.position = 'fixed'
    body.style.top = `-${scrollY}px`
    body.style.left = '0'
    body.style.right = '0'
    body.style.width = '100%'

    return () => {
      Object.assign(body.style, previousStyles)
      // The site enables smooth scrolling globally. Temporarily disable it so
      // restoring the page after the sheet closes is immediate, not animated.
      root.style.scrollBehavior = 'auto'
      window.scrollTo(scrollX, scrollY)
      root.style.scrollBehavior = previousScrollBehavior
    }
  }, [open])

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/30" onClick={onClose} aria-hidden="true" />
          <SheetPanel onClose={onClose} label={label} footer={footer} hero={hero} expandOnScroll={expandOnScroll} panelClassName={panelClassName}>
            {children}
          </SheetPanel>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function QtyStepper({ value, onChange, label }) {
  const { t } = useLang()
  return (
    <div className="clay-sm inline-flex shrink-0 items-center rounded-2xl" role="group" aria-label={label}>
      <button onClick={() => onChange(value - 1)} aria-label={t('fp_less')} className="clay-press grid h-11 w-11 cursor-pointer place-items-center rounded-2xl">
        <Minus size={16} />
      </button>
      <span className="tabular w-7 text-center font-bold" aria-live="polite">{value}</span>
      <button onClick={() => onChange(value + 1)} aria-label={t('fp_more')} className="clay-press grid h-11 w-11 cursor-pointer place-items-center rounded-2xl">
        <Plus size={16} />
      </button>
    </div>
  )
}

// How a cart line was built, for stock checks
// At most this many of one extra on one portion (the server checks it too)
const MAX_EXTRA = 10

const dishImageAccents = {
  'doro-wat': '#7a1a0c',
  'special-tibs': '#4a362b',
  kitfo: '#8f3028',
  beyaynetu: '#8b5a25',
  shiro: '#9a571d',
  'lunch-combo': '#6b4a2d',
  buna: '#3a1f10',
  macchiato: '#8b6045',
  spris: '#71943b',
  burger: '#8a4b24',
  pizza: '#9d4b32',
  spaghetti: '#8d3b2a',
  'club-sandwich': '#8c6b3e',
  'fried-chicken': '#9b5b20',
  'iced-latte': '#72513c',
  lemonade: '#8a9b32',
}

// A dish with nothing to choose (no options, extras or ingredients to leave out) can be added in one tap
const isSimple = (m) => !m.options && !m.upgrades?.length && !(m.recipe ?? []).some((r) => r.optional)

// One portion as the stock rules need it
const toPlate = (l) => ({ itemId: l.itemId, optionId: l.optionId, removed: l.removed ?? [], upgradeIds: l.upgradeIds ?? [], qty: l.qty })

function ItemSheet({ item: picked, editing, stock, onClose, canOrder = true, onSubmitDish, submitting = false, diagnostic = null }) {
  const { t, pick, lang } = useLang()
  const { add, remove, lines } = useCart()
  const { menu, ingredients, tax } = useStore()
  // Follow the live menu, so a choice the manager adds shows up while the sheet is open
  const item = picked && (menu.find((m) => m.id === picked.id) ?? picked)
  const ingName = (id) => ingredientName(ingredients, id)
  const [option, setOption] = useState(null)
  const [upgrades, setUpgrades] = useState([])
  const [removed, setRemoved] = useState([])
  const [qty, setQty] = useState(1)
  const [note, setNote] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [diagnosticCopied, setDiagnosticCopied] = useState(false)

  const choiceOut = (c) => Boolean(stock && c.dish && dishOut(menu, stock, c.dish))
  const upgradeOut = (u) => Boolean(stock && u.ing && !inStock(stock, u.ing))

  useEffect(() => {
    if (!item) return
    setOption(editing?.option ?? item.options?.choices?.find((c) => !choiceOut(c)) ?? item.options?.choices?.[0] ?? null)
    setUpgrades(editing?.upgrades ?? [])
    setRemoved(editing?.removed ?? [])
    setQty(editing?.qty ?? 1)
    setNote(editing?.note ?? '')
    // Only reset when a different dish (or line) is opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, editing])

  if (!item) return <Sheet open={false} />

  const recipe = item.recipe ?? []
  const core = recipe.filter((r) => !r.optional)
  const optional = recipe.filter((r) => r.optional)
  // Optional ingredients that are out are simply left out; the guest is told why
  const outOptional = stock ? optional.filter((r) => !inStock(stock, r.ing)).map((r) => r.ing) : []
  const leftOut = [...new Set([...removed, ...outOptional])]
  const usableUpgrades = upgrades.filter((u) => !upgradeOut(u))
  const plate = { itemId: item.id, optionId: option?.id, removed: leftOut, upgradeIds: usableUpgrades.map((u) => u.id), qty }
  const others = lines.filter((l) => l.key !== editing?.key).map(toPlate)
  const short = stock ? shortages(menu, stock, [...others, plate]) : []
  const canAdd = canOrder && !short.length && !(option && choiceOut(option))
  const unit = item.price + (option?.price ?? 0) + usableUpgrades.reduce((s, u) => s + u.price, 0)
  const toggle = (list, setList, id) => setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

  const save = () => {
    if (editing) remove(editing.key)
    add(item, { option, upgrades: usableUpgrades, removed: leftOut.filter((ing) => optional.some((r) => r.ing === ing)), qty, note: note.trim() })
    onClose()
  }
  const submitDish = async () => {
    if (!onSubmitDish) return save()
    setSubmitError('')
    const draft = {
      key: `${item.id}-${Date.now()}`,
      itemId: item.id,
      name: item.name,
      unitPrice: unit,
      option,
      upgrades: usableUpgrades,
      removed: leftOut.filter((ing) => optional.some((r) => r.ing === ing)),
      qty,
      note: note.trim(),
    }
    const result = await onSubmitDish(draft)
    if (result === true) onClose()
    else if (typeof result === 'string') setSubmitError(result)
  }

  const hero = item.photo ? (
    <PhotoCarousel photos={[item.photo, ...(item.gallery ?? [])]} className="h-full w-full" backgroundColor={dishImageAccents[item.id] ?? '#514438'} />
  ) : item.art ? (
    <div className="grid h-full w-full place-items-center">
      <div className="clay-inset grid h-40 w-40 place-items-center rounded-full">
      <motion.div key={leftOut.join() + usableUpgrades.length} initial={{ rotate: -12, scale: 0.94 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }} className="w-32">
        <DishImage item={item} size="w-full" className="drop-shadow-xl" />
      </motion.div>
      </div>
    </div>
  ) : null

  return (
    <Sheet
      open={!!item}
      onClose={onClose}
      label={pick(item.name)}
      hero={hero}
      expandOnScroll
      footer={!canOrder ? (
          <Button variant="secondary" size="lg" className="w-full" onClick={onClose}>{t('fp_close')}</Button>
        ) : (
        <>
          <div className="flex items-center gap-3">
            <QtyStepper value={qty} onChange={(v) => setQty(Math.max(1, v))} label={t('item_qty')} />
            <Button className="flex-1" disabled={!canAdd || submitting} onClick={onSubmitDish && !editing ? submitDish : save}>
              <span>{submitting ? t('cart_placing') : onSubmitDish && !editing ? t('cart_place') : editing ? t('item_save') : t('menu_add')}</span>
              {!submitting && <> · <span className="tabular whitespace-nowrap">{formatETB(guestPrice(unit * qty, tax), lang)}</span></>}
            </Button>
          </div>
          {submitError && <div className="mt-2">
            <p role="alert" className="text-sm font-semibold text-red-800">{submitError}</p>
            {diagnostic && <button type="button" className="mt-1 inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-red-900 underline underline-offset-2" onClick={async () => {
              const text = JSON.stringify(diagnostic, null, 2)
              try {
                if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text)
                else {
                  const field = document.createElement('textarea')
                  field.value = text
                  field.setAttribute('readonly', '')
                  field.style.position = 'fixed'
                  field.style.opacity = '0'
                  document.body.appendChild(field)
                  field.select()
                  const copied = document.execCommand('copy')
                  field.remove()
                  if (!copied) throw new Error('Clipboard unavailable')
                }
                setDiagnosticCopied(true)
                window.setTimeout(() => setDiagnosticCopied(false), 2500)
              } catch {
                setDiagnosticCopied(false)
              }
            }}>
              {diagnosticCopied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {diagnosticCopied ? 'Copied error details' : 'Copy error details'}
            </button>}
          </div>}
        </>
        )}
    >
      <div className="item-sheet-intro">
        <h2 className="pr-10 font-display text-2xl font-bold">{pick(item.name)}</h2>
        <p className="mt-1.5 text-muted-foreground">{pick(item.desc)}</p>
      </div>


      {item.options && (
        <fieldset className="mt-6">
          <legend className="font-bold">{pick(item.options.label)}</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {item.options.choices.map((c) => {
              const out = choiceOut(c)
              const on = option?.id === c.id
              return (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={out}
                  onClick={() => setOption(c)}
                  className={`min-h-11 cursor-pointer rounded-full px-4 text-sm font-bold transition-colors disabled:cursor-not-allowed ${
                    on ? 'clay-btn bg-foreground text-white' : out ? 'cursor-not-allowed border border-border text-muted-foreground opacity-40' : 'clay-sm clay-press rounded-full'
                  }`}
                >
                  {pick(c.name)}
                  {c.price !== 0 && <span className="tabular ml-1 font-semibold opacity-75">{c.price > 0 ? '+' : '−'}{formatETB(guestPrice(Math.abs(c.price), tax), lang)}</span>}
                </button>
              )
            })}
          </div>
        </fieldset>
      )}

      {recipe.length > 1 && (
        <section className="mt-6">
          <h3 className="item-sheet-recipe-title font-bold">{t('plate_title')}</h3>
          {core.length > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              {t('plate_core')}: {core.map((r) => pick(ingName(r.ing))).join(', ')}
            </p>
          )}
          {optional.length > 0 && (
            <>
              <p className="mt-3 text-sm text-muted-foreground">{t('plate_optional')}</p>
              {/* New choices pop in; one the kitchen marks out of stock fades away (the note above says why) */}
              <motion.div layout className="mt-2 flex flex-wrap gap-2">
                <AnimatePresence initial={false} mode="popLayout">
                  {optional
                    .filter((r) => !outOptional.includes(r.ing))
                    .map((r) => {
                      const on = !removed.includes(r.ing)
                      const name = pick(ingName(r.ing))
                      return (
                        <motion.button
                          key={r.ing}
                          layout
                          initial={{ opacity: 0, scale: 0.6, y: 10 }}
                          animate={{ opacity: 1, scale: 1, y: 0, transition: { type: 'spring', stiffness: 420, damping: 22 } }}
                          exit={{ opacity: 0, scale: 0.85, filter: 'blur(4px)', transition: { duration: 0.45 } }}
                          type="button"
                          role="switch"
                          aria-checked={on}
                          onClick={() => toggle(removed, setRemoved, r.ing)}
                          className={`flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors ${
                            on ? 'clay-sm clay-press rounded-full' : 'clay-inset rounded-full text-muted-foreground'
                          }`}
                        >
                          {on ? <Check size={15} className="text-success" aria-hidden="true" /> : <X size={15} aria-hidden="true" />}
                          <span className={on ? '' : 'line-through'}>{on ? name : `${t('plate_no')} ${name}`}</span>
                        </motion.button>
                      )
                    })}
                </AnimatePresence>
              </motion.div>
            </>
          )}
        </section>
      )}

      {item.upgrades && (
        <section className="mt-6">
          <h3 className="font-bold">{t('item_upgrades')}</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {item.upgrades.map((u) => {
              const out = upgradeOut(u)
              // The guest can take an extra more than once (e.g. 3 extra eggs), up to MAX_EXTRA
              const count = out ? 0 : upgrades.filter((x) => x.id === u.id).length
              const more = () => setUpgrades((prev) => (prev.filter((x) => x.id === u.id).length < MAX_EXTRA ? [...prev, u] : prev))
              const less = () =>
                setUpgrades((prev) => {
                  const at = prev.map((x) => x.id).lastIndexOf(u.id)
                  return at < 0 ? prev : [...prev.slice(0, at), ...prev.slice(at + 1)]
                })
              if (!count)
                return (
                  <button
                    key={u.id}
                    type="button"
                    disabled={out}
                    onClick={more}
                    className={`flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${
                      out ? 'border-2 border-dashed border-border text-muted-foreground' : 'clay-sm clay-press rounded-full'
                    }`}
                  >
                    <Plus size={15} aria-hidden="true" />
                    {pick(u.name)}
                    {!out && <span className="tabular opacity-75">+{formatETB(guestPrice(u.price, tax), lang)}</span>}
                  </button>
                )
              return (
                <span key={u.id} role="group" aria-label={pick(u.name)} className="clay-btn flex min-h-11 items-center gap-1 rounded-full bg-primary pl-1 pr-4 text-sm font-semibold text-white">
                  <button type="button" onClick={less} aria-label={`${t('fp_less')} · ${pick(u.name)}`} className="grid h-9 w-9 cursor-pointer place-items-center rounded-full hover:bg-white/20">
                    <Minus size={15} />
                  </button>
                  <span className="tabular min-w-5 text-center font-bold" aria-live="polite">
                    {count}
                  </span>
                  <button
                    type="button"
                    onClick={more}
                    disabled={count >= MAX_EXTRA}
                    aria-label={`${t('fp_more')} · ${pick(u.name)}`}
                    className="grid h-9 w-9 cursor-pointer place-items-center rounded-full hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus size={15} />
                  </button>
                  <span className="ml-1">× {pick(u.name)}</span>
                  <span className="tabular opacity-80">+{formatETB(guestPrice(u.price * count, tax), lang)}</span>
                </span>
              )
            })}
          </div>
        </section>
      )}

      {short.length > 0 && (
        <p className="mt-5 flex gap-2 rounded-2xl bg-danger-soft p-3 text-sm font-semibold text-primary" role="alert">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t('stock_short_quiet')}
        </p>
      )}

      <label className="mt-6 block">
        <span className="font-bold">{t('item_note')}</span>
        <textarea
          value={note}
          maxLength={140}
          rows={2}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t('item_note_ph')}
          className="clay-inset mt-2 w-full rounded-2xl border-0 p-3 text-base outline-none focus:ring-4 focus:ring-primary/15"
        />
      </label>

    </Sheet>
  )
}

function AboutDishSheet({ item, onClose, onOrder }) {
  const { t, pick } = useLang()
  if (!item) return null
  const story = pick(item.story)
  return (
    <Sheet
      open
      onClose={onClose}
      label={`${t('item_about')} · ${pick(item.name)}`}
      panelClassName="h-[92dvh] sm:h-auto"
      footer={<Button size="lg" className="w-full" onClick={() => { onClose(); onOrder?.() }}>{t('item_order')}</Button>}
    >
      <h2 className="pr-12 font-display text-2xl font-bold">{pick(item.name)}</h2>
      <p className="mt-2 text-muted-foreground">{pick(item.desc) || t('item_no_description')}</p>
      <section className="mt-6 rounded-2xl border border-border bg-white/5 p-4">
        <h3 className="font-bold">{t('item_story_title')}</h3>
        <p className="mt-2 whitespace-pre-line leading-relaxed">{story || t('item_story_missing')}</p>
      </section>
    </Sheet>
  )
}

// The same extra taken several times, once with its count: [{ u, n }]
const extraCounts = (upgrades) => Object.values(upgrades.reduce((acc, u) => ({ ...acc, [u.id]: { u, n: (acc[u.id]?.n ?? 0) + 1 } }), {}))

// Short description of how a cart line was built
function plateText(l, pick, t, ingName) {
  return [
    l.option && pick(l.option.name),
    ...extraCounts(l.upgrades).map(({ u, n }) => `+ ${pick(u.name)}${n > 1 ? ` ×${n}` : ''}`),
    ...(l.removed ?? []).map((r) => `${t('plate_no')} ${pick(ingName(r))}`),
    l.note && `“${l.note}”`,
  ]
    .filter(Boolean)
    .join(' · ')
}

function CartSheet({ open, onClose, mode, stock, onPlaced, onEdit }) {
  const { t, pick, lang } = useLang()
  const { lines, setQty, remove, subtotal, clear, gone } = useCart()
  const { menu, ingredients, tax } = useStore()
  const ingName = (id) => ingredientName(ingredients, id)
  const [note, setNote] = useState('')
  const [placing, setPlacing] = useState(false)
  // React state updates on the next render; this ref closes the rapid double-click window.
  const placingRef = useRef(false)
  const [placeError, setPlaceError] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const account = customerSession()
  const live = lines.filter((l) => !l.gone)
  const short = stock ? shortages(menu, stock, live.map(toPlate)) : []
  const lineShort = (l) => [...new Set(plateNeeds(menu, toPlate(l)))].filter((ing) => short.includes(ing))

  const submit = async (e) => {
    e.preventDefault()
    if (short.length || gone.length || placingRef.current) return
    placingRef.current = true
    setPlacing(true)
    setPlaceError('')
    try {
      // For takeaway, name and phone go with the order, so the restaurant can call when it's ready
      if (mode !== 'dinein' && (!account?.token || !account.phone)) {
        setPlaceError(t('cart_takeaway_account'))
        return
      }
      const customer = mode === 'dinein' ? undefined : { name: account.name, phone: account.phone }
      // The order is checked once more (stock, menu, prices) when it is placed
      const result = await onPlaced({ lines: live, subtotal, note: note.trim() || undefined, customer })
      if (result === true) {
        clear()
        setNote('')
      } else if (typeof result === 'string') setPlaceError(result)
    } catch (error) {
      setPlaceError(error?.message || t('cart_place_error'))
    } finally {
      placingRef.current = false
      setPlacing(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} label={t('cart_title')}>
      <h2 className="font-display text-2xl font-bold">{t('cart_title')}</h2>
      {lines.length > 0 &&
        (confirmClear ? (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-muted p-3 text-sm">
            <span className="flex-1 font-semibold">{t('cart_clear_q').replace('{n}', lines.reduce((n, l) => n + l.qty, 0))}</span>
            <Button size="sm" variant="secondary" onClick={() => setConfirmClear(false)}>
              {t('cancel_keep')}
            </Button>
            <Button size="sm" onClick={() => (clear(), setConfirmClear(false))}>
              <Trash2 size={15} aria-hidden="true" /> {t('cart_clear')}
            </Button>
          </div>
        ) : (
          <button onClick={() => setConfirmClear(true)} className="mt-1 inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-primary">
            <Trash2 size={15} aria-hidden="true" /> {t('cart_clear')}
          </button>
        ))}
      {lines.length === 0 ? (
        <p className="mt-6 text-muted-foreground">{t('cart_empty')}</p>
      ) : (
        <form onSubmit={submit}>
          <ul className="mt-5 space-y-3">
            {lines.map((l) => {
              const ran = l.gone ? [] : lineShort(l)
              return (
                <motion.li layout key={l.key} className={`rounded-2xl p-3 ${ran.length || l.gone ? 'clay-shape bg-danger-soft' : 'clay'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{pick(l.name)}</p>
                      {plateText(l, pick, t, ingName) && <p className="text-sm text-muted-foreground">{plateText(l, pick, t, ingName)}</p>}
                      <p className="tabular mt-1 text-sm font-semibold">{formatETB(guestPrice(l.unitPrice * l.qty, tax), lang)}</p>
                    </div>
                    <QtyStepper value={l.qty} onChange={(v) => setQty(l.key, v)} label={`${t('item_qty')} · ${pick(l.name)}`} />
                  </div>
                  {/* Off the menu since it was added: it can't be ordered any more */}
                  {l.gone && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <p className="flex flex-1 items-center gap-1.5 text-sm font-bold text-primary">
                        <AlertTriangle size={15} aria-hidden="true" /> {t('cart_gone')}
                      </p>
                      <Button type="button" size="sm" variant="secondary" onClick={() => remove(l.key)}>
                        {t('remove')}
                      </Button>
                    </div>
                  )}
                  {ran.length > 0 && (
                    <div className="mt-2">
                      <p className="flex items-center gap-1.5 text-sm font-bold text-primary">
                        <AlertTriangle size={15} aria-hidden="true" /> {t('cart_line_unavailable')}
                      </p>
                      <div className="mt-2 flex gap-2">
                        <Button type="button" size="sm" variant="secondary" onClick={() => onEdit(l)}>
                          {t('edit')}
                        </Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => remove(l.key)}>
                          {t('remove')}
                        </Button>
                      </div>
                    </div>
                  )}
                </motion.li>
              )
            })}
          </ul>

          <label className="mt-5 block">
            <span className="font-bold">{t('cart_note')}</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('cart_note_ph')}
              rows={2}
              className="clay-inset mt-2 w-full rounded-2xl border-0 p-3 outline-none focus:ring-4 focus:ring-primary/15"
            />
          </label>

          {mode !== 'dinein' && (
            account?.token && account.phone
              ? <p className="mt-4 rounded-xl bg-muted p-3 text-sm">{t('cart_takeaway_for')} <b>{account.name}</b> · <b>{account.phone}</b></p>
              : <p className="mt-4 rounded-xl bg-warning-soft p-3 text-sm">{t('cart_takeaway_account')} <Link to="/account" className="text-link-forest font-bold underline">{t('customer_back_login')}</Link></p>
          )}

          <div className="mt-6 flex items-center justify-between text-lg font-bold">
            <span>{tax?.vatRegistered ? t('vat_after') : t('cart_subtotal')}</span>
            <span className="tabular">{formatETB(guestPrice(subtotal, tax), lang)}</span>
          </div>
          <GuestVatNote tax={tax} className="mt-1" />
          <p className="mt-1 text-sm text-muted-foreground">{gone.length ? t('cart_gone_fix') : short.length ? t('stock_fix_first') : t('cart_pay_note')}</p>
          {placeError && (
            <p role="alert" className="mt-3 rounded-xl bg-danger-soft p-3 text-sm font-semibold text-primary">
              {placeError}
            </p>
          )}
          <Button type="submit" size="lg" className="mt-5 w-full" disabled={short.length > 0 || gone.length > 0 || placing || (mode !== 'dinein' && (!account?.token || !account.phone))} aria-busy={placing}>
            {placing ? t('cart_placing') : t('cart_place')}
          </Button>
        </form>
      )}
    </Sheet>
  )
}

function CartSidebar({ onReview }) {
  const { t, pick, lang } = useLang()
  const { lines, setQty, remove, subtotal, count } = useCart()
  const { tax } = useStore()
  return (
    <section className="sticky top-24 overflow-hidden rounded-2xl border border-border bg-white">
      <header className="flex items-center justify-between border-b border-border px-5 py-4">
        <h2 className="text-lg font-bold">{t('cart_title')}</h2>
        <span className="grid h-8 min-w-8 place-items-center rounded-full bg-primary/10 px-2 text-sm font-bold text-primary">{count}</span>
      </header>
      {lines.length === 0 ? (
        <div className="px-5 py-10 text-center"><ShoppingBag className="mx-auto text-muted-foreground" size={30} /><p className="mt-3 font-semibold">{t('cart_empty')}</p></div>
      ) : (
        <>
          <ul className="max-h-[min(52vh,560px)] divide-y divide-border overflow-y-auto px-5">
            {lines.map((line) => <li key={line.key} className="flex items-center gap-3 py-4">
              <span className="min-w-0 flex-1"><b className="block truncate text-sm">{pick(line.name)}</b>{(line.option || line.upgrades?.length > 0) && <span className="block truncate text-xs text-muted-foreground">{[line.option && pick(line.option.name), ...(line.upgrades ?? []).map((upgrade) => pick(upgrade.name))].filter(Boolean).join(' · ')}</span>}<span className="tabular mt-1 block text-sm font-semibold">{formatETB(guestPrice(line.unitPrice * line.qty, tax), lang)}</span></span>
              <QtyStepper value={line.qty} onChange={(value) => value < 1 ? remove(line.key) : setQty(line.key, value)} label={`${t('item_qty')} · ${pick(line.name)}`} />
            </li>)}
          </ul>
          <div className="border-t border-border bg-muted/40 p-5">
            <div className="flex items-center justify-between font-bold"><span>{tax?.vatRegistered ? t('vat_after') : t('cart_subtotal')}</span><span className="tabular">{formatETB(guestPrice(subtotal, tax), lang)}</span></div>
            <GuestVatNote tax={tax} className="mt-1" />
            <p className="mt-1 text-xs text-muted-foreground">{t('cart_pay_note')}</p>
          <Button className="mt-4 w-full rounded-xl" disabled={!count} onClick={onReview}>{t('cart_review')} <ArrowRight size={17} /></Button>
          </div>
        </>
      )}
    </section>
  )
}

// Follows the order live from the kitchen (only restaurants that are live online take orders)
// A clock that ticks while `on`, so time limits on screen count down by themselves
function useNow(on) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!on) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [on])
  return now
}

// The table's running bill on the guest's phone: call the waiter, or pay digitally for the waiter to confirm
function TableBill({ tableId, restaurant, tableLabel, invoiceFormOpen, setInvoiceFormOpen }) {
  const { t, lang, pick } = useLang()
  const { billFor, guestPay, guestPayCancel, requestTaxInvoice, settings, tax, tickets, menu } = useStore()
  const [paying, setPaying] = useState(false)
  const [paymentHistoryOpen, setPaymentHistoryOpen] = useState(false)
  const [mode, setMode] = useState('full')
  const [people, setPeople] = useState(2)
  const [chosen, setProvider] = useState(null)
  const providers = Array.isArray(settings.providers) ? settings.providers.filter((entry) => entry && typeof entry === 'object') : []
  const provider = chosen ?? providers[0]?.id
  const account = providers.find((p) => p.id === provider)?.account
  const [txn, setTxn] = useState('')
  const [accountCopied, setAccountCopied] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [invoiceSaving, setInvoiceSaving] = useState(false)
  const [invoiceError, setInvoiceError] = useState('')
  const [invoiceBuyer, setInvoiceBuyer] = useState({ name: '', address: '', tin: '', vatRegistrationNumber: '' })
  const currentBill = billFor(tableId)
  const currentItems = Array.isArray(currentBill?.items) ? currentBill.items.filter((item) => item && typeof item === 'object') : []
  if (!currentBill) return null
  const bill = {
    ...currentBill,
    items: currentItems,
    payments: Array.isArray(currentBill.payments) ? currentBill.payments.filter((payment) => payment && typeof payment === 'object') : [],
  }

  const visibleBillItems = bill.items
  const visibleBill = bill

  const due = billDue(bill)
  const breakdown = billTax(visibleBill, tax)
  const paid = confirmedPaid(bill)
  const pending = pendingPaid(bill)
  const paymentHistory = bill.payments ?? []
  const failedAttempts = paymentHistory.filter((payment) => payment.status === 'void' && payment.reason !== 'Taken back by the guest')
  const latestConfirmedPayment = [...paymentHistory].reverse().find((payment) => payment.status === 'confirmed')
  const unresolvedFailures = failedAttempts.filter((payment, index) =>
    !payment.ref || !paymentHistory.some((attempt, attemptIndex) =>
      attemptIndex > index && attempt.ref === payment.ref && ['initiated', 'confirmed'].includes(attempt.status),
    ),
  )
  const open = due - paid - pending
  const visibleDue = billDue(visibleBill)
  const ownPaymentRefs = myPayments()
  const ownPaymentTotal = (bill.payments ?? [])
    .filter((payment) => payment.payer === 'guest' && ownPaymentRefs.includes(payment.ref) && ['initiated', 'confirmed'].includes(payment.status))
    .reduce((sum, payment) => sum + payment.amount - (payment.tip ?? 0), 0)
  const visiblePaid = Math.min(visibleDue, paid)
  // A ticket marked ready is not served yet. Wait until every table ticket is completed.
  const waitingForService = (tickets ?? []).some((ticket) => ticket.tableId === tableId && ['pending', 'accepted', 'preparing', 'ready'].includes(ticket.status))
  const canPay = !waitingForService
  const equalShare = Math.max(0, Math.ceil(due / people) - ownPaymentTotal)
  const amount = mode === 'equal' ? Math.min(open, equalShare) : open
  const parsedTxn = parsePaymentReference(txn, providers.find((entry) => entry.id === provider) || provider)
  const goodTxn = Boolean(parsedTxn)
  const firstOrderTime = (tickets ?? [])
    .filter((ticket) => ticket.tableId === tableId && ticket.createdAt)
    .reduce((first, ticket) => {
      const timestamp = new Date(ticket.createdAt).getTime()
      return Number.isFinite(timestamp) ? Math.min(first, timestamp) : first
    }, Date.now())
  const issuedAt = [bill.createdAt, bill.created_at, firstOrderTime]
    .find((value) => value != null && Number.isFinite(new Date(value).getTime())) ?? Date.now()
  const seller = tax?.seller ?? {}
  const configuredBillCategories = Array.isArray(settings.categories) ? settings.categories.filter((entry) => entry && typeof entry === 'object') : []
  const menuItems = Array.isArray(menu) ? menu.filter((entry) => entry && typeof entry === 'object') : []
  const additionalBillCategories = Array.isArray(additionalCategories)
    ? additionalCategories.flatMap((entry) => {
      if (Array.isArray(entry) && entry.length >= 2) return [{ id: entry[0], name: { en: entry[1] }, drink: Boolean(entry[2]) }]
      return entry && typeof entry === 'object' && entry.id ? [entry] : []
    })
    : []
  const billCategoryDefinitions = [
    ...defaultCategories,
    ...additionalBillCategories,
  ].map((category) => {
    const configured = configuredBillCategories.find((entry) => entry?.id === category.id)
    return { ...category, ...configured, name: { ...category.name, ...configured?.name } }
  })
  for (const category of configuredBillCategories) {
    if (!billCategoryDefinitions.some((entry) => entry.id === category.id)) billCategoryDefinitions.push(category)
  }
  const categoryForBillItem = (line) => {
    const lineName = String(pick(line.name) ?? '').trim().toLowerCase()
    const dish = menuItems.find((entry) => entry.id === line.itemId)
      ?? menuItems.find((entry) => String(pick(entry.name) ?? '').trim().toLowerCase() === lineName)
      ?? menuItems.find((entry) => lineName.startsWith(`${String(pick(entry.name) ?? '').trim().toLowerCase()} (`))
    const category = billCategoryDefinitions.find((entry) => entry.id === dish?.category)
    const categoryId = String(dish?.category ?? '').toLowerCase()
    const categoryName = String(pick(category?.name) ?? '').toLowerCase()
    const dishName = String(pick(dish?.name ?? line.name) ?? '').toLowerCase()
    const words = `${categoryId} ${categoryName} ${dishName}`
    if (/iced|cold brew|frappe|frappuccino|smoothie/.test(words)) return 'beverages'
    if (/coffee|espresso|macchiato|latte|cappuccino|americano|mocha|\btea\b|\bchai\b|hot chocolate|hot cocoa|hot[- ]?(drink|beverage)/.test(words)) return 'hot-drinks'
    if (category?.drink || /drinks?|beverages?|juice|beer|wine|spirits|cocktail/.test(`${categoryId} ${categoryName}`)) return 'beverages'
    return 'food'
  }
  const billItemGroups = [
    { id: 'food', label: t('menu_foods') },
    { id: 'beverages', label: t('menu_drinks') },
    { id: 'hot-drinks', label: t('guest_orders_hot_drinks') },
  ].map((category) => ({ ...category, items: visibleBillItems.map((item, index) => ({ item, index })).filter(({ item }) => categoryForBillItem(item) === category.id) })).filter((category) => category.items.length)
  const taxAmount = Number(breakdown.tax ?? breakdown.vat ?? bill.tax?.tax ?? 0)
  const subtotal = Number(breakdown.net ?? fromCents(visibleDue))
  const taxRate = Number(tax?.taxRate ?? tax?.vatRate ?? 15)
  const settled = due - paid === 0
  const buyer = bill.invoiceBuyer ?? bill.receipt?.data?.buyer
  const taxInvoice = buyer?.type === 'tax_invoice'
  return (
    <section id="table-bill" className="mt-6 space-y-4 text-left">
      <article className={`overflow-hidden rounded-2xl border border-border bg-card shadow-sm ${settled ? 'print-area' : ''}`}>
        <div className="border-b border-dashed border-border px-5 py-5 text-center">
          <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-primary text-primary-foreground"><Receipt size={22} aria-hidden="true" /></div>
          <h2 className="font-display text-xl font-bold">{pick(seller.name) || pick(restaurant?.name) || t('bill_title')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{[seller.branch, seller.city, seller.region].filter(Boolean).join(' / ')}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('menu_table')} {tableLabel}</p>
          <p className="mt-1 text-xs text-muted-foreground">{taxInvoice ? t('tax_invoice') : t('rc_receipt')} {bill.receipt?.number ?? bill.id} &middot; {formatDateTime(issuedAt, lang)}</p>
          {settled && <p className="mt-2 inline-flex rounded-full bg-success-soft px-3 py-1 text-xs font-bold uppercase tracking-wide text-success">Paid</p>}
          {(seller.tin || seller.vatRegistrationNumber || seller.businessLicenseNumber) && (
            <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {seller.tin && <span>TIN: {seller.tin}</span>}
              {seller.vatRegistrationNumber && <span>VAT registration: {seller.vatRegistrationNumber}</span>}
              {seller.businessLicenseNumber && <span>Business license: {seller.businessLicenseNumber}</span>}
            </div>
          )}
          {taxInvoice && <div className="mt-3 space-y-1 text-xs text-muted-foreground"><p>{t('tax_buyer_name')}: {buyer.name}</p><p>{t('tax_buyer_address')}: {buyer.address}</p><p>{t('tax_buyer_tin')}: {buyer.tin}</p>{buyer.vatRegistrationNumber && <p>{t('tax_buyer_vat')}: {buyer.vatRegistrationNumber}</p>}</div>}
        </div>

        <div className="px-5 py-4">
          <div className="mb-3 grid grid-cols-[minmax(0,1fr)_3.5rem_auto] gap-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <span>{t('menu_dish')}</span><span className="text-center">Qty</span><span className="text-right">{t('c_due')}</span>
          </div>
          {visibleBillItems.length ? <div className="space-y-4">
            {billItemGroups.map((group) => <section key={group.id} aria-label={group.label}>
              <h3 className="mb-1 flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-xs font-bold uppercase tracking-wide text-muted-foreground"><span>{group.label}</span><span className="tabular">{group.items.length}</span></h3>
              <ul className="divide-y divide-dashed divide-border">
                {group.items.map(({ item, index }) => {
                  const name = pick(item.name) || t('menu_dish')
                  const qty = Math.max(1, Number(item.qty ?? item.quantity) || 1)
                  const amount = Number(item.price ?? item.total) || 0
                  return <li key={item.id ?? `${name}-${index}`} className="grid grid-cols-[minmax(0,1fr)_3.5rem_auto] items-start gap-3 py-3 text-sm">
                <span className="min-w-0"><span className="font-medium">{name}</span>{item.option && <span className="mt-1 block text-xs text-muted-foreground">{pick(item.option)}</span>}{Array.isArray(item.extras) && item.extras.length > 0 && <span className="mt-1 block text-xs text-muted-foreground">{item.extras.map((extra) => `${pick(extra?.name)}${Number(extra?.price) ? ` (+${formatETB(extra.price, lang)})` : ''}`).join(' · ')}</span>}{Number(item.taxAmount) > 0 && <span className="mt-1 block text-xs text-muted-foreground">{t('vat_line')} {Number(item.taxRate) ? `${item.taxRate}% · ` : ''}{formatETB(item.taxAmount, lang)}</span>}{item.note && <span className="mt-1 block text-xs text-muted-foreground">Note: {item.note}</span>}{item.comped && <span className="mt-1 block text-xs text-muted-foreground">{item.comped}</span>}</span>
                    <span className="text-center text-muted-foreground">{qty}&times;</span>
                    <span className="tabular text-right font-semibold">{formatETB(amount, lang)}</span>
                  </li>
                })}
              </ul>
            </section>)}
          </div> : <p className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">{t('bill_no_personal_orders')}</p>}
          <dl className="mt-4 space-y-2 border-t border-dashed border-border pt-4 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t('vat_net')}</dt><dd className="tabular">{formatETB(subtotal, lang)}</dd></div>
            {taxAmount > 0 && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Tax ({taxRate}%){tax?.pricesIncludeVat ? <> &middot; {t('vat_included')}</> : ''}</dt><dd className="tabular">{formatETB(taxAmount, lang)}</dd></div>}
            {Number(breakdown.service) > 0 && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t('vat_service')} ({tax?.serviceCharge}%)</dt><dd className="tabular">{formatETB(breakdown.service, lang)}</dd></div>}
            <div className="flex justify-between gap-3 border-t border-border pt-3 text-base font-bold"><dt>{t('vat_after')}</dt><dd className="tabular">{formatETB(fromCents(visibleDue), lang)}</dd></div>
            {visiblePaid > 0 && <div className="flex justify-between gap-3 text-success"><dt>{t('c_paid')}</dt><dd className="tabular">− {formatETB(fromCents(visiblePaid), lang)}</dd></div>}
            <div className="flex justify-between gap-3 rounded-xl bg-muted px-3 py-3 text-base font-bold"><dt>{t('c_remaining')}</dt><dd className="tabular text-primary">{formatETB(fromCents(visibleDue - visiblePaid), lang)}</dd></div>
          </dl>
        </div>
      </article>

      {bill.invoiceBuyer ? (
        <p className="rounded-xl bg-success-soft p-3 text-sm font-semibold text-success" role="status">
          {t('tax_invoice_requested')} · {bill.invoiceBuyer.name} · TIN: {bill.invoiceBuyer.tin}
        </p>
      ) : invoiceFormOpen && !settled && !bill.closed && tax?.vatRegistered ? (
        <section className="rounded-2xl border border-border bg-card p-4">
            <form className="space-y-3" onSubmit={async (e) => {
              e.preventDefault()
              if (invoiceSaving) return
              setInvoiceSaving(true)
              setInvoiceError('')
              const result = await requestTaxInvoice(tableId, invoiceBuyer)
              setInvoiceSaving(false)
              if (result?.error) setInvoiceError(result.error)
              else setInvoiceFormOpen(false)
            }}>
              <p className="text-sm text-muted-foreground">{t('tax_invoice_desc')}</p>
              <label className="block text-sm font-semibold">{t('tax_buyer_name')}<input required maxLength={120} value={invoiceBuyer.name} onChange={(e) => setInvoiceBuyer({ ...invoiceBuyer, name: e.target.value })} className="clay-inset mt-1 h-11 w-full rounded-xl border-0 px-3 outline-none focus:ring-4 focus:ring-primary/15" /></label>
              <label className="block text-sm font-semibold">{t('tax_buyer_address')}<input required maxLength={200} value={invoiceBuyer.address} onChange={(e) => setInvoiceBuyer({ ...invoiceBuyer, address: e.target.value })} className="clay-inset mt-1 h-11 w-full rounded-xl border-0 px-3 outline-none focus:ring-4 focus:ring-primary/15" /></label>
              <label className="block text-sm font-semibold">{t('tax_buyer_tin')}<input required inputMode="numeric" pattern="[0-9]{10}" maxLength={10} value={invoiceBuyer.tin} onChange={(e) => setInvoiceBuyer({ ...invoiceBuyer, tin: e.target.value.replace(/\D/g, '').slice(0, 10) })} className="clay-inset mt-1 h-11 w-full rounded-xl border-0 px-3 outline-none focus:ring-4 focus:ring-primary/15" /></label>
              <label className="block text-sm font-semibold">{t('tax_buyer_vat')}<span className="ml-1 font-normal text-muted-foreground">({t('menu_optional')})</span><input maxLength={80} value={invoiceBuyer.vatRegistrationNumber} onChange={(e) => setInvoiceBuyer({ ...invoiceBuyer, vatRegistrationNumber: e.target.value })} className="clay-inset mt-1 h-11 w-full rounded-xl border-0 px-3 outline-none focus:ring-4 focus:ring-primary/15" /></label>
              {invoiceError && <p role="alert" className="text-sm font-semibold text-primary">{invoiceError}</p>}
              <div className="flex gap-2"><Button type="button" variant="ghost" className="flex-1" onClick={() => { setInvoiceFormOpen(false); setInvoiceError('') }}>{t('qr_cancel')}</Button><Button type="submit" className="flex-1" disabled={invoiceSaving}>{invoiceSaving ? t('cart_placing') : t('tax_invoice_submit')}</Button></div>
            </form>
        </section>
      ) : null}

      {settled && <div className="space-y-2 print:hidden"><Button variant="secondary" className="w-full" onClick={() => window.print()}><Printer size={18} aria-hidden="true" /> {t('bill_download')}</Button><p className="text-center text-xs text-muted-foreground">{t('bill_download_hint')}</p></div>}

      {pending > 0 && (
        <p className="mt-3 flex gap-2 rounded-xl bg-warning-soft p-3 text-sm font-semibold text-warning" role="status">
          <Clock size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {formatETB(fromCents(pending), lang)} · {t('pay_waiting')}
        </p>
      )}
      {!settled && unresolvedFailures.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-800" role="alert">
          <p className="flex items-center gap-2 font-bold"><AlertTriangle size={17} aria-hidden="true" />{t('notify_void_t')}</p>
          <p className="mt-1 text-sm">{t('notify_void_d')}</p>
          <button type="button" className="mt-2 min-h-9 cursor-pointer text-sm font-bold underline underline-offset-2" aria-expanded={paymentHistoryOpen} onClick={() => setPaymentHistoryOpen((open) => !open)}>
            {paymentHistoryOpen ? t('notify_history_hide') : t('notify_history_link').replace('{n}', String(failedAttempts.length))}
          </button>
        </div>
      )}
      {paymentHistoryOpen && failedAttempts.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-3" aria-label={t('notify_history_title')}>
          <h3 className="text-sm font-bold">{t('notify_history_title')}</h3>
          <ol className="mt-2 space-y-2">
            {paymentHistory.map((payment, index) => (
              <li key={payment.key} className="flex items-center justify-between gap-3 border-t border-dashed border-border pt-2 text-sm">
                <span>{t('notify_history_attempt').replace('{n}', String(index + 1))} · {t(payment.status === 'void' ? payment.reason === 'Taken back by the guest' ? 'notify_status_cancelled' : 'notify_status_failed' : payment.status === 'confirmed' ? 'notify_status_confirmed' : payment.status === 'initiated' ? 'notify_status_waiting' : 'c_reversed')}</span>
                <span className="shrink-0 tabular font-semibold">{formatETB(fromCents(payment.amount), lang)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {!settled && latestConfirmedPayment && (
        <div key={latestConfirmedPayment.key} className="rounded-xl border border-success/20 bg-success-soft p-3 text-success" role="status">
          <p className="flex items-center gap-2 font-bold"><CircleCheck size={17} aria-hidden="true" />{t('notify_paid_t')}</p>
          <p className="mt-1 text-sm">{t('notify_paid_d')}</p>
          {latestConfirmedPayment.tip > 0 && <p className="mt-1 text-sm font-semibold">{t('tip_for_waiter')}: {formatETB(fromCents(latestConfirmedPayment.tip), lang)}</p>}
        </div>
      )}
      {/* "I've paid" sent from this phone by mistake: take it back before the waiter checks it */}
      {(bill.payments ?? [])
        .filter((p) => p.payer === 'guest' && p.status === 'initiated' && ownPaymentRefs.includes(p.ref))
        .map((p) => (
          <Button key={p.key} size="sm" variant="ghost" className="mt-2 w-full" onClick={() => guestPayCancel(tableId, p.ref)}>
            {t('pay_mistake')} · <span className="tabular">{formatETB(fromCents(p.amount), lang)}</span>
          </Button>
        ))}

      {settled ? (
        <div className="mt-4 rounded-xl border border-success/20 bg-success-soft p-3 text-success" role="status">
          <p className="flex items-center justify-center gap-2 font-bold"><CircleCheck size={18} aria-hidden="true" />{t('notify_paid_t')}</p>
          <p className="mt-1 text-center text-sm">{t('notify_paid_d')}</p>
        </div>
      ) : !canPay ? (
        <p className="mt-4 text-sm text-muted-foreground">{t('pay_after_ready')}</p>
      ) : (
        <div className="mt-4 space-y-2">
          {settings.guestPay && settings.digital && open > 0 && (
            <div className="mx-auto w-full max-w-md space-y-2">
              <Button variant="secondary" className="min-h-14 w-full justify-center" onClick={() => { setMode('full'); setPaying(true) }} aria-expanded={paying && mode === 'full'}>
                {t('pay_now')} <ArrowRight size={18} aria-hidden="true" />
              </Button>
              <button type="button" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" onClick={() => { setMode('equal'); setPaying(true) }} aria-expanded={paying && mode === 'equal'}>
                <UserRound size={17} aria-hidden="true" /> {t('guest_pay_split_equal')}
              </button>
            </div>
          )}
          <Sheet open={paying && open > 0} onClose={() => setPaying(false)} label={t('pay_phone')}>
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault()
                if (amount <= 0 || !goodTxn || submitting) return
                setSubmitting(true)
                const answer = await guestPay(tableId, amount, parsedTxn.ref, provider, false, parsedTxn.receiptUrl)
                setSubmitting(false)
                // If it was refused the form stays open; the notice at the top says why
                if (answer?.error) return
                setPaying(false)
                setTxn('')
              }}
            >
              <h2 className="font-display text-xl font-bold">{mode === 'equal' ? t('guest_pay_split_equal') : t('pay_phone')}</h2>
              <p className="text-sm leading-5 text-muted-foreground">{t('bill_payment_cashier_note')}</p>
              {mode === 'equal' && <div className="flex items-center justify-between rounded-xl bg-muted px-4 py-3">
                <span className="text-sm font-semibold">{t('guest_split_people')}</span>
                <div className="inline-flex items-center rounded-lg bg-card">
                  <button type="button" aria-label={t('fp_less')} onClick={() => setPeople((count) => Math.max(2, count - 1))} className="grid h-10 w-10 place-items-center"><Minus size={15} aria-hidden="true" /></button>
                  <span className="tabular w-8 text-center font-bold">{people}</span>
                  <button type="button" aria-label={t('fp_more')} onClick={() => setPeople((count) => Math.min(20, count + 1))} className="grid h-10 w-10 place-items-center"><Plus size={15} aria-hidden="true" /></button>
                </div>
              </div>}
              <div className="flex items-center justify-between rounded-xl bg-muted px-4 py-3 font-semibold"><span>{t('pay_amount')}</span><span className="tabular">{formatETB(fromCents(Math.max(amount, 0)), lang)}</span></div>
              <div className="space-y-3 rounded-xl bg-muted p-3 text-sm">
                <label className="block font-semibold">{t('pay_provider')}<select value={provider} onChange={(e) => setProvider(e.target.value)} className="mt-1 h-11 w-full rounded-lg bg-card px-3">{providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                {account && <div className="rounded-lg bg-card p-3"><span className="block text-xs font-semibold text-muted-foreground">{t('pay_to')}</span><div className="mt-1 flex items-center justify-between gap-2"><b className="break-all text-base tabular">{account}</b><Button type="button" size="sm" variant="secondary" onClick={async () => { try { await navigator.clipboard.writeText(String(account)); setAccountCopied(true); window.setTimeout(() => setAccountCopied(false), 2000) } catch { setAccountCopied(false) } }}>{accountCopied ? <Check size={15} /> : <Copy size={15} />}{accountCopied ? t('pay_account_copied') : t('pay_copy_account')}</Button></div>{providers.find((entry) => entry.id === provider)?.accountHolder && <p className="mt-2 border-t border-border pt-2 text-sm">{t('pay_account_holder')}: <b>{providers.find((entry) => entry.id === provider).accountHolder}</b></p>}{providers.find((entry) => entry.id === provider)?.paymentInstruction && <p className="mt-2 whitespace-pre-line border-t border-border pt-2 text-sm">{providers.find((entry) => entry.id === provider).paymentInstruction}</p>}</div>}
                <label className="block font-semibold">{t('pay_ref')}<input value={txn} onChange={(e) => setTxn(e.target.value)} autoComplete="off" className="mt-1 h-11 w-full rounded-lg bg-card px-3" /><span className="mt-1 block text-xs font-normal text-muted-foreground">{t('pay_ref_d')}</span></label>
                <Button type="submit" className="w-full" disabled={amount <= 0 || !goodTxn || submitting}>{submitting ? t('cart_placing') : t('pay_now')} &middot; <span className="tabular">{formatETB(fromCents(Math.max(amount, 0)), lang)}</span></Button>
              </div>
              <Button type="button" variant="secondary" className="w-full" onClick={() => setPaying(false)}>{t('qr_cancel')}</Button>
            </form>
          </Sheet>
        </div>
      )}
    </section>
  )
}

// Cart lines become kitchen lines; the choice, extras and left-out ingredients travel together as one note
const toOrderLine = (l, ingredients) => {
  const parts = [
    l.option?.name,
    ...extraCounts(l.upgrades).map(({ u, n }) => (n > 1 ? { en: `${u.name.en} ×${n}`, am: `${u.name.am} ×${n}` } : u.name)),
    ...(l.removed ?? []).map((r) => ({ en: `No ${ingredientName(ingredients, r).en}`, am: `ያለ ${ingredientName(ingredients, r).am}` })),
  ].filter(Boolean)
  return {
    ...toPlate(l),
    note: l.note || undefined,
    key: l.key,
    name: l.name,
    unitPrice: l.unitPrice,
    option: parts.length ? { en: parts.map((p) => p.en).join(', '), am: parts.map((p) => p.am).join('፣ ') } : undefined,
  }
}

// Orders placed from this phone, per restaurant/table, so tracking survives a refresh or "order more"
const PLACED_KEY = 'gebeta-placed'
const placedFor = (scope, visit) => {
  if (!visit) return []
  try {
    const saved = (JSON.parse(localStorage.getItem(PLACED_KEY)) ?? {})[scope]
    return saved?.visit === visit && Array.isArray(saved.orders) ? saved.orders : []
  } catch {
    return []
  }
}
const rememberPlaced = (scope, list, visit) => {
  if (!visit) return
  let all = {}
  try {
    all = JSON.parse(localStorage.getItem(PLACED_KEY)) ?? {}
  } catch {
    // start again
  }
  all[scope] = { visit, orders: list.slice(-10) }
  localStorage.setItem(PLACED_KEY, JSON.stringify(all))
}
const movePlaced = (fromScope, toScope, visit) => {
  let all = {}
  try {
    all = JSON.parse(localStorage.getItem(PLACED_KEY)) ?? {}
  } catch {
    // The server remains the source of truth if local order history cannot be read.
  }
  const saved = all[fromScope]
  if (saved?.visit === visit) all[toScope] = saved
  else delete all[toScope]
  delete all[fromScope]
  localStorage.setItem(PLACED_KEY, JSON.stringify(all))
}

// A phone's place at the table. The table QR secret joins it to the current visit.
function useTableAccess(branch, tableId) {
  const [params] = useSearchParams()
  const { visitEnded, visitClosing, visitRestored, applyGuestService } = useStore()
  const staffPreview = params.get('staff_preview') === '1'
  const needed = backendOn && Boolean(tableId) && !staffPreview
  // A guest confirms on the first QR visit. Reuse that visit across route changes, refreshes,
  // and accidental tab closes; a browser without a saved visit gets the confirmation screen.
  const [state, setState] = useState(() => tableId
    ? staffPreview
      ? 'ok'
      : !needed ? 'ok' : visitFor(branch, tableId)?.visit ? 'joining' : 'confirm'
    : 'ok')
  // Only the initial saved-visit resume and an explicit retry should trigger the
  // automatic no-code join. A family-code join also uses the `joining` UI state,
  // but must never start a second request without that code.
  const autoJoinRequested = useRef(Boolean(tableId && !staffPreview && needed && visitFor(branch, tableId)?.visit))
  const [hasActiveVisit, setHasActiveVisit] = useState(false)
  const [ratingOpen, setRatingOpen] = useState(false)
  const [visitToken, setVisitToken] = useState(() => tableId ? visitFor(branch, tableId)?.visit ?? null : null)
  const [partyCode, setPartyCode] = useState(() => tableId ? visitFor(branch, tableId)?.code ?? null : null)
  const [partyLabel, setPartyLabel] = useState(() => tableId ? visitFor(branch, tableId)?.partyLabel ?? null : null)
  const [pendingJoin, setPendingJoin] = useState(null)
  const qrSecret = params.get('k')

  useEffect(() => {
    if (!needed || state !== 'confirm') return undefined
    let current = true
    let timer
    const refreshTableStatus = async () => {
      let foundActiveVisit = false
      try {
        const result = await checkTableStatus(branch, tableId, qrSecret)
        foundActiveVisit = result?.hasActiveVisit === true
        if (current) setHasActiveVisit(foundActiveVisit)
      } catch {
        // A brief network failure must not hide a family visit already discovered.
      }
      // A second guest may scan just before the first guest confirms and creates
      // the visit. Keep checking while this screen is open so the family option
      // appears as soon as that first visit is committed.
      if (current && !foundActiveVisit) timer = window.setTimeout(refreshTableStatus, 1500)
    }
    void refreshTableStatus()
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [branch, needed, qrSecret, state, tableId])

  const join = async (typedCode = null, separate = false) => {
    if (typedCode) {
      autoJoinRequested.current = false
      setState('joining')
    }
    const secret = params.get('k')
    if (secret) rememberVisit(branch, tableId, { secret })
    const previousVisit = visitFor(branch, tableId)?.visit ?? null
    try {
      const answer = await joinTable(branch, tableId, typedCode, separate)
      if (answer.needCode) {
        if (!typedCode && answer.hasActiveVisit) {
          setHasActiveVisit(true)
          setState('confirm')
        }
        else if (!typedCode) setState('code')
        else setState('confirm')
        return answer.wrong ? 'wrong' : 'code'
      }
      if (answer.sessionExpired) {
        forgetVisit(branch, tableId)
        setVisitToken(null)
        setPartyCode(null)
        setState('confirm')
        return 'confirm'
      }
      if (typeof answer.visit !== 'string' || !answer.visit) {
        setState('error')
        return false
      }
      // A QR scan with an old saved visit can silently create/join the next visit after staff
      // cleared the table. Require the normal seated confirmation before enabling orders.
      // Choosing a separate seat happens after the guest has already confirmed they
      // are seated at this table. Do not send them through that confirmation again
      // just because their private party token differs from the saved table visit.
      if (!separate && !typedCode && previousVisit && answer.visit !== previousVisit) {
        forgetVisit(branch, tableId)
        setVisitToken(null)
        setPartyCode(null)
        setPendingJoin(answer)
        setState('confirm')
        return 'confirm'
      }
      if (answer.service) applyGuestService(answer.service)
      rememberVisit(branch, tableId, { visit: answer.visit, code: answer.code ?? null, partyLabel: answer.partyLabel ?? null })
      setPartyCode(answer.code ?? null)
      setPartyLabel(answer.partyLabel ?? null)
      setVisitToken(answer.visit ?? null)
      setState(answer.closing ? 'closing' : 'ok')
      return true
    } catch (e) {
      if (e.code === 'access_denied' && /QR code is not valid/i.test(e.message ?? '')) {
        setState('bad')
      } else if (e.code !== 'offline') {
        setState('error')
      }
      else if (visitFor(branch, tableId)?.visit) setState('ok')
      else setState('offline')
      return false
    }
  }

  const confirmTable = () => {
    if (pendingJoin) {
      if (pendingJoin.service) applyGuestService(pendingJoin.service)
      rememberVisit(branch, tableId, { visit: pendingJoin.visit, code: pendingJoin.code ?? null, partyLabel: pendingJoin.partyLabel ?? null })
      setPartyCode(pendingJoin.code ?? null)
      setPartyLabel(pendingJoin.partyLabel ?? null)
      setVisitToken(pendingJoin.visit)
      setState(pendingJoin.closing ? 'closing' : 'ok')
      setPendingJoin(null)
    } else if (needed) join(null, false)
    else setState('ok')
  }
  const chooseTableParty = async (separate, code = null) => {
    if (pendingJoin) {
      confirmTable()
      return code ? join(code) : true
    }
    autoJoinRequested.current = false
    setHasActiveVisit(false)
    setState('joining')
    return join(code, separate)
  }
  const ensureVisitForOrder = async () => {
    if (!needed) {
      setState('ok')
      return true
    }
    if (state === 'ok' && visitFor(branch, tableId)?.visit) return true
    return (await join()) === true
  }
  const retryJoin = () => {
    autoJoinRequested.current = true
    setState('joining')
  }

  useEffect(() => {
    if (!needed || state !== 'joining' || !autoJoinRequested.current) return
    autoJoinRequested.current = false
    join()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the table changes, or the visit ends
  }, [branch, tableId, visitEnded, state])
  useEffect(() => {
    if (needed && visitEnded) {
      setState('rate')
      setRatingOpen(true)
    }
  }, [needed, visitEnded])
  useEffect(() => {
    if (needed && visitClosing) setState('closing')
  }, [needed, visitClosing])
  useEffect(() => {
    if (needed && visitRestored) setState('ok')
  }, [needed, visitRestored])
  const finishRating = (rating) => {
    if (Number.isInteger(rating) && rating >= 1 && rating <= 5) {
      try {
        localStorage.setItem('rmg_guest_experience_rating', JSON.stringify({ branch, tableId, rating, at: Date.now() }))
      } catch {
        // The guest can continue if this browser blocks local storage.
      }
    }
    setRatingOpen(false)
  }
  return { state, partyCode, partyLabel, visitToken, hasActiveVisit, join, confirmTable, chooseTableParty, ensureVisitForOrder, finishRating, ratingOpen, retryJoin }
}

function Waiting({ title, sub, onRetry }) {
  const { t } = useLang()
  if (!title) return (
    <div className="guest min-h-dvh px-4 py-6" role="status" aria-label={t('loading')}>
      <div className="mx-auto max-w-6xl">
        <Skeleton className="h-16 rounded-2xl" />
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((item) => <div key={item} className="overflow-hidden rounded-2xl border border-border bg-card p-3">
            <Skeleton className="h-40 rounded-xl" />
            <Skeleton className="mt-4 h-5 w-2/3" />
            <Skeleton className="mt-3 h-4 w-full" />
            <Skeleton className="mt-2 h-4 w-4/5" />
            <Skeleton className="mt-4 h-11 w-32 rounded-xl" />
          </div>)}
        </div>
      </div>
    </div>
  )
  return (
    <div className="guest grid min-h-dvh place-items-center px-4 text-center">
      <div className="max-w-sm" role="status">
        <p className="font-display text-xl font-bold">{title ?? t('loading')}</p>
        {sub && <p className="mt-2 text-muted-foreground">{sub}</p>}
        {onRetry && (
          <Button className="mt-5" onClick={onRetry}>
            {t('retry')}
          </Button>
        )}
      </div>
    </div>
  )
}

// A guest tells the restaurant's manager. Guests never reach RMG's admins directly.
function GuestReport({ branch, tableId }) {
  const { t } = useLang()
  const [open, setOpen] = useState(false)
  const visit = tableId ? visitFor(branch, tableId)?.visit : null
  const account = customerSession()
  if (!tableId && !account?.token) {
    return <Link to="/account" className="text-link-forest inline-flex min-h-9 items-center rounded-full border border-border px-3 text-sm font-semibold hover:bg-primary/5">{t('rep_signin')}</Link>
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
        <MessageSquareWarning size={15} aria-hidden="true" /> {t('rep_button')}
      </button>
      {open && <ReportDialog title={t('rep_button')} who={t('rep_to_manager_guest')} onSend={(text) => guestReport(branch, text, undefined, tableId, visit, account)} onClose={() => setOpen(false)} />}
    </>
  )
}

// What went wrong with the last thing a guest tried, or that the connection has dropped
function GuestNotice() {
  const { t } = useLang()
  const { syncError, clearSyncError, offline } = useStore()
  if (!syncError && !offline) return null
  return (
    <div role="alert" className="flex items-center gap-3 bg-warning-soft px-4 py-2 text-sm font-semibold text-warning">
      <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{syncError ?? t('off_guest')}</span>
      {syncError && (
        <button onClick={clearSyncError} aria-label={t('fp_close')} className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-lg">
          <X size={16} />
        </button>
      )}
    </div>
  )
}

// Each restaurant (and each table) has its own cart
// Initials for a restaurant's badge, when it has no logo of its own
const initialsOf = (name) =>
  name
    .replace(/\(.*?\)/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')

// The restaurant's front: its cover, badge and name, whether it is open, and its location.
function RestaurantBanner({ restaurant, isTable, tableLabel, waiter, report, darkTheme }) {
  const { t, pick } = useLang()
  const chips = (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
      {isTable && <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 font-semibold text-foreground"><Utensils size={15} aria-hidden="true" />{t('menu_table')} {tableLabel}</span>}
      {waiter && (
        <span className="inline-flex min-h-9 items-center gap-2 rounded-full bg-muted py-0.5 pl-0.5 pr-3 text-foreground">
          <Avatar staffId={waiter} name={staffName(waiter)} size={32} />
          <span className="leading-tight"><span className="block text-[11px] text-muted-foreground">{t('your_waiter')}</span><b>{staffName(waiter)}</b></span>
        </span>
      )}
      {pick(restaurant.area) && (
        <span className="hidden min-h-9 sm:inline-flex items-center gap-1.5 rounded-full bg-muted px-3 text-muted-foreground">
          <MapPin size={15} aria-hidden="true" /> {pick(restaurant.area)}
        </span>
      )}
      {/* Something wrong? The guest tells the manager from here, without scrolling to the end */}
      {report}
    </div>
  )
  return (
    <section className="restaurant-banner mb-5 overflow-hidden rounded-[1.5rem] border border-border bg-card" aria-label={pick(restaurant.name)}>
      <div className="relative h-40 overflow-hidden sm:h-52">
        <motion.img
          src={restaurant.cover ?? photo(photoOf(restaurant.id), 1400)}
          alt=""
          loading="eager"
          fetchPriority="high"
          decoding="async"
          initial={{ scale: 1.08 }}
          animate={{ scale: 1 }}
          transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/5" aria-hidden="true" />
        <span className={`absolute left-4 top-4 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold backdrop-blur-md ${restaurant.open ? 'bg-white/95 text-success' : 'bg-black/60 text-white'}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${restaurant.open ? 'bg-success' : 'bg-white/80'}`} aria-hidden="true" />
          {restaurant.open ? t('dir_open') : t('dir_closed')}
        </span>
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15, duration: 0.45 }} className="absolute inset-x-0 bottom-0 flex items-end gap-4 p-4 sm:p-5">
          {restaurant.logo ? (
            <img src={restaurant.logo} alt="" loading="eager" decoding="async" className="h-14 w-14 shrink-0 rounded-2xl border-[3px] border-white/90 bg-white object-cover shadow-lg sm:h-16 sm:w-16" />
          ) : (
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border-[3px] border-white/90 bg-primary font-display text-lg font-bold text-white shadow-lg sm:h-16 sm:w-16 sm:text-xl" aria-hidden="true">
              {initialsOf(restaurant.name.en ?? pick(restaurant.name))}
            </span>
          )}
          <div className="min-w-0 text-white">
            <h2 className="truncate font-display text-2xl font-bold leading-tight drop-shadow sm:text-3xl">{pick(restaurant.name)}</h2>
            <p className="truncate text-sm text-white/85">{pick(restaurant.cuisine)}</p>
          </div>
        </motion.div>
      </div>
      <div className="px-4 py-3 sm:px-5">{isTable ? chips : <WhereToFind restaurant={restaurant} darkTheme={darkTheme}>{chips}</WhereToFind>}</div>
    </section>
  )
}

// One dish on the menu. Memoized, so adding a dish re-renders only that card rather than the whole menu.
const DishCard = memo(function DishCard({ item, index, out, canOrder, isTable, staffPreview = false, added, onAdd, onOpen, onAbout, tax }) {
  const { t, pick, lang } = useLang()
  const open = item.available && !out
  const simple = isSimple(item)
  return (
    <motion.li
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index, 8) * 0.04 }}
      className="guest-menu-item group relative flex flex-col overflow-hidden rounded-2xl border border-border bg-white transition-colors duration-150 hover:border-foreground/20"
    >
      <button type="button" onClick={() => (isTable ? onOpen(item) : onAbout(item))} className="block w-full cursor-pointer text-left" aria-label={`${t(isTable ? 'item_choose' : 'item_about')} · ${pick(item.name)}`}>
        <div className={`guest-menu-item-image relative aspect-[4/3] overflow-hidden bg-muted ${!isTable ? 'guest-takeaway-image' : ''}`}>
          <DishImage item={item} priority={index === 0} loading={index < 2 ? 'eager' : 'lazy'} size="h-full w-full" shape="rounded-none" sizes="(min-width: 1280px) 22vw, (min-width: 1024px) 30vw, (min-width: 360px) 50vw, 100vw" className={`aspect-auto shadow-none ${open ? '' : 'opacity-50 grayscale'}`} />
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/45 to-transparent" aria-hidden="true" />
          <span className="dish-price tabular absolute bottom-3 left-3 rounded-full bg-white/95 px-3 py-1 text-sm font-bold text-foreground shadow-sm">{formatETB(guestPrice(item.price, tax), lang)}</span>
          {!open && <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-muted-foreground">{t('menu_unavailable')}</span>}
        </div>
        <div className="px-3 pt-3 sm:px-4 sm:pt-3.5">
          <h3 className="line-clamp-1 text-sm font-bold sm:text-base">{pick(item.name)}</h3>
        </div>
      </button>
      <button type="button" onClick={() => onAbout(item)} aria-label={`${t('menu_about_dish')} · ${pick(item.name)}`} title={t('menu_about_dish')} className="dish-info absolute right-1 top-1 z-10 grid h-[1.5625rem] w-[1.5625rem] cursor-pointer place-items-center rounded-full bg-white/90 text-[#173f35] drop-shadow-sm transition-opacity hover:opacity-75">
        <Info size={15} aria-hidden="true" />
      </button>
      <div className="mt-auto px-3 pb-3 pt-2 sm:px-4 sm:pb-4 sm:pt-3">
        {open && staffPreview ? (
          <button type="button" disabled aria-label={t('qr_staff_preview')} className="dish-add flex min-h-10 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-xl bg-primary/15 text-[0.8rem] font-semibold text-primary/55 opacity-70 sm:min-h-11 sm:text-sm">
            <Plus size={16} aria-hidden="true" /> {isTable ? t('item_order') : t('item_add')}
          </button>
        ) : open && canOrder ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={() => onAdd(item)}
            className={`dish-add flex min-h-10 w-full cursor-pointer items-center justify-center rounded-xl text-[0.8rem] font-semibold text-white transition-colors sm:min-h-11 sm:text-sm ${added ? 'is-added bg-success' : 'bg-primary hover:bg-primary-hover'}`}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={added ? 'added' : 'add'} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} transition={{ duration: 0.18 }} className="inline-flex items-center gap-1.5">
                {added ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
                {added ? t('item_added') : isTable ? t('item_order') : simple ? t('item_add') : t('item_order')}
              </motion.span>
            </AnimatePresence>
          </motion.button>
        ) : isTable ? (
          <p className="grid min-h-11 place-items-center rounded-xl bg-muted text-sm font-medium text-muted-foreground">{t('menu_unavailable')}</p>
        ) : null}
      </div>
      {added && <span role="status" className="sr-only">{pick(item.name)} · {t('item_added')}</span>}
    </motion.li>
  )
})

function GuestTableActions({ ordersTo, menuTo, waiterTo, billTo, t, fixed = true }) {
  const location = useLocation()
  const isCurrentPage = (to) => String(to).split('?')[0] === location.pathname
  return <nav aria-label={t('my_orders')} className={`guest-table-actions ${fixed ? 'fixed inset-x-0 bottom-0 z-40 border-t px-3 pb-[max(env(safe-area-inset-bottom),0.65rem)] pt-2' : ''}`}>
    <div className="mx-auto grid max-w-3xl grid-cols-4 gap-2">
      <Button as={Link} to={menuTo} aria-current={isCurrentPage(menuTo) ? 'page' : undefined} variant="secondary" className={`guest-table-action min-w-0 w-full flex-col gap-1 px-1.5 text-xs sm:text-sm ${isCurrentPage(menuTo) ? 'guest-table-action-current' : ''}`}><span className="guest-table-action-icon guest-icon-menu"><Utensils size={17} /></span><span className="guest-table-action-label">{t('menu_tab')}</span></Button>
      <Button as={Link} to={ordersTo} aria-current={isCurrentPage(ordersTo) ? 'page' : undefined} variant="secondary" className={`guest-table-action min-w-0 w-full flex-col gap-1 px-1.5 text-xs sm:text-sm ${isCurrentPage(ordersTo) ? 'guest-table-action-current' : ''}`}><span className="guest-table-action-icon guest-icon-orders"><ClipboardList size={17} /></span><span className="guest-table-action-label">{t('my_orders')}</span></Button>
      <Button as={Link} to={billTo} aria-current={isCurrentPage(billTo) ? 'page' : undefined} variant="secondary" className={`guest-table-action min-w-0 w-full flex-col gap-1 px-1.5 text-xs sm:text-sm ${isCurrentPage(billTo) ? 'guest-table-action-current' : ''}`}><span className="guest-table-action-icon guest-icon-bill"><Receipt size={17} /></span><span className="guest-table-action-label">{t('bill_short')}</span></Button>
      <Button as={Link} to={waiterTo} aria-current={isCurrentPage(waiterTo) ? 'page' : undefined} variant="secondary" className={`guest-table-action min-w-0 w-full flex-col gap-1 px-1.5 text-xs sm:text-sm ${isCurrentPage(waiterTo) ? 'guest-table-action-current' : ''}`}><span className="guest-table-action-icon guest-icon-waiter"><ConciergeBell size={17} /></span><span className="guest-table-action-label">{t('waiter_menu')}</span></Button>
    </div>
  </nav>
}

function RatingDialog({ open, onClose }) {
  const { t } = useLang()
  return <Sheet open={open} onClose={onClose} label={t('rating_title')}><TableRating onFinish={onClose} /></Sheet>
}

function PartyCodeBanner({ code, className = '', inHeader = false, onJoinParty, onOpenJoinPage }) {
  const { t } = useLang()
  const bannerRef = useRef(null)
  const [compact, setCompact] = useState(false)
  const [stickyTop, setStickyTop] = useState(0)
  const [joining, setJoining] = useState(false)
  const [typedCode, setTypedCode] = useState('')
  const [joinError, setJoinError] = useState(false)
  useEffect(() => {
    if (inHeader || !code) return undefined
    const banner = bannerRef.current
    if (!banner) return undefined
    const header = banner.closest('.guest-order')?.querySelector(':scope > header')
    const getHeaderHeight = () => header?.getBoundingClientRect().height ?? 64
    const compactAt = Math.max(120, banner.getBoundingClientRect().top + window.scrollY - getHeaderHeight())
    const updateOffset = () => setStickyTop(getHeaderHeight())
    const update = () => setCompact(window.scrollY >= compactAt)
    updateOffset()
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', updateOffset, { passive: true })
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', updateOffset)
    }
  }, [code, inHeader])
  if (!code) return null
  const isCompact = !inHeader && compact
  const joinForm = joining && onJoinParty && <form className="relative flex items-center gap-1" onSubmit={async (event) => {
        event.preventDefault()
        if (typedCode.length !== 4) return
        const result = await onJoinParty(typedCode)
        setJoinError(result !== true)
        if (result === true) { setJoining(false); setTypedCode('') }
      }}>
        <input aria-label={t('party_join_code')} inputMode="numeric" maxLength={4} value={typedCode} onChange={(event) => setTypedCode(event.target.value.replace(/\D/g, ''))} className="h-9 w-20 rounded-lg border-2 border-border bg-white px-2 text-center font-bold tracking-widest text-foreground" />
        <button type="submit" disabled={typedCode.length !== 4} className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border-2 border-primary bg-primary px-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-primary-hover hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50">{t('code_join')}</button>
        <button type="button" onClick={() => { setJoining(false); setTypedCode(''); setJoinError(false) }} className="h-9 cursor-pointer rounded-lg border-2 border-border bg-white px-2.5 text-xs font-bold text-foreground shadow-sm hover:bg-muted">{t('cancel')}</button>
        {joinError && <span role="alert" className="absolute right-3 top-full mt-1 whitespace-nowrap rounded bg-white px-2 py-1 text-xs font-semibold text-red-700 shadow">{t('code_wrong')}</span>}
      </form>
  const joinButton = onJoinParty && <button type="button" onClick={onOpenJoinPage} className={`${isCompact ? 'guest-table-code-join-glass min-h-9 rounded-full border-2 border-primary/20 px-3 text-[13px] no-underline shadow-sm transition hover:border-primary/40 hover:shadow-md sm:text-sm' : inHeader ? 'min-h-8 rounded-lg border-2 border-primary/20 bg-white/70 px-2.5 text-[11px] no-underline shadow-sm transition hover:border-primary/40 hover:bg-white' : 'min-h-9 rounded-lg border-2 border-primary/20 bg-white/70 px-3 text-xs no-underline shadow-sm transition hover:border-primary/40 hover:bg-white'} inline-flex cursor-pointer items-center whitespace-nowrap font-bold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}>{t('party_join_toggle')}</button>
  return <section ref={bannerRef} style={!inHeader ? { top: stickyTop } : undefined} aria-label={t('code_share')} className={`guest-table-code ${inHeader ? 'guest-table-code-in-header guest-table-code-header-glass mx-auto flex w-full max-w-3xl items-center justify-between gap-1.5 border-x-0 border-b-0 border-t border-border/50 px-2 py-1.5 sm:gap-2 sm:px-4' : `guest-table-code-sticky sticky z-30 mx-auto flex w-[calc(100%-2rem)] max-w-3xl items-center justify-between gap-3 rounded-2xl px-3 shadow-md transition-[padding,gap,border-radius] duration-200 sm:px-5 ${isCompact ? 'guest-table-code-compact gap-2 py-1' : 'py-2'}`} ${className}`}>
    {isCompact ? <>
      <div className="guest-table-code-chip flex min-w-0 items-center gap-1.5 rounded-full px-2 py-0.5">
        <p className="min-w-0 truncate text-xs font-extrabold leading-tight sm:text-[13px]">{t('code_share')}</p>
        <span className="guest-table-code-value tabular shrink-0 rounded-lg px-0.5 py-0.5 text-lg font-black tracking-[0.13em] sm:text-xl sm:tracking-[0.16em]" aria-label={`${t('code_share')} ${code}`}>{code}</span>
      </div>
      <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1.5">{joinButton}{joinForm}</div>
    </> : inHeader ? <>
      <p className="min-w-0 truncate text-[10px] font-extrabold leading-tight sm:text-[11px]">{t('code_share')}</p>
      <span className="guest-table-code-value tabular shrink-0 rounded-lg px-1.5 py-0.5 text-base font-black tracking-[0.13em] sm:px-2 sm:text-lg sm:tracking-[0.16em]" aria-label={`${t('code_share')} ${code}`}>{code}</span>
      <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1.5">{joinButton}{joinForm}</div>
    </> : <>
      <div className="min-w-0"><p className="text-xs font-extrabold leading-tight sm:text-sm">{t('code_share')}</p><p className="mt-0.5 text-[11px] font-medium leading-tight sm:text-xs">{t('code_share_d')}</p></div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="guest-table-code-value tabular rounded-lg px-2.5 py-1 text-2xl font-black tracking-[0.16em] sm:px-3 sm:text-3xl" aria-label={`${t('code_share')} ${code}`}>{code}</span>
        {joinButton}
        {joinForm}
      </div>
    </>}
  </section>
}

function GuestTableSubpage({ title, restaurant, tableLabel, backTo, menuHeader = false, darkTheme, onToggleTheme, headerAction, waiter, partyCode, partyCodeInHeader = true, onJoinParty, visitEnded = false, ratingOpen = false, onFinishRating, children }) {
  const { t, pick } = useLang()
  const location = useLocation()
  const navigate = useNavigate()
  return <div className={`guest guest-order min-h-dvh ${darkTheme ? 'guest-dark' : ''}`}>
    <header className="guest-subpage-header glass sticky top-0 z-40 border-x-0 border-t-0">
      {menuHeader ? <div className="mx-auto flex min-h-14 max-w-[1600px] items-center gap-3 px-4 py-0.5 max-sm:flex-wrap max-sm:gap-2 max-sm:px-3 max-sm:py-2 sm:px-6">
        <span className="max-sm:hidden"><Logo to={null} compact /></span>
        <span className="hidden h-9 w-px bg-border sm:block" />
        <div className="min-w-0 flex-1"><h1 className="truncate text-sm font-bold sm:text-xl">{t('menu_table')} {tableLabel}</h1></div>
        {headerAction}
        <div className="ml-auto flex shrink-0 items-center gap-2 max-sm:gap-1">
          <UpdatesBell restaurantId={restaurant.id} onOpenDish={() => navigate(backTo)} />
          {onToggleTheme && <GuestThemeToggle dark={darkTheme} onToggle={onToggleTheme} />}
          <LangToggle compact />
          <GuestAccountMenu back={`${location.pathname}${location.search}`} />
        </div>
      </div> : <div className="mx-auto flex min-h-14 max-w-3xl items-center gap-3 px-4 py-2 max-sm:gap-1.5 max-sm:px-2">
        <Button as={Link} to={backTo} variant="secondary" size="sm" aria-label={t('nav_back')}><ArrowLeft size={18} /></Button>
        <div className="min-w-0 flex-1"><h1 className="truncate font-bold">{title}</h1><p className="truncate text-sm text-muted-foreground">{pick(restaurant.name)} · {t('menu_table')} {tableLabel}</p></div>
        {headerAction}
        {onToggleTheme && <div className="flex shrink-0 items-center gap-1 max-sm:gap-0.5">
          <UpdatesBell restaurantId={restaurant.id} onOpenDish={() => navigate(backTo)} />
          <GuestThemeToggle dark={darkTheme} onToggle={onToggleTheme} />
        </div>}
        <LangToggle compact />
        <GuestAccountMenu back={`${location.pathname}${location.search}`} />
      </div>}
      {partyCodeInHeader && <PartyCodeBanner code={partyCode} inHeader onJoinParty={onJoinParty} />}
    </header>
    {!partyCodeInHeader && partyCode && <PartyCodeBanner code={partyCode} onJoinParty={onJoinParty} />}
    {visitEnded && <p role="status" className="mx-auto mt-4 w-[calc(100%-2rem)] max-w-3xl rounded-xl bg-success-soft p-3 text-sm font-semibold text-success">{t('visit_ended_stay_message')}</p>}
    <main className="mx-auto w-full max-w-3xl px-4 py-5 pb-28">
      {waiter && staffName(waiter) && <div className="mb-4 flex items-center gap-3 rounded-2xl border border-border bg-white px-4 py-3">
        <Avatar staffId={waiter} name={staffName(waiter)} size={44} />
        <span className="min-w-0"><span className="block text-xs text-muted-foreground">{t('your_waiter')}</span><span className="block truncate font-semibold">{staffName(waiter)}</span></span>
      </div>}
      {children}
    </main>
    <RatingDialog open={ratingOpen} onClose={onFinishRating} />
  </div>
}

function RestaurantOrderPage({ onTableAccessState }) {
  const { restaurantId, tableId } = useParams()
  const scope = tableId ? `${restaurantId}/${tableId}` : restaurantId
  return (
    <CartProvider key={scope} scope={scope}>
      <RestaurantPage scope={scope} onTableAccessState={onTableAccessState} />
    </CartProvider>
  )
}

function JoinFriendTablePage({ darkTheme, onBack, onJoin, onCallWaiter, waiterCalled, canCall, t }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [calling, setCalling] = useState(false)
  return <main className={`guest ${darkTheme ? 'guest-dark' : ''} grid min-h-dvh place-items-center px-5`}>
    <section className="w-full max-w-sm rounded-3xl border border-border bg-card p-6 text-center shadow-lg">
      <button type="button" onClick={onBack} aria-label={t('nav_back')} className="mb-5 grid h-11 w-11 place-items-center rounded-xl border border-border bg-white text-foreground hover:bg-muted"><ArrowLeft size={20} /></button>
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary"><UsersRound size={26} /></span>
      <h1 className="mt-4 font-display text-2xl font-bold">{t('party_join_toggle')}</h1>
      <details className="mt-2 text-left text-sm text-muted-foreground">
        <summary className="cursor-pointer font-semibold text-link-forest">{t('code_find_help')}</summary>
        <p className="mt-2 leading-relaxed">{t('code_find_location')}</p>
      </details>
      <form className="mt-5" onSubmit={async (event) => { event.preventDefault(); if (code.length !== 4 || busy) return; setBusy(true); try { setError(await onJoin(code) !== true); } finally { setBusy(false) } }}>
        <label htmlFor="friend-table-code" className="block text-left text-sm font-semibold">{t('party_join_code')}</label>
        <input id="friend-table-code" autoFocus inputMode="numeric" maxLength={4} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} placeholder="4-digit code" className="mt-2 h-14 w-full rounded-xl border-2 border-border bg-white text-center text-2xl font-bold tracking-[0.45em] text-foreground outline-none focus:border-primary focus:ring-4 focus:ring-primary/15" />
        {error && <p role="alert" className="mt-2 text-left text-sm font-semibold text-red-700">{t('code_wrong')}</p>}
        <button type="submit" disabled={code.length !== 4 || busy} className="mt-4 h-12 w-full rounded-xl border-2 border-primary bg-primary font-bold text-white shadow-sm hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50">{busy ? t('working') : t('code_join')}</button>
        <button type="button" onClick={onBack} className="mt-2 h-12 w-full rounded-xl border-2 border-border bg-white font-bold text-foreground hover:bg-muted">{t('cancel')}</button>
      </form>
      {canCall && <div className="mt-5 border-t border-border pt-4">
        {waiterCalled && <p role="status" className="mb-2 text-sm font-semibold text-success">{t('code_waiter_called')}</p>}
        <button type="button" disabled={calling || waiterCalled} onClick={async () => { setCalling(true); try { await onCallWaiter?.() } finally { setCalling(false) } }} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-border bg-white font-bold text-foreground hover:bg-muted disabled:opacity-60">
          <ConciergeBell size={18} aria-hidden="true" />{calling ? t('working') : waiterCalled ? t('waiter_called') : t('code_call_waiter')}
        </button>
      </div>}
    </section>
  </main>
}

function RestaurantPage({ scope, onTableAccessState }) {
  const [darkTheme, toggleTheme] = useGuestTheme()
  const { restaurantId, tableId, view } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { t, pick, lang } = useLang()
  const { count, subtotal, add, clear, lines: cartLines } = useCart()
  const [justAdded, setJustAdded] = useState(null) // dish id, for a moment, after a quick add
  const [joiningFriend, setJoiningFriend] = useState(false)
  const { placeOrder, cancelOrder, waiterFor, openBillFor, billFor, stock, tables, menu, ingredients, settings, tax, branches, branchDetails, branchLookups, loadBranches, loaded, refresh, offline, callWaiter, requests, visitMoved } = useStore()
  const isTable = Boolean(tableId)
  const branch = (isTable ? null : branches.find((b) => b?.id === restaurantId)) ?? branchDetails[restaurantId]
  const branchLookup = branchLookups[restaurantId]?.status
  const restaurant = backendOn ? branch && liveRestaurant(branch) : demoDirectory().find((r) => r.id === restaurantId)
  const isDemo = backendOn ? Boolean(restaurant) : restaurant?.id === demoRestaurantId
  const access = useTableAccess(restaurantId, tableId)
  const joinParty = async (code) => {
    const joined = await access.join(code)
    if (joined === true) clear()
    return joined
  }
  useEffect(() => { onTableAccessState?.(access.state) }, [access.state, onTableAccessState])
  const staffPreview = isTable && new URLSearchParams(location.search).get('staff_preview') === '1'
  useEffect(() => {
    if (!isTable || staffPreview || !['ok', 'closing'].includes(access.state)) return undefined
    const confirmLeave = (event) => {
      event.preventDefault()
      event.returnValue = ' '
    }
    window.addEventListener('beforeunload', confirmLeave)
    return () => window.removeEventListener('beforeunload', confirmLeave)
  }, [isTable, staffPreview, access.state])
  useEffect(() => {
    if (!isTable || visitMoved?.branch !== restaurantId || visitMoved.from !== tableId || !visitMoved.to) return
    const visit = visitFor(restaurantId, tableId)
    if (!visit?.visit) return
    const nextScope = `${restaurantId}/${visitMoved.to}`
    rememberVisit(restaurantId, visitMoved.to, { visit: visit.visit, code: visit.code })
    forgetVisit(restaurantId, tableId)
    moveCart(scope, nextScope)
    movePlaced(scope, nextScope, visit.visit)
    navigate(`/order/${encodeURIComponent(restaurantId)}/${encodeURIComponent(visitMoved.to)}${view ? `/${view}` : ''}`, { replace: true })
  }, [isTable, navigate, restaurantId, scope, tableId, view, visitMoved])
  useEffect(() => {
    if (!backendOn) return
    setGuestScope({ branch: restaurantId, table: isTable && ['ok', 'browse', 'closing'].includes(access.state) ? tableId : null })
  }, [restaurantId, tableId, isTable, access.state])
  useEffect(() => {
    if (!backendOn) return
    void loadBranches(restaurantId)
    void refresh()
    return () => setGuestScope(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the guest's restaurant or table changes
  }, [restaurantId, tableId])
  const tableWaiter = isTable ? waiterFor(tableId) : null
  // Only the demo branch has live stock; other restaurants skip stock checks
  const liveStock = isDemo ? stock : null
  // Orders are only available to guests who arrived through a table QR code.
  const mode = 'dinein'
  const [cat, setCat] = useState('all')
  const [orderScope, setOrderScope] = useState('mine')
  const [menuQuery, setMenuQuery] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [returnNotice, setReturnNotice] = useState(false)
  const [waiterNotified, setWaiterNotified] = useState(false)
  const [invoiceFormOpen, setInvoiceFormOpen] = useState(false)
  useEffect(() => {
    if (isTable && access.state === 'closing') {
      setReturnNotice(true)
      setWaiterNotified(false)
    } else {
      setReturnNotice(false)
    }
  }, [isTable, access.state])
  const menuToolbarRef = useRef(null)
  useEffect(() => {
    if (!filtersOpen) return undefined
    const closeOutside = (event) => {
      if (!menuToolbarRef.current?.contains(event.target)) setFiltersOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setFiltersOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [filtersOpen])
  const [selected, setSelected] = useState(null)
  const [aboutItem, setAboutItem] = useState(null)
  const [cartOpen, setCartOpen] = useState(false)
  const [sendingOrder, setSendingOrder] = useState(false)
  const [sendError, setSendError] = useState('')
  const [sendDiagnostic, setSendDiagnostic] = useState(null)
  const sendingOrderRef = useRef(false)
  const { tickets } = useStore()
  // Orders from this phone that the kitchen hasn't finished with, newest first
  const [mine, setMine] = useState(() => placedFor(scope, access.visitToken))
  useEffect(() => setMine(placedFor(scope, access.visitToken)), [scope, access.visitToken])
  // The server returns every order for this active table visit. The basket remains local to this phone.
  const tableTickets = isTable ? tickets.filter((ticket) => ticket.tableId === tableId && ticket.type === 'dinein') : []
  const knownTicketIds = new Set(tableTickets.map((ticket) => ticket.id))
  const tableOrderRows = [
    ...tableTickets.map((ticket) => {
      const ownOrder = mine.find((order) => order.number === ticket.id)
      const sharedLines = (ticket.items ?? []).map((line) => {
        const name = line.name ?? line.names
        const dish = menu.find((item) => ['en', 'am', 'om'].some((language) => item.name?.[language] && item.name[language] === name?.[language]))
        return { itemId: line.itemId ?? dish?.id, name, qty: Number(line.qty) || 1, unitPrice: Number(line.unitPrice ?? dish?.price) || 0, option: line.option, extras: line.extras ?? [], note: line.note }
      })
      return {
        number: ticket.id,
        status: ticket.status,
        createdAt: ticket.createdAt,
        isMine: Boolean(ownOrder),
        ticket,
        lines: ownOrder?.lines ?? sharedLines,
      }
    }),
    ...mine.filter((order) => !knownTicketIds.has(order.number)).map((order) => ({ ...order, isMine: true, status: 'pending' })),
  ].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))
  const [sentOrder, setSentOrder] = useState(null)
  const [cancelConfirm, setCancelConfirm] = useState(null)
  const [cancelError, setCancelError] = useState('')
  const pendingWaiterCall = requests
    .filter((request) => request.tableId === tableId && request.kind === 'call' && !request.done)
    .sort((a, b) => Number(b.at ?? 0) - Number(a.at ?? 0))[0]
  const callCooldownActive = pendingWaiterCall && Date.now() - Number(pendingWaiterCall.at ?? 0) < 60_000
  const now = useNow(tableOrderRows.some((order) => order.status === 'pending') || callCooldownActive)
  const waiterCalled = Boolean(pendingWaiterCall && now - Number(pendingWaiterCall.at ?? 0) < 60_000)
  const setPlaced = (order) => {
    if (order) {
      const next = [...mine.filter((o) => o.number !== order.number), order]
      setMine(next)
      rememberPlaced(scope, next, access.visitToken)
      setSentOrder(order.number)
    }
  }
  const sendOrderLines = async (lines) => {
    if (sendingOrderRef.current || !lines.length) return false
    sendingOrderRef.current = true
    setSendingOrder(true)
    setSendError('')
    setSendDiagnostic(null)
    try {
      const live = lines.filter((line) => !line.gone)
      if (live.length !== lines.length) { setSendError(t('cart_gone_fix')); return t('cart_gone_fix') }
      const short = liveStock ? shortages(menu, liveStock, live.map(toPlate)) : []
      if (short.length) { setSendError(t('stock_fix_first')); return t('stock_fix_first') }
      if (!(await access.ensureVisitForOrder())) { setSendError(t('table_join_required')); return t('table_join_required') }
      const result = await placeOrder({
        type: mode,
        table: { id: tableId, name: tables.find((table) => table.id === tableId)?.name ?? tableId },
        restaurantId: restaurant.id,
        lines: live.map((line) => toOrderLine(line, ingredients)),
      })
      if (result?.missing) { setSendError(t('order_some_unavailable')); return t('order_some_unavailable') }
      else if (result?.error) { setSendError(result.error); setSendDiagnostic(result.diagnostic ?? null); return result.error }
      else {
        const orderSubtotal = live.reduce((sum, line) => sum + line.unitPrice * line.qty, 0)
        setPlaced({ lines: live, subtotal: orderSubtotal, number: result.ticketId, mode, tableId, createdAt: Date.now() })
        clear()
        setSendError('')
        return true
      }
    } catch (error) {
      const message = error?.message || t('cart_place_error')
      setSendError(message)
      setSendDiagnostic(error?.diagnostic ?? null)
      return message
    } finally {
      sendingOrderRef.current = false
      setSendingOrder(false)
    }
  }
  const sendCurrentOrder = () => sendOrderLines(cartLines)
  const tablePath = `/order/${encodeURIComponent(restaurantId)}/${encodeURIComponent(tableId)}`
  const tablePage = (page) => `${tablePath}/${page}${location.search}`
  // Quick add reads the latest cart and stock through a ref, so every dish card keeps the same handler
  const latest = useRef(null)
  latest.current = { cartLines, liveStock, menu, add }
  const quickAdd = useCallback((item) => {
    const now = latest.current
    // Table orders always open the dish sheet, where guests can review choices
    // and send the order straight to the kitchen.
    if (isTable) return setSelected({ item })
    const short = now.liveStock ? shortages(now.menu, now.liveStock, [...now.cartLines.map(toPlate), { itemId: item.id, qty: 1 }]) : []
    if (!isSimple(item) || short.length) return setSelected({ item })
    now.add(item, {})
    setJustAdded(item.id)
    setTimeout(() => setJustAdded((id) => (id === item.id ? null : id)), 1200)
  }, [])
  const openItem = useCallback((item) => setSelected({ item }), [])

  // With the backend nothing is shown until the server has answered; the rest of the page assumes it has
  if (backendOn) {
    const unreachable = (!restaurant && branchLookup === 'error') || access.state === 'offline' || (!loaded && offline)
    if (unreachable) return <Waiting title={t('rest_unreachable_title')} sub={t('rest_unreachable_sub')} onRetry={() => {
      void loadBranches(restaurantId)
      void refresh()
      if (access.state === 'offline' || access.state === 'error') access.retryJoin()
    }} />
    if (access.state === 'bad') return <Waiting title={t('qr_bad_title')} sub={t('qr_bad_sub')} onRetry={access.retryJoin} />
    if (access.state === 'error') return <Waiting title={t('table_join_error_title')} sub={t('table_join_error_sub')} onRetry={access.retryJoin} />
    if (access.state === 'expired') {
      const label = tables.find((x) => x.id === tableId)?.name ?? tableId.replace(/^t/i, '')
      return <VisitExpired
        tableLabel={label}
        waiterCalled={waiterCalled}
        canCall={settings.guestCall}
        onCallToggle={() => callWaiter(tableId, restaurantId, { reportError: false })}
      />
    }
    if (access.state === 'code') {
      const label = tables.find((x) => x.id === tableId)?.name ?? tableId.replace(/^t/i, '')
      return <TableCode tableLabel={label} onJoin={access.join} />
    }
    if ((!restaurant && (!branchLookup || branchLookup === 'loading')) || access.state === 'joining' || (restaurant && !loaded)) return <Waiting />
  }
  // A table QR is valid only for an active restaurant and one of its tables (the demo branch's tables are live)
  const tableIds = isDemo ? tables.map((x) => x.id) : restaurant?.tables ?? []
  const validTable = !isTable || (restaurant?.open && tableIds.includes(tableId))
  // A table the manager took out of service doesn't take orders from its QR code
  const outOfService = isTable && isDemo && tables.find((x) => x.id === tableId)?.service === 'out'
  // Why this page can't take orders, if it can't: each case says what is really wrong
  const problem = !restaurant
    ? 'rest_unknown'
    : isTable && !restaurant.open
      ? 'rest_closed'
      : !validTable
        ? 'invalid_table'
        : outOfService
          ? 'table_out'
          : null
  if (problem) {
    return (
      <div className="guest grid min-h-dvh place-items-center px-4">
        <div className="max-w-sm text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-warning-soft text-warning">
            <AlertTriangle size={26} aria-hidden="true" />
          </span>
          <h1 className="mt-4 font-display text-2xl font-bold">{t(`${problem}_title`)}</h1>
          <p className="mt-2 text-muted-foreground">{t(`${problem}_sub`)}</p>
          {!isTable && <Button as={Link} to="/restaurants" className="mt-6">{t('nav_directory')}</Button>}
        </div>
      </div>
    )
  }

  if (isTable && access.state === 'confirm' && joiningFriend) {
    return <JoinFriendTablePage darkTheme={darkTheme} onBack={() => setJoiningFriend(false)} onJoin={async (code) => { const result = await joinParty(code); if (result === true) setJoiningFriend(false); return result }} onCallWaiter={() => callWaiter(tableId, restaurantId, { reportError: false })} waiterCalled={waiterCalled} canCall={settings.guestCall} t={t} />
  }

  if (isTable && access.state === 'confirm') {
    const label = tables.find((x) => x.id === tableId)?.name ?? tableId.replace(/^t/i, '')
    return <TableConfirm tableLabel={label} restaurantTo={`/restaurants/${restaurantId}`} onContinue={access.chooseTableParty} showJoinFriends={access.hasActiveVisit} onJoinFriends={() => setJoiningFriend(true)} />
  }

  // Only the restaurant that is live online takes orders; the others are listed but not yet ordering,
  // and a closed restaurant shows its menu without taking orders
  const online = isDemo
  const tableVisitClosing = isTable && access.state === 'closing'
  const tableVisitEnded = isTable && access.state === 'rate'
  const canOrder = isTable && online && restaurant.open && settings.open && !tableVisitClosing && !tableVisitEnded && !staffPreview
  const items = menu.filter((m) => (cat === 'all' || m.category === cat) && (!menuQuery.trim() || `${pick(m.name)} ${m.desc ? pick(m.desc) : ''}`.toLowerCase().includes(menuQuery.trim().toLowerCase())))
  const baseCategories = [...defaultCategories, ...additionalCategories]
  const configuredCategories = new Map(settings.categories.map((category) => [category.id, category]))
  const categoryOptions = [
    { id: 'all', name: { en: t('menu_all'), am: t('menu_all'), om: t('menu_all') } },
    ...baseCategories.map((category) => {
      const configured = configuredCategories.get(category.id)
      return { ...category, ...configured, name: { ...category.name, ...configured?.name } }
    }),
    ...settings.categories.filter((category) => !baseCategories.some((base) => base.id === category.id)),
  ]
  const physicalTableLabel = tables.find((x) => x.id === tableId)?.name ?? tableId?.replace(/^t/i, '')
  const tableLabel = access.partyLabel ? `${physicalTableLabel} · ${access.partyLabel}` : physicalTableLabel

  if (isTable && view === 'orders') {
    const categoryForOrderLine = (line) => {
      const dish = menu.find((item) => item.id === line.itemId)
      const categoryId = String(dish?.category ?? '').toLowerCase()
      const category = categoryOptions.find((item) => item.id === dish?.category)
      const categoryName = category?.name ? pick(category.name) : ''
      const itemName = pick(dish?.name ?? line.name ?? {})
      const words = `${categoryId} ${categoryName} ${itemName}`.toLowerCase()
      if (/iced|cold brew|frappe|frappuccino|smoothie/.test(words)) return 'beverages'
      if (/coffee|espresso|macchiato|latte|cappuccino|americano|mocha|\btea\b|\bchai\b|hot chocolate|hot cocoa|hot[- ]?(drink|beverage)/.test(words)) return 'hot-drinks'
      if (category?.drink || /drinks?|beverages?|juice|beer|wine|spirits|cocktail/.test(`${categoryId} ${categoryName.toLowerCase()}`)) return 'beverages'
      return 'food'
    }
    const orderCategories = [
      { id: 'food', label: t('menu_foods') },
      { id: 'beverages', label: t('menu_drinks') },
      { id: 'hot-drinks', label: t('guest_orders_hot_drinks') },
    ]
    const scopedOrders = [...tableOrderRows]
      .filter((order) => orderScope === 'all' || order.isMine)
      .reverse()
    const groupedOrders = orderCategories.map((category) => ({
      ...category,
      orders: scopedOrders.map((order) => ({
        ...order,
        lines: order.lines.filter((line) => categoryForOrderLine(line) === category.id),
      })).filter((order) => order.lines.length),
    })).filter((category) => category.orders.length)
    return <GuestTableSubpage title={t('my_orders')} restaurant={restaurant} tableLabel={tableLabel} backTo={`${tablePath}${location.search}`} menuHeader darkTheme={darkTheme} onToggleTheme={toggleTheme} partyCode={access.partyCode} partyCodeInHeader={false} onJoinParty={access.hasActiveVisit ? joinParty : undefined} visitEnded={tableVisitEnded} ratingOpen={access.ratingOpen} onFinishRating={access.finishRating}>
      <div className="guest-order-scope mb-4 grid grid-cols-2 gap-2" role="group" aria-label={t('guest_orders_scope')}>
        {[
          { id: 'mine', label: t('guest_my_orders'), Icon: UserRound },
          { id: 'all', label: t('guest_all_table_orders'), Icon: UsersRound },
        ].map(({ id, label, Icon }) => <button key={id} type="button" aria-pressed={orderScope === id} onClick={() => setOrderScope(id)} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${orderScope === id ? 'border-primary bg-primary text-white shadow-sm' : 'border-border bg-white text-foreground hover:bg-muted/60'}`}>
          <Icon size={17} className={orderScope === id ? 'shrink-0 text-white' : 'shrink-0 text-primary'} aria-hidden="true" />
          <span>{label}</span>
        </button>)}
      </div>
      {groupedOrders.length ? <div className="space-y-4">{groupedOrders.map((category) => <section key={category.id} className="rounded-2xl border border-border bg-white p-4" aria-label={category.label}>
        <h2 className="mb-2 flex items-center justify-between border-b border-border pb-3 font-bold"><span>{category.label}</span><span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular text-muted-foreground">{category.orders.reduce((count, order) => count + order.lines.reduce((sum, line) => sum + (Number(line.qty) || 1), 0), 0)}</span></h2>
        <ul className="divide-y divide-border">{category.orders.map((order, orderIndex) => {
        const ticket = order.ticket ?? tickets.find((item) => item.id === order.number)
        const orderSubtotal = order.lines.reduce((sum, line) => sum + (Number(line.unitPrice) || 0) * (Number(line.qty) || 1), 0)
        const canCancel = order.isMine && ticket?.status === 'pending' && settings.cancelMinutes > 0 && now - (ticket.createdAt ?? order.createdAt ?? now) < settings.cancelMinutes * 60000
        return <li key={`${order.number}-${category.id}`} className="py-4 first:pt-1 last:pb-1">
          <div className="flex items-center justify-between gap-3"><h2 className="font-bold">{order.isMine ? t('my_order') : t('menu_table')} {order.number}</h2><StatusBadge status={ticket?.status ?? order.status ?? 'pending'} /></div>
          {ticket?.acceptedBy?.name ? <div className="mt-3 flex items-center gap-2 rounded-xl bg-muted/60 px-3 py-2"><Avatar staffId={ticket.acceptedBy.id} name={ticket.acceptedBy.name} profile={ticket.acceptedBy} size={34} /><span className="min-w-0 text-sm text-muted-foreground"><span className="mr-1">{t('k_assigned_to')}</span><span className="font-semibold text-foreground">{ticket.acceptedBy.name}</span></span></div> : ticket?.status === 'pending' && <p className="mt-3 rounded-xl bg-muted/60 px-3 py-2 text-sm text-muted-foreground">{t('k_waiting_assignment')}</p>}
          <ul className="mt-3 space-y-3">{order.lines.map((line, index) => {
            const dish = menu.find((item) => item.id === line.itemId)
            return <li key={`${line.key ?? line.itemId ?? index}`} className="flex items-start gap-3 border-t border-border pt-3">
              {dish?.photo ? <img src={dish.photo} alt="" width="64" height="64" loading={orderIndex === 0 && index < 2 ? 'eager' : 'lazy'} fetchPriority={orderIndex === 0 && index === 0 ? 'high' : 'auto'} decoding="async" className="h-16 w-16 shrink-0 rounded-xl object-cover" /> : <span className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Utensils size={22} aria-hidden="true" /></span>}
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2"><span className="font-semibold">{line.qty} × {pick(line.name)}</span><span className="shrink-0 font-semibold tabular">{line.unitPrice != null && formatETB(guestPrice(line.unitPrice * line.qty, tax), lang)}</span></div>
                {line.option && <span className="mt-1 block text-sm text-muted-foreground">{pick(line.option)}</span>}
                {line.extras?.length > 0 && <span className="mt-1 block text-sm text-muted-foreground">{line.extras.map((extra) => `${pick(extra.name)}${Number(extra.price) ? ` (+${formatETB(guestPrice(extra.price, tax), lang)})` : ''}`).join(' · ')}</span>}
                {line.note && <span className="mt-1 block text-sm text-muted-foreground">{line.note}</span>}
              </div>
            </li>
          })}</ul>
          {orderSubtotal > 0 && <p className="mt-3 border-t border-border pt-3 text-right font-bold">{formatETB(guestPrice(orderSubtotal, tax), lang)}</p>}
          {canCancel && (cancelConfirm === order.number ? <div className="mt-3 flex items-center justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => { setCancelConfirm(null); setCancelError('') }}>{t('action_cancel')}</Button>
            <Button size="sm" variant="danger-solid" onClick={async () => {
              const result = await cancelOrder(order.number)
              if (result?.error) setCancelError(result.error)
              else { setCancelConfirm(null); setCancelError('') }
            }}>{t('cancel_order')}</Button>
          </div> : <button className="mt-3 min-h-9 cursor-pointer text-sm font-semibold text-red-700" onClick={() => { setCancelConfirm(order.number); setCancelError('') }}>{t('cancel_order')}</button>)}
          {cancelConfirm === order.number && cancelError && <p role="alert" className="mt-1 text-sm font-semibold text-red-800">{cancelError}</p>}
        </li>
      })}</ul>
      </section>)}</div> : <p className="rounded-xl bg-muted p-3 text-sm text-muted-foreground">{orderScope === 'mine' && tableOrderRows.some((order) => !order.isMine) ? t('guest_no_my_orders') : t('cart_empty')}</p>}
          <GuestTableActions ordersTo={tablePage('orders')} menuTo={`${tablePath}${location.search}`} waiterTo={tablePage('waiter')} billTo={tablePage('bill')} waiterCalled={waiterCalled} canCall={settings.guestCall} onCallToggle={() => callWaiter(tableId)} t={t} />
    </GuestTableSubpage>
  }
  if (isTable && view === 'bill') {
    const bill = billFor(tableId)
    const taxInvoiceAvailable = bill && !bill.closed && !bill.invoiceBuyer && tax?.vatRegistered
    const invoiceHeaderAction = taxInvoiceAvailable ? <Button type="button" size="sm" variant="secondary" aria-label={t('tax_invoice_request')} title={t('tax_invoice_request')} onClick={() => setInvoiceFormOpen((open) => !open)}><Receipt size={17} aria-hidden="true" /><span className="hidden sm:inline">{t('tax_invoice_request')}</span></Button> : null
    return <GuestTableSubpage title={t('bill_title')} restaurant={restaurant} tableLabel={tableLabel} backTo={`${tablePath}${location.search}`} darkTheme={darkTheme} onToggleTheme={toggleTheme} headerAction={invoiceHeaderAction} visitEnded={tableVisitEnded} ratingOpen={access.ratingOpen} onFinishRating={access.finishRating}>
      {bill ? <TableBill tableId={tableId} restaurant={restaurant} tableLabel={tableLabel} invoiceFormOpen={invoiceFormOpen} setInvoiceFormOpen={setInvoiceFormOpen} /> : <p className="rounded-2xl border border-border bg-white p-5 text-muted-foreground">{t('bill_not_open')}</p>}
      <GuestTableActions ordersTo={tablePage('orders')} menuTo={`${tablePath}${location.search}`} waiterTo={tablePage('waiter')} billTo={tablePage('bill')} waiterCalled={waiterCalled} canCall={settings.guestCall} onCallToggle={() => callWaiter(tableId)} t={t} />
    </GuestTableSubpage>
  }
  if (isTable && ['waiter', 'call-waiter'].includes(view)) {
    return <GuestTableSubpage title={t('waiter_profile')} restaurant={restaurant} tableLabel={tableLabel} backTo={`${tablePath}${location.search}`} darkTheme={darkTheme} onToggleTheme={toggleTheme} partyCode={access.partyCode} onJoinParty={access.hasActiveVisit ? joinParty : undefined} visitEnded={tableVisitEnded} ratingOpen={access.ratingOpen} onFinishRating={access.finishRating}>
      <section className="rounded-2xl border border-border bg-white p-6 text-center">
        {tableWaiter && staffName(tableWaiter) ? <>
          <Avatar staffId={tableWaiter} name={staffName(tableWaiter)} size={96} className="mx-auto block" />
          <p className="mt-4 text-sm text-muted-foreground">{t('your_waiter')}</p>
          <h2 className="font-display text-2xl font-semibold">{staffName(tableWaiter)}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{pick(restaurant.name)} · {t('menu_table')} {tableLabel}</p>
        </> : <p className="text-muted-foreground">{t('waiter_unassigned')}</p>}
        {settings.guestCall && <div className="mt-5 border-t border-border pt-5">
          <p className="text-sm text-muted-foreground">{t('welcome_call')}</p>
          <Button size="lg" className="mt-3 w-full" disabled={waiterCalled} onClick={() => callWaiter(tableId)}>
            {waiterCalled ? <><CircleCheck size={18} /> {t('waiter_called')}</> : <><ConciergeBell size={18} /> {t('welcome_call')}</>}
          </Button>
        </div>}
      </section>
      <GuestTableActions ordersTo={tablePage('orders')} menuTo={`${tablePath}${location.search}`} waiterTo={tablePage('waiter')} billTo={tablePage('bill')} waiterCalled={waiterCalled} canCall={settings.guestCall} onCallToggle={() => callWaiter(tableId)} t={t} />
    </GuestTableSubpage>
  }

  if (joiningFriend) return <JoinFriendTablePage darkTheme={darkTheme} onBack={() => setJoiningFriend(false)} onJoin={async (code) => { const result = await joinParty(code); if (result === true) setJoiningFriend(false); return result }} onCallWaiter={() => callWaiter(tableId, restaurantId, { reportError: false })} waiterCalled={waiterCalled} canCall={settings.guestCall} t={t} />

  return (
    <div className={`guest guest-order min-h-dvh pb-28 lg:pb-0 ${darkTheme ? 'guest-dark' : ''}`}>
      <header className="glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex min-h-14 max-w-[1600px] items-center gap-3 px-4 py-0.5 max-sm:flex-wrap max-sm:gap-2 max-sm:px-3 max-sm:py-2 sm:px-6">
          {/* A guest at a table stays on the table's page: no way back to the site from here */}
          {!isTable && <Link to="/restaurants" aria-label={t('nav_back')} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-muted"><ArrowLeft size={20} /></Link>}
          {/* On a phone at a table the bar is full, and the banner below shows whose place this is */}
          <span className={isTable ? 'max-sm:hidden' : ''}><Logo to={isTable ? null : '/'} compact /></span>
          <span className="hidden h-9 w-px bg-border sm:block" />
          <div className="min-w-0 flex-1"><h1 className="truncate text-sm font-bold sm:text-xl">{isTable ? `${t('menu_table')} ${tableLabel}` : pick(restaurant.name)}</h1>{!isTable && <p className="hidden truncate text-sm text-muted-foreground sm:block">{pick(restaurant.cuisine)}</p>}</div>
          {isTable && access.state !== 'ok' && access.state !== 'rate' && <Button size="sm" className="shrink-0" onClick={access.confirmTable}>{t('header_seated')}</Button>}
          <div className="ml-auto flex shrink-0 items-center gap-2 max-sm:gap-1"><UpdatesBell restaurantId={restaurant.id} onOpenDish={isTable ? openItem : setAboutItem} /><GuestThemeToggle dark={darkTheme} onToggle={toggleTheme} /><LangToggle compact /><GuestAccountMenu back={isTable ? `${location.pathname}${location.search}` : null} /></div>
        </div>
      </header>
      {isTable && access.state === 'ok' && access.partyCode && <PartyCodeBanner code={access.partyCode} onJoinParty={access.hasActiveVisit ? joinParty : undefined} onOpenJoinPage={() => setJoiningFriend(true)} />}
      {tableVisitEnded && <p role="status" className="mx-auto mt-4 w-[calc(100%-2rem)] max-w-3xl rounded-xl bg-success-soft p-3 text-sm font-semibold text-success">{t('visit_ended_stay_message')}</p>}
      <header className="hidden relative overflow-hidden text-white">
        <img src={restaurant.cover ?? photo(photoOf(restaurant.id), 1400)} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
        <div className={`absolute inset-0 bg-gradient-to-br opacity-80 ${restaurant.tone}`} aria-hidden="true" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" aria-hidden="true" />
        <div className="relative mx-auto max-w-3xl px-4 pb-7 pt-4">
          <div className="glass-dark sticky top-16 z-30 flex items-center justify-between rounded-xl px-2">
            {isTable ? <span /> : <Link to="/restaurants" aria-label={t('nav_back')} className="grid h-11 w-11 place-items-center rounded-full bg-white/15 hover:bg-white/25">
              <ArrowLeft size={20} />
            </Link>}
            <div className="flex items-center gap-2"><LangToggle className="text-foreground" />{!isTable && <GuestAccountMenu light />}</div>
          </div>
          <h1 className="mt-4 font-display text-3xl font-bold">{pick(restaurant.name)}</h1>
          <p className="text-white/85">{pick(restaurant.cuisine)}</p>
          {isTable ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <p className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1.5 text-sm font-bold">
                <Utensils size={15} aria-hidden="true" /> {t('menu_dinein')} · {t('menu_table')} {tableLabel}
              </p>
              {tableWaiter && (
                <motion.p
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="inline-flex items-center gap-2.5 rounded-full bg-white py-1 pl-1 pr-4 text-foreground shadow-lg"
                >
                  <Avatar staffId={tableWaiter} name={staffName(tableWaiter)} size={40} className="ring-2 ring-white" />
                  <span className="leading-tight">
                    <span className="block text-xs text-muted-foreground">{t('your_waiter')}</span>
                    <span className="block font-bold">{staffName(tableWaiter)}</span>
                  </span>
                </motion.p>
              )}
            </div>
          ) : null}
        </div>
      </header>
      <GuestNotice />

        <main inert={tableVisitClosing} className={`mx-auto grid w-full min-w-0 max-w-[1600px] grid-cols-1 gap-6 px-4 pb-6 pt-3 transition-opacity duration-300 sm:px-6 ${isTable ? 'lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]' : ''} ${tableVisitClosing ? 'pointer-events-none opacity-40' : ''}`}>
          <section className="min-w-0">
            {staffPreview ? (
              <p role="status" className="mb-4 rounded-xl border border-primary/15 bg-primary/5 px-4 py-3 text-sm font-semibold text-primary/75">{t('qr_staff_preview')}</p>
            ) : !isTable ? (
              <p role="status" className="mb-4 flex items-center gap-2 rounded-xl bg-primary/10 p-3 text-sm font-semibold text-primary"><QrCode size={18} aria-hidden="true" />{t('menu_scan_table_qr')}</p>
            ) : tableVisitClosing ? (
              <p role="status" className="mb-4 rounded-xl bg-muted p-3 text-sm font-semibold text-muted-foreground">{t('visit_freed_message')}</p>
            ) : !canOrder ? (
              <p role="status" className="mb-4 flex items-center gap-2 rounded-xl bg-warning-soft p-3 text-sm font-semibold text-warning"><Clock size={16} />{t('rest_closed_now')}</p>
            ) : null}
            <RestaurantBanner restaurant={restaurant} isTable={isTable} tableLabel={tableLabel} report={<GuestReport branch={restaurantId} tableId={tableId} />} darkTheme={darkTheme} />
            <GuestVatNote tax={tax} className="-mt-2 mb-3 px-1" />
            <div ref={menuToolbarRef} id="guest-menu" className="guest-menu-toolbar relative z-10 mb-5 w-full scroll-mt-20 rounded-2xl border border-border bg-white/95 p-2 shadow-sm backdrop-blur-xl">
              <div className="guest-menu-search-row flex min-w-0 items-center gap-2">
                <label className="guest-menu-search-field relative block min-w-0 flex-1"><span className="sr-only">{t('menu_search')}</span><Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" /><input value={menuQuery} onChange={(e) => setMenuQuery(e.target.value)} placeholder={t('menu_search')} className="guest-menu-search h-12 w-full rounded-xl border border-border bg-muted/50 pl-11 pr-11 text-base outline-none transition focus:border-primary focus:bg-white" />{menuQuery && <button type="button" onClick={() => setMenuQuery('')} aria-label={t('menu_clear_search')} className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground active:bg-primary active:text-white"><X size={17} /></button>}</label>
                <button type="button" aria-label={cat === 'all' ? t('menu_filter') : `${t('menu_filter')}: ${pick(categoryOptions.find((option) => option.id === cat)?.name ?? { en: t('menu_filter') })}`} aria-expanded={filtersOpen} aria-controls="guest-menu-filter-options" onClick={() => setFiltersOpen((open) => !open)} className={`guest-menu-filter-button inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl border px-3 font-semibold transition ${filtersOpen || cat !== 'all' ? 'is-active' : ''}`}><SlidersHorizontal size={17} aria-hidden="true" /><span className="max-[380px]:hidden">{cat === 'all' ? t('menu_filter') : pick(categoryOptions.find((option) => option.id === cat)?.name ?? { en: t('menu_filter') })}</span><ChevronDown size={15} className={`transition-transform ${filtersOpen ? 'rotate-180' : ''}`} aria-hidden="true" /></button>
              </div>
              {filtersOpen && <div id="guest-menu-filter-options" className="guest-menu-filter-options mt-2 flex flex-wrap gap-2" role="group" aria-label={t('menu_categories')}>
                {categoryOptions.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={cat === option.id}
                    onClick={() => { setCat(option.id); setFiltersOpen(false) }}
                    className={`guest-menu-filter-chip min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${
                      cat === option.id ? 'bg-primary text-white' : 'bg-muted text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {pick(option.name)}
                  </button>
                ))}
              </div>}
            </div>
            <GuestUpdates restaurantId={restaurant.id} restaurantName={pick(restaurant.name)} onOpenDish={isTable ? openItem : setAboutItem} />
            {sentOrder && <p role="status" className="my-3 flex items-center gap-2 rounded-xl border border-success/20 bg-success-soft px-4 py-3 text-sm font-semibold text-success"><CircleCheck size={17} aria-hidden="true" />{t('placed_title')} · {t('placed_number')} {sentOrder}</p>}
            {items.length === 0 && <p className="mt-8 text-center text-muted-foreground">{menuQuery.trim() ? t('menu_no_results') : t('menu_empty_cat')}</p>}
            <ul className={`mt-5 grid grid-cols-2 gap-3 sm:gap-4 max-[359px]:grid-cols-1 ${isTable ? 'xl:grid-cols-3' : 'lg:grid-cols-4'}`}>
              {items.map((item, index) => {
                const out = liveStock && dishOut(menu, liveStock, item.id)
                return <DishCard key={item.id} item={item} index={index} out={Boolean(out)} canOrder={canOrder} isTable={isTable} staffPreview={staffPreview} added={justAdded === item.id} onAdd={quickAdd} onOpen={staffPreview ? () => {} : openItem} onAbout={setAboutItem} tax={tax} />
              })}
            </ul>
          </section>
          {isTable && (staffPreview
            ? <aside className="hidden lg:block"><div inert aria-disabled="true" className="pointer-events-none select-none opacity-45 grayscale"><CartSidebar onReview={() => {}} /></div></aside>
            : <aside className="hidden lg:block"><CartSidebar onReview={() => setCartOpen(true)} /></aside>)}
        </main>
      <AnimatePresence>
        {isTable && canOrder && !staffPreview && (
          <motion.div
            initial={{ y: 100 }}
            animate={{ y: 0 }}
            exit={{ y: 100 }}
            className="guest-mobile-cart fixed inset-x-0 bottom-0 z-40 bg-[rgb(230_241_234/0.94)] p-0 pb-[env(safe-area-inset-bottom)] lg:hidden"
          >
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
              {count > 0 && (
                <div className="flex min-w-0 gap-2 px-4 pt-3">
                  <Button size="lg" className="min-w-0 flex-1 justify-center gap-2 shadow-xl" onClick={sendCurrentOrder} disabled={sendingOrder} aria-busy={sendingOrder}>
                    <span className="truncate">{sendingOrder ? t('cart_placing') : t('cart_place')}</span>
                    <span className="tabular shrink-0 text-sm">{formatETB(guestPrice(subtotal, tax), lang)}</span>
                  </Button>
                  <Button size="lg" variant="secondary" className="shrink-0 px-3 shadow-xl" onClick={() => setCartOpen(true)} aria-label={t('cart_title')} title={t('cart_title')}>
                    <ShoppingBag size={18} aria-hidden="true" />
                    <span className="ml-1 tabular text-sm">{count}</span>
                  </Button>
                </div>
              )}
              {sendError && <p role="alert" className="mx-4 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{sendError}</p>}
              <GuestTableActions ordersTo={tablePage('orders')} menuTo={`${tablePath}${location.search}`} waiterTo={tablePage('waiter')} billTo={tablePage('bill')} waiterCalled={waiterCalled} canCall={settings.guestCall} onCallToggle={() => callWaiter(tableId)} t={t} fixed={false} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {returnNotice && <div className="fixed inset-0 z-[90] grid place-items-center bg-black/45 p-4" onClick={(event) => { if (event.target === event.currentTarget) setReturnNotice(false) }}>
        <section role="dialog" aria-modal="true" aria-labelledby="visit-return-title" className="w-full max-w-sm rounded-2xl border border-border bg-white p-5 shadow-2xl">
          <h2 id="visit-return-title" className="font-display text-xl font-bold">{t('visit_return_title')}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{t('visit_return_message')}</p>
          {waiterNotified ? <p role="status" className="mt-4 rounded-xl bg-success-soft p-3 text-sm font-semibold text-success">{t('waiter_called')}</p> : <Button className="mt-4 w-full" onClick={async () => {
            const result = await callWaiter(tableId, restaurantId, { reportError: false, returning: true })
            if (!result?.error) setWaiterNotified(true)
          }}><ConciergeBell size={18} />{t('visit_notify_waiter')}</Button>}
          <Button variant="secondary" className="mt-2 w-full" onClick={() => setReturnNotice(false)}>{t('action_cancel')}</Button>
        </section>
      </div>}

      <ItemSheet item={selected?.item ?? null} editing={selected?.editing} stock={liveStock} canOrder={canOrder} submitting={sendingOrder} diagnostic={sendDiagnostic} onSubmitDish={isTable ? (draft) => sendOrderLines([...cartLines, draft]) : undefined} onClose={() => setSelected(null)} />
      <AboutDishSheet item={aboutItem} onClose={() => setAboutItem(null)} onOrder={() => openItem(aboutItem)} />
      <RatingDialog open={access.ratingOpen} onClose={access.finishRating} />
      <CartSheet
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        mode={mode}
        stock={liveStock}
        onEdit={(line) => {
          const item = menu.find((m) => m.id === line.itemId)
          if (!item) return // the cart marks it as no longer available, with Remove
          setCartOpen(false)
          setSelected({ item, editing: line })
        }}
        onPlaced={async (o) => {
          if (!canOrder) return t('rest_closed_now')
          if (isTable && !(await access.ensureVisitForOrder())) return t('table_join_required')
          {
            const result = await placeOrder({
              type: mode,
              table: isTable ? { id: tableId, name: tableLabel } : null,
              restaurantId: restaurant.id,
              lines: o.lines.map((l) => toOrderLine(l, ingredients)),
              note: o.note,
              customer: o.customer,
              accountToken: customerSession()?.token,
            })
            // Something ran out at the last moment, or the server refused: keep the basket so the guest
            // can fix it, and say what ran out
            if (result.missing) return t('order_some_unavailable')
            if (result.error) return result.error
            setPlaced({ ...o, number: result.ticketId, mode, tableId: isTable ? tableId : null })
          }
          setCartOpen(false)
          window.scrollTo({ top: 0 })
          return true
        }}
      />
    </div>
  )
}

export default function RestaurantOrder() {
  const { tableId } = useParams()
  const [tableAccessState, setTableAccessState] = useState(tableId ? 'confirm' : 'ok')
  const reportTableAccessState = useCallback((state) => setTableAccessState(state), [])
  useEffect(() => setTableAccessState(tableId ? 'confirm' : 'ok'), [tableId])
  const showFooter = !tableId || tableAccessState === 'ok' || tableAccessState === 'closing'
  return <><RestaurantOrderPage onTableAccessState={reportTableAccessState} />{showFooter && <PublicFooter tableGuest={Boolean(tableId)} />}</>
}
