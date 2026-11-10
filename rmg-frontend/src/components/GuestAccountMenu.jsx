import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CircleUserRound, LogIn, LogOut, Settings, UserPlus } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { customerSession, logoutCustomer, onCustomerSession } from '../lib/customer-account'

// The account button at the right end of a guest header.
// Signed out: Log in or Create account. Signed in: Profile settings or Sign out.
// `back`: the page to come back to from the account page (a table's page, so the guest stays at it).
export default function GuestAccountMenu({ light = false, back = null }) {
  const { t } = useLang()
  const navigate = useNavigate()
  const [session, setSession] = useState(customerSession)
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const rootRef = useRef(null)

  useEffect(() => onCustomerSession(() => setSession(customerSession())), [])
  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false) }
    const onKeyDown = (event) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const to = (mode) => `/account?${new URLSearchParams({ ...(mode && { mode }), ...(back && { back }) })}`
  const signOut = async () => {
    setBusy(true)
    await logoutCustomer()
    setBusy(false)
    setOpen(false)
    setConfirm(false)
    // At a table the guest stays where they are; elsewhere they go to the home page
    if (!back) navigate('/', { replace: true })
  }
  const item = 'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-sm font-medium hover:bg-muted'
  const initial = session?.name?.trim()?.[0]?.toUpperCase()

  return (
    <div className="relative" ref={rootRef}>
      <button onClick={() => (setOpen(!open), setConfirm(false))} aria-label={t('profile')} aria-expanded={open} aria-haspopup="menu" className={`guest-profile-trigger grid h-11 w-11 cursor-pointer place-items-center rounded-full ${light ? 'text-white' : 'text-primary'}`}>
        <span className="guest-profile-avatar grid h-9 w-9 place-items-center rounded-full font-semibold">
          {session && initial ? initial : <CircleUserRound size={20} aria-hidden="true" />}
        </span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-50 w-64 rounded-xl border border-border bg-card p-1.5 text-foreground shadow-lg">
          {!session ? (
            <>
              <Link role="menuitem" to={to('login')} onClick={() => setOpen(false)} className={item}><LogIn size={17} className="text-muted-foreground" aria-hidden="true" />{t('staff_signin')}</Link>
              <Link role="menuitem" to={to('register')} onClick={() => setOpen(false)} className={item}><UserPlus size={17} className="text-muted-foreground" aria-hidden="true" />{t('customer_create')}</Link>
            </>
          ) : !confirm ? (
            <>
              <p className="truncate px-3 pb-1.5 pt-2 text-sm font-semibold">{session.name}</p>
              <Link role="menuitem" to={to()} onClick={() => setOpen(false)} className={item}><Settings size={17} className="text-muted-foreground" aria-hidden="true" />{t('acct_settings')}</Link>
              <button role="menuitem" onClick={() => setConfirm(true)} className={`${item} text-red-700 hover:bg-red-50 hover:text-red-800`}><LogOut size={17} className="text-red-600" aria-hidden="true" />{t('staff_signout')}</button>
            </>
          ) : (
            <div role="alert" className="rounded-lg bg-muted p-2">
              <p className="text-sm font-semibold">{t('signout_question')}</p>
              <div className="mt-2 flex gap-2">
                <button onClick={() => setConfirm(false)} className="min-h-10 flex-1 cursor-pointer rounded-lg border border-border bg-card text-sm font-semibold">{t('action_cancel')}</button>
                <button onClick={signOut} disabled={busy} className="min-h-10 flex-1 cursor-pointer rounded-lg bg-red-700 px-2 text-sm font-semibold text-white transition-colors hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:opacity-60">{t('signout_action')}</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
