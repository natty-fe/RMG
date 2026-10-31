import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Lock, IdCard } from 'lucide-react'
import { Logo, LangToggle, Button } from '../components/ui'
import { useLang } from '../lib/i18n'
import { signIn, homeFor, demoStaffIds } from '../lib/session'
import { backendOn } from '../lib/odoo'
import { photo, photos } from '../lib/data'

export default function StaffSignIn() {
  const { t } = useLang()
  const navigate = useNavigate()
  const [staffId, setStaffId] = useState('')
  const [password, setPassword] = useState('')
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
    <div className="staff grid min-h-dvh lg:h-dvh lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-foreground p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <img src={photo(photos.diningRoom, 1200)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-45" />
        <div className="absolute inset-0 bg-gradient-to-t from-foreground via-foreground/60 to-transparent" aria-hidden="true" />
        <span className="relative">
          <Logo light />
        </span>
        <div className="relative">
          <p className="text-3xl font-semibold leading-tight tracking-tight">{t('roles_title')}</p>
          <p className="mt-3 max-w-md text-white/70">{t('roles_sub')}</p>
        </div>
      </aside>

      <main className="flex flex-col px-4 py-5 sm:px-10 lg:overflow-y-auto">
        <div className="flex items-center justify-between">
          <span className="lg:hidden">
            <Logo />
          </span>
          <LangToggle className="ml-auto" />
        </div>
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
                value={staffId}
                onChange={(e) => {
                  setStaffId(e.target.value)
                  setError('')
                }}
                autoComplete="username"
                autoCapitalize="characters"
                placeholder="K-1001"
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
          <label className="mt-3 block">
            <span className="font-bold">{t('staff_password')}</span>
            <input
              type="password"
              value={password}
              onChange={(e) => (setPassword(e.target.value), setError(''))}
              autoComplete="current-password"
              className="clay-inset mt-2 h-12 w-full rounded-2xl border-0 px-3 outline-none focus:ring-4 focus:ring-primary/15" />
          </label>

          <Button type="submit" size="lg" className="mt-5 w-full" disabled={busy} aria-busy={busy}>
            {busy ? t('staff_signing_in') : t('staff_signin')}
          </Button>

          <div className="mt-5 rounded-lg border border-border bg-card p-3 text-sm">
            <p className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('staff_demo_ids')}</p>
            {backendOn && <p className="mt-1 px-1 text-xs text-muted-foreground">{t('staff_demo_password')}</p>}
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
        </motion.form>
      </main>
    </div>
  )
}
