import { ArrowUp, ArrowUpRight, BriefcaseBusiness, Camera, Mail, Music2, Send } from 'lucide-react'
import { Logo } from './ui'
import { useLang } from '../lib/i18n'

export default function PublicFooter({ staff = false, standalone = false, tableGuest = false }) {
  const { t } = useLang()
  const infoPath = (slug) => standalone ? `/${slug}` : staff ? `/staff/${slug}` : `/${slug}`
  const marketingUrl = import.meta.env.VITE_MARKETING_URL || (import.meta.env.DEV ? 'http://localhost:5180' : 'https://rmg-wuk3.vercel.app')
  const email = import.meta.env.VITE_RMG_CONTACT_EMAIL
  const contacts = [
    { label: 'Instagram', href: import.meta.env.VITE_RMG_INSTAGRAM_URL, Icon: Camera },
    { label: 'Telegram', href: import.meta.env.VITE_RMG_TELEGRAM_URL, Icon: Send },
    { label: 'TikTok', href: import.meta.env.VITE_RMG_TIKTOK_URL, Icon: Music2 },
    { label: 'LinkedIn', href: import.meta.env.VITE_RMG_LINKEDIN_URL, Icon: BriefcaseBusiness },
    { label: t('footer_email_support'), href: email ? `mailto:${email}` : null, Icon: Mail },
  ]

  return (
    <footer className={`site-footer mt-auto border-t ${staff ? 'pb-24 lg:pb-0' : tableGuest ? 'pb-16 lg:pb-0' : ''}`}>
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-5">
          <div className="flex items-start justify-between gap-3 sm:contents">
            <div>
              <Logo to={staff ? '/staff' : '/'} light />
              <p className="mt-1.5 max-w-sm text-xs leading-5 text-muted-foreground">{t(staff ? 'footer_staff_tag' : 'footer_tag')}</p>
            </div>
            <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label={t('footer_back_top')} title={t('footer_back_top')} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 self-center rounded-full border border-white/15 px-3 text-xs font-semibold text-white transition hover:border-accent/60 hover:bg-white/[0.08] sm:col-start-2 sm:row-start-1">
              <ArrowUp size={14} aria-hidden="true" />{t('footer_back_top')}
            </button>
          </div>
          {!staff && <a href={marketingUrl} className="group flex min-h-12 items-center justify-between gap-2 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 transition hover:border-accent/60 hover:bg-white/[0.1] sm:max-w-md">
            <span><span className="block text-xs font-bold text-white">{t('footer_restaurant_signup')}</span><span className="mt-0.5 block max-w-md text-[11px] leading-4 text-muted-foreground">{t('footer_restaurant_value')}</span></span>
            <ArrowUpRight size={15} className="shrink-0 text-accent transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
          </a>}
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5" aria-label={t('footer_contact')}>
          {contacts.filter(({ href }) => href).map(({ label, href, Icon }) => <a key={label} href={href} aria-label={label} title={label} target={href.startsWith('http') ? '_blank' : undefined} rel={href.startsWith('http') ? 'noopener noreferrer' : undefined} className="inline-flex size-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-white transition hover:border-accent/60 hover:bg-white/[0.1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            <Icon size={16} className="text-accent" aria-hidden="true" />
          </a>)}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-t border-white/10 pt-3 text-xs">
          <a href={infoPath('help')} className="text-muted-foreground hover:text-white">{t('footer_help')}</a>
          <a href={infoPath('terms')} className="text-muted-foreground hover:text-white">{t('footer_terms')}</a>
          <a href={infoPath('privacy')} className="text-muted-foreground hover:text-white">{t('footer_privacy')}</a>
          {staff && <a href="/staff" className="text-muted-foreground hover:text-white">{t('footer_staff')}</a>}
        </div>
        <p className="mt-3 border-t border-white/10 pt-3 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} {t('footer_rights')}</p>
      </div>
    </footer>
  )
}
