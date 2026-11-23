import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { BadgePercent, BellRing, CalendarClock, ChevronLeft, ChevronRight, Newspaper, UtensilsCrossed, X } from 'lucide-react'
import { formatETB, useLang } from '../lib/i18n'
import { useStore } from '../lib/store'
import { photo, photoOf } from '../lib/data'
import { livePosts, markSeen, unseenPosts } from '../lib/posts'
import { dateFromISO, formatDate } from '../lib/dates'

const KIND_ICON = { offer: BadgePercent, dish: UtensilsCrossed, news: Newspaper }

const dayLabel = (until, lang) => {
  try {
    return formatDate(dateFromISO(until), lang, { day: 'numeric', month: 'short' })
  } catch {
    return until
  }
}

// One update as guests see it: a photo (its own, or the dish's), the discount, the title and message
export function PostCard({ post, onOpenDish, compact = false }) {
  const { t, pick, lang } = useLang()
  const { menu } = useStore()
  const dish = post.dishId ? menu.find((d) => d.id === post.dishId) : null
  const image = post.photo || (dish ? dish.photo || photo(photoOf(dish.id), 640) : null)
  const Icon = KIND_ICON[post.kind] ?? Newspaper
  const price = dish ? Number(dish.price) : null
  const after = price && post.percent ? Math.round(price * (100 - post.percent)) / 100 : null
  return (
    <article className={`group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-sm ${compact ? 'w-[17rem] shrink-0 snap-start' : ''}`}>
      <div className="relative h-32 overflow-hidden bg-gradient-to-br from-[#173f35] to-[#2c6b55]">
        {image ? (
          <img src={image} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        ) : (
          <span className="absolute inset-0 grid place-items-center text-[#e8c48f]/80">
            <Icon size={40} aria-hidden="true" />
          </span>
        )}
        <span className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" aria-hidden="true" />
        <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-[#173f35]">
          <Icon size={12} aria-hidden="true" /> {t(`up_kind_${post.kind}`)}
        </span>
        {post.percent ? (
          <span className="absolute right-3 top-3 rounded-xl bg-gradient-to-br from-[#e8c48f] to-[#c68b42] px-2.5 py-1 font-display text-lg font-bold leading-none text-[#0b231e] shadow">
            −{post.percent}%
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col p-3.5">
        <h3 className="line-clamp-2 font-display font-bold leading-snug text-foreground">{post.title}</h3>
        {post.body && <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{post.body}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-xs">
          {dish && (
            <span className="font-semibold text-foreground">
              {pick(dish.name)}
              {after ? (
                <>
                  {' '}
                  <s className="font-normal text-muted-foreground">{formatETB(price, lang)}</s> <b className="text-[#2c6b55]">{formatETB(after, lang)}</b>
                </>
              ) : price ? (
                <span className="font-normal text-muted-foreground"> · {formatETB(price, lang)}</span>
              ) : null}
            </span>
          )}
          {post.until && (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <CalendarClock size={12} aria-hidden="true" /> {t('up_until_short')} {dayLabel(post.until, lang)}
            </span>
          )}
        </div>
        {dish && onOpenDish && (
          <button type="button" onClick={() => onOpenDish(dish)} className="mt-3 inline-flex min-h-10 cursor-pointer items-center justify-center gap-1 rounded-xl bg-primary px-3 text-sm font-semibold text-white hover:bg-primary-hover">
            {t('up_see_dish')} <ChevronRight size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    </article>
  )
}

// On the menu page: the restaurant's live offers and news in a row, and a notification for ones the
// guest hasn't seen yet (on the page, and from the browser when the guest has allowed it)
export default function GuestUpdates({ restaurantId, restaurantName, onOpenDish }) {
  const { t } = useLang()
  const { settings } = useStore()
  const posts = useMemo(() => livePosts(settings), [settings])
  const [fresh, setFresh] = useState(null)
  const [activePost, setActivePost] = useState(0)
  const [carouselPaused, setCarouselPaused] = useState(false)
  const carouselRef = useRef(null)

  const showPost = (index) => {
    const next = (index + posts.length) % posts.length
    setActivePost(next)
    const rail = carouselRef.current
    const card = rail?.children[next]
    if (card) rail.scrollTo({ left: rail.scrollLeft + card.getBoundingClientRect().left - rail.getBoundingClientRect().left, behavior: 'smooth' })
  }

  const trackManualSwipe = () => {
    const rail = carouselRef.current
    if (!rail) return
    const railLeft = rail.getBoundingClientRect().left
    let closest = 0
    let distance = Infinity
    Array.from(rail.children).forEach((card, index) => {
      const currentDistance = Math.abs(card.getBoundingClientRect().left - railLeft)
      if (currentDistance < distance) { closest = index; distance = currentDistance }
    })
    setActivePost(closest)
  }

  useEffect(() => {
    if (posts.length < 2 || carouselPaused) return undefined
    const id = setInterval(() => showPost(activePost + 1), 5000)
    return () => clearInterval(id)
  }, [activePost, carouselPaused, posts.length])

  useEffect(() => {
    const unseen = unseenPosts(restaurantId, posts)
    if (!unseen.length) return undefined
    const first = unseen[0]
    // A short pause, so the menu is on screen first
    const id = setTimeout(() => {
      setFresh(first)
      markSeen(restaurantId, unseen)
      if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
        try {
          new Notification(restaurantName ?? t('up_title_page'), { body: first.title })
        } catch {
          // Some browsers only allow notifications from a service worker; the on-page one still shows
        }
      }
    }, 1200)
    return () => clearTimeout(id)
  }, [posts, restaurantId, restaurantName, t])

  useEffect(() => {
    if (!fresh) return undefined
    const id = setTimeout(() => setFresh(null), 9000)
    return () => clearTimeout(id)
  }, [fresh])

  if (!posts.length) return null
  return (
    <>
      <section className="mb-5" aria-labelledby="guest-updates-title">
        <div className="mb-2.5 flex items-center justify-between gap-3">
          <h2 id="guest-updates-title" className="flex items-center gap-2 font-display text-lg font-bold">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-[#e8c48f] to-[#c68b42] text-[#0b231e]">
              <BadgePercent size={15} aria-hidden="true" />
            </span>
            {t('up_guest_title')}
          </h2>
          {posts.length > 1 && <div className="flex items-center gap-1">
            <button type="button" onClick={() => showPost(activePost - 1)} aria-label="Previous announcement" className="grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-border text-foreground hover:bg-muted"><ChevronLeft size={18} aria-hidden="true" /></button>
            <span className="min-w-10 text-center text-xs tabular text-muted-foreground" aria-live="polite">{activePost + 1} / {posts.length}</span>
            <button type="button" onClick={() => showPost(activePost + 1)} aria-label="Next announcement" className="grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-border text-foreground hover:bg-muted"><ChevronRight size={18} aria-hidden="true" /></button>
          </div>}
        </div>
        <div ref={carouselRef} onScroll={trackManualSwipe} onMouseEnter={() => setCarouselPaused(true)} onMouseLeave={() => setCarouselPaused(false)} onTouchStart={() => setCarouselPaused(true)} onTouchEnd={() => setCarouselPaused(false)} className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 [scrollbar-width:thin]">
          {posts.map((p) => (
            <PostCard key={p.id} post={p} onOpenDish={onOpenDish} compact />
          ))}
        </div>
      </section>
      <AnimatePresence>
        {fresh && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: -16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12 }}
            className="fixed inset-x-3 top-20 z-[80] mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-[#e8c48f]/60 bg-white p-3.5 shadow-[0_18px_40px_-14px_rgb(11_35_30/0.45)]"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#173f35] to-[#2c6b55] text-[#e8c48f]">
              <BellRing size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#c68b42]">{t('up_new_from')} {restaurantName}</p>
              <p className="mt-0.5 font-semibold leading-snug">{fresh.percent ? `−${fresh.percent}% · ` : ''}{fresh.title}</p>
              {fresh.body && <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{fresh.body}</p>}
            </div>
            <button type="button" onClick={() => setFresh(null)} aria-label={t('fp_close')} className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted">
              <X size={16} aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
