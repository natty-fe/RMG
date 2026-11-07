import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronDown, Languages, UtensilsCrossed } from 'lucide-react'
import { useLang } from '../lib/i18n'

export function Logo({ to = '/' }) {
  const { t } = useLang()
  return (
    <Link to={to} className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center gap-2" aria-label={t('nav_home')}>
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-on-primary">
        <UtensilsCrossed size={18} aria-hidden="true" />
      </span>
      <span className="font-display text-xl font-semibold tracking-tight">RMG</span>
    </Link>
  )
}

export function LangToggle({ className = '' }) {
  const { lang, setLang, t } = useLang()
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const options = [
    ['en', 'EN', 'English'],
    ['am', '\u12a0\u121b', '\u12a0\u121b\u122d\u129b'],
    ['om', 'OM', 'Afaan Oromo'],
  ]
  const current = options.find(([code]) => code === lang) ?? options[0]

  useEffect(() => {
    if (!open) return undefined
    const closeOutside = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div ref={root} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={`${t('set_language')}: ${current[2]}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-border bg-white/90 px-3 text-sm font-semibold text-foreground transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <Languages size={16} aria-hidden="true" />
        <span>{current[1]}</span>
        <ChevronDown size={15} aria-hidden="true" className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div role="menu" aria-label={t('set_language')} className="absolute right-0 top-full z-50 mt-2 min-w-40 rounded-xl border border-border bg-white p-1 shadow-lg">
          {options.map(([code, , label]) => (
            <button
              key={code}
              type="button"
              role="menuitemradio"
              aria-checked={lang === code}
              onClick={() => { setLang(code); setOpen(false) }}
              className={`flex min-h-9 w-full cursor-pointer items-center justify-between rounded-lg px-3 text-left text-sm transition-colors ${lang === code ? 'bg-muted font-semibold text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
            >
              <span>{label}</span>
              {lang === code && <Check size={15} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const variants = {
  primary: 'border border-primary bg-primary text-on-primary hover:border-primary-hover hover:bg-primary-hover',
  secondary: 'btn-secondary',
  ghost: 'border border-transparent text-foreground underline-offset-4 hover:border-foreground/15 hover:bg-white/60',
  success: 'border border-success bg-success text-white hover:brightness-110',
  dark: 'border border-foreground bg-foreground text-white hover:bg-black',
}

export function Button({ as: Comp = 'button', variant = 'primary', size = 'md', className = '', ...props }) {
  const sizes = { sm: 'min-h-10 px-3.5 text-sm', md: 'min-h-11 px-5 text-base', lg: 'min-h-13 px-7 text-lg' }
  return (
    <Comp
      className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`}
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
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[status]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {t(`status_${status}`)}
    </span>
  )
}
