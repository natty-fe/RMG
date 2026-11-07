import { useEffect, useRef } from 'react'
import { lockBodyScroll } from './body-scroll-lock'

const focusable = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Keyboard behaviour every pop-up needs: focus moves into it, Tab stays inside it, Escape closes it,
// and focus goes back to whatever opened it once it closes.
export function useDialog(onClose) {
  const ref = useRef(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const opener = document.activeElement
    const el = ref.current
    // Keep the page behind a modal from consuming wheel/touch scroll.
    const unlockBodyScroll = lockBodyScroll()
    const items = () => [...(el?.querySelectorAll(focusable) ?? [])].filter((n) => n.offsetParent !== null)
    // Prefer a field marked autofocus, else the first control
    ;(el?.querySelector('[autofocus]') ?? items()[0] ?? el)?.focus({ preventScroll: true })

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        return close.current?.()
      }
      if (e.key !== 'Tab' || !el) return
      const list = items()
      if (!list.length) return e.preventDefault()
      const first = list[0]
      const last = list[list.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      } else if (!el.contains(document.activeElement)) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      unlockBodyScroll()
      if (opener instanceof HTMLElement && document.contains(opener)) opener.focus({ preventScroll: true })
    }
  }, [])

  return ref
}
