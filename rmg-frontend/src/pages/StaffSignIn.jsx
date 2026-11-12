import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Eye, EyeOff, Lock, IdCard } from 'lucide-react'
import { Logo, LangToggle, Button } from '../components/ui'
import { useLang } from '../lib/i18n'
import { signIn, signInPin, homeFor, demoStaffIds } from '../lib/session'
import { backendOn, deviceToken } from '../lib/odoo'
import { photo, photos } from '../lib/data'
import PublicFooter from '../components/PublicFooter'

// On a tablet a manager has trusted: enter your staff ID and PIN without exposing a staff directory.
function PinSignIn({ onPassword }) {
  const { t } = useLang()
  const navigate = useNavigate()
  const [staffId, setStaffId] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    try {
      const session = await signInPin(staffId.trim().toUpperCase(), pin)
      if (session) return navigate(homeFor(session))
      setError(t('staff_pin_wrong'))
    } catch (err) {
      setError(err.message)
    }
    setPin('')
  }

  return (
    <div className="mx-auto my-auto w-full max-w-md py-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t('staff_pin_title')}</h1>
      <form onSubmit={submit} className="mt-4">
        <label className="block">
          <span className="font-bold">{t('staff_id')}</span>
          <input required pattern="[A-Za-z]{1,3}-[0-9]{3,6}" title="Use a staff ID such as W-4001." autoComplete="username" autoCapitalize="characters" value={staffId} onChange={(e) => (setStaffId(e.target.value), setPin(''), setError(''))} className="clay-inset mt-2 h-12 w-full rounded-xl border-0 px-3 font-semibold uppercase outline-none focus:ring-4 focus:ring-primary/15" />
        </label>
        <label className="mt-3 block">
          <span className="font-bold">{t('staff_pin')}</span>
          <input
            type="password"
            required
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pin}
            onChange={(e) => (setPin(e.target.value.replace(/\D/g, '')), setError(''))}
            className="clay-inset mt-2 h-14 w-full rounded-2xl border-0 px-3 text-center text-2xl tracking-[0.4em] outline-none focus:ring-4 focus:ring-primary/15"
          />
        </label>
        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold text-primary">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="mt-3 w-full" disabled={!staffId.trim() || pin.length < 4}>
          {t('staff_signin')}
        </Button>
      </form>
      <Button variant="ghost" className="mt-4 w-full" onClick={onPassword}>
        {t('staff_pin_use_password')}
      </Button>
    </div>
  )
}

export default function StaffSignIn() {
  const { t } = useLang()
  const navigate = useNavigate()
  const [trustedDevice, setTrustedDevice] = useState(false)
  const [usePassword, setUsePassword] = useState(false)
  useEffect(() => setTrustedDevice(backendOn && Boolean(deviceToken())), [])
  const [staffId, setStaffId] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // The staff ID decides the role, so there is nothing to pick. With the backend, Odoo checks the
  // password; in the demo any listed ID works.
  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    if (backendOn && !password) return setError(t('staff_need_password'))
    setBusy(true)
    try {
      const session = await signIn(staffId, password)
      if (!session) return setError(t(backendOn ? 'staff_wrong' : 'staff_unknown'))
      navigate(homeFor(session))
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
        {trustedDevice && !usePassword ? (
          <PinSignIn onPassword={() => setUsePassword(true)} />
        ) : (
        <motion.form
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
            {t('staff_title')}
          </h1>
          <p className="mt-2 text-muted-foreground">{t('staff_sub')}</p>

          <label className="mt-5 block">
            <span className="font-bold">{t('staff_id')}</span>
            <span className="relative mt-2 block">
              <IdCard size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            required
            pattern="[A-Za-z]{1,3}-[0-9]{3,6}"
            title="Use a staff ID such as W-4001."
                value={staffId}
                onChange={(e) => {
                  setStaffId(e.target.value)
                  setError('')
                }}
                autoComplete="username"
                autoCapitalize="characters"
                aria-invalid={!!error}
                aria-describedby={error ? 'staff-error' : undefined}
                className={`clay-inset h-12 w-full rounded-2xl border-0 pl-10 pr-3 font-semibold uppercase tracking-wide outline-none focus:ring-4 ${
                  error ? 'border-primary focus:ring-primary/15' : 'border-border focus:border-primary focus:ring-primary/15'
                }`}
              />
            </span>
          </label>
          {error && (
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
              <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? t('acc_pw_hide') : t('acc_pw_show')} className="absolute inset-y-0 right-2 grid w-10 place-items-center rounded-lg text-muted-foreground hover:bg-white/70">
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
              </span>
            </label>
          )}

          <Button type="submit" size="lg" className="mt-5 w-full" disabled={busy || !staffId.trim() || (backendOn && !password)} aria-busy={busy}>
            {busy ? t('staff_signing_in') : t('staff_signin')}
          </Button>
          {backendOn && <p className="mt-4 rounded-xl border border-border bg-muted/70 p-3 text-sm text-muted-foreground">{t('staff_credential_help')}</p>}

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
        </motion.form>
        )}
      </main>
      </div>
      <PublicFooter staff standalone />
    </div>
  )
}
