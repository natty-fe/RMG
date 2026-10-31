import { Link } from 'react-router-dom'
import { Languages, UtensilsCrossed } from 'lucide-react'
import { useLang } from '../lib/i18n'

export function Logo({ to = '/', light = false, compact = false }) {
  const { t } = useLang()
  return (
    <Link to={to} className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center gap-2" aria-label={t('nav_home')}>
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-on-primary shadow-sm">
        <UtensilsCrossed size={18} aria-hidden="true" />
      </span>
      <span className={`font-display text-xl font-bold ${light ? 'text-white' : 'text-foreground'} ${compact ? 'hidden sm:inline' : ''}`}>
        Gebeta <span className="font-sans text-base font-semibold text-accent">ገበታ</span>
      </span>
    </Link>
  )
}

export function LangToggle({ className = '' }) {
  const { lang, setLang, t } = useLang()
  return (
    <div role="group" aria-label={t('set_language')} className={`inline-flex items-center clay-sm rounded-full p-1 ${className}`}>
      <Languages size={16} className="mx-1.5 text-muted-foreground" aria-hidden="true" />
      {[
        ['en', 'EN'],
        ['am', 'አማ'],
        ['om', 'OM'],
      ].map(([code, label]) => (
        <button
          key={code}
          onClick={() => setLang(code)}
          aria-pressed={lang === code}
          className={`min-h-11 min-w-11 cursor-pointer rounded-full px-3 text-sm font-semibold transition-colors duration-200 ${
            lang === code ? 'bg-foreground text-white' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

const variants = {
  primary: 'clay-btn bg-primary text-on-primary hover:bg-primary-hover',
  // Outlined so it is clearly a button, not a card
  secondary: 'clay-btn btn-secondary',
  ghost: 'border-2 border-transparent text-foreground underline-offset-4 hover:border-foreground/15 hover:bg-white/60',
  success: 'clay-btn bg-success text-white hover:brightness-110',
  dark: 'clay-btn bg-foreground text-white hover:bg-black',
}

export function Button({ as: Comp = 'button', variant = 'primary', size = 'md', className = '', ...props }) {
  const sizes = { sm: 'min-h-11 px-3.5 text-sm', md: 'min-h-12 px-5 text-base', lg: 'min-h-14 px-7 text-lg' }
  return (
    <Comp
      className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl font-semibold transition-all duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    />
  )
}

const statusStyles = {
  pending: 'bg-warning-soft text-warning',
  accepted: 'bg-info-soft text-info',
  preparing: 'bg-info-soft text-info',
  ready: 'bg-success-soft text-success',
  completed: 'bg-muted text-muted-foreground',
  rejected: 'bg-danger-soft text-primary',
  cancelled: 'bg-danger-soft text-primary',
}

export function StatusBadge({ status }) {
  const { t } = useLang()
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${statusStyles[status]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {t(`status_${status}`)}
    </span>
  )
}
