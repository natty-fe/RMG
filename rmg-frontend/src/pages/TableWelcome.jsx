import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Button, LangToggle } from '../components/ui'
import GuestAccountMenu from '../components/GuestAccountMenu'
import PublicFooter from '../components/PublicFooter'
import { useLang } from '../lib/i18n'

// Shared, focused layout for the guest QR entry screens.
// `table`: the guest scanned a table's QR code, so nothing leads off this table
export function Stage({ back, table = false, children }) {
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
        <div className="flex items-center gap-2"><LangToggle className="text-foreground" />{!table && <GuestAccountMenu />}</div>
      </header>
      <main className="relative mx-auto flex w-full max-w-sm flex-1 flex-col items-center px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center">{children}</main>
      {!table && <PublicFooter />}
    </div>
  )
}

// Others at this table have ordered, so this phone needs the table's code to join them
export function TableCode({ onJoin }) {
  const { t } = useLang()
  const [code, setCode] = useState('')
  const [wrong, setWrong] = useState(false)
  return (
    <Stage table>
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
