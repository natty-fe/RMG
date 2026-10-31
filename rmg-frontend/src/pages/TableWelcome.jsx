import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, BellRing } from 'lucide-react'
import { Button, LangToggle } from '../components/ui'
import Avatar from '../components/Avatar'
import Mesob, { Tibeb } from '../components/Mesob'
import { useLang } from '../lib/i18n'
import { staffName } from '../lib/session'

const rise = (delay) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45, delay } })

// The dark stage shared by everything a guest sees before the menu
export function Stage({ back, children }) {
  const { t } = useLang()
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[#2b0a0a] text-white">
      <div className="absolute inset-x-0 top-0 h-2/3 bg-[radial-gradient(ellipse_at_top,#7f1d1d_0,transparent_70%)]" aria-hidden="true" />
      <div className="relative flex items-center justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        {back ? (
          <Link to={back} aria-label={t('nav_back')} className="grid h-11 w-11 place-items-center rounded-full bg-white/10 hover:bg-white/20">
            <ArrowLeft size={20} aria-hidden="true" />
          </Link>
        ) : (
          <span />
        )}
        <LangToggle className="text-foreground" />
      </div>
      <main className="relative mx-auto flex w-full max-w-sm flex-1 flex-col items-center px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center">{children}</main>
      <Tibeb className="relative" />
    </div>
  )
}

// What a guest sees right after scanning the table's QR code
export default function TableWelcome({ restaurantName, tableLabel, waiterId, canCall, called, onCall, onEnter }) {
  const { t } = useLang()
  return (
    <Stage back="/scan">
      <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 120, damping: 16 }} className="w-full max-w-[16rem] sm:max-w-[18rem]">
        <Mesob>
          <p className="leading-none">
            <span className="block text-xs font-bold uppercase tracking-[0.2em] text-[#a16207]">{t('menu_table')}</span>
            <span className="tabular mt-1 block font-display text-5xl font-extrabold sm:text-6xl">{tableLabel}</span>
          </p>
        </Mesob>
      </motion.div>

      <motion.p {...rise(0.25)} className="mt-6 font-semibold text-amber-300">
        {t('welcome_hello')}
      </motion.p>
      <motion.h1 {...rise(0.32)} className="mt-1 text-balance font-display text-3xl font-bold leading-tight">
        {restaurantName}
      </motion.h1>
      <motion.p {...rise(0.4)} className="mt-2 text-white/75">
        {t('welcome_sub')}
      </motion.p>

      {waiterId && staffName(waiterId) && (
        <motion.p {...rise(0.48)} className="mt-4 inline-flex items-center gap-2.5 rounded-full bg-white/10 py-1 pl-1 pr-4 text-sm">
          <Avatar staffId={waiterId} name={staffName(waiterId)} size={34} />
          <span>
            <b>{staffName(waiterId)}</b> · {t('your_waiter')}
          </span>
        </motion.p>
      )}

      <motion.div {...rise(0.55)} className="mt-auto w-full space-y-2 pt-7">
        <Button size="lg" className="w-full !bg-amber-400 !text-[#2b0a0a] hover:!bg-amber-300" onClick={onEnter}>
          {t('welcome_menu')} <ArrowRight size={20} aria-hidden="true" />
        </Button>
        {canCall &&
          (called ? (
            <p role="status" className="flex min-h-12 items-center justify-center gap-2 font-semibold text-amber-300">
              <BellRing size={17} aria-hidden="true" /> {t('call_sent')}
            </p>
          ) : (
            <button onClick={onCall} className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl font-semibold text-white/85 hover:bg-white/10">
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
      <div className="w-full max-w-[9rem] pt-4">
        <Mesob>
          <span className="tabular font-display text-2xl font-bold">····</span>
        </Mesob>
      </div>
      <form
        className="mt-7 w-full"
        onSubmit={async (e) => {
          e.preventDefault()
          setWrong((await onJoin(code)) === 'wrong')
          setCode('')
        }}
      >
        <h1 className="font-display text-2xl font-bold">{t('code_title')}</h1>
        <p className="mt-2 text-white/75">{t('code_sub')}</p>
        <input
          autoFocus
          inputMode="numeric"
          maxLength={4}
          aria-label={t('code_title')}
          aria-invalid={wrong}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          className="tabular mt-5 h-14 w-full rounded-2xl border-2 border-white/20 bg-white/10 text-center text-2xl tracking-[0.4em] text-white outline-none focus:border-amber-300"
        />
        {wrong && (
          <p role="alert" className="mt-2 text-sm font-semibold text-amber-300">
            {t('code_wrong')}
          </p>
        )}
        <Button type="submit" size="lg" className="mt-4 w-full !bg-amber-400 !text-[#2b0a0a] hover:!bg-amber-300" disabled={code.length < 4}>
          {t('code_join')}
        </Button>
      </form>
    </Stage>
  )
}
