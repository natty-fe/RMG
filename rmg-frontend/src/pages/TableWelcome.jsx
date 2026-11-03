import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, BellRing } from 'lucide-react'
import { Button, LangToggle } from '../components/ui'
import GuestAccountMenu from '../components/GuestAccountMenu'
import PublicFooter from '../components/PublicFooter'
import Avatar from '../components/Avatar'
import { useLang } from '../lib/i18n'
import { staffName } from '../lib/session'

const rise = (delay) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45, delay } })

// Shared, focused layout for the guest QR entry screens.
export function Stage({ back, children }) {
  const { t } = useLang()
  return (
    <div className="guest guest-stage relative flex min-h-dvh flex-col overflow-hidden">
      <header className="glass sticky top-0 z-40 flex items-center justify-between rounded-none border-x-0 border-t-0 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        {back ? (
          <Link to={back} aria-label={t('nav_back')} className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-card hover:bg-muted">
            <ArrowLeft size={20} aria-hidden="true" />
          </Link>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2"><LangToggle className="text-foreground" /><GuestAccountMenu /></div>
      </header>
      <main className="relative mx-auto flex w-full max-w-sm flex-1 flex-col items-center px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center">{children}</main>
      <PublicFooter />
    </div>
  )
}

// What a guest sees right after scanning the table's QR code
export default function TableWelcome({ restaurantName, tableLabel, waiterId, canCall, called, onCall, onEnter }) {
  const { t } = useLang()
  return (
    <Stage back="/scan">
      <motion.div {...rise(0.12)} className="mt-8 rounded-xl border border-border bg-card px-8 py-5 text-foreground">
        <span className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('menu_table')}</span>
        <span className="tabular mt-1 block text-4xl font-bold">{tableLabel}</span>
      </motion.div>

      <motion.p {...rise(0.25)} className="mt-6 font-semibold text-primary">
        {t('welcome_hello')}
      </motion.p>
      <motion.h1 {...rise(0.32)} className="mt-1 text-balance font-display text-3xl font-bold leading-tight">
        {restaurantName}
      </motion.h1>
      <motion.p {...rise(0.4)} className="mt-2 text-muted-foreground">
        {t('welcome_sub')}
      </motion.p>

      {waiterId && staffName(waiterId) && (
        <motion.p {...rise(0.48)} className="mt-4 inline-flex items-center gap-2.5 rounded-full border border-border bg-card py-1 pl-1 pr-4 text-sm">
          <Avatar staffId={waiterId} name={staffName(waiterId)} size={34} />
          <span>
            <b>{staffName(waiterId)}</b> · {t('your_waiter')}
          </span>
        </motion.p>
      )}

      <motion.div {...rise(0.55)} className="mt-auto w-full space-y-2 pt-7">
        <Button size="lg" className="w-full" onClick={onEnter}>
          {t('welcome_menu')} <ArrowRight size={20} aria-hidden="true" />
        </Button>
        {canCall &&
          (called ? (
            <p role="status" className="flex min-h-12 items-center justify-center gap-2 font-semibold text-primary">
              <BellRing size={17} aria-hidden="true" /> {t('call_sent')}
            </p>
          ) : (
            <button onClick={onCall} className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl font-semibold text-foreground hover:bg-muted">
              <BellRing size={17} aria-hidden="true" /> {t('welcome_call')}
            </button>
          ))}
      </motion.div>
    </Stage>
  )
}

// Others at this table have ordered, so this phone needs the table's code to join them
export function TableCode({ onJoin }) {
  const { t } = useLang()
  const [code, setCode] = useState('')
  const [wrong, setWrong] = useState(false)
  return (
    <Stage back="/scan">
      <div className="mt-8 grid h-14 w-14 place-items-center rounded-full bg-muted text-xl font-bold text-foreground"><span aria-hidden="true">#</span></div>
      <form
        className="mt-7 w-full"
        onSubmit={async (e) => {
          e.preventDefault()
          setWrong((await onJoin(code)) === 'wrong')
          setCode('')
        }}
      >
        <h1 className="font-display text-2xl font-bold">{t('code_title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('code_sub')}</p>
        <input
          autoFocus
          inputMode="numeric"
          maxLength={4}
          aria-label={t('code_title')}
          aria-invalid={wrong}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          className="tabular mt-5 h-14 w-full rounded-xl border border-border bg-white text-center text-2xl tracking-[0.4em] text-foreground outline-none focus:border-primary"
        />
        {wrong && (
          <p role="alert" className="mt-2 text-sm font-semibold text-primary">
            {t('code_wrong')}
          </p>
        )}
        <Button type="submit" size="lg" className="mt-4 w-full" disabled={code.length < 4}>
          {t('code_join')}
        </Button>
      </form>
    </Stage>
  )
}
