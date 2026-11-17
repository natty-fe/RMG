import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Star, ConciergeBell, MapPin, X } from 'lucide-react'
import { Button, LangToggle } from '../components/ui'
import GuestAccountMenu from '../components/GuestAccountMenu'
import GuestThemeToggle, { useGuestTheme } from '../components/GuestThemeToggle'
import PublicFooter from '../components/PublicFooter'
import { useLang } from '../lib/i18n'

// Shared, focused layout for the guest QR entry screens.
// `table`: the guest scanned a table's QR code, so nothing leads off this table
export function Stage({ back, table = false, children }) {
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
        <div className="flex items-center gap-2"><GuestThemeToggle dark={darkTheme} onToggle={toggleTheme} /><LangToggle className="text-foreground" />{!table && <GuestAccountMenu />}</div>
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
            disabled={!canCall || calling}
            onClick={async () => {
              setCalling(true)
              setCallError('')
              const result = await onCallToggle()
              if (result?.error) setCallError(result.error)
              setCalling(false)
            }}
          >
            <ConciergeBell size={18} aria-hidden="true" />
            {calling ? t('working') : waiterCalled ? t('waiter_cancel') : t('welcome_call')}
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
      <input autoFocus inputMode="numeric" maxLength={4} aria-label={t('code_title')} aria-invalid={wrong} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} className="tabular mt-5 h-16 w-full rounded-xl border border-border bg-white text-center text-3xl font-bold tracking-[0.45em] text-foreground outline-none focus:border-primary" />
      {wrong && <p role="alert" className="mt-2 text-sm font-semibold text-primary">{t('code_wrong')}</p>}
      <Button type="submit" size="lg" className="mt-4 w-full" disabled={code.length !== 4}>{t('code_join')}</Button>
    </form>
  </Stage>
}

// A QR scan starts a table visit only after the guest confirms they are seated here.
export function TableConfirm({ tableLabel, onContinue, onBrowse }) {
  const { t } = useLang()
  const bilingualButton = (english, amharic) => (
    <span className="flex flex-wrap items-center justify-center gap-x-2 text-sm sm:text-base">
      <span>{t(english)}</span><span aria-hidden="true">·</span><span lang="am" dir="auto">{t(amharic)}</span>
    </span>
  )
  return (
    <Stage table>
      <div className="mt-10 grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary"><span className="text-xl font-bold">{tableLabel}</span></div>
      <div className="mt-7 w-full">
        <h1 className="font-display text-xl font-bold sm:text-2xl">{t('table_confirm_title').replace('{table}', tableLabel)}</h1>
        <p lang="am" className="mt-1 text-lg font-semibold text-foreground" dir="auto">{t('table_confirm_title_am').replace('{table}', tableLabel)}</p>
        <Button className="mt-5 w-full" onClick={onContinue}>{bilingualButton('table_confirm_action_en', 'table_confirm_action_am')}</Button>
        <Button variant="secondary" className="mt-2 w-full" onClick={onBrowse}>{bilingualButton('table_confirm_browse_en', 'table_confirm_browse_am')}</Button>
      </div>
    </Stage>
  )
}

// Shown after a table QR visit has been verified, so the guest can find the language switch.
export function GuestLanguageHint({ onLeave }) {
  const { t } = useLang()
  const [confirmLeave, setConfirmLeave] = useState(false)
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
        <button type="button" onClick={() => setConfirmLeave(true)} aria-label={t('dismiss')} className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl border border-border bg-card px-3 text-sm text-muted-foreground hover:bg-muted"><X size={15} aria-hidden="true" />{t('dismiss')}</button>
      </div>
      {confirmLeave && <div className="fixed inset-0 z-[100] grid place-items-center bg-black/50 p-4" onClick={(event) => { if (event.target === event.currentTarget) setConfirmLeave(false) }}>
        <section role="alertdialog" aria-modal="true" aria-labelledby="guest-leave-title" aria-describedby="guest-leave-message" className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 text-foreground shadow-2xl">
          <h2 id="guest-leave-title" className="font-display text-xl font-bold">{t('guest_leave_title')}</h2>
          <p id="guest-leave-message" className="mt-2 text-sm leading-6 text-muted-foreground">{t('guest_leave_message')}</p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setConfirmLeave(false)}>{t('guest_leave_stay')}</Button>
            <Button variant="dark" onClick={() => { dismissHint(); onLeave?.() }}>{t('guest_leave_confirm')}</Button>
          </div>
        </section>
      </div>}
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
          <Button className="mt-5 w-full" onClick={() => onFinish(rating)}>{t('table_confirm_action')}</Button>
        )}
      </div>
    </div>
  )
}
