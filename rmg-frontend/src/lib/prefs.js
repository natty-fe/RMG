import { useEffect, useState } from 'react'

// Per-device preferences (not shared with other staff)
const KEY = 'gebeta-prefs'
const defaults = { largeText: false, vibrate: true, sound: true, autoPrint: false, calendar: 'ethiopian', clock: '24h' }

export function read() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY)) }
  } catch {
    return defaults
  }
}

function apply(p) {
  // Everything is sized in rem, so changing the root size scales the whole app
  document.documentElement.style.fontSize = p.largeText ? '19px' : ''
}

apply(read())

export function usePrefs() {
  const [prefs, setPrefs] = useState(read)
  useEffect(() => {
    const refresh = () => setPrefs(read())
    window.addEventListener('gebeta-prefs', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('gebeta-prefs', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  const set = (key, value) => {
    const next = { ...prefs, [key]: value }
    localStorage.setItem(KEY, JSON.stringify(next))
    apply(next)
    setPrefs(next)
    window.dispatchEvent(new Event('gebeta-prefs'))
  }
  return [prefs, set]
}

// Vibrate only if this device allows it
export function buzz(pattern) {
  if (read().vibrate) navigator.vibrate?.(pattern)
}
