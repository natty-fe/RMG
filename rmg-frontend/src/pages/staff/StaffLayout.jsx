import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, Navigate, Link, useLocation, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { LogOut, CircleUserRound, Building2, LayoutGrid, Bell, BellRing, X, RotateCcw, HandCoins, Smartphone, Settings as SettingsIcon, CloudOff, Pin, PinOff, FlaskConical, MessageSquareWarning } from 'lucide-react'
import { Logo, LangToggle } from '../../components/ui'
import PublicFooter from '../../components/PublicFooter'
import { useLang, formatETB } from '../../lib/i18n'
import { useStore, fromCents } from '../../lib/store'
import { getSession, signOut, homeFor } from '../../lib/session'
import { appsFor, liveAppsFor, workAppsFor } from '../../lib/apps'
import Avatar from '../../components/Avatar'
import { RoleBadge, RoleDock } from '../../components/StaffChrome'
import { buzz } from '../../lib/prefs'
import { ding } from '../../lib/sound'
import ReportDialog from '../../components/ReportDialog'
import { staffReport } from '../../lib/platform'
import { backendOn, me } from '../../lib/odoo'

// With the backend, the server decides whether this person is still signed in (the session may have
// expired, or a manager may have switched their account off). If not, back to the sign-in page.
function SessionCheck() {
  const navigate = useNavigate()
  const { refresh } = useStore()
  useEffect(() => {
    if (!backendOn) return
    const end = () => {
      signOut()
      navigate('/staff', { replace: true })
    }
    me().catch((e) => {
      if (e.code === 'session_expired' || e.code === 'access_denied') end()
    })
    refresh()
    window.addEventListener('gebeta-session-ended', end)
    return () => window.removeEventListener('gebeta-session-ended', end)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the console opens
  }, [navigate])
  return null
}

// Something the server refused or couldn't receive: shown until dismissed or the next good save
function SyncBanner() {
  const { t } = useLang()
  const { syncError, clearSyncError, offline, waiting } = useStore()
  if (!backendOn)
    return (
      <p className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">
        <FlaskConical size={16} className="shrink-0" aria-hidden="true" /> {t('demo_banner')}
      </p>
    )
  if (offline || waiting > 0)
    return (
      <p role="status" className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">
        <CloudOff size={16} className="shrink-0" aria-hidden="true" /> {offline && t('off_banner')} {waiting > 0 && `${waiting} ${t('off_waiting')}`}
      </p>
    )
  if (!syncError) return null
  return (
    <div role="alert" className="flex items-center gap-3 border-b border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-800">
      <CloudOff size={16} className="shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{syncError}</span>
      <button onClick={clearSyncError} aria-label={t('fp_close')} className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-red-100">
        <X size={16} />
      </button>
    </div>
  )
}

// Staff screens are a dense work console: a smaller root size tightens every rem-based control.
// Customer pages keep the larger, friendlier size.
function DenseRoot() {
  useEffect(() => {
    const root = document.documentElement
    const before = root.style.fontSize
    root.style.fontSize = '15px'
    return () => {
      root.style.fontSize = before
    }
  }, [])
  return null
}

// `open` shows the labels; closed, the sidebar is a rail of icons (names show as tooltips)
function Sidebar({ session, onNavigate, open = true }) {
  const { t } = useLang()
  const { resetDemo } = useStore()
  // Reset wipes every order, bill, menu edit and layout, so it asks first
  const [confirmReset, setConfirmReset] = useState(false)
  const label = open ? '' : 'sr-only'
  return (
    <div className="flex h-full w-60 flex-col">
      <p className={`px-6 pb-2 pt-5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground ${open ? '' : 'invisible'}`}>{t('nav_apps')}</p>
      <nav aria-label={t('nav_apps')} className="space-y-0.5 px-3">
        {appsFor(session).map((app) => {
          const Icon = app.icon
          const inner = (
            <>
              <Icon size={18} className={`shrink-0 ${app.soon ? 'opacity-50' : ''}`} aria-hidden="true" />
              <span className={`flex-1 whitespace-nowrap ${label}`}>{t(app.label)}</span>
              {app.soon && open && <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground ring-1 ring-border">{t('app_soon')}</span>}
            </>
          )
          return app.soon ? (
            <span key={app.id} title={open ? undefined : t(app.label)} className="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground">
              {inner}
            </span>
          ) : (
            <NavLink
              key={app.id}
              to={app.route}
              onClick={onNavigate}
              title={open ? undefined : t(app.label)}
              className={({ isActive }) =>
                `relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-muted font-semibold text-foreground before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`
              }
            >
              {inner}
            </NavLink>
          )
        })}
      </nav>
      <div className={`mt-auto space-y-2 p-4 ${open ? '' : 'invisible'}`}>
        <div className="rounded-lg border border-border p-3 text-sm">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Building2 size={13} aria-hidden="true" /> {t('staff_branch')}
          </p>
          <p className="mt-1 font-medium">{session.branch}</p>
        </div>
        {!backendOn && session.roles.includes('manager') && (
          confirmReset ? (
            <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
              <p className="font-semibold text-red-800">{t('demo_reset_q')}</p>
              <div className="flex gap-2">
                <button onClick={() => setConfirmReset(false)} className="min-h-10 flex-1 cursor-pointer rounded-lg border border-border bg-white font-semibold hover:bg-muted">
                  {t('qr_cancel')}
                </button>
                <button onClick={() => (resetDemo(), setConfirmReset(false))} className="min-h-10 flex-1 cursor-pointer rounded-lg bg-primary font-semibold text-white hover:bg-primary-hover">
                  {t('demo_reset')}
                </button>
              </div>
            </div>
          ) : (
            <button onClick={() => setConfirmReset(true)} className="flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
              <RotateCcw size={15} aria-hidden="true" /> {t('demo_reset')}
            </button>
          )
        )}
      </div>
    </div>
  )
}

// The sidebar on laptops: a rail of icons that opens while the pointer is over it (or keyboard
// focus is in it). Touching or clicking it keeps it open, pushing the page aside, until the pin
// is tapped again. The choice is remembered on this device.
const PIN_KEY = 'gebeta-sidebar-pinned'
function SideRail({ session }) {
  const { t } = useLang()
  const [pinned, setPinned] = useState(() => localStorage.getItem(PIN_KEY) === '1')
  const [hover, setHover] = useState(false)
  const [focused, setFocused] = useState(false)
  const open = pinned || hover || focused
  const pin = (value) => {
    setPinned(value)
    localStorage.setItem(PIN_KEY, value ? '1' : '0')
  }

  return (
    <aside aria-label={t('nav_apps')} className={`sticky top-14 z-30 hidden h-[calc(100dvh-3.5rem)] shrink-0 transition-[width] duration-200 lg:block ${pinned ? 'w-60' : 'w-16'}`}>
      <div
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setFocused(true)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFocused(false)}
        // A touch (or a click on the rail itself, not on a link) keeps it open
        onPointerDown={(e) => {
          if (pinned) return
          if (e.pointerType === 'touch' || !e.target.closest('a, button')) pin(true)
        }}
        className={`absolute inset-y-0 left-0 overflow-hidden border-r border-border bg-white transition-[width] duration-200 ${open ? 'w-60' : 'w-16'}`}
      >
        <button
          onClick={() => pin(!pinned)}
          aria-pressed={pinned}
          aria-label={pinned ? t('nav_unpin') : t('nav_pin')}
          title={pinned ? t('nav_unpin') : t('nav_pin')}
          className={`absolute right-2 top-3 z-10 grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground ${open ? '' : 'invisible'}`}
        >
          {pinned ? <PinOff size={16} /> : <Pin size={16} />}
        </button>
        <Sidebar session={session} open={open} />
      </div>
    </aside>
  )
}

// Calls and food-ready items a person should act on: waiters get their own tables, managers everything
function useAlerts(session) {
  const { tickets, assignments, requests } = useStore()
  const canServe = session.roles.some((r) => ['waiter', 'manager'].includes(r))
  if (!canServe) return { enabled: false, calls: [], ready: [] }
  const mine = session.roles.includes('manager') ? null : assignments[session.id] ?? []
  const ours = (tableId) => !mine || mine.includes(tableId)
  return {
    enabled: true,
    calls: requests.filter((r) => !r.done && ours(r.tableId)),
    ready: tickets.filter((x) => x.status === 'ready' && x.tableId && ours(x.tableId)),
  }
}

const tableNo = (tableId) => tableId.replace(/^t/i, '')

function CallText({ call }) {
  const { t, lang } = useLang()
  return call.kind === 'paid'
    ? `${t('menu_table')} ${tableNo(call.tableId)} · ${formatETB(fromCents(call.amount), lang)} · ${t('req_paid')}`
    : `${t('menu_table')} ${tableNo(call.tableId)} ${t('req_call')}`
}

function AlertsBell({ session }) {
  const { t, pick } = useLang()
  const { enabled, calls, ready } = useAlerts(session)
  const [open, setOpen] = useState(false)
  if (!enabled) return null
  const count = calls.length + ready.length

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-label={`${t('bell_title')}: ${count}`}
        aria-expanded={open}
        className="relative grid h-11 w-11 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <Bell size={18} />
        {count > 0 && (
          <motion.span key={count} initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-white">
            {count}
          </motion.span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden="true" />
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="fixed inset-x-3 top-16 z-50 glass-strong overflow-hidden rounded-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-80"
            >
              <p className="border-b border-border px-4 py-3 font-bold">{t('bell_title')}</p>
              {count === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t('k_empty')}</p>
              ) : (
                <ul className="max-h-80 overflow-auto">
                  {calls.map((c) => (
                    <li key={c.id} className="border-b border-border last:border-0">
                      <Link to={`/staff/dine-in?table=${c.tableId}`} onClick={() => setOpen(false)} className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm hover:bg-muted">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-white">
                          {c.kind === 'paid' ? <Smartphone size={16} aria-hidden="true" /> : <HandCoins size={16} aria-hidden="true" />}
                        </span>
                        <span className="font-semibold">
                          <CallText call={c} />
                        </span>
                      </Link>
                    </li>
                  ))}
                  {ready.map((x) => (
                    <li key={x.id} className="border-b border-border last:border-0">
                      <Link to={`/staff/dine-in?table=${x.tableId}`} onClick={() => setOpen(false)} className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm hover:bg-muted">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-success text-white">
                          <BellRing size={16} aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block font-semibold">
                            {t('menu_table')} {tableNo(x.tableId)} · {t('tstat_ready')}
                          </span>
                          <span className="block truncate text-muted-foreground">{x.items.map((i) => `${i.qty}× ${pick(i.name)}`).join(', ')}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

// Pops up when a guest at one of your tables calls you or pays from their phone
function CallAlerts({ session }) {
  const { t } = useLang()
  const { enabled, calls } = useAlerts(session)
  const seen = useRef(null)
  const [shown, setShown] = useState(null)

  useEffect(() => {
    if (!enabled) return
    // Only alert for calls that arrive after this screen opened
    if (seen.current === null) {
      seen.current = new Set(calls.map((c) => c.id))
      return
    }
    const fresh = calls.find((c) => !seen.current.has(c.id))
    calls.forEach((c) => seen.current.add(c.id))
    if (!fresh) return
    setShown(fresh)
    buzz([200, 100, 200])
    ding()
  }, [calls, enabled])

  useEffect(() => {
    if (!shown) return
    const id = setTimeout(() => setShown(null), 9000)
    return () => clearTimeout(id)
  }, [shown])

  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          role="alert"
          initial={{ y: -120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -120, opacity: 0 }}
          transition={{ type: 'spring', damping: 24, stiffness: 300 }}
          className="fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[70] mx-auto max-w-md"
        >
          <div className="flex items-start gap-3 rounded-2xl bg-primary p-4 text-white shadow-2xl">
            <motion.span
              animate={{ rotate: [0, -14, 14, -10, 0] }}
              transition={{ duration: 0.7, repeat: 2 }}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/20"
            >
              {shown.kind === 'paid' ? <Smartphone size={20} aria-hidden="true" /> : <HandCoins size={20} aria-hidden="true" />}
            </motion.span>
            <div className="min-w-0 flex-1">
              <p className="font-bold">
                <CallText call={shown} />
              </p>
              <Link
                to={`/staff/dine-in?table=${shown.tableId}`}
                onClick={() => setShown(null)}
                className="mt-2 inline-flex min-h-11 items-center rounded-xl bg-white px-4 text-sm font-bold text-primary"
              >
                {t('req_open')}
              </Link>
            </div>
            <button onClick={() => setShown(null)} aria-label={t('fp_close')} className="-m-1 grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-white/15">
              <X size={18} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

// Avatar button with the person's details, language and sign-out, so the header fits on phones
function UserMenu({ session, onSignOut }) {
  const { t } = useLang()
  const [open, setOpen] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [confirmingSignOut, setConfirmingSignOut] = useState(false)
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={session.name}
        className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-1 hover:bg-muted md:px-2"
      >
        <span className="hidden text-right text-sm leading-tight md:block">
          <span className="block font-bold">{session.name}</span>
          <span className="block text-muted-foreground">{session.roles.map((r) => t(`role_${r}`)).join(', ')}</span>
        </span>
        <Avatar staffId={session.id} name={session.name} size={36} />
      </button>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden="true" />
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="fixed inset-x-3 top-16 z-50 glass-strong rounded-2xl p-4 sm:absolute sm:inset-x-auto sm:right-0 sm:top-14 sm:w-72"
            >
              <p className="font-bold">
                {session.name} <span className="font-mono text-xs text-muted-foreground">{session.id}</span>
              </p>
              <p className="text-sm text-muted-foreground">{session.roles.map((r) => t(`role_${r}`)).join(', ')}</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                <Building2 size={14} aria-hidden="true" /> {session.branch}
              </p>
              {confirmingSignOut ? (
                <div role="alert" className="mt-4 rounded-lg border border-border bg-muted p-3">
                  <p className="text-sm font-semibold">{t('signout_question')}</p>
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => setConfirmingSignOut(false)} className="min-h-11 flex-1 cursor-pointer rounded-lg border border-border bg-white font-semibold hover:bg-muted">{t('action_cancel')}</button>
                    <button onClick={onSignOut} className="min-h-11 flex-1 cursor-pointer rounded-lg bg-primary px-3 font-semibold text-white hover:bg-primary-hover">{t('signout_action')}</button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-2">
                  <button onClick={() => (setOpen(false), setProfileOpen(true))} className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 clay-sm clay-press font-semibold">
                    <CircleUserRound size={17} aria-hidden="true" /> {t('profile')}
                  </button>
                  <button onClick={() => setConfirmingSignOut(true)} className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 clay-sm clay-press font-semibold">
                    <LogOut size={17} aria-hidden="true" /> {t('staff_signout')}
                  </button>
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
      {profileOpen && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && setProfileOpen(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="staff-profile-title" className="w-full max-w-md rounded-xl border border-border bg-white p-5 text-foreground shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div><h2 id="staff-profile-title" className="text-xl font-bold">{t('profile')}</h2><p className="mt-1 text-sm text-muted-foreground">{session.name} · {session.id}</p></div>
              <button onClick={() => setProfileOpen(false)} aria-label={t('fp_close')} className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-muted"><X size={18} /></button>
            </div>
            <dl className="mt-5 divide-y divide-border rounded-lg border border-border px-3 text-sm">
              <div className="flex justify-between gap-4 py-3"><dt className="text-muted-foreground">{t('profile_roles')}</dt><dd className="text-right font-semibold">{session.roles.map((r) => t(`role_${r}`)).join(', ')}</dd></div>
              <div className="flex justify-between gap-4 py-3"><dt className="text-muted-foreground">{t('staff_branch')}</dt><dd className="text-right font-semibold">{session.branch}</dd></div>
            </dl>
            <Link to="/staff/settings" onClick={() => setProfileOpen(false)} className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border font-semibold hover:bg-muted"><SettingsIcon size={17} />{t('app_settings')}</Link>
            <button onClick={() => (setProfileOpen(false), setReporting(true))} className="mt-2 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-border font-semibold hover:bg-muted"><MessageSquareWarning size={17} />{t('rep_button')}</button>
          </section>
        </div>
      )}
      {reporting && <ReportDialog title={t('rep_button')} who={t(session.roles.includes('manager') ? 'rep_to_admins' : 'rep_to_manager')} onSend={staffReport} onClose={() => setReporting(false)} />}
    </div>
  )
}

export default function StaffLayout() {
  const { t } = useLang()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const session = getSession()

  // Screen guard for the browser. With the backend, the server also refuses data the person may not see.
  if (!session) return <Navigate to="/staff" replace />
  const live = liveAppsFor(session)
  // Settings is always available but isn't a job, so it doesn't make someone "multi-app"
  const multi = workAppsFor(session).length > 1
  const allowed = live.some((a) => pathname.startsWith(a.route)) || (multi && pathname === '/staff/apps') || /^\/staff\/(help|terms|privacy)$/.test(pathname)
  if (!allowed) return <Navigate to={homeFor(session)} replace />

  const launcher = pathname === '/staff/apps'

  return (
    <div className="staff">
      <DenseRoot />
      <SessionCheck />
      <header className="glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="flex h-14 items-center gap-2 px-2 sm:px-4">
          {/* The logo leads back to the staff landing page */}
          <Logo to="/staff" compact />
          <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden="true" />
          <RoleBadge session={session} />
          {multi && (
            <Link to="/staff/apps" aria-label={t('nav_apps')} title={t('nav_apps')} className="hidden h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground lg:grid">
              <LayoutGrid size={19} />
            </Link>
          )}
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <AlertsBell session={session} />
            <span>
              <LangToggle />
            </span>
            <UserMenu
              session={session}
              onSignOut={() => {
                signOut()
                navigate('/staff')
              }}
            />
          </div>
        </div>
      </header>
      <SyncBanner />

      <div className="flex">
        {multi && !launcher && (
          <SideRail session={session} />
        )}
        <CallAlerts session={session} />
        {/* Room at the bottom for the dock on phones and tablets */}
        <main className="min-w-0 flex-1 px-4 pb-28 pt-5 sm:px-6 lg:pb-8">
          <Outlet />
        </main>
      </div>

      <RoleDock session={session} />
      <PublicFooter staff />
    </div>
  )
}
