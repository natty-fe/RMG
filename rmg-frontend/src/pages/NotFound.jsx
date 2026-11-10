import { Link } from 'react-router-dom'
import { Button, LangToggle, Logo } from '../components/ui'
import GuestAccountMenu from '../components/GuestAccountMenu'
import { useLang } from '../lib/i18n'
import PublicFooter from '../components/PublicFooter'
import GuestThemeToggle, { useGuestTheme } from '../components/GuestThemeToggle'

export default function NotFound() {
  const { t } = useLang()
  const [darkTheme, toggleTheme] = useGuestTheme()
  return (
    <div className={`guest ${darkTheme ? 'guest-dark' : ''} flex min-h-dvh flex-col`}>
      <header className="glass sticky top-0 z-40 rounded-none border-x-0 border-t-0 px-4 py-2"><div className="mx-auto flex min-h-12 max-w-6xl items-center justify-between"><Logo /><div className="flex items-center gap-2"><GuestThemeToggle dark={darkTheme} onToggle={toggleTheme} /><LangToggle /><GuestAccountMenu /></div></div></header>
      <main className="grid flex-1 place-items-center px-4 text-center">
      <div className="max-w-sm">
        <p className="font-display text-6xl font-bold tracking-tight text-primary" aria-label="404">404</p>
        <h1 className="mt-2 font-display text-2xl font-bold">{t('nf_title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('nf_sub')}</p>
        <Button as={Link} to="/" className="mt-6">
          {t('nf_home')}
        </Button>
      </div>
      </main>
      <PublicFooter />
    </div>
  )
}
