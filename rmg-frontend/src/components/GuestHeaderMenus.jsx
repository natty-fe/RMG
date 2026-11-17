import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, BellRing, Check, UserRound, Utensils, X } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { useStore } from '../lib/store'
import { useDialog } from '../lib/useDialog'
import { livePosts } from '../lib/posts'
import { staffName } from '../lib/session'
import Avatar from './Avatar'
import { PostCard } from './GuestUpdates'

const EASE = [0.22, 1, 0.36, 1]

// Closes a small menu when the guest taps outside it or presses Escape
function useOutside(open, setOpen) {
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const down = (e) => !ref.current?.contains(e.target) && setOpen(false)
    const key = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open, setOpen])
  return ref
}

// Which updates this phone has opened from the bell, per restaurant
const READ = (restaurant) => `rmg-bell-read-${restaurant}`
const readIds = (restaurant) => {
  try {
    return new Set(JSON.parse(localStorage.getItem(READ(restaurant)) ?? '[]'))
  } catch {
    return new Set()
  }
}

// The bell: the restaurant's updates and offers. A dot shows while there are ones not opened yet.
export function UpdatesBell({ restaurantId, onOpenDish }) {
  const { t } = useLang()
  const { settings } = useStore()
  const posts = useMemo(() => livePosts(settings), [settings])
  const [open, setOpen] = useState(false)
  const [read, setRead] = useState(() => readIds(restaurantId))
  const ref = useOutside(open, setOpen)
  const unread = posts.filter((p) => !read.has(p.id)).length

  const toggle = () => {
    if (!open && unread) {
      const next = new Set([...read, ...posts.map((p) => p.id)])
      try {
        localStorage.setItem(READ(restaurantId), JSON.stringify([...next].slice(-200)))
      } catch {
        // Storage blocked: the dot comes back next visit
      }
      setRead(next)
    }
    setOpen(!open)
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={unread ? `${t('up_guest_title')} · ${unread}` : t('up_guest_title')}
        className="relative grid h-10 w-10 cursor-pointer place-items-center rounded-lg border border-border transition-colors hover:bg-muted"
      >
        <Bell size={17} aria-hidden="true" />
        {unread > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent ring-2 ring-card" aria-hidden="true" />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE }}
            className="fixed inset-x-3 top-16 z-50 max-h-[70dvh] overflow-y-auto rounded-2xl border border-border bg-card p-3 text-foreground shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96"
          >
            <div className="flex items-center justify-between px-1 pb-2">
              <p className="font-display font-semibold">{t('up_guest_title')}</p>
              <button type="button" onClick={() => setOpen(false)} aria-label={t('fp_close')} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            {posts.length ? (
              <ul className="space-y-3">
                {posts.map((p) => (
                  <li key={p.id}>
                    <PostCard post={p} onOpenDish={onOpenDish && ((dish) => (setOpen(false), onOpenDish(dish)))} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-1 pb-2 text-sm text-muted-foreground">{t('up_bell_empty')}</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// The waiter's profile: their photo, name and the table they serve, with a way to call them
function WaiterProfile({ staffId, restaurantName, tableLabel, canCall, called, onCall, onClose }) {
  const { t } = useLang()
  const ref = useDialog(onClose)
  const name = staffName(staffId)
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/50 p-4" onClick={onClose}>
      <motion.div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={`${t('your_waiter')}: ${name}`}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: EASE }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center text-foreground shadow-lg"
      >
        <button type="button" onClick={onClose} aria-label={t('fp_close')} className="absolute right-3 top-3 grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted">
          <X size={18} aria-hidden="true" />
        </button>
        <Avatar staffId={staffId} name={name} size={160} shape="square" className="mx-auto block shadow-md" />
        <p className="mt-4 text-sm text-muted-foreground">{t('your_waiter')}</p>
        <h2 className="font-display text-2xl font-semibold">{name}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('waiter_at')} {restaurantName}</p>
        <p className="mx-auto mt-4 inline-flex items-center gap-2 rounded-lg bg-muted px-3 py-1.5 text-sm">
          <Utensils size={15} aria-hidden="true" /> {t('waiter_serves')} {tableLabel}
        </p>
        {canCall && !called && (
          <button type="button" onClick={onCall} className="mt-6 flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 font-semibold text-white transition-colors hover:bg-primary-hover">
            <BellRing size={18} aria-hidden="true" /> {t('waiter_call')}
          </button>
        )}
        {canCall && called && (
          <div className="mt-6">
            <p role="status" className="flex items-center justify-center gap-2 text-sm font-medium text-success"><Check size={16} aria-hidden="true" /> {t('waiter_called')}</p>
          </div>
        )}
      </motion.div>
    </div>
  )
}

// The table's waiter in the header. Tapping opens two choices: see their profile, or call them.
export function WaiterButton({ staffId, tableId, tableLabel, restaurantName }) {
  const { t } = useLang()
  const { callWaiter, requests, settings } = useStore()
  const [open, setOpen] = useState(false)
  const [profile, setProfile] = useState(false)
  const [now, setNow] = useState(Date.now())
  const ref = useOutside(open, setOpen)
  const name = staffName(staffId)
  const canCall = Boolean(settings.guestCall)
  const pendingCall = requests
    .filter((r) => r.tableId === tableId && r.kind === 'call' && !r.done)
    .sort((a, b) => Number(b.at ?? 0) - Number(a.at ?? 0))[0]
  useEffect(() => {
    if (!pendingCall) return undefined
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [pendingCall?.id])
  const called = Boolean(pendingCall && now - Number(pendingCall.at ?? 0) < 60_000)
  const call = () => {
    if (called) return
    callWaiter(tableId)
    setOpen(false)
  }

  return (
    <div ref={ref} className="relative max-sm:mr-auto sm:mx-1">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl bg-muted py-1 pl-1 pr-3 text-left transition-colors hover:bg-foreground/10"
      >
        <Avatar staffId={staffId} name={name} size={30} />
        <span className="leading-tight">
          <span className="block whitespace-nowrap text-xs text-muted-foreground">{called ? t('waiter_called') : t('your_waiter')}</span>
          <b className="block text-sm">{name}</b>
        </span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE }}
            className="absolute left-0 top-full z-50 mt-2 w-56 rounded-xl border border-border bg-card p-1.5 text-foreground shadow-lg"
          >
            <button type="button" role="menuitem" onClick={() => (setOpen(false), setProfile(true))} className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-sm font-medium hover:bg-muted">
              <UserRound size={17} className="text-muted-foreground" aria-hidden="true" /> {t('waiter_profile')}
            </button>
            {canCall && (
              <button type="button" role="menuitem" disabled={called} onClick={call} className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-sm font-medium hover:bg-muted disabled:cursor-default disabled:opacity-70">
                {called ? <Check size={17} className="text-success" aria-hidden="true" /> : <BellRing size={17} className="text-muted-foreground" aria-hidden="true" />}
                {called ? t('waiter_called') : `${t('waiter_call')} ${name}`}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {profile && (
        <WaiterProfile
          staffId={staffId}
          restaurantName={restaurantName}
          tableLabel={tableLabel}
          canCall={canCall}
          called={called}
          onCall={() => callWaiter(tableId)}
          onClose={() => setProfile(false)}
        />
      )}
    </div>
  )
}
