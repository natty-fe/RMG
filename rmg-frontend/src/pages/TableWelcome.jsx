import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Star, ConciergeBell, MapPin, X } from 'lucide-react'
import { Button, LangToggle } from '../components/ui'
import GuestAccountMenu from '../components/GuestAccountMenu'
import GuestThemeToggle, { useGuestTheme } from '../components/GuestThemeToggle'
import PublicFooter from '../components/PublicFooter'
import { useLang } from '../lib/i18n'

// Shared, focused layout for the guest QR entry screens.
// `table`: the guest scanned a table's QR code, so nothing leads off this table
export function Stage({ back, table = false, hideHeaderLanguage = false, children }) {
  const { t } = useLang()
  const [darkTheme, toggleTheme] = useGuestTheme()
  return (
    <div className={`guest guest-stage relative flex min-h-dvh flex-col overflow-hidden ${darkTheme ? 'guest-dark' : ''}`}>
      <header className="glass sticky top-0 z-40 flex items-center justify-between rounded-none border-x-0 border-t-0 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        {back ? (
          <Link to={back} aria-label={t('nav_back')} className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-card hover:bg-muted">
            <ArrowLeft size={20} aria-hidden="true" />
          </Link>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2"><GuestThemeToggle dark={darkTheme} onToggle={toggleTheme} />{!hideHeaderLanguage && <LangToggle className="text-foreground" />}{!table && <GuestAccountMenu />}</div>
      </header>
      <main className="relative mx-auto flex w-full max-w-sm flex-1 flex-col items-center px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center">{children}</main>
      {!table && <PublicFooter />}
    </div>
  )
}

export function VisitExpired({ tableLabel, waiterCalled = false, canCall = true, onCallToggle }) {
  const { t } = useLang()
  const [calling, setCalling] = useState(false)
  const [callError, setCallError] = useState('')
  return (
    <Stage table>
      <div className="mt-8 grid h-14 w-14 place-items-center rounded-full bg-muted text-xl font-bold text-foreground"><span aria-hidden="true">#</span></div>
      <p className="mt-3 rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">{t('menu_table')} {tableLabel}</p>
      <div className="mt-7 w-full">
        <h1 className="font-display text-2xl font-bold">{t('visit_expired_title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('visit_expired_sub')}</p>
      </div>
      {onCallToggle && (
        <div className="mt-5 w-full border-t border-border pt-4">
          {waiterCalled && <p role="status" className="mb-2 text-sm font-semibold text-success">{t('waiter_called')}</p>}
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            disabled={!canCall || calling || waiterCalled}
            onClick={async () => {
              setCalling(true)
              setCallError('')
              const result = await onCallToggle()
              if (result?.error) setCallError(result.error)
              setCalling(false)
            }}
          >
            <ConciergeBell size={18} aria-hidden="true" />
            {calling ? t('working') : waiterCalled ? t('waiter_call_wait') : t('welcome_call')}
          </Button>
          {callError && <p role="alert" className="mt-2 text-left text-sm font-semibold text-red-800">{callError}</p>}
        </div>
      )}
    </Stage>
  )
}

export function TableCode({ tableLabel, onJoin }) {
  const { t } = useLang()
  const [code, setCode] = useState('')
  const [wrong, setWrong] = useState(false)
  return <Stage table>
    <div className="mt-8 inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-primary"><span className="grid h-9 w-9 place-items-center rounded-full bg-white text-lg font-extrabold">{tableLabel}</span><span className="font-bold">{t('menu_table')}</span></div>
    <section className="mt-6 w-full rounded-2xl border border-primary/20 bg-primary/5 p-4 text-left">
      <h1 className="font-display text-xl font-bold">{t('code_separate')}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t('code_separate_help')}</p>
      <Button type="button" variant="secondary" size="lg" className="mt-4 w-full border-2 shadow-sm hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" onClick={() => onJoin(null, true)}>{t('code_separate')}<ArrowRight size={18} aria-hidden="true" /></Button>
    </section>
    <form className="mt-7 w-full" onSubmit={async (event) => {
      event.preventDefault()
      const result = await onJoin(code)
      setWrong(result === 'wrong')
      setCode('')
    }}>
      <h1 className="font-display text-2xl font-bold">{t('code_title')}</h1>
      <p className="mt-2 text-muted-foreground">{t('code_sub')}</p>
      <div role="note" className="mt-4 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-left text-sm font-semibold text-foreground">
        <MapPin size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
        <p>{t('code_find_location')}</p>
      </div>
      <input autoFocus inputMode="numeric" maxLength={4} aria-label={t('code_title')} aria-invalid={wrong} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} className="tabular mt-5 h-16 w-full rounded-xl border-2 border-border bg-white text-center text-3xl font-bold tracking-[0.45em] text-foreground shadow-sm outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/15" />
      {wrong && <p role="alert" className="mt-2 text-sm font-semibold text-primary">{t('code_wrong')}</p>}
      <Button type="submit" size="lg" className="mt-4 w-full shadow-md hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" disabled={code.length !== 4}>{t('code_join')}<ArrowRight size={18} aria-hidden="true" /></Button>
    </form>
  </Stage>
}

// A QR scan starts a table visit only after the guest confirms they are seated here.
export function TableConfirm({ tableLabel, restaurantTo, onContinue }) {
  const { t } = useLang()
  const [joining, setJoining] = useState(false)
  const [code, setCode] = useState('')
  const [wrong, setWrong] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  return (
    <Stage table hideHeaderLanguage>
      <div className="mt-10 grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary"><span className="text-xl font-bold">{tableLabel}</span></div>
      <div className="mt-7 w-full">
        <h1 className="font-display text-xl font-bold sm:text-2xl">{t('table_confirm_title').replace('{table}', tableLabel)}</h1>
        <Button className="table-confirm-action mt-5 w-full shadow-md hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" disabled={submitting} onClick={async () => {
          setSubmitting(true)
          await onContinue(true)
          setSubmitting(false)
        }}>
          <span>{t('confirm_start_order')}</span>
          <ArrowRight size={18} aria-hidden="true" />
        </Button>
        <p className="mt-3 text-sm text-muted-foreground">{t('table_confirm_order_later')}</p>
        <section className="mt-5 rounded-2xl border border-border bg-card p-4 text-left">
          <button type="button" aria-expanded={joining} disabled={submitting} onClick={() => { setJoining((value) => !value); setWrong(false) }} className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border-2 border-primary/15 bg-primary/5 px-4 text-left font-bold text-primary shadow-sm transition hover:border-primary/30 hover:bg-primary/10 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60">
            <span>{t('confirm_join_party')}</span><span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full bg-white text-lg text-primary shadow-sm">{joining ? '−' : '+'}</span>
          </button>
          {joining && <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={async (event) => {
            event.preventDefault()
            if (code.length !== 4 || submitting) return
            setSubmitting(true)
            try {
              const result = await onContinue(false, code)
              setWrong(result === 'wrong')
            } finally {
              setSubmitting(false)
            }
          }}>
            <label className="w-full text-xs font-semibold text-muted-foreground" htmlFor="table-party-code">{t('party_join_code')}</label>
            <input id="table-party-code" placeholder="····" inputMode="numeric" maxLength={4} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} className="h-12 min-w-0 flex-1 rounded-xl border-2 border-border bg-white px-3 text-center font-bold tracking-[0.3em] text-foreground shadow-sm outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/15" />
            <Button type="submit" disabled={code.length !== 4 || submitting} className="shadow-sm hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">{t('code_join')}<ArrowRight size={16} aria-hidden="true" /></Button>
            {wrong && <p role="alert" className="w-full text-sm font-semibold text-red-700">{t('code_wrong')}</p>}
          </form>}
        </section>
        <Link to={restaurantTo} className="mt-4 inline-flex min-h-10 items-center text-sm font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground">{t('table_confirm_wrong')}</Link>
        <div className="mt-5 flex items-center justify-center gap-3 border-t border-border pt-4">
          <span lang="am" dir="auto" className="text-sm font-semibold text-muted-foreground">ቋንቋ ለመቀየር</span>
          <LangToggle />
        </div>
      </div>
    </Stage>
  )
}

// Shown after a table QR visit has been verified, so the guest can find the language switch.
export function GuestLanguageHint() {
  const { t } = useLang()
  const [visible, setVisible] = useState(() => {
    try { return sessionStorage.getItem('rmg-language-hint-dismissed') !== '1' } catch { return true }
  })
  if (!visible) return null
  const dismissHint = () => {
    try { sessionStorage.setItem('rmg-language-hint-dismissed', '1') } catch { /* Keep the hint dismissible without storage. */ }
    setVisible(false)
  }
  return (
    <>
      <div className="mx-auto mt-3 flex max-w-[1600px] items-start gap-3 px-4 sm:px-6" role="status">
        <p lang="am" dir="auto" className="flex-1 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-foreground">{t('guest_language_hint_am')}</p>
        <button type="button" onClick={dismissHint} aria-label={t('dismiss')} className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl border border-border bg-card px-3 text-sm text-muted-foreground hover:bg-muted"><X size={15} aria-hidden="true" />{t('dismiss')}</button>
      </div>
    </>
  )
}

// Ask for a quick rating after the restaurant closes the guest's paid table visit.
export function TableRating({ onFinish }) {
  const { t } = useLang()
  const [rating, setRating] = useState(0)
  const [submitted, setSubmitted] = useState(false)

  return (
    <div>
      <div className="grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary"><Star size={24} fill="currentColor" aria-hidden="true" /></div>
      <div className="mt-4">
        <h2 className="font-display text-xl font-bold">{submitted ? t('rating_thanks') : t('rating_title')}</h2>
        {!submitted && <p className="mt-2 text-sm text-muted-foreground">{t('rating_sub')}</p>}
        {!submitted ? (
          <>
            <div className="mt-5 flex justify-center gap-2" role="group" aria-label={t('rating_title')}>
              {[1, 2, 3, 4, 5].map((value) => (
                <button key={value} type="button" onClick={() => { setRating(value); setSubmitted(true) }} aria-label={`${value} ${t('rating_stars')}`} className="grid h-12 w-12 cursor-pointer place-items-center rounded-xl text-amber-500 transition-colors hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                  <Star size={27} fill={rating >= value ? 'currentColor' : 'none'} aria-hidden="true" />
                </button>
              ))}
            </div>
            <Button variant="secondary" className="mt-4 w-full" onClick={onFinish}>{t('rating_skip')}</Button>
          </>
        ) : (
          <Button className="mt-5 w-full" onClick={() => onFinish(rating)}>{t('rating_continue')}</Button>
        )}
      </div>
    </div>
  )
}
