// First, before anything reads saved data: storage that works on every phone
import './lib/safe-storage'
import { lazy, StrictMode, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter, useLocation, useRoutes } from 'react-router-dom'
import { MotionConfig, MotionGlobalConfig } from 'framer-motion'
import { LangProvider, useLang } from './lib/i18n'
import { StoreProvider } from './lib/store'
import ErrorBoundary from './components/ErrorBoundary'
import BackNavigationGuard from './components/BackNavigationGuard'
import './lib/prefs'
import './index.css'

const NotFound = lazy(() => import('./pages/NotFound'))

// Opened from disk there is no server to handle paths, so fall back to #/ URLs. The pages built
// by build:files (opened from disk, or hosted as plain files) keep their own address after the #
// A file-mode bundle can still be hosted on Vercel. Only an actual file:// page needs hash routing;
// on a web server, QR links use normal /order/... paths even when the bundle was built for files.
const fileBuild = window.location.protocol === 'file:'
const Router = fileBuild ? HashRouter : BrowserRouter

// The installed app keeps working when the connection drops
if (import.meta.env.PROD && !fileBuild && 'serviceWorker' in navigator) {
  let hadController = Boolean(navigator.serviceWorker.controller)
  let refreshingAfterUpdate = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // The first service worker to control a page doesn't make its already-loaded code stale.
    // A later controller change means a newer app shell has taken over, so load its matching bundle.
    if (!hadController) {
      hadController = true
      return
    }
    if (refreshingAfterUpdate) return
    refreshingAfterUpdate = true
    window.location.reload()
  })
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        const checkForUpdate = () => {
          if (!document.hidden) registration.update().catch(() => null)
        }
        checkForUpdate()
        window.setInterval(checkForUpdate, 60_000)
        document.addEventListener('visibilitychange', checkForUpdate)
      })
      .catch(() => null)
  })
}

// A deploy can replace a lazy-loaded page chunk while an older app shell is still open. Retry that
// navigation once with the latest HTML; if it fails again, let the route error boundary show it.
const PRELOAD_RETRY_KEY = 'rmg-preload-retry'
window.addEventListener('vite:preloadError', (e) => {
  e.preventDefault()
  try {
    if (sessionStorage.getItem(PRELOAD_RETRY_KEY) === '1') {
      console.error('RMG: A page module failed to load after one retry.', e.payload)
      return
    }
    sessionStorage.setItem(PRELOAD_RETRY_KEY, '1')
  } catch {
    // If storage is blocked, show the error instead of risking an automatic reload loop.
    console.error('RMG: A page module failed to load and retry storage is unavailable.', e.payload)
    return
  }
  window.location.reload()
})

// Keep the skeleton while a lazy route loads, and explain longer waits on manager dashboards.
function LoadingShell() {
  const { pathname } = useLocation()
  const { t } = useLang()
  const managerDashboard = /^\/staff\/(apps|manager|owner)$/.test(pathname)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    setSlow(false)
    if (!managerDashboard) return undefined
    const timer = window.setTimeout(() => setSlow(true), 4000)
    return () => window.clearTimeout(timer)
  }, [managerDashboard, pathname])

  return (
    <div className="min-h-dvh bg-background px-5 pb-12" role="status" aria-label="Loading page">
      <span className="sr-only">Loading page…</span>
      <div className="-mx-5 h-16 border-b border-primary/15 bg-background/90" />
      <div className="mx-auto mt-10 max-w-6xl">
        <div className="grid min-h-[42vh] gap-8 rounded-3xl border border-border bg-card p-6 sm:grid-cols-2 sm:items-center sm:p-12">
          <div className="space-y-5"><div className="h-4 w-28 rounded bg-muted" /><div className="h-10 max-w-lg rounded bg-muted" /><div className="h-10 max-w-sm rounded bg-muted" /><div className="h-4 max-w-md rounded bg-muted" /><div className="h-12 max-w-sm rounded-xl bg-muted" /></div>
          <div className="min-h-56 rounded-2xl bg-muted" />
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-3">{[0, 1, 2].map((item) => <div key={item} className="h-36 rounded-2xl border border-border bg-card p-5"><div className="h-4 w-2/3 rounded bg-muted" /><div className="mt-5 h-3 w-full rounded bg-muted" /><div className="mt-2 h-3 w-4/5 rounded bg-muted" /></div>)}</div>
        {slow && managerDashboard && <p className="mt-5 rounded-xl border border-border bg-card p-4 text-sm font-medium text-foreground/80" aria-live="polite">{t('manager_slow_load')}</p>}
      </div>
    </div>
  )
}

function RouteErrorBoundary({ children }) {
  const { pathname } = useLocation()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => setAttempt(0), [pathname])
  return <ErrorBoundary key={`${pathname}:${attempt}`} onRetry={() => setAttempt((value) => value + 1)}>{children}</ErrorBoundary>
}

function RouteDocumentTitle() {
  const { pathname } = useLocation()
  useEffect(() => {
    const path = pathname.toLowerCase()
    const section = path.startsWith('/staff')
      ? path.includes('/cashier') ? 'Cashier' : path.includes('/kitchen') ? 'Kitchen' : path.includes('/dine-in') ? 'Waiter' : path.includes('/manager') || path.includes('/apps') ? 'Manager' : path.includes('/owner') ? 'Owner' : 'Staff'
      : path.includes('/order/') ? path.endsWith('/orders') ? 'Your orders' : path.endsWith('/bill') ? 'Bill' : path.endsWith('/waiter') ? 'Waiter' : 'Menu'
        : path.startsWith('/account') ? 'Account' : path === '/' ? 'Home' : path.slice(1).split('/')[0].replaceAll('-', ' ')
    document.title = `${section.replace(/\b\w/g, (letter) => letter.toUpperCase())} · RMG`
    return () => { document.title = 'RMG — Order food from restaurants near you' }
  }, [pathname])
  return null
}

// When a page first replaces the loading skeleton it appears at once, without fading in: a fade
// right after the skeleton reads as a blink. Entrance animations come back once the first page is
// on screen, so scrolling and later navigation still animate.
MotionGlobalConfig.instantAnimations = true
function AnimationsOn() {
  useEffect(() => {
    try {
      sessionStorage.removeItem(PRELOAD_RETRY_KEY)
    } catch {
      // Storage can be blocked in private browsing.
    }
    let second
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        MotionGlobalConfig.instantAnimations = false
      })
    })
    return () => {
      cancelAnimationFrame(first)
      cancelAnimationFrame(second)
    }
  }, [])
  return null
}

// Starts the app with these routes: all of them on the server, one area in each HTML file
export function mount(routes) {
  const routeContent = Array.isArray(routes) ? <RouteConfig routes={[...routes, { path: '*', element: <NotFound /> }]} /> : routes
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <MotionConfig reducedMotion="user">
        <LangProvider>
          <ErrorBoundary>
            <StoreProvider>
              <Router>
                <RouteDocumentTitle />
                <BackNavigationGuard />
                <RouteErrorBoundary>
                  <Suspense fallback={<LoadingShell />}>
                    {/* Mounts together with the first page (same Suspense boundary), after its code has loaded */}
                    <AnimationsOn />
                    {routeContent}
                  </Suspense>
                </RouteErrorBoundary>
              </Router>
            </StoreProvider>
          </ErrorBoundary>
        </LangProvider>
      </MotionConfig>
    </StrictMode>,
  )
}

function RouteConfig({ routes }) {
  return useRoutes(routes)
}
