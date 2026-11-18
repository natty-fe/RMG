import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useLang } from '../lib/i18n'

const EXIT_WINDOW_MS = 2500
const BACK_SKELETON_MS = 220
const SENTINEL = '__rmgBackSentinel'

export default function BackNavigationGuard() {
  const { t } = useLang()
  const location = useLocation()
  const lastBackAt = useRef(0)
  const skipNextPop = useRef(false)
  const hintTimer = useRef(null)
  const skeletonTimer = useRef(null)
  const [showHint, setShowHint] = useState(false)
  const [showSkeleton, setShowSkeleton] = useState(false)

  useEffect(() => {
    const url = `${window.location.pathname}${window.location.search}${window.location.hash}`
    const isStaffSignIn = window.location.pathname === '/staff'
    const ensureRootSentinel = () => {
      // Don't put a browser-history entry behind the sign-in screen. After sign-in the
      // destination replaces it and receives its own exit sentinel.
      if (isStaffSignIn) return
      const state = window.history.state ?? {}
      if (state.idx === 0 && !state[SENTINEL]) {
        window.history.pushState({ ...state, [SENTINEL]: true }, '', url)
      }
    }

    ensureRootSentinel()

    const onPopState = (event) => {
      const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
      if (skipNextPop.current) {
        skipNextPop.current = false
        return
      }

      const poppedState = event.state ?? {}
      const leavingFromAppRoot = poppedState.idx === 0 && !poppedState[SENTINEL]

      if (leavingFromAppRoot) {
        const now = Date.now()
        if (lastBackAt.current && now - lastBackAt.current <= EXIT_WINDOW_MS) {
          lastBackAt.current = 0
          setShowHint(false)
          window.clearTimeout(hintTimer.current)
          skipNextPop.current = true
          // The pop already moved back to the app's root entry. Step past that duplicate entry
          // as well, or browsers can land on the old sign-in/dashboard route instead of exiting.
          window.history.back()
          return
        }

        lastBackAt.current = now
        window.history.pushState({ ...poppedState, [SENTINEL]: true }, '', currentUrl)
        setShowHint(true)
        window.clearTimeout(hintTimer.current)
        hintTimer.current = window.setTimeout(() => {
          lastBackAt.current = 0
          setShowHint(false)
        }, EXIT_WINDOW_MS)
        return
      }

      // Keep Back responsive even when React Router can reuse an already-loaded route.
      setShowSkeleton(true)
      window.clearTimeout(skeletonTimer.current)
      skeletonTimer.current = window.setTimeout(() => setShowSkeleton(false), BACK_SKELETON_MS)
    }

    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('popstate', onPopState)
      window.clearTimeout(hintTimer.current)
      window.clearTimeout(skeletonTimer.current)
    }
  }, [])

  useEffect(() => {
    if (location.pathname === '/staff') return
    const state = window.history.state ?? {}
    if (state.idx === 0 && !state[SENTINEL]) {
      const url = `${location.pathname}${location.search}${location.hash}`
      window.history.pushState({ ...state, [SENTINEL]: true }, '', url)
    }
  }, [location.key, location.pathname, location.search, location.hash])

  return (
    <>
      {showHint && (
        <p role="status" className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-[120] -translate-x-1/2 rounded-full bg-foreground px-4 py-2 text-center text-sm font-semibold text-background shadow-lg">
          {t('back_exit_hint')}
        </p>
      )}
      {showSkeleton && (
        <div className="pointer-events-none fixed inset-0 z-[110] bg-background p-4" role="status" aria-label={t('tax_loading')}>
          <span className="sr-only">{t('tax_loading')}</span>
          <div className="mx-auto max-w-6xl animate-pulse">
            <div className="h-14 rounded-2xl bg-card" />
            <div className="mt-5 h-20 rounded-2xl bg-card" />
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((item) => <div key={item} className="h-32 rounded-2xl bg-card" />)}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
