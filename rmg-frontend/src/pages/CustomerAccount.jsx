import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Camera, CircleUserRound, LogIn, Save, ShieldCheck, Trash2 } from 'lucide-react'
import { Button, LangToggle, Logo, StatusBadge } from '../components/ui'
import GuestAccountMenu from '../components/GuestAccountMenu'
import GuestThemeToggle, { useGuestTheme } from '../components/GuestThemeToggle'
import PublicFooter from '../components/PublicFooter'
import { useLang } from '../lib/i18n'
import { formatDate } from '../lib/dates'
import { beginCustomerGoogleLogin, beginCustomerTelegramLogin, telegramBotId, telegramResult, customerDemo, customerOrders, customerSession, customerRecoveryLinkPresent, finishCustomerGoogleLogin, finishCustomerPasswordRecovery, loginCustomer, loginCustomerTelegram, registerCustomer, saveCustomerProfile, saveCustomerPhoto, startCustomerPasswordRecovery, verifyCustomerEmail } from '../lib/customer-account'
import { usesSupabase } from '../lib/odoo'
import { toSquareWebp } from '../lib/image'

const field = 'mt-1 h-12 w-full rounded-lg border border-border bg-white px-3 outline-none focus:border-primary focus:ring-2 focus:ring-primary/15'

export default function CustomerAccount() {
  const { t, lang } = useLang()
  const [darkTheme, toggleTheme] = useGuestTheme()
  const [profile, setProfile] = useState(customerSession)
  const [orders, setOrders] = useState([])
  const [params] = useSearchParams()
  const navigate = useNavigate()
  // Opened from a table's page: only a way back to that table, never to the rest of the site
  const back = /^\/order\/[\w-]+\/[\w-]+(\?[\w=&%.-]*)?$/.test(params.get('back') ?? '') ? params.get('back') : null
  const [view, setView] = useState(params.get('mode') === 'register' ? 'register' : params.get('mode') === 'reset' ? 'reset-request' : 'login')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoPreview, setPhotoPreview] = useState(undefined)
  const photoRef = useRef(null)
  const [resetPassword, setResetPassword] = useState('')
  const accept = useCallback((session) => {
    setProfile(session)
    setError('')
    setNotice('')
  }, [])
  // Signed in from a table: straight back to it
  const signedInBefore = useRef(Boolean(customerSession()?.token))
  useEffect(() => {
    if (back && profile?.token && !signedInBefore.current) navigate(back, { replace: true })
  }, [back, profile?.token, navigate])

  useEffect(() => {
    const current = new URL(window.location.href)
    const result = current.searchParams.get('google')
    if (!result) return
    current.searchParams.delete('google')
    window.history.replaceState({}, '', current)
    if (result === 'success') {
      setBusy(true)
      finishCustomerGoogleLogin().then(accept).catch(() => setError(t('customer_google_failed'))).finally(() => setBusy(false))
    } else if (result === 'unconfigured') {
      setError(t('customer_google_unconfigured'))
    } else if (result === 'cancelled') {
      setNotice(t('customer_google_cancelled'))
    } else {
      setError(t('customer_google_failed'))
    }
  }, [accept, t])

  useEffect(() => {
    if (customerRecoveryLinkPresent()) setView('reset-finish')
  }, [])

  useEffect(() => {
    if (profile?.token) customerOrders().then(setOrders).catch(() => setOrders([]))
  }, [profile?.token])

  // Back from Telegram: sign in with what it confirmed
  useEffect(() => {
    const identity = telegramResult()
    if (identity === null) return
    if (!identity) return setError(t('customer_telegram_failed'))
    setBusy(true)
    loginCustomerTelegram(identity).then((session) => {
      accept(session)
      if (identity.back) navigate(identity.back, { replace: true })
    }).catch((e) => setError(e.message)).finally(() => setBusy(false))
  }, [accept, navigate, t])

  const run = async (fn) => {
    setBusy(true)
    setError('')
    setNotice('')
    // Demo errors carry a translation key
    try { await fn() } catch (e) { setError(e.code === 'demo' ? t(e.message) : e.message) } finally { setBusy(false) }
  }

  const save = () => run(async () => { accept(await saveCustomerProfile({ name: profile.name, phone: profile.phone })); setNotice(t('customer_saved')) })
  const savePhoto = async (photo, preview = photo) => {
    const previousPhoto = profile.photo
    setPhotoPreview(preview ?? null)
    setPhotoBusy(true)
    try {
      accept(await saveCustomerPhoto(photo))
      setPhotoPreview(undefined)
    } catch (cause) {
      setPhotoPreview(previousPhoto ?? null)
      setError(cause.message || t('acc_failed'))
    } finally {
      setPhotoBusy(false)
    }
  }
  const verify = (e) => { e.preventDefault(); run(async () => { await verifyCustomerEmail(email, code, form.password); setView('login'); setNotice(t('customer_verified')) }) }
  const submitRegister = (e) => {
    e.preventDefault()
    run(async () => {
      const answer = await registerCustomer(form)
      // The demo signs the new account in at once; the real service emails a code first
      if (answer?.token) return accept(answer)
      setEmail(form.email)
      setCode('')
      setView('verify')
      setNotice(t('customer_code_sent'))
    })
  }
  const startGoogle = () => (customerDemo ? setNotice(t('customer_demo_social')) : beginCustomerGoogleLogin())
  const startTelegram = () => (customerDemo ? setNotice(t('customer_demo_social')) : telegramBotId ? beginCustomerTelegramLogin().catch((cause) => setError(cause.message || t('customer_telegram_failed'))) : setNotice(t('customer_telegram_setup')))
  const submitLogin = (e) => { e.preventDefault(); run(async () => accept(await loginCustomer(email, form.password))) }
  const requestReset = (e) => { e.preventDefault(); run(async () => { const answer = await startCustomerPasswordRecovery(email); setNotice(answer.message); setView('login') }) }
  const finishReset = (e) => { e.preventDefault(); run(async () => { await finishCustomerPasswordRecovery(resetPassword); setNotice('Password updated. Sign in with your new password.'); setView('login'); setResetPassword('') }) }

  return (
    <div className={`guest min-h-dvh ${darkTheme ? 'guest-dark' : ''}`}>
      <header className="glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Logo to={back ? null : '/'} />
          <div className="flex items-center gap-2"><GuestThemeToggle dark={darkTheme} onToggle={toggleTheme} /><LangToggle /><GuestAccountMenu back={back} /></div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <Link to={back ?? '/'} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft size={17} />{t(back ? 'acct_back_table' : 'nav_home')}</Link>
        {customerDemo && (
          <p className="mx-auto mt-4 max-w-lg rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{t('customer_demo_note')}</p>
        )}
        {profile?.token ? (
          <section className="mt-5">
            <div className="flex items-center gap-3">
              {(photoPreview === undefined ? profile.photo : photoPreview) ? <img src={photoPreview === undefined ? profile.photo : photoPreview} alt="" className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-primary/20" /> : <span className="customer-profile-avatar grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-white bg-gradient-to-br from-primary/20 via-primary/10 to-accent/20 text-primary shadow-lg ring-2 ring-primary/20"><CircleUserRound size={28} strokeWidth={1.8} aria-hidden="true" /></span>}
              <div><h1 className="text-2xl font-bold">{t('profile')}</h1><p className="text-sm text-muted-foreground">{profile.email || (profile.telegramUsername ? `@${profile.telegramUsername}` : '')}</p></div>
            </div>
            <input ref={photoRef} type="file" accept="image/*" className="sr-only" disabled={photoBusy} onChange={async (event) => {
              const file = event.target.files?.[0]
              if (file) {
                const previousPhoto = profile.photo
                const previewUrl = URL.createObjectURL(file)
                setPhotoPreview(previewUrl)
                setPhotoBusy(true)
                setError('')
                try {
                  const photo = await toSquareWebp(file)
                  setPhotoPreview(photo)
                  accept(await saveCustomerPhoto(photo))
                  setPhotoPreview(undefined)
                } catch (cause) {
                  setPhotoPreview(previousPhoto ?? null)
                  setError(cause.message || t('acc_failed'))
                } finally {
                  URL.revokeObjectURL(previewUrl)
                  setPhotoBusy(false)
                }
              }
              event.target.value = ''
            }} />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => photoRef.current?.click()} disabled={busy || photoBusy}><Camera size={16} />{photoBusy ? t('acc_saving') : profile.photo ? t('set_photo_change') : t('set_photo_add')}</Button>
              <Button variant="ghost" onClick={() => savePhoto(null)} disabled={busy || photoBusy || !profile.photo}><Trash2 size={16} />{t('set_photo_remove')}</Button>
            </div>
            {notice && <p role="status" className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm font-semibold text-green-800">{notice}</p>}
            {error && <p role="alert" className="mt-4 rounded-lg bg-danger-soft p-3 text-sm font-semibold text-primary">{error}</p>}
            <section className="mt-6 rounded-xl border border-border bg-white p-5">
              <h2 className="font-bold">{t('customer_details')}</h2>
              <label className="mt-4 block text-sm font-semibold">{t('cart_name')}<input className={field} value={profile.name ?? ''} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></label>
              <label className="mt-3 block text-sm font-semibold">{t('cart_phone')}<input className={field} type="tel" value={profile.phone ?? ''} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></label>
              <p className="mt-3 text-sm text-muted-foreground">{profile.email ? profile.email : `Telegram ${profile.telegramUsername ? `@${profile.telegramUsername}` : ''}`}</p>
              <Button className="mt-4" onClick={save} disabled={busy}><Save size={16} />{t('save')}</Button>
            </section>
            <section className="mt-6 rounded-xl border border-border bg-white p-5">
              <h2 className="font-bold">{t('customer_orders')}</h2>
              {orders.length ? <ul className="mt-3 divide-y divide-border">{orders.map((order) => <li key={order.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span><b>{order.id}</b><span className="ml-2 text-muted-foreground">{formatDate(order.createdAt, lang)}</span></span><StatusBadge status={order.status} /></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">{t('customer_no_orders')}</p>}
            </section>
          </section>
        ) : (
          <section className="mx-auto mt-5 max-w-lg rounded-xl border border-border bg-white p-5 sm:p-6">
            <div className="flex items-center gap-3"><CircleUserRound className="text-primary" size={28} /><div><h1 className="text-2xl font-bold">{t('customer_account')}</h1><p className="text-sm text-muted-foreground">{t('customer_account_sub')}</p></div></div>
            {notice && <p role="status" className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm font-semibold text-green-800">{notice}</p>}
            {error && <p role="alert" className="mt-4 rounded-lg bg-danger-soft p-3 text-sm font-semibold text-primary">{error}</p>}
            {view === 'reset-request' ? (
              <form onSubmit={requestReset} className="mt-5 space-y-4">
                <h2 className="text-lg font-bold">Reset your password</h2>
                <p className="text-sm text-muted-foreground">Enter your account email. If it belongs to an account, we will send a reset link.</p>
                <label className="block text-sm font-semibold">{t('customer_email')}<input required type="email" autoComplete="email" className={field} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
                <Button className="w-full" disabled={busy}>Send reset link</Button>
                <button type="button" onClick={() => setView('login')} className="w-full min-h-11 text-sm font-semibold text-primary">{t('customer_back_login')}</button>
              </form>
            ) : view === 'reset-finish' ? (
              <form onSubmit={finishReset} className="mt-5 space-y-4">
                <h2 className="text-lg font-bold">Choose a new password</h2>
                <p className="text-sm text-muted-foreground">This secure link works once. Choose a new password with at least 6 characters.</p>
                <label className="block text-sm font-semibold">New password<input required minLength={6} type="password" autoComplete="new-password" className={field} value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} /></label>
                <Button className="w-full" disabled={busy || resetPassword.length < 6}>Save new password</Button>
              </form>
            ) : view === 'verify' ? (
              <form onSubmit={verify} className="mt-5 space-y-4">
                <p className="text-sm text-muted-foreground">{t('customer_code_prompt')} <b>{email}</b></p>
                <label className="block text-sm font-semibold">{t('customer_code')}<input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} className={field} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></label>
                <Button className="w-full" disabled={busy || code.length !== 6}><ShieldCheck size={17} />{t('customer_verify')}</Button>
                <button type="button" onClick={() => setView('login')} className="w-full min-h-11 text-sm font-semibold text-primary">{t('customer_back_login')}</button>
                <button type="button" onClick={() => setView('register')} className="w-full min-h-11 text-sm font-semibold text-primary">{t('customer_back_register')}</button>
              </form>
            ) : <>
              {/* Three ways in: Google, Telegram, or email with a code */}
              <div className="mt-5 space-y-3">
                <button type="button" disabled={busy} onClick={startGoogle} className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-lg border border-border bg-white px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:cursor-wait disabled:opacity-60">
                  <GoogleMark />{t('customer_google')}
                </button>
                {usesSupabase && <button type="button" disabled={busy} onClick={startTelegram} className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-lg bg-[#229ED9] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1c8cc2] disabled:cursor-wait disabled:opacity-60">
                  <TelegramMark />{t('customer_telegram')}
                </button>}
                <p className="flex items-center gap-3 pt-2 text-sm text-muted-foreground"><span className="h-px flex-1 bg-border" />{t('customer_or_email')}<span className="h-px flex-1 bg-border" /></p>
              </div>
              <div className="mt-3 grid grid-cols-2 rounded-lg bg-muted p-1">
                <button onClick={() => setView('login')} aria-pressed={view === 'login'} className={`min-h-10 rounded-md text-sm font-semibold ${view === 'login' ? 'bg-white shadow-sm' : 'text-muted-foreground'}`}>{t('staff_signin')}</button>
                <button onClick={() => setView('register')} aria-pressed={view === 'register'} className={`min-h-10 rounded-md text-sm font-semibold ${view === 'register' ? 'bg-white shadow-sm' : 'text-muted-foreground'}`}>{t('customer_create')}</button>
              </div>
              <form onSubmit={view === 'register' ? submitRegister : submitLogin} className="mt-4 space-y-3">
                {view === 'register' && <label className="block text-sm font-semibold">{t('cart_name')}<input required autoComplete="name" className={field} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>}
                <label className="block text-sm font-semibold">{t('customer_email')}<input required type="email" autoComplete="email" className={field} value={view === 'login' ? email : form.email} onChange={(e) => view === 'login' ? setEmail(e.target.value) : setForm({ ...form, email: e.target.value })} /></label>
                {view === 'register' && <label className="block text-sm font-semibold">{t('cart_phone')}<input type="tel" autoComplete="tel" className={field} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>}
                <label className="block text-sm font-semibold">{t('staff_password')}<input required minLength={view === 'register' ? 6 : 1} type="password" autoComplete={view === 'register' ? 'new-password' : 'current-password'} className={field} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
                <Button className="w-full" disabled={busy}><LogIn size={17} />{view === 'register' ? t('customer_send_code') : t('staff_signin')}</Button>
                {view === 'login' && !customerDemo && <button type="button" onClick={() => { setView('reset-request'); setError(''); setNotice('') }} className="w-full min-h-10 text-sm font-semibold text-primary">Forgot password?</button>}
              </form>
            </>}
          </section>
        )}
      </main>
      {!back && <PublicFooter />}
    </div>
  )
}

function TelegramMark() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
      <path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.3-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6.2 13 1.4 11.5c-1-.3-1.1-1 .2-1.5L20.5 2.8c.9-.3 1.6.2 1.4 1.5Z" />
    </svg>
  )
}

function GoogleMark() {
  return <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.7c3.9-3.6 6-8.8 6-15Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.7-5.1c-1.8 1.2-4 2-6.8 2-5.2 0-9.7-3.5-11.3-8.2H5.8v5.2A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.7 27.8a12 12 0 0 1 0-7.6V15H5.8a20 20 0 0 0 0 18Z"/><path fill="#EA4335" d="M24 12c3 0 5.6 1 7.7 3l5.8-5.8A19.4 19.4 0 0 0 24 4 20 20 0 0 0 5.8 15l6.9 5.2C14.3 15.5 18.8 12 24 12Z"/></svg>
}
