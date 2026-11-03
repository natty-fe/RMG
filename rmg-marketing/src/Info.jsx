import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, BookOpen, CircleHelp, ShieldCheck } from 'lucide-react'
import { Logo, LangToggle } from './components/ui'
import { useLang } from './lib/i18n'

const pages = {
  help: ['info_help_title', 'info_help_body', 'info_help_detail', CircleHelp],
  terms: ['info_terms_title', 'info_terms_body', 'info_terms_detail', BookOpen],
  privacy: ['info_privacy_title', 'info_privacy_body', 'info_privacy_detail', ShieldCheck],
}

export default function InfoPage() {
  const { t } = useLang()
  const slug = useLocation().pathname.split('/').pop()
  const [title, body, detail, Icon] = pages[slug] ?? pages.help
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="glass sticky top-0 z-40 rounded-none border-x-0 border-t-0"><div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6"><Logo /><LangToggle /></div></header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <Link to="/" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft size={17} />{t('nav_home')}</Link>
        <div className="mt-6 flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-xl bg-primary/10 text-primary"><Icon size={22} /></span><h1 className="font-display text-3xl font-bold">{t(title)}</h1></div>
        <p className="mt-4 text-lg text-muted-foreground">{t(body)}</p>
        <section className="mt-7 rounded-2xl border border-border bg-card p-5 sm:p-7"><p className="leading-relaxed text-muted-foreground">{t(detail)}</p><Link to="/register" className="mt-5 inline-flex min-h-11 items-center font-semibold text-primary">{t('cta_register')} →</Link></section>
      </main>
      <footer className="site-footer border-t"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm sm:px-6"><Logo /><nav aria-label={t('footer_nav')} className="flex flex-wrap gap-4 font-semibold"><Link to="/help">{t('footer_help')}</Link><Link to="/terms">{t('footer_terms')}</Link><Link to="/privacy">{t('footer_privacy')}</Link></nav></div></footer>
    </div>
  )
}
