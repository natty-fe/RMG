import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, CircleCheck } from 'lucide-react'
import { Logo, LangToggle, Button } from './components/ui'
import { useLang } from './lib/i18n'

const FIELDS = [
  ['restaurant', 'organization', 'text', true],
  ['name', 'name', 'text', true],
  ['email', 'email', 'email', true],
  ['phone', 'tel', 'tel', true],
  ['city', 'address-level2', 'text', false],
]

function Frame({ children }) {
  const { t } = useLang()
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="glass sticky top-0 z-40 w-full rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex h-16 max-w-xl items-center justify-between px-4">
        <Logo />
        <LangToggle />
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-16 pt-4">{children}</main>
      <footer className="border-t border-border bg-white/55 backdrop-blur-xl"><div className="mx-auto flex max-w-xl flex-wrap gap-5 px-4 py-5 text-sm font-semibold"><Link to="/help">{t('footer_help')}</Link><Link to="/terms">{t('footer_terms')}</Link><Link to="/privacy">{t('footer_privacy')}</Link></div></footer>
    </div>
  )
}

export function Thanks() {
  const { t } = useLang()
  const location = useLocation()
  const navigate = useNavigate()
  const confirmed = location.state?.registrationConfirmed === true
  useEffect(() => {
    if (!confirmed) navigate('/register', { replace: true })
  }, [confirmed, navigate])
  if (!confirmed) return null
  return (
    <Frame>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }} className="pt-16 text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-success-soft text-success">
          <CircleCheck size={32} aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-display text-3xl font-semibold">{t('thanks_title')}</h1>
        <p className="mt-3 text-lg text-muted-foreground">{t('thanks_sub')}</p>
        <Button as={Link} to="/" variant="secondary" className="mt-8">
          <ArrowLeft size={18} aria-hidden="true" /> {t('thanks_back')}
        </Button>
      </motion.div>
    </Frame>
  )
}

// With Supabase set the form goes through an Edge Function. It records the lead and lets Brevo
// send the owner an acknowledgement without exposing any email-provider secret in the browser.
// Without it, the local marketing server still accepts the basic registration.
// code: a field name, 'too_many' or 'failed'.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

async function sendLead(form) {
  // Only bots fill the hidden "website" field: thank them and keep nothing
  if (form.website) return undefined
  if (SUPABASE_URL && SUPABASE_KEY) {
    const res = await fetch(new URL('/functions/v1/marketing-lead', SUPABASE_URL), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
      body: JSON.stringify({ name: form.name, restaurant: form.restaurant, email: form.email, phone: form.phone, city: form.city, branches: Number(form.branches) || 1, lang: form.lang }),
    })
    if (!res.ok) return 'failed'
    const answer = await res.json()
    return answer?.ok ? undefined : (answer?.error ?? 'failed')
  }
  const res = await fetch('/api/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
  if (res.ok) return undefined
  return (await res.json().catch(() => ({}))).error ?? 'failed'
}

export default function Register() {
  const { t, lang } = useLang()
  const navigate = useNavigate()
  const [form, setForm] = useState({ restaurant: '', name: '', email: '', phone: '', city: '', branches: '1', website: '' })
  const [bad, setBad] = useState(null) // the field the server refused
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }))
    setBad(null)
    setError('')
  }
  const ready = form.restaurant.trim() && form.name.trim() && form.email.trim() && form.phone.trim()

  const submit = async (e) => {
    e.preventDefault()
    if (!ready || busy) return
    // Opened from disk there is no server to keep the registration
    if (window.location.protocol === 'file:') {
      setError(t('reg_failed'))
      return
    }
    setBusy(true)
    try {
      const code = await sendLead({ ...form, lang })
      if (!code) return navigate('/register/thanks', { replace: true, state: { registrationConfirmed: true } })
      if (FIELDS.some(([key]) => key === code)) setBad(code)
      else setError(t(code === 'too_many' ? 'reg_too_many' : 'reg_failed'))
    } catch {
      setError(t('reg_failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Frame>
      <Link to="/" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft size={16} aria-hidden="true" /> {t('thanks_back')}
      </Link>
      <h1 className="mt-2 font-display text-3xl font-semibold sm:text-4xl">{t('cta_register')}</h1>
      <p className="mt-2 text-lg text-muted-foreground">{t('reg_sub')}</p>
      <form method="post" onSubmit={submit} className="mt-7 space-y-4">
        {FIELDS.map(([key, autoComplete, type, required]) => (
          <label key={key} className="block">
            <span className="font-semibold">
              {t(`reg_${key}`)} {!required && <span className="font-normal text-muted-foreground">({t('reg_optional')})</span>}
            </span>
            <input
              value={form[key]}
              type={type}
              autoComplete={autoComplete}
              required={required}
              aria-invalid={bad === key}
              aria-describedby={bad === key ? `${key}-error` : undefined}
              onChange={(e) => set(key, e.target.value)}
              className="mt-1 h-12 w-full rounded-xl border border-border bg-white px-4 outline-none transition-shadow focus:border-primary focus:ring-4 focus:ring-primary/10"
            />
            {bad === key && (
              <span id={`${key}-error`} role="alert" className="mt-1 block text-sm font-semibold text-primary">
                {t(`reg_bad_${key}`)}
              </span>
            )}
          </label>
        ))}
        <label className="block">
          <span className="font-semibold">{t('reg_branches')}</span>
          <input
            type="number"
            min={1}
            max={500}
            inputMode="numeric"
            value={form.branches}
            onChange={(e) => set('branches', e.target.value)}
            className="tabular mt-1 h-12 w-28 rounded-xl border border-border bg-white px-4 outline-none transition-shadow focus:border-primary focus:ring-4 focus:ring-primary/10"
          />
        </label>
        {/* Left empty by people, who never see it */}
        <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" value={form.website} onChange={(e) => set('website', e.target.value)} />
        {error && (
          <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-semibold text-primary">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={!ready || busy}>
          {t('reg_request_call')} <ArrowRight size={18} aria-hidden="true" />
        </Button>
      </form>
    </Frame>
  )
}
