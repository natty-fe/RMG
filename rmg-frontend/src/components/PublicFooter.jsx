import { ArrowUp, ArrowUpRight, BriefcaseBusiness, Camera, Mail, Music2, Send } from 'lucide-react'
import { Logo } from './ui'
import { useLang } from '../lib/i18n'

export default function PublicFooter({ staff = false, standalone = false, tableGuest = false }) {
  const { t } = useLang()
  const infoPath = (slug) => standalone ? `/${slug}` : staff ? `/staff/${slug}` : `/${slug}`
  const marketingUrl = import.meta.env.VITE_MARKETING_URL || (import.meta.env.DEV ? 'http://localhost:5180' : 'https://rmg-wuk3.vercel.app')
  const email = import.meta.env.VITE_RMG_CONTACT_EMAIL
  const contacts = [
    { label: 'Instagram', href: import.meta.env.VITE_RMG_INSTAGRAM_URL || marketingUrl, Icon: Camera },
    { label: 'Telegram', href: import.meta.env.VITE_RMG_TELEGRAM_URL || marketingUrl, Icon: Send },
    { label: 'TikTok', href: import.meta.env.VITE_RMG_TIKTOK_URL || marketingUrl, Icon: Music2 },
    { label: 'LinkedIn', href: import.meta.env.VITE_RMG_LINKEDIN_URL || marketingUrl, Icon: BriefcaseBusiness },
    { label: t('footer_email_support'), href: email ? `mailto:${email}` : null, Icon: Mail },
  ]

  return (
    <footer className={`site-footer mt-auto border-t ${staff || tableGuest ? 'pb-24 lg:pb-0' : ''}`}>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="grid gap-6 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <Logo to={staff ? '/staff' : '/'} light />
            <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">{t(staff ? 'footer_staff_tag' : 'footer_tag')}</p>
          </div>
          {!staff && <a href={marketingUrl} className="group flex min-h-16 items-center justify-between gap-3 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 transition hover:border-accent/60 hover:bg-white/[0.1] sm:max-w-lg">
            <span><span className="block text-sm font-bold text-white">{t('footer_restaurant_signup')}</span><span className="mt-0.5 block max-w-md text-xs leading-4 text-muted-foreground">{t('footer_restaurant_value')}</span></span>
            <ArrowUpRight size={17} className="shrink-0 text-accent transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
          </a>}
        </div>

        <div className="mt-6 flex flex-wrap gap-2" aria-label={t('footer_contact')}>
          {contacts.map(({ label, href, Icon }) => <a key={label} href={href || infoPath('help')} aria-label={label} title={label} target={href?.startsWith('http') ? '_blank' : undefined} rel={href?.startsWith('http') ? 'noopener noreferrer' : undefined} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 text-xs font-semibold text-white transition hover:border-accent/60 hover:bg-white/[0.1]">
            <Icon size={15} className="text-accent" aria-hidden="true" />{label}{href?.startsWith('http') && <ArrowUpRight size={11} className="text-muted-foreground" aria-hidden="true" />}
          </a>)}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-4 text-sm">
          <a href={infoPath('help')} className="text-muted-foreground hover:text-white">{t('footer_help')}</a>
          <a href={infoPath('terms')} className="text-muted-foreground hover:text-white">{t('footer_terms')}</a>
          <a href={infoPath('privacy')} className="text-muted-foreground hover:text-white">{t('footer_privacy')}</a>
          {staff && <a href="/staff" className="text-muted-foreground hover:text-white">{t('footer_staff')}</a>}
          <span className="ml-auto text-xs text-muted-foreground">© {new Date().getFullYear()} {t('footer_rights')}</span>
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label={t('footer_back_top')} title={t('footer_back_top')} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/15 px-3 text-sm font-semibold text-white transition hover:border-accent/60 hover:bg-white/[0.08]">
            <ArrowUp size={16} aria-hidden="true" />{t('footer_back_top')}
          </button>
        </div>
      </div>
    </footer>
  )
}
