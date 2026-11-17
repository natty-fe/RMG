import { useEffect, useState } from 'react'

const STORAGE_KEY = 'rmg-staff-theme'

export function useStaffTheme() {
  const [dark, setDark] = useState(() => {
    try { return window.localStorage.getItem(STORAGE_KEY) === 'dark' } catch { return false }
  })

  useEffect(() => {
    const sync = (event) => {
      const value = event?.detail ?? window.localStorage.getItem(STORAGE_KEY)
      setDark(value === 'dark')
    }
    const onStorage = (event) => { if (event.key === STORAGE_KEY) sync({ detail: event.newValue }) }
    window.addEventListener('rmg-staff-theme-change', sync)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('rmg-staff-theme-change', sync)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('boot-dark', dark)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#202326' : '#ffffff')
    return () => root.classList.remove('boot-dark')
  }, [dark])

  const toggle = () => {
    const next = !dark
    const value = next ? 'dark' : 'light'
    try { window.localStorage.setItem(STORAGE_KEY, value) } catch { /* storage may be unavailable */ }
    window.dispatchEvent(new CustomEvent('rmg-staff-theme-change', { detail: value }))
    setDark(next)
  }

  return [dark, toggle]
}
