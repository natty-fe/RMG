import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CircleUserRound, LogOut } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { customerSession, logoutCustomer, onCustomerSession } from '../lib/customer-account'

export default function GuestAccountMenu({ light = false }) {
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

  if (!session) {
    return <Link to="/account" aria-label={t('profile')} title={t('profile')} className={`guest-profile-trigger grid h-11 w-11 place-items-center rounded-full ${light ? 'text-white' : 'text-primary'}`}><span className="guest-profile-avatar grid h-9 w-9 place-items-center rounded-full"><CircleUserRound size={20} aria-hidden="true" /></span></Link>
  }

  const signOut = async () => {
    setBusy(true)
    await logoutCustomer()
    setBusy(false)
    setOpen(false)
    setConfirm(false)
    navigate('/', { replace: true })
  }

  return (
    <div className="relative" ref={rootRef}>
      <button onClick={() => (setOpen(!open), setConfirm(false))} aria-label={t('profile')} aria-expanded={open} className={`guest-profile-trigger grid h-11 w-11 place-items-center rounded-full ${light ? 'text-white' : 'text-primary'}`}><span className="guest-profile-avatar grid h-9 w-9 place-items-center rounded-full"><CircleUserRound size={20} aria-hidden="true" /></span></button>
      {open && <>
        <div className="absolute right-0 top-12 z-50 w-64 rounded-xl border border-border bg-white p-3 text-foreground shadow-lg">
          <p className="px-2 pb-2 text-sm font-semibold">{session.name}</p>
          {!confirm ? <>
            <Link to="/account" onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold hover:bg-muted"><CircleUserRound size={17} />{t('profile')}</Link>
            <button onClick={() => setConfirm(true)} className="mt-1 flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-sm font-semibold hover:bg-muted"><LogOut size={17} />{t('staff_signout')}</button>
          </> : <div role="alert" className="rounded-lg bg-muted p-2">
            <p className="text-sm font-semibold">{t('signout_question')}</p>
            <div className="mt-2 flex gap-2">
              <button onClick={() => setConfirm(false)} className="min-h-10 flex-1 cursor-pointer rounded-lg border border-border bg-white text-sm font-semibold">{t('action_cancel')}</button>
              <button onClick={signOut} disabled={busy} className="min-h-10 flex-1 cursor-pointer rounded-lg bg-primary px-2 text-sm font-semibold text-white disabled:opacity-60">{t('signout_action')}</button>
            </div>
          </div>}
        </div>
      </>}
    </div>
  )
}
