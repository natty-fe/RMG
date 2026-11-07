import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence, useMotionValue, useTransform } from 'framer-motion'
import { MessageSquareWarning, ArrowLeft, ArrowRight, Plus, Minus, ShoppingBag, X, CircleCheck, Clock, ChefHat, AlertTriangle, Utensils, Bell, BellRing, Receipt, HandCoins, Smartphone, Check, Trash2, Search, Info, MapPin } from 'lucide-react'
import GuestUpdates from '../components/GuestUpdates'
import { LangToggle, Button, StatusBadge, Logo } from '../components/ui'
import GuestAccountMenu from '../components/GuestAccountMenu'
import PublicFooter from '../components/PublicFooter'
import { customerSession } from '../lib/customer-account'
import { useLang, formatETB } from '../lib/i18n'
import { useCart, CartProvider } from '../lib/cart'
import { useDialog } from '../lib/useDialog'
import { TableCode } from './TableWelcome'
import ReportDialog from '../components/ReportDialog'
import { WhereToFind } from '../components/Maps'
import { demoDirectory, guestReport } from '../lib/platform'
import { backendOn, joinTable, rememberVisit, setGuestScope, visitFor } from '../lib/odoo'
import Avatar from '../components/Avatar'
import { staffName } from '../lib/session'
import { useStore, billDue, confirmedPaid, pendingPaid, fromCents, toCents, myPayments } from '../lib/store'
import { liveRestaurant, demoRestaurantId, photo, photoOf, defaultCategories, additionalCategories } from '../lib/data'
import { shortages, plateNeeds, inStock, dishOut, ingredientName } from '../lib/stock'
import { DishImage } from '../components/FoodArt'
import PhotoCarousel from '../components/PhotoCarousel'
import GuestThemeToggle, { useGuestTheme } from '../components/GuestThemeToggle'

// The panel, mounted only while open, so focus moves into it and goes back to what opened it
function SheetPanel({ onClose, label, children, footer, hero, expandOnScroll }) {
  const { t } = useLang()
  const ref = useDialog(onClose)
  const contentRef = useRef(null)
  const lastTouchY = useRef(0)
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
      style={expandOnScroll ? { height: sheetHeight } : undefined}
      className={`glass-strong relative flex w-full flex-col overflow-hidden sm:max-w-lg sm:rounded-[2rem] ${
        expandOnScroll ? 'h-[82dvh] max-h-dvh rounded-t-[2rem]' : 'max-h-[92dvh] rounded-t-[2rem]'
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
        style={expandOnScroll ? { touchAction: 'none' } : undefined}
        onWheel={(event) => {
          if (!expandOnScroll) return
          event.preventDefault()
          moveSheet(event.deltaY)
        }}
        onTouchStart={(event) => { lastTouchY.current = event.touches[0].clientY }}
        onTouchMove={(event) => {
          if (!expandOnScroll) return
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

function Sheet({ open, onClose, label, children, footer, hero, expandOnScroll = false }) {
  useEffect(() => {
    if (!open || !window.matchMedia('(max-width: 639px)').matches) return undefined

    const scrollY = window.scrollY
    const body = document.body
    const previousStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
    }

    body.style.position = 'fixed'
    body.style.top = `-${scrollY}px`
    body.style.left = '0'
    body.style.right = '0'
    body.style.width = '100%'

    return () => {
      Object.assign(body.style, previousStyles)
      window.scrollTo(0, scrollY)
    }
  }, [open])

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/30" onClick={onClose} aria-hidden="true" />
          <SheetPanel onClose={onClose} label={label} footer={footer} hero={hero} expandOnScroll={expandOnScroll}>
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

// "Goes well with", shown after a dish is added: each suggestion's Add opens that dish with all its
// options; adding it brings this page back with its own suggestions, until the guest closes it
function Suggestions({ drinks, foods, onPick }) {
  const { t, pick, lang } = useLang()
  const { settings: { categories } } = useStore()
  if (!drinks.length && !foods.length) return null
  // One compact row per dish: small photo, name, price and its own add button
  const row = (r) => (
    <li key={r.id} className="clay-sm flex items-center gap-2 rounded-xl p-1.5">
      <span className="h-10 w-10 shrink-0 overflow-hidden rounded-lg" aria-hidden="true">
        <DishImage item={r} size="h-full w-full" shape="rounded-none" sizes="2.5rem" className="aspect-auto shadow-none" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm font-semibold leading-tight">{pick(r.name)}</span>
        <span className="tabular block text-xs font-semibold text-primary">{formatETB(r.price, lang)}</span>
      </span>
      <button
        type="button"
        onClick={() => onPick(r)}
        aria-label={`${t('item_add')} · ${pick(r.name)}`}
        className="clay-btn grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl bg-primary text-white"
      >
        <Plus size={18} aria-hidden="true" />
      </button>
    </li>
  )
  // Food is split by menu section (mains, fasting, ...) so a long list stays easy to scan
  const known = new Set(categories.map((c) => c.id))
  const sections = [
    ...categories.filter((c) => !c.drink).map((c) => [c, foods.filter((f) => f.category === c.id)]),
    // Dishes in a section the menu doesn't list still show, under "Other"
    [{ id: 'other', name: { en: t('menu_other'), am: t('menu_other') } }, foods.filter((f) => !known.has(f.category))],
  ].filter(([, list]) => list.length)
  return (
    <section className="mt-6">
      <h3 className="font-bold">{t('item_related')}</h3>
      <div className={`mt-3 grid items-start gap-3 ${drinks.length && foods.length ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {drinks.length > 0 && (
          <div className="min-w-0">
            <h4 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{t('menu_drinks')}</h4>
            <ul className="mt-2 space-y-2">{drinks.map(row)}</ul>
          </div>
        )}
        {foods.length > 0 && (
          <div className="min-w-0">
            <h4 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{t('menu_foods')}</h4>
            {sections.map(([c, list]) => (
              <div key={c.id} className="mt-2">
                <p className="text-xs font-semibold text-muted-foreground">{pick(c.name)}</p>
                <ul className="mt-1 space-y-2">{list.map(row)}</ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

// One portion as the stock rules need it
const toPlate = (l) => ({ itemId: l.itemId, optionId: l.optionId, removed: l.removed ?? [], upgradeIds: l.upgradeIds ?? [], qty: l.qty })

function ItemSheet({ item: picked, editing, stock, onClose, onOpen, canOrder = true }) {
  const { t, pick, lang } = useLang()
  const { add, remove, lines } = useCart()
  const { menu, ingredients, settings } = useStore()
  // Follow the live menu, so a choice the manager adds shows up while the sheet is open
  const item = picked && (menu.find((m) => m.id === picked.id) ?? picked)
  const ingName = (id) => ingredientName(ingredients, id)
  const [option, setOption] = useState(null)
  const [upgrades, setUpgrades] = useState([])
  const [removed, setRemoved] = useState([])
  const [qty, setQty] = useState(1)
  const [note, setNote] = useState('')
  const [added, setAdded] = useState(null) // after Add to order: { qty } while the suggestions show

  const choiceOut = (c) => Boolean(stock && c.dish && dishOut(menu, stock, c.dish))
  const upgradeOut = (u) => Boolean(stock && u.ing && !inStock(stock, u.ing))

  useEffect(() => {
    if (!item) return
    setOption(editing?.option ?? item.options?.choices.find((c) => !choiceOut(c)) ?? item.options?.choices[0] ?? null)
    setUpgrades(editing?.upgrades ?? [])
    setRemoved(editing?.removed ?? [])
    setQty(editing?.qty ?? 1)
    setNote(editing?.note ?? '')
    setAdded(null)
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
  const outUpgrades = (item.upgrades ?? []).filter(upgradeOut)
  // "Goes well with": every drink and every food that can be ordered now (available, not sold out),
  // so after closing it the guest doesn't have to search the menu for the rest of their order
  const drinkIds = new Set(settings.categories.filter((c) => c.drink).map((c) => c.id))
  const orderable = menu.filter((m) => m.id !== item.id && m.available && !(stock && dishOut(menu, stock, m.id)))
  const related = {
    drinks: orderable.filter((m) => drinkIds.has(m.category)),
    foods: orderable.filter((m) => !drinkIds.has(m.category)),
  }
  const suggestions = related.drinks.length + related.foods.length
  const toggle = (list, setList, id) => setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

  const save = () => {
    if (editing) remove(editing.key)
    add(item, { option, upgrades: usableUpgrades, removed: leftOut.filter((ing) => optional.some((r) => r.ing === ing)), qty, note: note.trim() })
    // A new dish: say it was added and offer what goes with it; editing a line just closes
    if (!editing && suggestions) setAdded({ qty })
    else onClose()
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

  if (added)
    return (
      <Sheet
        open
        onClose={onClose}
        label={t('item_added_title')}
        footer={
          <Button variant="secondary" size="lg" className="w-full" onClick={onClose}>
            {t('fp_close')}
          </Button>
        }
      >
        <p role="status" className="flex items-center gap-3 pr-12 text-lg font-bold">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-success-soft text-success">
            <Check size={20} aria-hidden="true" />
          </span>
          <span>
            {added.qty > 1 ? `${added.qty} × ` : ''}
            {pick(item.name)} · {t('item_added')}
          </span>
        </p>
        <Suggestions drinks={related.drinks} foods={related.foods} onPick={onOpen} />
      </Sheet>
    )

  return (
    <Sheet
      open={!!item}
      onClose={onClose}
      label={pick(item.name)}
      hero={hero}
      expandOnScroll
      footer={
        <div className="flex items-center gap-3">
          <QtyStepper value={qty} onChange={(v) => setQty(Math.max(1, v))} label={t('item_qty')} />
          <Button className="flex-1" disabled={!canAdd} onClick={save}>
            {/* Short label on phones so the price stays on one line */}
            <span className="sm:hidden">{editing ? t('item_save') : t('menu_add')}</span>
            <span className="hidden sm:inline">{editing ? t('item_save') : t('item_add_to_order')}</span> · <span className="tabular whitespace-nowrap">{formatETB(unit * qty, lang)}</span>
          </Button>
        </div>
      }
    >
      <div className="item-sheet-intro">
        <h2 className="pr-10 font-display text-2xl font-bold">{pick(item.name)}</h2>
        <p className="mt-1.5 text-muted-foreground">{pick(item.desc)}</p>
      </div>

      {(outOptional.length > 0 || outUpgrades.length > 0) && (
        <p className="mt-4 flex gap-2 rounded-2xl bg-warning-soft p-3 text-sm font-semibold text-warning" role="status">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            {t('stock_left_out')} {[...outOptional.map((i) => pick(ingName(i))), ...outUpgrades.map((u) => pick(u.name))].join(', ')}
          </span>
        </p>
      )}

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
                    on ? 'clay-btn bg-foreground text-white' : out ? 'border-2 border-dashed border-border text-muted-foreground line-through' : 'clay-sm clay-press rounded-full'
                  }`}
                >
                  {pick(c.name)}
                  {c.price !== 0 && <span className="tabular ml-1 font-semibold opacity-75">{c.price > 0 ? '+' : '−'}{formatETB(Math.abs(c.price), lang)}</span>}
                  {out && <span className="ml-1 no-underline">· {t('stock_out')}</span>}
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
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('plate_optional')}</p>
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
                    className={`flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-all disabled:cursor-not-allowed ${
                      out ? 'border-2 border-dashed border-border text-muted-foreground' : 'clay-sm clay-press rounded-full'
                    }`}
                  >
                    <Plus size={15} aria-hidden="true" />
                    {pick(u.name)}
                    <span className="tabular opacity-75">{out ? `· ${t('stock_out')}` : `+${formatETB(u.price, lang)}`}</span>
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
                  <span className="tabular opacity-80">+{formatETB(u.price * count, lang)}</span>
                </span>
              )
            })}
          </div>
        </section>
      )}

      {short.length > 0 && (
        <p className="mt-5 flex gap-2 rounded-2xl bg-danger-soft p-3 text-sm font-semibold text-primary" role="alert">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t('stock_short')} {short.map((i) => pick(ingName(i))).join(', ')}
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

function AboutDishSheet({ item, onClose }) {
  const { t, pick } = useLang()
  if (!item) return null
  const story = pick(item.story)
  return (
    <Sheet
      open
      onClose={onClose}
      label={`${t('item_about')} · ${pick(item.name)}`}
      footer={<Button variant="secondary" size="lg" className="w-full" onClick={onClose}>{t('fp_close')}</Button>}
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
  const { menu, ingredients } = useStore()
  const ingName = (id) => ingredientName(ingredients, id)
  const [note, setNote] = useState('')
  const [placing, setPlacing] = useState(false)
  // React state updates on the next render; this ref closes the rapid double-click window.
  const placingRef = useRef(false)
  const [placeError, setPlaceError] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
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
      const form = new FormData(e.currentTarget)
      const field = (k) => String(form.get(k) ?? '').trim() || undefined
      // For takeaway, name and phone go with the order, so the restaurant can call when it's ready
      const account = customerSession()
      const customer = mode === 'dinein' ? undefined : { name: field('name') ?? account?.name, phone: field('phone') ?? account?.phone }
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
                      <p className="tabular mt-1 text-sm font-semibold">{formatETB(l.unitPrice * l.qty, lang)}</p>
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
                        <AlertTriangle size={15} aria-hidden="true" /> {t('stock_cart_problem')} {ran.map((i) => pick(ingName(i))).join(', ')}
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
            <div className="mt-4 grid gap-3">
              {[
                ['name', t('cart_name'), 'text', 'name'],
                ['phone', t('cart_phone'), 'tel', 'tel'],
              ].map(([id, label, type, ac]) => (
                <label key={id} className="block">
                  <span className="font-bold">{label}</span>
                  <input required name={id} type={type} autoComplete={ac} defaultValue={id === 'name' ? customerSession()?.name ?? '' : customerSession()?.phone ?? ''} className="clay-inset mt-2 h-12 w-full rounded-2xl border-0 px-3 outline-none focus:ring-4 focus:ring-primary/15" />
                </label>
              ))}
            </div>
          )}

          <div className="mt-6 flex items-center justify-between text-lg font-bold">
            <span>{t('cart_subtotal')}</span>
            <span className="tabular">{formatETB(subtotal, lang)}</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{gone.length ? t('cart_gone_fix') : short.length ? t('stock_fix_first') : t('cart_pay_note')}</p>
          {placeError && (
            <p role="alert" className="mt-3 rounded-xl bg-danger-soft p-3 text-sm font-semibold text-primary">
              {placeError}
            </p>
          )}
          <Button type="submit" size="lg" className="mt-5 w-full" disabled={short.length > 0 || gone.length > 0 || placing} aria-busy={placing}>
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
              <span className="min-w-0 flex-1"><b className="block truncate text-sm">{pick(line.name)}</b>{(line.option || line.upgrades?.length > 0) && <span className="block truncate text-xs text-muted-foreground">{[line.option && pick(line.option.name), ...(line.upgrades ?? []).map((upgrade) => pick(upgrade.name))].filter(Boolean).join(' · ')}</span>}<span className="tabular mt-1 block text-sm font-semibold">{formatETB(line.unitPrice * line.qty, lang)}</span></span>
              <QtyStepper value={line.qty} onChange={(value) => value < 1 ? remove(line.key) : setQty(line.key, value)} label={`${t('item_qty')} · ${pick(line.name)}`} />
            </li>)}
          </ul>
          <div className="border-t border-border bg-muted/40 p-5">
            <div className="flex items-center justify-between font-bold"><span>{t('cart_subtotal')}</span><span className="tabular">{formatETB(subtotal, lang)}</span></div>
            <p className="mt-1 text-xs text-muted-foreground">{t('cart_pay_note')}</p>
          <Button className="mt-4 w-full rounded-xl" disabled={!count} onClick={onReview}>{t('cart_review')} <ArrowRight size={17} /></Button>
          </div>
        </>
      )}
    </section>
  )
}

// Alerts the guest when something already in their basket runs out while they are ordering
function StockWatcher({ stock }) {
  const { t } = useLang()
  const { lines } = useCart()
  const { menu } = useStore()
  const short = stock ? shortages(menu, stock, lines.map(toPlate)) : []
  const key = short.sort().join()
  const prev = useRef(key)
  const [toast, setToast] = useState(null)

  useEffect(() => {
    const before = new Set(prev.current ? prev.current.split(',') : [])
    prev.current = key
    if (!key || key.split(',').every((i) => before.has(i))) return
    setToast({ title: t('stock_ran_out_t'), body: t('stock_ran_out_d'), tone: 'danger', status: 'stock' })
    navigator.vibrate?.([150, 80, 150])
  }, [key, t])

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 8000)
    return () => clearTimeout(id)
  }, [toast])

  return <AnimatePresence>{toast && <Toast key="stock" toast={toast} onClose={() => setToast(null)} />}</AnimatePresence>
}

// Follows the order live from the kitchen (only restaurants that are live online take orders)
function useOrderStatus(order) {
  const { tickets } = useStore()
  return tickets.find((x) => x.id === order.number)?.status ?? 'pending'
}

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

function Toast({ toast, onClose }) {
  const { t } = useLang()
  const Icon = toast.tone === 'danger' ? AlertTriangle : toast.status === 'ready' ? BellRing : CircleCheck
  return (
    <motion.div
      role="alert"
      initial={{ y: -120, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: -120, opacity: 0 }}
      transition={{ type: 'spring', damping: 24, stiffness: 300 }}
      className="fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[70] mx-auto max-w-md"
    >
      <div className={`flex items-start gap-3 rounded-2xl p-4 text-white shadow-2xl ${toast.tone === 'danger' ? 'bg-primary' : 'bg-success'}`}>
        <motion.span
          initial={{ rotate: -20, scale: 0.6 }}
          animate={{ rotate: [0, -12, 12, -8, 0], scale: 1 }}
          transition={{ duration: 0.7 }}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/20"
        >
          <Icon size={20} aria-hidden="true" />
        </motion.span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{toast.title}</p>
          <p className="text-sm text-white/90">{toast.body}</p>
        </div>
        <button onClick={onClose} aria-label={t('fp_close')} className="-m-1 grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-white/15">
          <X size={18} />
        </button>
      </div>
    </motion.div>
  )
}

function OrderPlaced({ order, onBack }) {
  const { t, lang } = useLang()
  const status = useOrderStatus(order)
  const [toast, setToast] = useState(null)
  const [perm, setPerm] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'))
  const prev = useRef(status)

  // Tell the customer when the kitchen accepts, finishes or rejects their order
  useEffect(() => {
    if (prev.current === status) return
    prev.current = status
    const pickup = order.mode === 'dinein' ? t('notify_ready_dinein') : t('notify_ready_pickup')
    const msg = {
      accepted: [t('notify_accepted_t'), t('notify_accepted_d'), 'success'],
      ready: [t('notify_ready_t'), pickup, 'success'],
      rejected: [t('notify_rejected_t'), t('notify_rejected_d'), 'danger'],
    }[status]
    if (!msg) return
    const [title, body, tone] = msg
    setToast({ title, body, tone, status })
    navigator.vibrate?.([150, 80, 150])
    if (perm === 'granted') {
      try {
        new Notification(title, { body })
      } catch {
        // Some browsers only allow notifications from a service worker; the on-page alert still shows
      }
    }
  }, [status, order.mode, perm, t])

  // Tell the guest when the waiter confirms their table's bill is fully paid
  const { openBillFor, cancelOrder, settings, tickets } = useStore()
  const ticket = tickets.find((x) => x.id === order.number)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const now = useNow(status === 'pending')
  const cancelLeft = ticket && settings.cancelMinutes > 0 ? settings.cancelMinutes * 60000 - (now - (ticket.createdAt ?? now)) : 0
  const canCancel = ticket && status === 'pending' && cancelLeft > 0
  const clock = `${Math.floor(cancelLeft / 60000)}:${String(Math.floor((cancelLeft % 60000) / 1000)).padStart(2, '0')}`
  const tableBill = order.tableId ? openBillFor(order.tableId) : null
  const settled = tableBill ? billDue(tableBill) === confirmedPaid(tableBill) : false
  const wasSettled = useRef(settled)
  useEffect(() => {
    if (settled && !wasSettled.current) {
      setToast({ title: t('notify_paid_t'), body: t('notify_paid_d'), tone: 'success', status: 'paid' })
      navigator.vibrate?.([150, 80, 150])
      if (perm === 'granted') {
        try {
          new Notification(t('notify_paid_t'), { body: t('notify_paid_d') })
        } catch {
          // On-page alert still shows
        }
      }
    }
    wasSettled.current = settled
  }, [settled, perm, t])

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 8000)
    return () => clearTimeout(id)
  }, [toast])

  const askPermission = async () => {
    try {
      setPerm(await Notification.requestPermission())
    } catch {
      setPerm('denied')
    }
  }

  const flow = ['pending', 'accepted', 'preparing', 'ready']
  const step = status === 'completed' ? 3 : flow.indexOf(status)
  const icons = [Clock, CircleCheck, ChefHat, BellRing]

  return (
    <>
      <AnimatePresence>{toast && <Toast key={toast.status} toast={toast} onClose={() => setToast(null)} />}</AnimatePresence>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-md px-4 py-10 text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-success-soft text-success">
          <CircleCheck size={32} aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-display text-2xl font-bold sm:text-3xl">{t('placed_title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('placed_sub')}</p>

        {perm === 'default' && (
          <Button variant="secondary" className="mt-5 w-full" onClick={askPermission}>
            <Bell size={17} aria-hidden="true" /> {t('notify_enable')}
          </Button>
        )}
        {perm === 'granted' && (
          <p className="mt-5 flex items-center justify-center gap-2 text-sm font-semibold text-success">
            <Bell size={15} aria-hidden="true" /> {t('notify_on')}
          </p>
        )}

        <div className="mt-6 clay p-5 text-left">
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">{t('placed_number')}</span>
            <span className="font-bold">{order.number}</span>
          </div>
          <div className="mt-2 flex justify-between gap-3">
            <span className="text-muted-foreground">{t('cart_subtotal')}</span>
            <span className="tabular font-bold">{formatETB(order.subtotal, lang)}</span>
          </div>
          {status === 'cancelled' ? (
            <p className="mt-6 flex gap-2 rounded-xl bg-muted p-3 font-semibold" role="status">
              <X size={18} className="mt-0.5 shrink-0" aria-hidden="true" /> {t('status_cancelled')}
            </p>
          ) : status === 'rejected' ? (
            <p className="mt-6 flex gap-2 rounded-xl bg-danger-soft p-3 font-semibold text-primary" role="status">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" /> {t('notify_rejected_t')}. {t('notify_rejected_d')}
            </p>
          ) : (
            <ol className="mt-6 space-y-4" aria-live="polite">
              {flow.map((s, i) => {
                const Icon = icons[i]
                const done = i <= step
                return (
                  <li key={s} className="flex items-center gap-3">
                    <motion.span
                      animate={done ? { scale: [1, 1.25, 1] } : { scale: 1 }}
                      transition={{ duration: 0.4 }}
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors duration-300 ${done ? 'bg-success text-white' : 'bg-muted text-muted-foreground'}`}
                    >
                      <Icon size={17} aria-hidden="true" />
                    </motion.span>
                    <span className={`flex-1 ${done ? 'font-semibold' : 'text-muted-foreground'}`}>{s === 'pending' ? t('placed_title') : t(`status_${s}`)}</span>
                    {i === step && <StatusBadge status={s} />}
                  </li>
                )
              })}
            </ol>
          )}
        </div>

        {order.mode === 'dinein' && order.tableId && <TableBill tableId={order.tableId} />}

        {canCancel && (
          <div className="mt-4">
            {confirmCancel ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted p-3 text-left text-sm">
                <span className="flex-1 font-semibold">{t('cancel_q')}</span>
                <Button size="sm" variant="secondary" onClick={() => setConfirmCancel(false)}>
                  {t('cancel_keep')}
                </Button>
                <Button size="sm" onClick={async () => (await cancelOrder(order.number), setConfirmCancel(false))}>
                  <X size={15} aria-hidden="true" /> {t('cancel_order')}
                </Button>
              </div>
            ) : (
              <Button variant="secondary" className="w-full" onClick={() => setConfirmCancel(true)}>
                <X size={17} aria-hidden="true" /> {t('cancel_order')}
              </Button>
            )}
            <p className="tabular mt-1.5 text-xs text-muted-foreground" aria-live="off">
              {t('cancel_left')} {clock}
            </p>
          </div>
        )}

        <Button variant="secondary" className="mt-6 w-full sm:w-auto" onClick={onBack}>
          {t('placed_back')}
        </Button>
      </motion.div>
    </>
  )
}

// The table's running bill on the guest's phone: call the waiter, or pay digitally for the waiter to confirm
function TableBill({ tableId }) {
  const { t, lang } = useLang()
  const { openBillFor, requests, callWaiter, guestPay, guestPayCancel, tableStatus, settings, waiterFor } = useStore()
  const waiterId = waiterFor(tableId)
  const [paying, setPaying] = useState(false)
  const [mode, setMode] = useState('full')
  const [custom, setCustom] = useState('')
  const [chosen, setProvider] = useState(null)
  const provider = chosen ?? settings.providers[0]?.id
  const account = settings.providers.find((p) => p.id === provider)?.account
  const [txn, setTxn] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const bill = openBillFor(tableId)
  if (!bill) return null

  const due = billDue(bill)
  const paid = confirmedPaid(bill)
  const pending = pendingPaid(bill)
  const open = due - paid - pending
  // Payment is due after preparation, so wait until nothing is still with the kitchen
  const canPay = tableStatus(tableId) !== 'kitchen'
  const called = requests.some((r) => r.tableId === tableId && r.kind === 'call' && !r.done)
  const typed = Number(custom)
  const customBad = mode === 'custom' && custom !== '' && (!Number.isFinite(typed) || typed <= 0)
  const customCapped = mode === 'custom' && Number.isFinite(typed) && toCents(typed) > open
  const amount = mode === 'full' ? open : Math.min(toCents(Number.isFinite(typed) ? typed : 0), open)
  const goodTxn = /^[A-Za-z0-9_-]{4,40}$/.test(txn.trim())
  // The guest can call their waiter at any time, not only to pay
  const callButton = !settings.guestCall ? null : called ? (
    <p className="mt-4 flex items-center gap-3 rounded-xl bg-info-soft p-3 text-sm font-semibold text-info" role="status">
      {waiterId ? <Avatar staffId={waiterId} name={staffName(waiterId)} size={36} /> : <HandCoins size={17} aria-hidden="true" />}
      <span>
        {waiterId && <b className="block">{staffName(waiterId)}</b>}
        {t('call_sent')}
      </span>
    </p>
  ) : (
    <Button className="mt-4 w-full" variant="secondary" onClick={() => callWaiter(tableId)}>
      <HandCoins size={18} aria-hidden="true" /> {t('call_waiter')}
    </Button>
  )

  return (
    <section className="mt-6 clay p-5 text-left">
      <h2 className="flex items-center gap-2 font-bold">
        <Receipt size={18} aria-hidden="true" /> {t('bill_title')}
      </h2>
      <dl className="mt-3 space-y-1.5 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted-foreground">{t('c_due')}</dt>
          <dd className="tabular font-semibold">{formatETB(fromCents(due), lang)}</dd>
        </div>
        {paid > 0 && (
          <div className="flex justify-between text-success">
            <dt>{t('c_paid')}</dt>
            <dd className="tabular font-semibold">{formatETB(fromCents(paid), lang)}</dd>
          </div>
        )}
        <div className="flex justify-between text-base">
          <dt className="font-bold">{t('c_remaining')}</dt>
          <dd className="tabular font-extrabold text-primary">{formatETB(fromCents(due - paid), lang)}</dd>
        </div>
      </dl>

      {pending > 0 && (
        <p className="mt-3 flex gap-2 rounded-xl bg-warning-soft p-3 text-sm font-semibold text-warning" role="status">
          <Clock size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {formatETB(fromCents(pending), lang)} · {t('pay_waiting')}
        </p>
      )}
      {/* "I've paid" sent from this phone by mistake: take it back before the waiter checks it */}
      {bill.payments
        .filter((p) => p.payer === 'guest' && p.status === 'initiated' && myPayments().includes(p.ref))
        .map((p) => (
          <Button key={p.key} size="sm" variant="ghost" className="mt-2 w-full" onClick={() => guestPayCancel(tableId, p.ref)}>
            {t('pay_mistake')} · <span className="tabular">{formatETB(fromCents(p.amount), lang)}</span>
          </Button>
        ))}

      {callButton}

      {due - paid === 0 ? (
        <p className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-success-soft p-3 font-bold text-success">
          <CircleCheck size={18} aria-hidden="true" /> {t('c_settled')}
        </p>
      ) : !canPay ? (
        <p className="mt-4 text-sm text-muted-foreground">{t('pay_after_ready')}</p>
      ) : (
        <div className="mt-4 space-y-2">
          {settings.guestPay && settings.digital && open > 0 && (
            <Button variant="secondary" className="w-full" onClick={() => setPaying(!paying)} aria-expanded={paying}>
              <Smartphone size={18} aria-hidden="true" /> {t('pay_phone')}
            </Button>
          )}
          <AnimatePresence>
            {paying && open > 0 && (
              <motion.form
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (amount <= 0 || !goodTxn || submitting) return
                  setSubmitting(true)
                  const answer = await guestPay(tableId, amount, txn.trim(), provider)
                  setSubmitting(false)
                  // If it was refused the form stays open; the notice at the top says why
                  if (answer?.error) return
                  setPaying(false)
                  setCustom('')
                  setTxn('')
                }}
              >
                <fieldset className="rounded-xl bg-muted p-3">
                  <legend className="sr-only">{t('pay_amount')}</legend>
                  <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
                    <span className="flex items-center gap-2">
                      <input type="radio" name="pay-mode" checked={mode === 'full'} onChange={() => setMode('full')} className="h-4 w-4 accent-[var(--color-primary)]" />
                      {t('pay_full')}
                    </span>
                    <span className="tabular font-semibold">{formatETB(fromCents(open), lang)}</span>
                  </label>
                  <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
                    <span className="flex items-center gap-2">
                      <input type="radio" name="pay-mode" checked={mode === 'custom'} onChange={() => setMode('custom')} className="h-4 w-4 accent-[var(--color-primary)]" />
                      {t('pay_amount')}
                    </span>
                    <input
                      inputMode="decimal"
                      aria-label={t('pay_amount')}
                      value={custom}
                      onFocus={() => setMode('custom')}
                      onChange={(e) => setCustom(e.target.value.replace(/[^\d.]/g, ''))}
                      placeholder="0.00"
                      className="tabular h-11 w-28 clay-sm rounded-lg px-2 text-right font-semibold outline-none focus:border-primary"
                    />
                  </label>
                  {customBad && <p className="mt-1 text-sm font-semibold text-primary">{t('pay_amount_bad')}</p>}
                  {customCapped && !customBad && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t('pay_amount_capped')} {formatETB(fromCents(open), lang)}
                    </p>
                  )}
                  <label className="mt-2 flex min-h-11 items-center justify-between gap-3">
                    <span>{t('pay_provider')}</span>
                    <select value={provider} onChange={(e) => setProvider(e.target.value)} className="h-11 clay-sm rounded-lg px-2 font-semibold">
                      {settings.providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {account && (
                    <p className="mt-1 rounded-lg bg-card px-2 py-1.5 text-sm">
                      {t('pay_to')}: <b className="tabular">{account}</b>
                    </p>
                  )}
                  <label className="mt-1 block">
                    <span className="block">{t('pay_ref')}</span>
                    <input
                      value={txn}
                      onChange={(e) => setTxn(e.target.value)}
                      autoComplete="off"
                      autoCapitalize="characters"
                      className="tabular mt-1 h-11 w-full clay-sm rounded-lg px-2 font-semibold outline-none focus:border-primary"
                    />
                    <span className="mt-1 block text-xs text-muted-foreground">{t('pay_ref_d')}</span>
                  </label>
                  <Button type="submit" className="mt-2 w-full" disabled={amount <= 0 || !goodTxn || submitting}>
                    {t('pay_submit')} · <span className="tabular">{formatETB(fromCents(Math.max(amount, 0)), lang)}</span>
                  </Button>
                  <p className="mt-2 text-xs text-muted-foreground">{t('pay_demo_note')}</p>
                </fieldset>
              </motion.form>
            )}
          </AnimatePresence>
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
const placedFor = (scope) => {
  try {
    return (JSON.parse(localStorage.getItem(PLACED_KEY)) ?? {})[scope] ?? []
  } catch {
    return []
  }
}
const rememberPlaced = (scope, list) => {
  let all = {}
  try {
    all = JSON.parse(localStorage.getItem(PLACED_KEY)) ?? {}
  } catch {
    // start again
  }
  all[scope] = list.slice(-10)
  localStorage.setItem(PLACED_KEY, JSON.stringify(all))
}

// A phone's place at the table. Backend only: it joins the table's visit with the QR code's secret,
// and asks for the table's code if others are already seated. Rejoins if the visit stops working.
function useTableAccess(branch, tableId) {
  const [params] = useSearchParams()
  const { visitEnded } = useStore()
  const needed = backendOn && Boolean(tableId)
  const [state, setState] = useState(needed ? 'joining' : 'ok')
  const [code, setCode] = useState(null)

  const join = async (typed) => {
    const secret = params.get('k')
    if (secret) rememberVisit(branch, tableId, { secret })
    try {
      const answer = await joinTable(branch, tableId, typed)
      if (answer.needCode) {
        setState('code')
        return answer.wrong ? 'wrong' : null
      }
      rememberVisit(branch, tableId, { visit: answer.visit, code: answer.code })
      setCode(answer.code)
      setState('ok')
    } catch (e) {
      if (e.code !== 'offline') setState('bad')
      else if (visitFor(branch, tableId)?.visit) setState('ok')
      else setState('offline')
    }
    return null
  }

  useEffect(() => {
    if (needed) join()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the table changes, or the visit ends
  }, [branch, tableId, visitEnded])
  return { state, code, join }
}

function Waiting({ title, sub, onRetry }) {
  const { t } = useLang()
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
  return (
    <div className="mx-auto max-w-3xl px-4 pt-6 text-center">
      <button onClick={() => setOpen(true)} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <MessageSquareWarning size={15} aria-hidden="true" /> {t('rep_button')}
      </button>
      {open && <ReportDialog title={t('rep_button')} who={t('rep_to_manager_guest')} contact onSend={(text, contact) => guestReport(branch, text, contact, tableId, visit, account)} onClose={() => setOpen(false)} />}
    </div>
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

// The restaurant's front: its cover, badge and name, whether it is open, how guests are served,
// and (for takeaway) the map
function RestaurantBanner({ restaurant, isTable, tableLabel, darkTheme }) {
  const { t, pick } = useLang()
  const chips = (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
      <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 font-semibold text-foreground">
        {isTable ? <Utensils size={15} aria-hidden="true" /> : <ShoppingBag size={15} aria-hidden="true" />}
        {isTable ? `${t('menu_table')} ${tableLabel}` : t('dir_takeaway')}
      </span>
      <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-muted-foreground">
        <Clock size={15} aria-hidden="true" /> {t('home_card_time')}
      </span>
      {pick(restaurant.area) && (
        <span className="hidden min-h-9 sm:inline-flex items-center gap-1.5 rounded-full bg-muted px-3 text-muted-foreground">
          <MapPin size={15} aria-hidden="true" /> {pick(restaurant.area)}
        </span>
      )}
    </div>
  )
  return (
    <section className="restaurant-banner mb-5 overflow-hidden rounded-[1.5rem] border border-border bg-card" aria-label={pick(restaurant.name)}>
      <div className="relative h-40 overflow-hidden sm:h-52">
        <motion.img
          src={restaurant.cover ?? photo(photoOf(restaurant.id), 1400)}
          alt=""
          initial={{ scale: 1.08 }}
          animate={{ scale: 1 }}
          transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/5" aria-hidden="true" />
        <span className={`absolute left-4 top-4 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold backdrop-blur-md ${restaurant.open ? 'bg-white/95 text-success' : 'bg-black/60 text-white'}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${restaurant.open ? 'animate-pulse bg-success' : 'bg-white/80'}`} aria-hidden="true" />
          {restaurant.open ? t('dir_open') : t('dir_closed')}
        </span>
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15, duration: 0.45 }} className="absolute inset-x-0 bottom-0 flex items-end gap-4 p-4 sm:p-5">
          {restaurant.logo ? (
            <img src={restaurant.logo} alt="" className="h-14 w-14 shrink-0 rounded-2xl border-[3px] border-white/90 bg-white object-cover shadow-lg sm:h-16 sm:w-16" />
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
const DishCard = memo(function DishCard({ item, index, out, canOrder, isTable, added, onAdd, onOpen, onAbout }) {
  const { t, pick, lang } = useLang()
  const open = item.available && !out
  const simple = isSimple(item)
  return (
    <motion.li
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index, 8) * 0.04 }}
      className="guest-menu-item group relative flex flex-col overflow-hidden rounded-[1.25rem] border border-border bg-white transition duration-300 hover:-translate-y-1 hover:shadow-xl"
    >
      <button type="button" onClick={() => onOpen(item)} className="block w-full cursor-pointer text-left" aria-label={`${t('item_choose')} · ${pick(item.name)}`}>
        <div className={`guest-menu-item-image relative aspect-[4/3] overflow-hidden bg-muted ${!isTable ? 'guest-takeaway-image' : ''}`}>
          <DishImage item={item} size="h-full w-full" shape="rounded-none" sizes="(min-width: 1280px) 22vw, (min-width: 1024px) 30vw, (min-width: 360px) 50vw, 100vw" className={`aspect-auto shadow-none transition-transform duration-500 ${open ? 'group-hover:scale-[1.06]' : 'opacity-50 grayscale'}`} />
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/45 to-transparent" aria-hidden="true" />
          <span className="dish-price tabular absolute bottom-3 left-3 rounded-full bg-white/95 px-3 py-1 text-sm font-bold text-foreground shadow-sm">{formatETB(item.price, lang)}</span>
          {!open && <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-muted-foreground">{out ? t('stock_out') : t('menu_unavailable')}</span>}
        </div>
        <div className="px-4 pt-3.5">
          <h3 className="line-clamp-1 font-bold">{pick(item.name)}</h3>
          <p className="mt-1 min-h-10 line-clamp-2 text-sm text-muted-foreground">{pick(item.desc) || t('item_no_description')}</p>
        </div>
      </button>
      <button type="button" onClick={() => onAbout(item)} aria-label={`${t('item_about')} · ${pick(item.name)}`} title={t('item_about')} className="dish-info absolute right-3 top-3 grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-white/90 text-foreground shadow-sm transition-transform hover:scale-110">
        <Info size={17} aria-hidden="true" />
      </button>
      <div className="mt-auto px-4 pb-4 pt-3">
        {open && canOrder ? (
          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={() => onAdd(item)}
            className={`dish-add flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl text-sm font-semibold text-white transition-colors ${added ? 'is-added bg-success' : 'bg-primary hover:bg-primary-hover'}`}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={added ? 'added' : 'add'} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} transition={{ duration: 0.18 }} className="inline-flex items-center gap-1.5">
                {added ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
                {added ? t('item_added') : simple ? t('item_add') : t('item_order')}
              </motion.span>
            </AnimatePresence>
          </motion.button>
        ) : (
          <p className="grid min-h-11 place-items-center rounded-xl bg-muted text-sm font-medium text-muted-foreground">{out ? t('stock_out') : t('menu_unavailable')}</p>
        )}
      </div>
      {added && <span role="status" className="sr-only">{pick(item.name)} · {t('item_added')}</span>}
    </motion.li>
  )
})

function RestaurantOrderPage() {
  const { restaurantId, tableId } = useParams()
  const scope = tableId ? `${restaurantId}/${tableId}` : restaurantId
  return (
    <CartProvider key={scope} scope={scope}>
      <RestaurantPage scope={scope} />
    </CartProvider>
  )
}

function RestaurantPage({ scope }) {
  const [darkTheme, toggleTheme] = useGuestTheme(true)
  const { restaurantId, tableId } = useParams()
  const { t, pick, lang } = useLang()
  const { count, subtotal, add, clear, lines: cartLines } = useCart()
  const [clearing, setClearing] = useState(false) // asking before the whole order is removed
  const [justAdded, setJustAdded] = useState(null) // dish id, for a moment, after a quick add
  const { placeOrder, waiterFor, stock, tables, menu, ingredients, settings, branches, branchesAt, loadBranches, loaded, refresh, offline, callWaiter, requests } = useStore()
  const branch = branches.find((b) => b.id === restaurantId)
  const restaurant = backendOn ? branch && liveRestaurant(branch) : demoDirectory().find((r) => r.id === restaurantId)
  const isTable = Boolean(tableId)
  const isDemo = backendOn ? Boolean(restaurant) : restaurant?.id === demoRestaurantId
  const access = useTableAccess(restaurantId, tableId)
  useEffect(() => {
    if (!backendOn) return
    loadBranches()
    setGuestScope({ branch: restaurantId, table: isTable && access.state === 'ok' ? tableId : null })
    refresh()
    return () => setGuestScope(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the guest's place changes
  }, [restaurantId, tableId, access.state])
  const tableWaiter = isTable && isDemo ? waiterFor(tableId) : null
  // Only the demo branch has live stock; other restaurants skip stock checks
  const liveStock = isDemo ? stock : null
  // A table QR code orders to the table; from the directory it is takeaway
  const mode = isTable ? 'dinein' : 'takeaway'
  const [cat, setCat] = useState('all')
  const [menuQuery, setMenuQuery] = useState('')
  const [selected, setSelected] = useState(null)
  const [aboutItem, setAboutItem] = useState(null)
  const [cartOpen, setCartOpen] = useState(false)
  const { tickets } = useStore()
  // Orders from this phone that the kitchen hasn't finished with, newest first
  const [mine, setMine] = useState(() => placedFor(scope))
  const liveMine = mine.filter((o) => !['completed', 'rejected', 'cancelled'].includes(tickets.find((x) => x.id === o.number)?.status)).reverse()
  const [viewing, setViewing] = useState(null) // order number being tracked
  const placed = viewing ? mine.find((o) => o.number === viewing) : null
  const setPlaced = (order) => {
    if (order) {
      const next = [...mine.filter((o) => o.number !== order.number), order]
      setMine(next)
      rememberPlaced(scope, next)
    }
    setViewing(order?.number ?? null)
  }
  // Quick add reads the latest cart and stock through a ref, so every dish card keeps the same handler
  const latest = useRef(null)
  latest.current = { cartLines, liveStock, menu, add }
  const quickAdd = useCallback((item) => {
    const now = latest.current
    const short = now.liveStock ? shortages(now.menu, now.liveStock, [...now.cartLines.map(toPlate), { itemId: item.id, qty: 1 }]) : []
    if (!isSimple(item) || short.length) return setSelected({ item })
    now.add(item, {})
    setJustAdded(item.id)
    setTimeout(() => setJustAdded((id) => (id === item.id ? null : id)), 1200)
  }, [])
  const openItem = useCallback((item) => setSelected({ item }), [])

  // With the backend nothing is shown until the server has answered; the rest of the page assumes it has
  if (backendOn) {
    const unreachable = (!restaurant && branchesAt === -1) || access.state === 'offline' || (!loaded && offline)
    if (unreachable) return <Waiting title={t('rest_unreachable_title')} sub={t('rest_unreachable_sub')} onRetry={() => window.location.reload()} />
    if (access.state === 'bad') return <Waiting title={t('qr_bad_title')} sub={t('qr_bad_sub')} />
    if (access.state === 'code') return <TableCode onJoin={access.join} />
    if (!branchesAt || access.state === 'joining' || (restaurant && !loaded)) return <Waiting />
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
          <Button as={Link} to={isTable ? '/scan' : '/restaurants'} className="mt-6">
            {t(isTable ? 'nav_back' : 'nav_directory')}
          </Button>
        </div>
      </div>
    )
  }

  // Only the restaurant that is live online takes orders; the others are listed but not yet ordering,
  // and a closed restaurant shows its menu without taking orders
  const online = isDemo
  const canOrder = online && restaurant.open && settings.open && (isTable || settings.takeaway)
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
  const tableLabel = tables.find((x) => x.id === tableId)?.name ?? tableId?.replace(/^t/i, '')

  return (
    <div className={`guest guest-order min-h-dvh pb-28 lg:pb-0 ${darkTheme ? 'guest-dark' : ''}`}>
      <header className="glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex min-h-14 max-w-[1600px] items-center gap-3 px-4 py-0.5 sm:px-6">
          <Link to={isTable ? '/scan' : '/restaurants'} aria-label={t('nav_back')} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-muted"><ArrowLeft size={20} /></Link>
          <Logo to="/" compact />
          <span className="hidden h-9 w-px bg-border sm:block" />
          <div className="min-w-0 flex-1"><h1 className="truncate text-lg font-bold sm:text-xl">{pick(restaurant.name)}</h1><p className="truncate text-sm text-muted-foreground">{pick(restaurant.cuisine)}</p></div>
          {isTable ? <span className="hidden items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-sm font-bold text-primary sm:inline-flex"><Utensils size={16} />{t('menu_table')} {tableLabel}</span> : <span className="hidden items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm font-bold sm:inline-flex"><ShoppingBag size={16} />{t('dir_takeaway')}</span>}
          {tableWaiter && <span className="hidden items-center gap-2 text-sm xl:inline-flex"><Avatar staffId={tableWaiter} name={staffName(tableWaiter)} size={34} /><span><span className="block text-xs text-muted-foreground">{t('your_waiter')}</span><b>{staffName(tableWaiter)}</b></span></span>}
          {access.code && <span className="hidden rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground md:inline-block">{t('code_share')}: <b className="tabular text-foreground">{access.code}</b></span>}
          {isTable && settings.guestCall && <>
            <button onClick={() => callWaiter(tableId)} aria-label={requests.some((r) => r.tableId === tableId && r.kind === 'call' && !r.done) ? t('call_sent') : t('welcome_call')} className="hidden min-h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold hover:bg-muted sm:inline-flex"><BellRing size={16} />{requests.some((r) => r.tableId === tableId && r.kind === 'call' && !r.done) ? t('call_sent') : t('welcome_call')}</button>
            <button onClick={() => callWaiter(tableId)} aria-label={t('welcome_call')} className="grid h-10 w-10 place-items-center rounded-lg border border-border sm:hidden"><BellRing size={17} /></button>
          </>}
          <div className="ml-auto flex shrink-0 items-center gap-2"><GuestThemeToggle dark={darkTheme} onToggle={toggleTheme} /><LangToggle compact /><GuestAccountMenu /></div>
        </div>
      </header>
      <header className="hidden relative overflow-hidden text-white">
        <img src={restaurant.cover ?? photo(photoOf(restaurant.id), 1400)} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
        <div className={`absolute inset-0 bg-gradient-to-br opacity-80 ${restaurant.tone}`} aria-hidden="true" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" aria-hidden="true" />
        <div className="relative mx-auto max-w-3xl px-4 pb-7 pt-4">
          <div className="glass-dark sticky top-16 z-30 flex items-center justify-between rounded-xl px-2">
            <Link to={isTable ? '/scan' : '/restaurants'} aria-label={t('nav_back')} className="grid h-11 w-11 place-items-center rounded-full bg-white/15 hover:bg-white/25">
              <ArrowLeft size={20} />
            </Link>
            <div className="flex items-center gap-2"><LangToggle className="text-foreground" /><GuestAccountMenu light /></div>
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
          ) : (
            <p className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-foreground">
              <ShoppingBag size={15} aria-hidden="true" /> {t('dir_takeaway')}
            </p>
          )}
          {access.code && (
            <p className="mt-3 text-sm text-white/90">
              {t('code_share')}: <b className="tabular">{access.code}</b> · {t('code_share_d')}
            </p>
          )}
        </div>
      </header>
      <GuestNotice />

      {placed ? (
        <>
          <OrderPlaced order={placed} onBack={() => setPlaced(null)} />
          {!isTable && <WhereToFind restaurant={restaurant} className="mx-auto mb-6 max-w-md" darkTheme={darkTheme} />}
        </>
      ) : !online ? (
        <main className="mx-auto max-w-md px-4 py-10 text-center">
          <p className="font-display text-xl font-bold">{t('rest_offline_title')}</p>
          <p className="mt-2 text-muted-foreground">{t('rest_offline_sub')}</p>
          <Button as={Link} to={isTable ? '/scan' : '/restaurants'} variant="secondary" className="mt-6">
            {t(isTable ? 'nav_back' : 'nav_directory')}
          </Button>
        </main>
      ) : (
        <>
        <main className="mx-auto grid w-full max-w-[1600px] gap-6 px-4 pb-6 pt-3 sm:px-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]">
          <section className="min-w-0">
            {!canOrder && <p role="status" className="mb-4 flex items-center gap-2 rounded-xl bg-warning-soft p-3 text-sm font-semibold text-warning"><Clock size={16} />{t('rest_closed_now')}</p>}
            <RestaurantBanner restaurant={restaurant} isTable={isTable} tableLabel={tableLabel} darkTheme={darkTheme} />
            <GuestUpdates restaurantId={restaurant.id} restaurantName={pick(restaurant.name)} onOpenDish={openItem} />
            {liveMine.length > 0 && <ul className="mb-4 space-y-2" aria-label={t('my_orders')}>{liveMine.map((o) => <li key={o.number}><button onClick={() => setViewing(o.number)} className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-border bg-white px-4 text-left text-sm"><ChefHat size={17} className="shrink-0 text-primary" /><span className="flex-1 font-semibold">{t('my_order')} {o.number}</span><StatusBadge status={tickets.find((x) => x.id === o.number)?.status ?? 'pending'} /></button></li>)}</ul>}
            <div className="guest-menu-toolbar sticky top-16 z-30 flex w-full flex-col gap-1 rounded-2xl border border-border bg-white/95 px-2 py-1.5 shadow-sm backdrop-blur-xl">
              <label className="relative block min-w-0"><span className="sr-only">{t('menu_search')}</span><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input value={menuQuery} onChange={(e) => setMenuQuery(e.target.value)} placeholder={t('menu_search')} className="guest-menu-search h-10 w-full rounded-lg border border-border bg-muted/50 pl-9 pr-3 text-sm outline-none focus:border-primary" /></label>
              <div className="guest-menu-categories flex gap-2 overflow-x-auto" role="group" aria-label={t('menu_categories')}>
                {categoryOptions.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={cat === option.id}
                    onClick={() => setCat(option.id)}
                    className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${
                      cat === option.id ? 'bg-primary text-white' : 'bg-muted text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {pick(option.name)}
                  </button>
                ))}
              </div>
            </div>
            {items.length === 0 && <p className="mt-8 text-center text-muted-foreground">{t('menu_empty_cat')}</p>}
            <ul className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3 max-[359px]:grid-cols-1">
              {items.map((item, index) => {
                const out = liveStock && dishOut(menu, liveStock, item.id)
                return <DishCard key={item.id} item={item} index={index} out={Boolean(out)} canOrder={canOrder} isTable={isTable} added={justAdded === item.id} onAdd={quickAdd} onOpen={openItem} onAbout={setAboutItem} />
              })}
            </ul>
          </section>
          <aside className="hidden lg:block"><CartSidebar onReview={() => setCartOpen(true)} /></aside>
        </main>
        </>
      )}

      <AnimatePresence>
        {count > 0 && !placed && canOrder && (
          <motion.div
            initial={{ y: 100 }}
            animate={{ y: 0 }}
            exit={{ y: 100 }}
            className="guest-mobile-cart fixed inset-x-0 bottom-0 z-40 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:hidden"
          >
            {/* Centred under the menu: the wrapper takes the width, the button fills it */}
            <div className="mx-auto flex w-full max-w-3xl gap-2">
              {clearing ? (
                <div role="alert" className="glass-strong flex min-h-14 w-full flex-wrap items-center gap-2 rounded-2xl px-4 py-2">
                  <span className="flex-1 font-semibold">{t('cart_clear_q').replace('{n}', count)}</span>
                  <Button size="sm" variant="secondary" onClick={() => setClearing(false)}>
                    {t('cancel_keep')}
                  </Button>
                  <Button size="sm" onClick={() => (clear(), setClearing(false))}>
                    <Trash2 size={15} aria-hidden="true" /> {t('cart_clear')}
                  </Button>
                </div>
              ) : (
                <>
                  <Button size="lg" className="min-w-0 flex-1 justify-between shadow-xl" onClick={() => setCartOpen(true)}>
                    <span className="flex items-center gap-2">
                      <motion.span key={count} initial={{ scale: 1.5 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 18 }} className="grid h-7 min-w-7 place-items-center rounded-full bg-white/20 px-2 text-sm">{count}</motion.span>
                      {t('cart_view')}
                    </span>
                    <span className="tabular">{formatETB(subtotal, lang)}</span>
                  </Button>
                  <Button size="lg" variant="secondary" className="shrink-0 px-4 shadow-xl" onClick={() => setClearing(true)} aria-label={t('cart_clear')}>
                    <Trash2 size={18} aria-hidden="true" />
                  </Button>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <GuestReport branch={restaurantId} tableId={tableId} />
      <ItemSheet item={selected?.item ?? null} editing={selected?.editing} stock={liveStock} canOrder={canOrder} onClose={() => setSelected(null)} onOpen={(next) => setSelected({ item: next })} />
      <AboutDishSheet item={aboutItem} onClose={() => setAboutItem(null)} />
      <StockWatcher stock={liveStock} />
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
            if (result.missing) return `${t('stock_cart_problem')} ${result.missing.map((i) => pick(ingredientName(ingredients, i))).join(', ')}`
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
  return <><RestaurantOrderPage /><PublicFooter /></>
}
