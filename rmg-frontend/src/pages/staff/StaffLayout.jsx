import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, Navigate, Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { LogOut, CircleUserRound, Building2, Bell, BellRing, ConciergeBell, MoveRight, X, RotateCcw, Smartphone, Receipt, Settings as SettingsIcon, CloudOff, MessageSquareWarning, AlertTriangle, Boxes, Cctv, MoreVertical, LayoutGrid, LayoutDashboard, UtensilsCrossed, Clock3, ClipboardCheck, Crown, Landmark, UsersRound } from 'lucide-react'
import { LangToggle } from '../../components/ui'
import { useLang, formatETB } from '../../lib/i18n'
import { useStore, fromCents } from '../../lib/store'
import { getSession, signOut, homeFor } from '../../lib/session'
import { liveAppsFor, workAppsFor } from '../../lib/apps'
import Avatar from '../../components/Avatar'
import RoleArt from '../../components/RoleArt'
import { RoleDock, HeaderActions } from '../../components/StaffChrome'
import { dockFor, mainRole } from '../../lib/roles'
import { buzz } from '../../lib/prefs'
import { ding } from '../../lib/sound'
import ReportDialog from '../../components/ReportDialog'
import { staffReport } from '../../lib/platform'
import { backendOn, fetchStockReports, me, staffWorkSession } from '../../lib/odoo'
import { inbox, REPORTS_CHANGED_EVENT, PLATFORM_STORAGE_KEY } from '../../lib/platform'
import { stockLevel } from '../../lib/stock'
import { prefetch } from '../../routes/prefetch'
import { staffScreens } from '../../routes/staff'
import { formatDateTime } from '../../lib/dates'

const AiFab = lazy(() => import('../../components/AiFab'))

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
  // The demo has no server, so there is nothing to sync and no banner
  if (!backendOn) return null
  if (offline || waiting > 0)
    return (
      <p role="status" className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">
        <CloudOff size={16} className="shrink-0" aria-hidden="true" /> {offline && t('off_banner')} {waiting > 0 && `${waiting} ${t('off_waiting')}`}
      </p>
    )
  if (!syncError) return null
  const message = syncError === 'sync_unavailable' || /Cannot read properties of (?:null|undefined).*who/i.test(String(syncError))
    ? t('sync_refresh_error')
    : syncError
  return (
    <div role="alert" className="flex items-center gap-3 border-b border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-800">
      <CloudOff size={16} className="shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{message}</span>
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

// Waiters hear about their own tables and active guest work on unassigned tables; managers hear all.
function useAlerts(session) {
  const { tickets, requests, ingredients, stock, assignments } = useStore()
  const canServe = session.roles.some((r) => ['waiter', 'manager'].includes(r))
  if (!canServe) return { enabled: false, calls: [], ready: [], lowStock: [] }
  const mine = assignments[session.id] ?? []
  const isManager = session.roles.includes('manager')
  const assigned = new Set(Object.values(assignments).flat())
  const inScope = (tableId) => isManager || mine.includes(tableId) || !assigned.has(tableId)
  return {
    enabled: true,
    calls: requests.filter((r) => !r.done && inScope(r.tableId)),
    ready: tickets.filter((x) => x.status === 'ready' && x.tableId && inScope(x.tableId)),
    lowStock: isManager
      ? ingredients.filter((i) => ['out', 'low'].includes(stockLevel(stock, i))).map((ingredient) => ({ ingredient, level: stockLevel(stock, ingredient) }))
      : [],
  }
}

const tableNo = (tableId) => tableId.replace(/^t/i, '')

function CallText({ call }) {
  const { t, lang } = useLang()
  return call.kind === 'paid'
    ? `${t('menu_table')} ${tableNo(call.tableId)} · ${formatETB(fromCents(call.amount), lang)} · ${t('req_paid')}`
    : call.kind === 'move'
      ? `${t('menu_table')} ${tableNo(call.tableId)} · ${t('req_table_moved').replace('{table}', tableNo(call.sourceTableId ?? ''))}`
    : `${t('menu_table')} ${tableNo(call.tableId)} ${t('req_call')}`
}

function AlertsBell({ session }) {
  const { t, pick } = useLang()
  const { enabled, calls, ready, lowStock } = useAlerts(session)
  const isManager = session.roles.includes('manager')
  const [open, setOpen] = useState(false)
  const [managerAlerts, setManagerAlerts] = useState({ issues: [], stockReports: [], error: '' })
  const rootRef = useRef(null)
  const seenIssueIds = useRef(null)
  useEffect(() => {
    if (!isManager) return undefined
    let live = true
    const load = async () => {
      const results = await Promise.allSettled([
        inbox(),
        backendOn ? fetchStockReports() : Promise.resolve({ reports: [] }),
      ])
      if (!live) return
      const errors = results.filter((result) => result.status === 'rejected').map((result) => result.reason.message)
      const issues = results[0].status === 'fulfilled' ? results[0].value.filter((r) => r.status === 'new') : []
      if (results[0].status === 'fulfilled') {
        const issueIds = new Set(issues.map((issue) => issue.id))
        if (seenIssueIds.current === null) seenIssueIds.current = issueIds
        else {
          const hasNewIssue = issues.some((issue) => !seenIssueIds.current.has(issue.id))
          seenIssueIds.current = issueIds
          if (hasNewIssue) ding(2)
        }
      }
      setManagerAlerts({
        issues,
        stockReports: results[1].status === 'fulfilled' ? results[1].value.reports ?? [] : [],
        error: errors.join(' '),
      })
    }
    load()
    const onStorage = (event) => {
      if (event.key === PLATFORM_STORAGE_KEY) load()
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') load()
    }
    window.addEventListener(REPORTS_CHANGED_EVENT, load)
    window.addEventListener('focus', load)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisibilityChange)
    const id = setInterval(load, 5000)
    return () => {
      live = false
      clearInterval(id)
      window.removeEventListener(REPORTS_CHANGED_EVENT, load)
      window.removeEventListener('focus', load)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [isManager])
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false) }
    const onKeyDown = (event) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  if (!enabled) return null
  const { issues, stockReports, error } = managerAlerts
  const count = calls.length + ready.length + (isManager ? issues.length + stockReports.length + lowStock.length : 0)

  return (
    <div className="relative" ref={rootRef}>
      <button
        onClick={() => setOpen(!open)}
        aria-label={`${t('bell_title')}: ${count}`}
        aria-expanded={open}
        className="relative grid h-11 w-11 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <Bell size={18} />
        {count > 0 && (
          <motion.span key={count} initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {count}
          </motion.span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="fixed inset-x-3 top-16 z-50 glass-strong overflow-hidden rounded-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-80"
            >
              <p className="border-b border-border px-4 py-3 font-bold">{t('bell_title')}</p>
              {error && <p role="alert" className="border-b border-border px-4 py-2 text-xs font-medium text-primary">{error}</p>}
              {count === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t('k_empty')}</p>
              ) : (
                <ul className="max-h-80 overflow-auto">
                  {calls.map((c) => (
                    <li key={c.id} className="border-b border-border last:border-0">
                      <Link to={`/staff/dine-in?table=${c.tableId}`} onClick={() => setOpen(false)} className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm hover:bg-muted">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-white">
                          {c.kind === 'paid' ? <Smartphone size={16} aria-hidden="true" /> : c.kind === 'move' ? <MoveRight size={16} aria-hidden="true" /> : <ConciergeBell size={16} aria-hidden="true" />}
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
                  {lowStock.map(({ ingredient, level }) => {
                    return (
                      <li key={`stock-${ingredient.id}`} className="border-b border-border last:border-0">
                        <Link to="/staff/inventory" onClick={() => setOpen(false)} className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm hover:bg-muted">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-warning-soft text-warning">
                            <AlertTriangle size={16} aria-hidden="true" />
                          </span>
                          <span className="min-w-0">
                            <span className="block font-semibold">{pick(ingredient.name)} · {t(level === 'out' ? 'inv_out' : 'inv_low')}</span>
                            <span className="block text-muted-foreground">{t('inv_stock')}</span>
                          </span>
                        </Link>
                      </li>
                    )
                  })}
                  {stockReports.map((report) => (
                    <li key={`stock-report-${report.id}`} className="border-b border-border last:border-0">
                      <Link to="/staff/inventory" onClick={() => setOpen(false)} className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm hover:bg-muted">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-warning-soft text-warning">
                          <Boxes size={16} aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{report.name} · {t(`inv_report_${report.kind}`)}</span>
                          <span className="block truncate text-muted-foreground">{report.reportedBy}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                  {issues.map((report) => (
                    <li key={`issue-${report.id}`} className="border-b border-border last:border-0">
                      <Link to="/staff/issues" onClick={() => setOpen(false)} className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm hover:bg-muted">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-danger-soft text-primary">
                          <MessageSquareWarning size={16} aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block font-semibold">{t('rep_title')} · {report.author || t(`rep_from_${report.source}`)}</span>
                          <span className="block truncate text-muted-foreground">{report.text}</span>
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
    const unseen = calls.filter((c) => !seen.current.has(c.id))
    calls.forEach((c) => seen.current.add(c.id))
    const managerCall = (call) => ['manager', 'manager_call'].includes(call.kind)
    const fresh = session.roles.includes('manager')
      ? unseen.find(managerCall) ?? unseen[0]
      : unseen[0]
    if (!fresh) return
    setShown(fresh)
    // A manager can see waiter calls in the console, but only the assigned waiters
    // should hear the waiter-call alert. A dedicated manager-call event can ring managers.
    if (session.roles.includes('manager') ? managerCall(fresh) : session.roles.includes('waiter')) {
      buzz([200, 100, 200])
      ding()
    }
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
              {shown.kind === 'paid' ? <Smartphone size={20} aria-hidden="true" /> : shown.kind === 'move' ? <MoveRight size={20} aria-hidden="true" /> : <ConciergeBell size={20} aria-hidden="true" />}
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
function UserMenu({ session, onSignOut, card = false }) {
  const { t, lang } = useLang()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [confirmingSignOut, setConfirmingSignOut] = useState(false)
  const [workSession, setWorkSession] = useState(null)
  const [workBusy, setWorkBusy] = useState(false)
  const [workError, setWorkError] = useState('')
  const [confirmingStartWork, setConfirmingStartWork] = useState(false)
  const [confirmingEndWork, setConfirmingEndWork] = useState(false)
  const [handoffTarget, setHandoffTarget] = useState('')
  const rootRef = useRef(null)
  const workRoles = session.roles.filter((role) => ['waiter', 'kitchen', 'barista', 'cashier'].includes(role))
  const workRole = workRoles.includes(mainRole(session)) ? mainRole(session) : workRoles[0]
  const managerAccess = session.roles.includes('manager')
  const ownerAccess = session.roles.includes('owner')
  useEffect(() => {
    if (!open || (!workRole && !managerAccess)) return
    let active = true
    const load = async () => {
      try {
        if (backendOn) {
          const answer = await staffWorkSession('current', workRole || 'manager')
          if (active) setWorkSession(answer)
        } else {
          const saved = JSON.parse(sessionStorage.getItem(`gebeta-work-session:${session.id}`) || 'null')
          if (active) setWorkSession(saved ? { session: saved, handover: { tables: [], tickets: [], tillOpen: false } } : null)
        }
      } catch (error) { if (active) setWorkError(error.message) }
    }
    load()
    return () => { active = false }
  }, [open, workRole, managerAccess, session.id])
  const changeWorkSession = async (action, acknowledged = false, extra = {}) => {
    setWorkBusy(true)
    setWorkError('')
    try {
      let answer
      if (backendOn) answer = await staffWorkSession(action, workRole || 'manager', acknowledged, extra)
      else {
        const current = workSession
        answer = action === 'start'
          ? { session: { role: workRole, startedAt: Date.now(), state: 'active' }, handover: { tables: [], tickets: [], tillOpen: false } }
          : { session: { ...current, endedAt: Date.now(), state: 'ended' }, handover: current?.handover ?? { tables: [], tickets: [], tillOpen: false } }
        if (action === 'start') sessionStorage.setItem(`gebeta-work-session:${session.id}`, JSON.stringify(answer.session))
        else sessionStorage.removeItem(`gebeta-work-session:${session.id}`)
      }
      setWorkSession(answer)
      if (action === 'end') setConfirmingEndWork(false)
      if (action === 'start') setConfirmingStartWork(false)
    } catch (error) { setWorkError(error.message) }
    finally { setWorkBusy(false) }
  }
  const reviewEndWork = async () => {
    setWorkError('')
    if (backendOn) {
      setWorkBusy(true)
      try {
        const answer = await staffWorkSession('current', workRole)
        setWorkSession(answer)
        const scheduledSuccessor = answer?.handover?.colleagues?.find((person) => person.scheduledReplacement)
        if (scheduledSuccessor) setHandoffTarget(String(scheduledSuccessor.id))
      }
      catch (error) { setWorkError(error.message) }
      finally { setWorkBusy(false) }
    }
    setConfirmingEndWork(true)
  }
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false) }
    const onKeyDown = (event) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  return (
    <div className="relative" ref={rootRef}>
      {card ? (
        // The sidebar's person card: picture, name and role, with the menu behind the dots
        <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={session.name} className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-[0.875rem] px-2 text-left hover:bg-muted">
          <Avatar staffId={session.id} name={session.name} size={38} />
          <span className="min-w-0 flex-1 text-sm leading-tight">
            <span className="block truncate font-semibold">{session.name}</span>
            <span className="block truncate text-xs text-muted-foreground">{session.roles.map((r) => t(`role_${r}`)).join(', ')}</span>
          </span>
          <MoreVertical size={17} className="shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      ) : (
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
      )}
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className={card ? 'absolute bottom-full left-0 z-50 mb-2 max-h-[80vh] w-72 overflow-y-auto glass-strong rounded-2xl p-4' : 'fixed inset-x-3 top-16 z-50 max-h-[80vh] overflow-y-auto glass-strong rounded-2xl p-4 sm:absolute sm:inset-x-auto sm:right-0 sm:top-14 sm:w-72'}
            >
              <p className="font-bold">
                {session.name} <span className="font-mono text-xs text-muted-foreground">{session.id}</span>
              </p>
              <p className="text-sm text-muted-foreground">{session.roles.map((r) => t(`role_${r}`)).join(', ')}</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                <Building2 size={14} aria-hidden="true" /> {session.branch}
              </p>
              {confirmingStartWork ? (
                <div role="dialog" aria-modal="true" aria-labelledby="start-work-title" className="mt-4 rounded-xl border border-primary/20 bg-muted p-3 text-foreground">
                  <h2 id="start-work-title" className="font-bold">{t('work_start_confirm_title')}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{t('work_start_confirm_note', { role: t(`role_${workRole}`) })}</p>
                  {workError && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{workError}</p>}
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => setConfirmingStartWork(false)} className="min-h-11 flex-1 cursor-pointer rounded-lg border border-border bg-white font-semibold hover:bg-muted">{t('action_cancel')}</button>
                    <button disabled={workBusy} onClick={() => changeWorkSession('start')} className="min-h-11 flex-1 cursor-pointer rounded-xl bg-primary px-3 font-semibold text-white disabled:opacity-60">{workBusy ? t('work_saving') : t('work_start_confirm_action')}</button>
                  </div>
                </div>
              ) : confirmingEndWork ? (
                <div role="dialog" aria-modal="true" aria-labelledby="end-work-title" className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-foreground">
                  <h2 id="end-work-title" className="font-bold">{t('work_end_review')}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{t('work_end_review_note')}</p>
                  <div className="mt-3 space-y-2 text-sm">
                    {(workSession?.handover?.tables ?? []).map((table) => <p key={`table-${table.id}`} className="rounded-lg bg-white p-2">{t('work_table')}: {table.name} · {table.status}</p>)}
                    {(workSession?.handover?.tickets ?? []).map((ticket) => <p key={`ticket-${ticket.id}`} className="rounded-lg bg-white p-2">{ticket.id} · {ticket.table || t('work_no_table')} · {ticket.status}</p>)}
                    {workSession?.handover?.tillOpen && <p className="rounded-lg bg-white p-2">{t('work_till_open')}</p>}
                    {!workSession?.handover?.tables?.length && !workSession?.handover?.tickets?.length && !workSession?.handover?.tillOpen && <p>{t('work_no_handover')}</p>}
                  </div>
                  {(workSession?.handover?.tables?.length > 0 || workSession?.handover?.tickets?.length > 0) && <div className="mt-3 rounded-lg border border-amber-200 bg-white p-3">
                    <p className="text-sm font-semibold">{t('work_handoff_required')}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{t('work_handoff_explain')}</p>
                    <select aria-label={t('work_handoff_colleague')} value={handoffTarget} onChange={(event) => setHandoffTarget(event.target.value)} className="mt-2 min-h-11 w-full rounded-lg border border-border bg-white px-3">
                      <option value="">{t('work_handoff_choose')}</option>
                      {(workSession?.handover?.colleagues ?? []).map((person) => <option key={person.id} value={person.id}>{person.name}{person.scheduledReplacement ? ` · ${t('schedule_scheduled_successor')}` : person.scheduled ? ` · ${t('schedule_on_shift_time')}` : ''}</option>)}
                    </select>
                    {workSession?.handoff?.state === 'pending'
                      ? <p role="status" className="mt-2 rounded-lg bg-amber-100 p-2 text-sm font-semibold text-amber-900">{t('work_handoff_waiting')}</p>
                      : <button disabled={!handoffTarget || workBusy} onClick={() => changeWorkSession('request_handoff', false, { targetStaffId: handoffTarget })} className="mt-2 min-h-11 w-full rounded-lg bg-amber-800 px-3 font-semibold text-white disabled:opacity-50">{t('work_handoff_request')}</button>}
                  </div>}
                  <p className="mt-3 text-xs text-muted-foreground">{t('work_end_keeps_open')}</p>
                  {workError && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{workError}</p>}
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => setConfirmingEndWork(false)} className="min-h-11 flex-1 cursor-pointer rounded-lg border border-border bg-white font-semibold hover:bg-muted">{t('action_cancel')}</button>
                    <button disabled={workBusy} onClick={() => changeWorkSession('end', true)} className="min-h-11 flex-1 cursor-pointer rounded-xl bg-primary px-3 font-semibold text-white disabled:opacity-60">{workBusy ? t('work_saving') : t('work_confirm_end')}</button>
                  </div>
                </div>
              ) : confirmingSignOut ? (
                <div role="alert" className="mt-4 rounded-lg border border-border bg-muted p-3">
                  <p className="text-sm font-semibold">{t('signout_question')}</p>
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => setConfirmingSignOut(false)} className="min-h-11 flex-1 cursor-pointer rounded-lg border border-border bg-white font-semibold hover:bg-muted">{t('action_cancel')}</button>
                    <button onClick={onSignOut} className="min-h-11 flex-1 cursor-pointer rounded-xl bg-red-700 px-3 font-semibold text-white shadow-sm transition-colors hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2">{t('signout_action')}</button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-2">
                  {(workSession?.handover?.incoming ?? []).map((handoff) => <section key={handoff.id} className="rounded-xl border border-amber-300 bg-amber-50 p-3">
                    <p className="text-sm font-bold">{t('work_handoff_incoming', { name: handoff.fromName })}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{[...(handoff.tables ?? []).map((table) => table.name), ...(handoff.tickets ?? []).map((ticket) => `${ticket.id} · ${ticket.table || t('work_no_table')}`)].join(' · ')}</p>
                    <div className="mt-2 flex gap-2">
                      <button disabled={workBusy} onClick={() => changeWorkSession('accept_handoff', false, { handoffId: handoff.id })} className="min-h-11 flex-1 rounded-lg bg-primary px-2 text-sm font-semibold text-white disabled:opacity-50">{t('work_handoff_accept')}</button>
                      <button disabled={workBusy} onClick={() => changeWorkSession('decline_handoff', false, { handoffId: handoff.id })} className="min-h-11 flex-1 rounded-lg border border-border bg-white px-2 text-sm font-semibold disabled:opacity-50">{t('work_handoff_decline')}</button>
                    </div>
                  </section>)}
                  {(workSession?.handover?.managerPending ?? []).map((handoff) => <section key={`manager-${handoff.id}`} className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                    <p className="text-sm font-bold">{t('work_manager_handoff', { name: handoff.fromName, role: t(`role_${handoff.role}`) })}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{[...(handoff.tables ?? []).map((table) => table.name), ...(handoff.tickets ?? []).map((ticket) => `${ticket.id} · ${ticket.table || t('work_no_table')}`)].join(' · ')}</p>
                    <select aria-label={t('work_handoff_colleague')} value={handoffTarget} onChange={(event) => setHandoffTarget(event.target.value)} className="mt-2 min-h-11 w-full rounded-lg border border-border bg-white px-3">
                      <option value="">{t('work_handoff_choose')}</option>
                      {(workSession?.handover?.colleagues ?? []).filter((person) => person.roles?.includes(handoff.role)).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                    </select>
                    <button disabled={!handoffTarget || workBusy} onClick={() => changeWorkSession('manager_assign_handoff', false, { handoffId: handoff.id, targetStaffId: handoffTarget })} className="mt-2 min-h-11 w-full rounded-lg bg-blue-800 px-3 font-semibold text-white disabled:opacity-50">{t('work_manager_reassign')}</button>
                  </section>)}
                  <button onClick={() => { setOpen(false); navigate('/staff/profile') }} className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 clay-sm clay-press font-semibold">
                    <CircleUserRound size={17} aria-hidden="true" /> {t('set_personal_profile')}
                  </button>
                  {ownerAccess && <button onClick={() => { setOpen(false); navigate('/staff/restaurant-profile') }} className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-white font-semibold transition-colors hover:bg-muted">
                    <Building2 size={17} aria-hidden="true" /> {t('set_restaurant_profile')}
                  </button>}
                  {workRole && <div className="rounded-xl border border-border p-3">
                    <div className="flex items-center gap-2 text-sm font-semibold"><Clock3 size={16} /> {t('work_shift')}</div>
                    {workSession?.session?.startedAt && <p className="mt-1 text-xs text-muted-foreground">{t('work_started')} {formatDateTime(workSession.session.startedAt, lang)} · {t(`role_${workSession.session.role || workRole}`)}</p>}
                    {workError && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{workError}</p>}
                    {workSession?.session?.startedAt ? <button disabled={workBusy} onClick={reviewEndWork} className="mt-2 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 font-semibold text-amber-900 disabled:opacity-60"><ClipboardCheck size={16} />{workBusy ? t('work_saving') : t('work_end')}</button> : <button disabled={workBusy} onClick={() => { setWorkError(''); setConfirmingStartWork(true) }} className="mt-2 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary font-semibold text-white disabled:opacity-60"><Clock3 size={16} />{t('work_start')}</button>}
                  </div>}
                  <button onClick={() => setConfirmingSignOut(true)} className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-200 bg-white font-semibold text-red-700 transition-colors hover:border-red-300 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2">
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
              <div><h2 id="staff-profile-title" className="text-xl font-bold">{t('set_personal_profile')}</h2><p className="mt-1 text-sm text-muted-foreground">{session.name} · {session.id}</p></div>
              <button onClick={() => setProfileOpen(false)} aria-label={t('fp_close')} className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-muted"><X size={18} /></button>
            </div>
            <dl className="mt-5 divide-y divide-border rounded-lg border border-border px-3 text-sm">
              <div className="flex justify-between gap-4 py-3"><dt className="text-muted-foreground">{t('profile_roles')}</dt><dd className="text-right font-semibold">{session.roles.map((r) => t(`role_${r}`)).join(', ')}</dd></div>
              <div className="flex justify-between gap-4 py-3"><dt className="text-muted-foreground">{t('staff_branch')}</dt><dd className="text-right font-semibold">{session.branch}</dd></div>
            </dl>
            <button onClick={() => (setProfileOpen(false), setReporting(true))} className="mt-2 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-border font-semibold hover:bg-muted"><MessageSquareWarning size={17} />{t('rep_button')}</button>
          </section>
        </div>
      )}
      {reporting && <ReportDialog title={t('rep_button')} who={t(session.roles.includes('manager') ? 'rep_to_admins' : 'rep_to_manager')} onSend={staffReport} onClose={() => setReporting(false)} />}
    </div>
  )
}

// What the sidebar lists. Someone with one job gets their everyday tools (the same as the phone
// dock); a manager gets every app. Settings and other utilities go under "Others".
function sideItems(session) {
  // Keep the owner's navigation focused on oversight and high-risk controls,
  // rather than repeating every day-to-day operational application.
  if (session.roles.includes('owner')) {
    return [
      { to: '/staff/owner', label: 'role_owner', icon: Crown },
      { to: '/staff/manager', label: 'app_reports', icon: LayoutDashboard },
      { to: '/staff/team', label: 'f_staff_t', icon: UsersRound },
      { to: '/staff/restaurant-profile', label: 'set_restaurant_profile', icon: Building2 },
      { to: '/staff/ledger', label: 'ledger_title', icon: Landmark },
      { to: '/staff/apps#apps', label: 'nav_apps', icon: LayoutGrid },
      { to: '/staff/profile', label: 'set_personal_profile', icon: CircleUserRound, utility: true },
    ]
  }
  // Managers need the live floor and camera views at hand, while every less
  // frequent tool remains one click away through Apps after the ledger.
  if (session.roles.includes('manager')) {
    return [
      { to: '/staff/apps', label: 'm_dashboard', icon: LayoutDashboard },
      { to: '/staff/dine-in', label: 'dine_tables', icon: LayoutGrid },
      { to: '/staff/kitchen', label: 'role_kitchen', icon: ConciergeBell },
      { to: '/staff/cashier?filter=open', label: 'app_cashier', icon: Receipt },
      { to: '/staff/cameras', label: 'cam_page', icon: Cctv },
      { to: '/staff/manager', label: 'app_reports', icon: LayoutDashboard },
      { to: '/staff/ledger', label: 'ledger_title', icon: Landmark },
      { to: '/staff/apps#apps', label: 'nav_apps', icon: LayoutGrid },
      { to: '/staff/profile', label: 'set_personal_profile', icon: CircleUserRound, utility: true },
    ]
  }
  // Waiters use a direct work menu: tables, their dedicated bills view, and their history.
  // Sending them through the Apps launcher hides the bills view on both desktop and mobile.
  if (session.roles.includes('waiter') && !session.roles.some((role) => ['manager', 'owner'].includes(role))) {
    return [
      { to: '/staff/dine-in', label: 'dine_tables', icon: LayoutGrid, match: (p, q) => p === '/staff/dine-in' && q.get('view') !== 'bills' },
      { to: '/staff/dine-in?view=bills', label: 'c_title', icon: Receipt, match: (p, q) => p === '/staff/dine-in' && q.get('view') === 'bills' },
      { to: '/staff/history', label: 'app_history', icon: Clock3 },
      { to: '/staff/settings', label: 'app_settings', icon: SettingsIcon, utility: true },
    ]
  }
  const cashierFilters = [
    { to: '/staff/cashier?filter=open', label: 'c_open_bills', icon: Receipt, match: (p, q) => p === '/staff/cashier' && q.get('filter') !== 'awaiting' },
    { to: '/staff/cashier?filter=awaiting', label: 'c_initiated', icon: Smartphone, multiline: true, match: (p, q) => p === '/staff/cashier' && q.get('filter') === 'awaiting' },
  ]
  // Cashiers should land on their work screens directly. The Apps launcher hides the bill
  // filters and their history behind an extra tap, especially on shared/mobile devices.
  if (session.roles.includes('cashier') && !session.roles.some((role) => ['manager', 'owner'].includes(role))) {
    return liveAppsFor(session).flatMap((app) => app.id === 'cashier'
      ? cashierFilters
      : [{ to: app.route, label: app.label, icon: app.icon, utility: app.utility }])
  }
  if (workAppsFor(session).length > 1) {
    const apps = liveAppsFor(session).flatMap((a) => a.id === 'cashier'
      ? session.roles.some((role) => ['manager', 'owner'].includes(role)) ? [cashierFilters[0]] : cashierFilters
      : [{ to: a.route, label: a.label, icon: a.icon, utility: a.utility }])
    // A manager's first page is the dashboard; others with several jobs get the app grid
    const home = session.roles.includes('owner') ? { label: 'role_owner', icon: LayoutDashboard, to: '/staff/owner' } : session.roles.includes('manager') ? { label: 'm_dashboard', icon: LayoutDashboard, to: '/staff/apps' } : { label: 'nav_apps', icon: LayoutGrid, to: '/staff/apps' }
    return [home, ...apps]
  }
  if (session.roles.includes('cashier')) return [...cashierFilters, { to: '/staff/settings', label: 'app_settings', icon: SettingsIcon, utility: true }]
  return dockFor(session).map((item) => ({ ...item, utility: item.to === '/staff/settings' }))
}

// The staff sidebar, always open beside the page: logo and branch, the person's screens under
// "Menu", Settings under "Others", a picture of their role, and who is signed in at the bottom.
function BoardSidebar({ session, onSignOut }) {
  const { t } = useLang()
  const { resetDemo } = useStore()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const [confirmReset, setConfirmReset] = useState(false)
  const items = sideItems(session).filter((item) => !(session.roles.includes('cashier') && item.to === '/staff/apps'))
  const isActive = (item) => (item.match ? item.match(pathname, params) : item.to === '/staff/apps' ? pathname === item.to : pathname.startsWith(item.to.split('?')[0]))
  const link = (item) => {
    const Icon = item.icon
    const active = isActive(item)
    return (
      <Link
        key={item.to}
        to={item.to}
        aria-current={active ? 'page' : undefined}
        className={`flex min-h-11 items-center gap-3 rounded-[0.75rem] px-[0.85rem] py-2 text-sm transition-colors ${item.multiline ? 'whitespace-normal leading-tight' : 'whitespace-nowrap'} ${
          active ? 'bg-gradient-to-r from-[#173f35] to-[#2c6b55] font-semibold text-white' : 'text-foreground hover:bg-muted'
        }`}
      >
        <Icon size={18} strokeWidth={1.8} className="shrink-0" aria-hidden="true" />
        <span className={item.multiline ? 'min-w-0' : 'truncate'}>{t(item.label)}</span>
      </Link>
    )
  }
  return (
    <div className="relative hidden w-56 shrink-0 lg:block">
      <aside aria-label={t('nav_apps')} className="sticky top-4 z-40 flex h-[calc(100dvh-6.5rem)] min-h-[34rem] flex-col rounded-[1rem] bg-white p-2">
          <Link to="/staff" aria-label={t('nav_home')} className="flex min-h-11 shrink-0 items-center gap-2.5 whitespace-nowrap px-[0.45rem] pt-1">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#173f35] text-white">
              <UtensilsCrossed size={18} aria-hidden="true" />
            </span>
            <span className="font-display text-xl font-bold tracking-tight text-foreground">RMG</span>
          </Link>
          <p className="mt-4 flex items-center gap-3 whitespace-nowrap px-[0.85rem] text-sm font-medium text-foreground" title={session.branch}>
            <Building2 size={17} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="truncate">{session.branch}</span>
          </p>
          {/* The middle scrolls when a manager's list is longer than the screen */}
          <div className="-mx-1 mt-5 min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <p className={`whitespace-nowrap px-[0.85rem] text-xs font-medium text-muted-foreground`}>{t('board_menu')}</p>
          <nav aria-label={t('board_menu')} className="mt-1.5 space-y-1">{items.filter((i) => !i.utility).map(link)}</nav>
          <hr className="mx-2 my-4 border-border" />
          <p className={`whitespace-nowrap px-[0.85rem] text-xs font-medium text-muted-foreground`}>{t('board_others')}</p>
          <nav aria-label={t('board_others')} className="mt-1.5 space-y-1">
            {items.filter((i) => i.utility).map(link)}
            {!backendOn && session.roles.includes('manager') && (
              confirmReset ? (
                <div className={`space-y-2 rounded-[0.75rem] border border-red-200 bg-red-50 p-2.5 text-sm`}>
                  <p className="font-semibold text-red-800">{t('demo_reset_q')}</p>
                  <div className="flex gap-2">
                    <button onClick={() => setConfirmReset(false)} className="min-h-10 flex-1 cursor-pointer rounded-lg border border-border bg-white font-semibold hover:bg-muted">{t('qr_cancel')}</button>
                    <button onClick={() => (resetDemo(), setConfirmReset(false))} className="min-h-10 flex-1 cursor-pointer rounded-lg bg-primary font-semibold text-white hover:bg-primary-hover">{t('demo_reset')}</button>
                  </div>
                </div>
              ) : (
                <button onClick={() => setConfirmReset(true)} className="flex min-h-11 w-full cursor-pointer items-center gap-3 whitespace-nowrap rounded-[0.75rem] px-[0.85rem] text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
                  <RotateCcw size={17} className="shrink-0" aria-hidden="true" />
                  {t('demo_reset')}
                </button>
              )
            )}
          </nav>
          <div className="mt-4">
            <RoleArt role={mainRole(session)} />
          </div>
          </div>
          <div className="mt-2 shrink-0 border-t border-border pt-2">
            <UserMenu session={session} onSignOut={onSignOut} card />
          </div>
      </aside>
    </div>
  )
}

// Every staff role works in the board layout: the sidebar beside the page, with each page's header
// carrying the bell, language and settings buttons
function BoardLayout({ session, onSignOut }) {
  const { t } = useLang()
  const actions = (
    <>
      <AlertsBell session={session} />
      <LangToggle />
      <Link to="/staff/settings" aria-label={t('app_settings')} className="hidden h-11 w-11 place-items-center rounded-xl text-foreground hover:bg-muted lg:grid">
        <SettingsIcon size={20} strokeWidth={1.8} aria-hidden="true" />
      </Link>
      <span className="lg:hidden">
        <UserMenu session={session} onSignOut={onSignOut} />
      </span>
    </>
  )
  return (
    <div className="staff staff-board">
      <DenseRoot />
      <SessionCheck />
      <SyncBanner />
      <div className="min-h-dvh bg-[#e7e9ec] lg:p-6">
        <div className="mx-auto flex min-h-dvh max-w-[96rem] gap-3 bg-[#f4f5f7] p-2.5 sm:p-3 lg:min-h-[calc(100dvh-3rem)] lg:rounded-[1.25rem]">
          <BoardSidebar session={session} onSignOut={onSignOut} />
          <CallAlerts session={session} />
          <main className="min-w-0 flex-1 pb-28 lg:pb-2">
            <HeaderActions.Provider value={actions}>
              <Outlet />
            </HeaderActions.Provider>
          </main>
        </div>
      </div>
      <RoleDock session={session} />
      {/* Managers get the AI assistant as a floating button on every screen */}
      {session.roles.includes('manager') && (
        <Suspense fallback={null}>
          <AiFab />
        </Suspense>
      )}
    </div>
  )
}

export default function StaffLayout() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [, refreshSession] = useState(0)
  useEffect(() => {
    const refresh = () => refreshSession((revision) => revision + 1)
    window.addEventListener('gebeta-session', refresh)
    return () => window.removeEventListener('gebeta-session', refresh)
  }, [])
  const session = getSession()
  // Fetch every staff screen ahead, so a click opens the next screen without waiting
  const signedIn = Boolean(session)
  useEffect(() => (signedIn ? prefetch(...staffScreens) : undefined), [signedIn])

  // Screen guard for the browser. With the backend, the server also refuses data the person may not see.
  if (!session) return <Navigate to="/staff" replace />
  const live = liveAppsFor(session)
  // Settings is always available but isn't a job, so it doesn't make someone "multi-app"
  const multi = workAppsFor(session).length > 1
  const ownerAccess = session.roles.includes('owner')
  const allowed = live.some((a) => pathname.startsWith(a.route))
    || (multi && pathname === '/staff/apps')
    || pathname === '/staff/profile'
    || (pathname === '/staff/restaurant-profile' && ownerAccess)
    || /^\/staff\/(help|terms|privacy)$/.test(pathname)
  if (!allowed) return <Navigate to={homeFor(session)} replace />

  const leave = () => {
    signOut()
    navigate('/staff')
  }
  return <BoardLayout session={session} onSignOut={leave} />
}
