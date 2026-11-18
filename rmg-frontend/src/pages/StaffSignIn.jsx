import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Eye, EyeOff, Lock, IdCard } from 'lucide-react'
import { Logo, LangToggle, Button } from '../components/ui'
import { useLang } from '../lib/i18n'
import { signIn, homeFor, demoStaffIds } from '../lib/session'
import { backendOn, finishManagerPasswordRecovery, loginManagerEmail, startManagerPasswordRecovery } from '../lib/odoo'
import { photo, photos } from '../lib/data'
import PublicFooter from '../components/PublicFooter'

export default function StaffSignIn() {
  const { t } = useLang()
  const navigate = useNavigate()
  const [staffId, setStaffId] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [recoveryError, setRecoveryError] = useState('')
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState('staff')
  const [recovery, setRecovery] = useState(null)
  const [code, setCode] = useState('')
  const [newPassword, setNewPassword] = useState('')

  // The staff ID decides the role, so there is nothing to pick. With the backend, Odoo checks the
  // password; in the demo any listed ID works.
  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    if (backendOn && !password) return setError(t('staff_need_password'))
    setBusy(true)
    try {
      const session = mode === 'email' ? await loginManagerEmail(email, password) : await signIn(staffId, password)
      if (!session) return setError(t(backendOn ? 'staff_wrong' : 'staff_unknown'))
      // Replace the sign-in entry so Back from the workspace can't reopen it and
      // immediately redirect staff to the dashboard again.
      navigate(homeFor(session), { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    // Same light console look as the staff screens it leads to
    <div className="staff min-h-dvh">
      <header className="glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6"><Logo to="/staff" /><LangToggle /></div>
      </header>
      <div className="grid min-h-[calc(100svh-4rem)] lg:grid-cols-2">
      <aside className="relative hidden min-h-[28rem] overflow-hidden bg-foreground p-12 text-white lg:flex lg:min-h-0 lg:flex-col lg:justify-between">
        <img src={photo(photos.diningRoom, 1200)} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover opacity-45" />
        <div className="absolute inset-0 bg-gradient-to-t from-foreground via-foreground/60 to-transparent" aria-hidden="true" />
        <span className="relative" />
        <div className="relative">
          <p className="text-3xl font-semibold leading-tight tracking-tight">{t('roles_title')}</p>
          <p className="mt-3 max-w-md text-white/70">{t('roles_sub')}</p>
        </div>
      </aside>

      <main className="flex min-h-0 flex-col px-4 py-5 sm:px-10 lg:overflow-y-auto">
        <div className="h-2" />
        {!recovery && <motion.form
          onSubmit={submit}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-auto my-auto w-full max-w-md py-6"
          noValidate
        >
          <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-border bg-muted text-foreground">
              <Lock size={20} aria-hidden="true" />
            </span>
            {t(mode === 'email' ? 'manager_signin_title' : 'staff_title')}
          </h1>
          <p className="mt-2 text-foreground/80">{t(mode === 'email' ? 'manager_signin_sub' : 'staff_sub')}</p>

          <label className="mt-5 block">
            <span className="font-bold">{mode === 'email' ? t('staff_reset_email_label') : t('staff_id')}</span>
            <span className="relative mt-2 block">
              <IdCard size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-foreground/75" aria-hidden="true" />
          <input required type={mode === 'email' ? 'email' : 'text'} pattern={mode === 'email' ? undefined : '[A-Za-z]{1,3}-[0-9]{3,6}'} title={mode === 'email' ? undefined : 'Use a staff ID such as W-4001.'}
                value={mode === 'email' ? email : staffId}
                onChange={(e) => {
                  if (mode === 'email') setEmail(e.target.value)
                  else setStaffId(e.target.value)
                  setError('')
                }}
                autoComplete="username"
                autoCapitalize={mode === 'email' ? 'none' : 'characters'}
                autoCorrect="off"
                aria-invalid={!!error}
                aria-describedby={error ? 'staff-error' : undefined}
                className={`clay-inset h-12 w-full rounded-2xl border-0 pl-10 pr-3 font-semibold outline-none focus:ring-4 ${mode === 'email' ? '' : 'uppercase tracking-wide'} ${
                  error ? 'border-primary focus:ring-primary/15' : 'border-border focus:border-primary focus:ring-primary/15'
                }`}
              />
            </span>
          </label>
          {error && !recovery && (
            <p id="staff-error" role="alert" className="mt-2 text-sm font-semibold text-primary">
              {error}
            </p>
          )}
          {backendOn && (
            <label className="mt-3 block">
              <span className="font-bold">{t('staff_password')}</span>
              <span className="relative mt-2 block">
              <input
                required
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => (setPassword(e.target.value), setError(''))}
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
                className="clay-inset h-12 w-full rounded-2xl border-0 px-3 pr-12 outline-none focus:ring-4 focus:ring-primary/15" />
              <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? t('acc_pw_hide') : t('acc_pw_show')} className="absolute inset-y-0 right-1 grid w-11 place-items-center rounded-lg text-foreground hover:bg-white/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
              </span>
            </label>
          )}

          <Button type="submit" size="lg" className="mt-5 w-full" disabled={busy || !(mode === 'email' ? email.trim() : staffId.trim()) || (backendOn && !password)} aria-busy={busy}>
            {busy ? t('staff_signing_in') : t('staff_signin')}
          </Button>
          {backendOn && <div className="mt-3 flex flex-wrap gap-x-2 gap-y-1 text-sm font-semibold"><button type="button" onClick={() => { setMode(mode === 'staff' ? 'email' : 'staff'); setRecovery(null); setRecoveryError(''); setError('') }} className="min-h-11 rounded-lg px-2 text-left text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{mode === 'staff' ? t('staff_manager_signin') : t('staff_id_signin')}</button>{mode === 'email' && <button type="button" onClick={() => { setRecovery({ stage: 'request' }); setRecoveryError(''); setError('') }} className="min-h-11 rounded-lg px-2 text-left text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{t('staff_reset_link')}</button>}</div>}
          {backendOn && <p className="mt-4 rounded-xl border border-border bg-muted/70 p-3 text-sm text-foreground/80">{t(mode === 'staff' ? 'staff_credential_help' : 'manager_email_help')}</p>}

          {/* Only the in-browser demo has sample accounts. Real sign-ins are never listed. */}
          {!backendOn && (
          <div className="mt-5 rounded-lg border border-border bg-card p-3 text-sm">
            <p className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('staff_demo_ids')}</p>
            <ul className="mt-2 grid grid-cols-2 gap-1.5">
              {demoStaffIds.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setStaffId(s.id)
                      setError('')
                    }}
                    className={`flex min-h-12 w-full cursor-pointer flex-col justify-center rounded-xl px-2.5 py-1.5 text-left hover:bg-muted ${staffId === s.id ? 'bg-muted ring-2 ring-foreground/20' : ''}`}
                  >
                    <span className="font-mono font-bold leading-tight">{s.id}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {s.name} · {s.roles.map((r) => t(`role_${r}`)).join(', ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          )}
        </motion.form>}
        {recovery && <div className="mx-auto mb-auto w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="text-lg font-bold">{t('staff_reset_title')}</h2>
          <p className="mt-1 text-sm text-foreground/80">{t('staff_reset_intro')}</p>
          {recoveryError && <p role="alert" className="mt-3 rounded-xl bg-primary/10 p-3 text-sm font-semibold text-foreground">{recoveryError}</p>}
          {recovery.stage === 'request' && <form className="mt-4 space-y-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setRecoveryError(''); try { await startManagerPasswordRecovery(email); setRecovery({ stage: 'code' }) } catch (err) { setRecoveryError(err.message) } finally { setBusy(false) } }}><label className="block text-sm font-semibold" htmlFor="manager-reset-email">{t('staff_reset_email_label')}</label><input id="manager-reset-email" required type="email" autoComplete="username" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className="clay-inset h-12 w-full rounded-xl border-0 px-3 outline-none focus-visible:ring-2 focus-visible:ring-primary" /><Button disabled={busy} className="min-h-11 w-full">{t('staff_reset_send')}</Button></form>}
          {recovery.stage === 'code' && <form className="mt-4 space-y-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setRecoveryError(''); try { await finishManagerPasswordRecovery(email, code, newPassword); setRecovery({ stage: 'done' }) } catch (err) { setRecoveryError(err.message) } finally { setBusy(false) } }}><p role="status" className="text-sm font-semibold text-foreground">{t('staff_reset_email_sent')}</p><p className="text-sm text-foreground/80">{t('staff_reset_code_help')}</p><label className="block text-sm font-semibold" htmlFor="manager-reset-code">{t('staff_reset_code_label')}</label><input id="manager-reset-code" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="clay-inset h-12 w-full rounded-xl border-0 px-3" /><label className="block text-sm font-semibold" htmlFor="manager-reset-password">{t('staff_reset_password_label')}</label><input id="manager-reset-password" required type="password" autoComplete="new-password" minLength={10} maxLength={72} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="clay-inset h-12 w-full rounded-xl border-0 px-3" /><Button disabled={busy || code.length !== 6 || newPassword.length < 10} className="min-h-11 w-full">{t('staff_reset_set')}</Button></form>}
          {recovery.stage === 'done' && <p className="mt-4 rounded-xl bg-success-soft p-3 text-sm font-semibold text-success">Password updated. You can now sign in.</p>}
          <button type="button" onClick={() => { setRecovery(null); setRecoveryError(''); setError('') }} className="mt-2 min-h-11 rounded-lg px-2 text-sm font-semibold text-foreground hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{t('staff_reset_back')}</button>
        </div>}
      </main>
      </div>
      <PublicFooter staff standalone />
    </div>
  )
}
