import { Link } from 'react-router-dom'
import { ArrowUpRight, Camera, Mail, Music2, Send } from 'lucide-react'
import { Logo } from './ui'
import { useLang } from '../lib/i18n'

export default function PublicFooter({ staff = false, standalone = false }) {
  const { t } = useLang()
  const infoPath = (slug) => standalone ? `/${slug}` : staff ? `/staff/${slug}` : `/${slug}`
  // Only a build that was told where the marketing site lives links to it
  const marketingUrl = import.meta.env.VITE_MARKETING_URL || (import.meta.env.DEV ? 'http://localhost:5180' : '')
  const email = import.meta.env.VITE_RMG_CONTACT_EMAIL
  const telegram = import.meta.env.VITE_RMG_TELEGRAM_URL
  const socials = [
    [import.meta.env.VITE_RMG_INSTAGRAM_URL, 'Instagram', Camera],
    [import.meta.env.VITE_RMG_TIKTOK_URL, 'TikTok', Music2],
  ]

  return (
    <footer className={`site-footer mt-auto border-t ${staff ? 'pb-24 lg:pb-0' : ''}`}>
      <div className="mx-auto max-w-6xl px-4 pb-10 pt-14 sm:px-6 sm:pt-16 lg:pb-12 lg:pt-20">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.35fr_0.8fr_0.9fr_1.2fr] lg:gap-12">
          <div>
            <Logo to={staff ? '/staff' : '/'} />
            <p className="mt-4 max-w-xs text-sm leading-6 text-muted-foreground">{t(staff ? 'footer_staff_tag' : 'footer_tag')}</p>
            <p className="mt-5 max-w-xs text-sm leading-6 text-muted-foreground">{t('footer_mission')}</p>
          </div>

          <nav aria-label={t('footer_nav')} className="flex flex-col items-start gap-1">
            <h2 className="mb-2 text-sm font-bold uppercase tracking-[0.12em] text-accent">{t('footer_explore')}</h2>
            {!staff && <Link to="/restaurants" className="inline-flex min-h-10 items-center text-sm hover:text-accent">{t('footer_browse')}</Link>}
            {!staff && marketingUrl && <a href={marketingUrl} className="inline-flex min-h-10 items-center text-sm font-semibold text-accent hover:underline">{t('footer_restaurant_signup')}</a>}
            {staff && <Link to="/staff" className="inline-flex min-h-10 items-center text-sm hover:text-accent">{t('footer_staff')}</Link>}
            <Link to={infoPath('help')} className="inline-flex min-h-10 items-center text-sm hover:text-accent">{t('footer_help')}</Link>
            <Link to={infoPath('terms')} className="inline-flex min-h-10 items-center text-sm hover:text-accent">{t('footer_terms')}</Link>
            <Link to={infoPath('privacy')} className="inline-flex min-h-10 items-center text-sm hover:text-accent">{t('footer_privacy')}</Link>
          </nav>

          <div>
            <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.12em] text-accent">{t('footer_contact')}</h2>
            <p className="mb-4 text-sm leading-6 text-muted-foreground">{t('footer_contact_sub')}</p>
            <div className="flex flex-col gap-2">
              <a href={email ? `mailto:${email}` : infoPath('help')} className="inline-flex min-h-11 items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm hover:border-accent/50 hover:bg-white/[0.08]">
                <Mail size={17} className="text-accent" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{email || t('footer_email_support')}</span>
                <ArrowUpRight size={15} className="text-muted-foreground" aria-hidden="true" />
              </a>
              <a href={telegram || infoPath('help')} target={telegram ? '_blank' : undefined} rel={telegram ? 'noreferrer' : undefined} className="inline-flex min-h-11 items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm hover:border-accent/50 hover:bg-white/[0.08]">
                <Send size={17} className="text-accent" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{telegram ? t('footer_telegram') : t('footer_telegram_support')}</span>
                <ArrowUpRight size={15} className="text-muted-foreground" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div>
            <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.12em] text-accent">{t('footer_follow')}</h2>
            <p className="mb-4 text-sm leading-6 text-muted-foreground">{t('footer_follow_sub')}</p>
            <div className="flex flex-wrap gap-2">
              {socials.map(([href, label, Icon]) => {
                return href ? <a key={label} href={href} target="_blank" rel="noreferrer" aria-label={label} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm font-semibold hover:border-accent/50 hover:bg-white/[0.08]"><Icon size={17} className="text-accent" aria-hidden="true" />{label}<ArrowUpRight size={14} className="text-muted-foreground" aria-hidden="true" /></a> : <span key={label} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-muted-foreground"><Icon size={17} className="text-accent" aria-hidden="true" />{label}</span>
              })}
            </div>
          </div>
        </div>
      </div>
      <div className="border-t border-white/10 px-4 py-4 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} {t('footer_rights')}</div>
    </footer>
  )
}
