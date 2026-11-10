import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, BookOpen, CircleHelp, ShieldCheck, Store } from 'lucide-react'
import { LangToggle, Logo } from '../components/ui'
import GuestAccountMenu from '../components/GuestAccountMenu'
import GuestThemeToggle, { useGuestTheme } from '../components/GuestThemeToggle'
import PublicFooter from '../components/PublicFooter'
import { useLang } from '../lib/i18n'

const content = {
  help: { icon: CircleHelp, title: 'help_title', intro: 'help_intro', sections: [['help_order_title', 'help_order'], ['help_account_title', 'help_account'], ['help_restaurant_title', 'help_restaurant']] },
  terms: { icon: BookOpen, title: 'terms_title', intro: 'terms_intro', sections: [['terms_orders_title', 'terms_orders'], ['terms_payments_title', 'terms_payments'], ['terms_service_title', 'terms_service']] },
  privacy: { icon: ShieldCheck, title: 'privacy_title', intro: 'privacy_intro', sections: [['privacy_data_title', 'privacy_data'], ['privacy_use_title', 'privacy_use'], ['privacy_control_title', 'privacy_control']] },
}

export default function SiteInfo({ staff = false, embedded = false }) {
  const { t } = useLang()
  const [darkTheme, toggleTheme] = useGuestTheme()
  const { pathname } = useLocation()
  const page = content[pathname.split('/').pop()] ?? content.help
  const Icon = page.icon
  return (
    <div className={`${staff ? 'staff' : `guest ${darkTheme ? 'guest-dark' : ''}`} ${embedded ? '' : 'flex min-h-dvh flex-col'}`}>
      {!embedded && <header className="glass sticky top-0 z-40 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Logo to={staff ? '/staff' : '/'} />
          <div className="flex items-center gap-2">{!staff && <GuestThemeToggle dark={darkTheme} onToggle={toggleTheme} />}<LangToggle />{!staff && <GuestAccountMenu />}</div>
        </div>
      </header>}
      <main className={`mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 ${embedded ? 'min-h-[60vh]' : 'flex-1'}`}>
        <Link to={staff ? '/staff' : '/'} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft size={17} />{t('nav_home')}</Link>
        <div className="mt-5 flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-xl bg-primary/10 text-primary"><Icon size={23} /></span><h1 className="font-display text-3xl font-bold">{t(page.title)}</h1></div>
        <p className="mt-4 text-lg text-muted-foreground">{t(page.intro)}</p>
        <div className="mt-8 space-y-4">
          {page.sections.map(([title, body]) => <section key={title} className="rounded-xl border border-border bg-white p-5"><h2 className="font-bold">{t(title)}</h2><p className="mt-2 text-muted-foreground">{t(body)}</p></section>)}
        </div>
        {pathname.endsWith('/help') && <Link to={staff ? '/staff' : '/restaurants'} className="mt-7 inline-flex min-h-11 items-center gap-2 font-semibold text-primary"><Store size={17} />{t(staff ? 'footer_staff' : 'footer_browse')}</Link>}
      </main>
      {!embedded && <PublicFooter staff={staff} />}
    </div>
  )
}
