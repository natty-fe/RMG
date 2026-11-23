import { Link } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Languages, UtensilsCrossed } from 'lucide-react'
import { useLang } from '../lib/i18n'

// to={null} shows the logo without a link (a guest at a table has nowhere else to go)
export function Logo({ to = '/', light = false, compact = false }) {
  const { t } = useLang()
  const Box = to === null ? 'span' : Link
  return (
    <Box {...(to !== null && { to, 'aria-label': t('nav_home') })} className={`flex min-h-11 min-w-11 shrink-0 items-center gap-2 ${to !== null ? 'cursor-pointer' : ''}`}>
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-on-primary shadow-sm">
        <UtensilsCrossed size={18} aria-hidden="true" />
      </span>
      <span className={`font-display text-xl font-bold tracking-tight ${light ? 'text-white' : 'text-foreground'} ${compact ? 'hidden sm:inline' : ''}`}>RMG</span>
    </Box>
  )
}

export function LangToggle({ className = '', compact = false }) {
  const { lang, setLang, t } = useLang()
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const languages = [
    ['en', 'English', 'EN'],
    ['am', 'አማርኛ', 'AM'],
    ['om', 'Afaan Oromoo', 'OM'],
  ]

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={root} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={t('set_language')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex cursor-pointer items-center justify-center rounded-lg border border-border bg-white/60 font-semibold text-foreground hover:bg-white ${compact ? 'h-8 gap-0.5 px-1.5 text-[0.7rem]' : 'h-11 gap-2 px-3 text-sm'}`}
      >
        <Languages size={compact ? 13 : 17} aria-hidden="true" />
        <span>{languages.find(([code]) => code === lang)?.[2] ?? 'EN'}</span>
        <ChevronDown size={compact ? 11 : 15} aria-hidden="true" className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div role="menu" aria-label={t('set_language')} className={`absolute right-0 top-full z-[60] mt-2 rounded-xl border border-border bg-white text-foreground shadow-lg ${compact ? 'min-w-36 p-1' : 'min-w-48 p-1.5'}`}>
          {languages.map(([code, label]) => (
            <button
              key={code}
              type="button"
              role="menuitemradio"
              aria-checked={lang === code}
              onClick={() => { setLang(code); setOpen(false) }}
              className={`flex w-full cursor-pointer items-center justify-between rounded-lg text-left font-semibold hover:bg-muted ${compact ? 'min-h-8 gap-2 px-2 text-xs' : 'min-h-11 gap-5 px-3 text-sm'}`}
            >
              <span>{label}</span>
              {lang === code && <Check size={16} className="text-primary" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
const variants = {
  primary: 'clay-btn bg-primary text-on-primary hover:bg-primary-hover',
  // Outlined so it is clearly a button, not a card
  secondary: 'clay-btn btn-secondary',
  ghost: 'border-2 border-transparent text-foreground underline-offset-4 hover:border-foreground/15 hover:bg-white/60',
  danger: 'border border-red-200 bg-white text-red-700 shadow-none hover:border-red-300 hover:bg-red-50 hover:text-red-800',
  'danger-solid': 'bg-red-700 text-white shadow-sm hover:bg-red-800',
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

export function Skeleton({ className = '' }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-lg bg-muted ${className}`} />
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
