import { Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'

const STORAGE_KEY = 'rmg-guest-theme'

export function useGuestTheme() {
  const [dark, setDark] = useState(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (saved === 'dark' || saved === 'light') return saved === 'dark'
    } catch { /* storage may be unavailable */ }
    return false
  })

  useEffect(() => {
    const syncTheme = (event) => {
      const value = event?.detail ?? window.localStorage.getItem(STORAGE_KEY)
      if (value === 'dark' || value === 'light') setDark(value === 'dark')
    }
    const onStorage = (event) => {
      if (event.key === STORAGE_KEY) syncTheme({ detail: event.newValue })
    }
    window.addEventListener('rmg-guest-theme-change', syncTheme)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('rmg-guest-theme-change', syncTheme)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  // The page behind the app follows the theme (index.html sets it before the first paint), so
  // overscroll and the loading screen between pages never flash the other colour
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('boot-dark', dark)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#07100c' : '#173F35')
    return () => root.classList.remove('boot-dark')
  }, [dark])

  const toggle = () => setDark((current) => {
    const next = !current
    const value = next ? 'dark' : 'light'
    try { window.localStorage.setItem(STORAGE_KEY, value) } catch { /* storage may be unavailable */ }
    window.dispatchEvent(new CustomEvent('rmg-guest-theme-change', { detail: value }))
    return next
  })

  return [dark, toggle]
}

export default function GuestThemeToggle({ dark, onToggle }) {
  const label = dark ? 'Switch to light theme' : 'Switch to dark theme'
  return (
    <button type="button" onClick={onToggle} aria-label={label} title={label} className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  )
}
