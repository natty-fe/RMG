import { useEffect, useState } from 'react'
import { Check, Eye, EyeOff, KeyRound, Loader2, Mail, UserRound } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { getSession, updateSessionProfile } from '../lib/session'
import * as backend from '../lib/odoo'

const INPUT = 'clay-inset h-11 w-full rounded-xl border-0 px-3 text-sm outline-none focus:ring-4 focus:ring-primary/15'

// The same rules the server checks, so mistakes show before anything is sent
export function passwordProblem(next, { current, staffId }) {
  if (next.length < 6) return 'acc_pw_short'
  if (next.length > 72) return 'acc_pw_long'
  const lowered = next.toLowerCase()
  const id = staffId?.toLowerCase() || ''
  if (id && (lowered.includes(id) || lowered.includes(id.replace('-', '')))) return 'acc_pw_id'
  const common = new Set(['password', 'password123', 'password1234', 'passw0rd123', '1234567890', '0123456789', '1234512345', '0987654321', '1111111111', '0000000000', 'qwertyuiop', 'qwerty1234', 'qwerty12345', '1q2w3e4r5t', 'asdfghjkl1', 'iloveyou12', 'letmein123', 'welcome123', 'welcome1234', 'admin12345', 'administrator', 'abcdefghij', 'changeme123', 'ethiopia123', 'ethiopia1234', 'addisababa', 'addisababa1', 'habesha123', 'habesha1234', 'gebeta1234', 'gebeta12345', 'rmg1234567', 'demo123456', 'demo1234567', 'restaurant', 'restaurant1', 'manager123', 'manager1234', 'waiter1234', 'kitchen123', 'cashier123', 'staff12345'])
  if (/^(.)\1+$/.test(lowered) || common.has(lowered)) return 'acc_pw_weak'
  if (current && next === current) return 'acc_pw_same'
  return null
}

function Status({ state }) {
  const { t } = useLang()
  if (!state) return null
  if (state === 'busy') return <Loader2 size={16} className="animate-spin text-muted-foreground" aria-label={t('acc_saving')} />
  if (state === 'saved')
    return (
      <p role="status" className="flex items-center gap-1 text-sm font-semibold text-success">
        <Check size={15} aria-hidden="true" /> {t('acc_saved')}
      </p>
    )
  return (
    <p role="alert" className="text-sm font-semibold text-danger">
      {state}
    </p>
  )
}

function NameForm() {
  const { t } = useLang()
  const session = getSession()
  const [name, setName] = useState(session?.name ?? '')
  const [state, setState] = useState(null)
  const clean = name.trim().replace(/\s+/g, ' ')
  const save = async (e) => {
    e.preventDefault()
    if (!clean || clean.length > 60) return setState(t('acc_name_bad'))
    if (!backend.updateMyName) return setState(t('acc_unavailable'))
    setState('busy')
    try {
      const answer = await backend.updateMyName(clean)
      updateSessionProfile({ name: answer?.name ?? clean })
      setState('saved')
    } catch (err) {
      setState(err.message || t('acc_failed'))
    }
  }
  return (
    <form onSubmit={save} className="space-y-2">
      <label className="block text-sm font-semibold" htmlFor="acc-name">
        {t('acc_name')}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input id="acc-name" value={name} maxLength={60} autoComplete="name" onChange={(e) => (setName(e.target.value), setState(null))} className={`${INPUT} min-w-0 flex-1`} />
        <button type="submit" disabled={state === 'busy' || clean === session?.name} className="inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50">
          {t('acc_name_save')}
        </button>
      </div>
      <Status state={state} />
    </form>
  )
}

function PasswordForm() {
  const { t } = useLang()
  const session = getSession()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [show, setShow] = useState(false)
  const [state, setState] = useState(null)
  const problem = next ? passwordProblem(next, { current, staffId: session?.id }) : null
  const mismatch = again && again !== next
  const save = async (e) => {
    e.preventDefault()
    if (!current) return setState(t('acc_pw_need_current'))
    if (problem) return setState(t(problem))
    if (next !== again) return setState(t('acc_pw_mismatch'))
    if (!backend.changePassword) return setState(t('acc_unavailable'))
    setState('busy')
    try {
      await backend.changePassword(current, next)
      setCurrent('')
      setNext('')
      setAgain('')
      setState('saved')
    } catch (err) {
      setState(err.message || t('acc_failed'))
    }
  }
  const field = (id, label, value, set, auto) => (
    <div>
      <label className="block text-sm font-semibold" htmlFor={id}>
        {label}
      </label>
      <input id={id} type={show ? 'text' : 'password'} value={value} autoComplete={auto} required={id !== 'acc-current'} minLength={id === 'acc-next' || id === 'acc-again' ? 6 : undefined} maxLength={id === 'acc-next' || id === 'acc-again' ? 72 : 128} onChange={(e) => (set(e.target.value), setState(null))} className={`${INPUT} mt-1`} />
    </div>
  )
  return (
    <form onSubmit={save} className="space-y-3">
      {field('acc-current', t('acc_pw_current'), current, setCurrent, 'current-password')}
      <div className="grid gap-3 sm:grid-cols-2">
        {field('acc-next', t('acc_pw_new'), next, setNext, 'new-password')}
        {field('acc-again', t('acc_pw_again'), again, setAgain, 'new-password')}
      </div>
      <ul className="space-y-0.5 text-xs text-muted-foreground">
        <li className={next && next.length >= 12 ? 'text-success' : ''}>• {t('acc_pw_rule_len')}</li>
        <li>• {t('acc_pw_rule_id')}</li>
        {mismatch && <li className="font-semibold text-danger">• {t('acc_pw_mismatch')}</li>}
        {problem && next.length >= 12 && <li className="font-semibold text-danger">• {t(problem)}</li>}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={state === 'busy' || !current || !next || !again || Boolean(problem) || Boolean(mismatch)} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50">
          <KeyRound size={16} aria-hidden="true" /> {t('acc_pw_save')}
        </button>
        <button type="button" onClick={() => setShow((s) => !s)} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm text-muted-foreground hover:bg-muted">
          {show ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />} {t(show ? 'acc_pw_hide' : 'acc_pw_show')}
        </button>
        <Status state={state} />
      </div>
    </form>
  )
}

function ManagerRecoveryEmail() {
  const session = getSession()
  const [email, setEmail] = useState('')
  const [challengeId, setChallengeId] = useState('')
  const [code, setCode] = useState('')
  const [state, setState] = useState(null)
  const eligible = session?.roles?.some((role) => role === 'manager' || role === 'owner')
  useEffect(() => { if (eligible && backend.managerEmailStatus) backend.managerEmailStatus().then((answer) => { setEmail(answer.email || ''); if (answer.verified) setState('verified') }).catch(() => {}) }, [eligible])
  if (!eligible || !backend.backendOn) return null
  const send = async (event) => { event.preventDefault(); setState('busy'); try { const answer = await backend.startManagerEmailVerification(email); setChallengeId(answer.challengeId); setState('sent') } catch (error) { setState(error.message) } }
  const verify = async (event) => { event.preventDefault(); setState('busy'); try { await backend.finishManagerEmailVerification(challengeId, code); setState('verified') } catch (error) { setState(error.message) } }
  return <><hr className="my-5 border-border" /><section><h3 className="flex items-center gap-2 text-sm font-bold"><Mail size={16} className="text-primary" aria-hidden="true" /> Manager/owner recovery email</h3><p className="mt-1 text-sm text-muted-foreground">A verified personal or work email lets you sign in and reset a forgotten password.</p>{state === 'verified' ? <p className="mt-3 rounded-xl bg-success-soft p-3 text-sm font-semibold text-success">Email verified: {email}</p> : <>{state === 'sent' ? <form onSubmit={verify} className="mt-3 flex flex-wrap gap-2"><input required inputMode="numeric" maxLength={6} placeholder="Six-digit code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} className={`${INPUT} min-w-48 flex-1`} /><button className="rounded-xl bg-primary px-4 text-sm font-semibold text-white" disabled={code.length !== 6}>Verify email</button></form> : <form onSubmit={send} className="mt-3 flex flex-wrap gap-2"><input required type="email" placeholder="you@example.com" value={email} onChange={(event) => { setEmail(event.target.value); setState(null) }} className={`${INPUT} min-w-48 flex-1`} /><button className="rounded-xl bg-primary px-4 text-sm font-semibold text-white" disabled={state === 'busy'}>Send verification code</button></form>}<Status state={state === 'sent' ? 'saved' : state} /></>}</section></>
}

// A staff member's own account: their name, and their password
export default function AccountCard() {
  const { t } = useLang()
  return (
    <section className="clay p-4 sm:p-5">
      <h2 className="flex items-center gap-2 font-bold">
        <UserRound size={18} className="text-primary" aria-hidden="true" /> {t('acc_title')}
      </h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{t('acc_desc')}</p>
      <div className="mt-4">
        <NameForm />
      </div>
      <hr className="my-5 border-border" />
      <h3 className="flex items-center gap-2 text-sm font-bold">
        <KeyRound size={16} className="text-primary" aria-hidden="true" /> {t('acc_pw_title')}
      </h3>
      <div className="mt-3">
        <PasswordForm />
      </div>
      <ManagerRecoveryEmail />
    </section>
  )
}
