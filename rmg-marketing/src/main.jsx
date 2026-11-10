import { lazy, StrictMode, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter, Route, Routes, useLocation } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { LangProvider } from './lib/i18n'
import Landing from './Landing'
import ErrorBoundary from './components/ErrorBoundary'
import StatusPage from './StatusPage'
import './index.css'

const Register = lazy(() => import('./Register'))
const Thanks = lazy(() => import('./Register').then((m) => ({ default: m.Thanks })))
const InfoPage = lazy(() => import('./Info'))

// Opened from disk there is no server to handle paths, so fall back to #/ URLs
const Router = window.location.protocol === 'file:' ? HashRouter : BrowserRouter

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

function RouteErrorBoundary({ children }) {
  const { pathname } = useLocation()
  return <ErrorBoundary key={pathname}>{children}</ErrorBoundary>
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <LangProvider>
        <Router>
          <ScrollToTop />
          <RouteErrorBoundary>
            <Suspense fallback={<div className="min-h-dvh bg-[#f4f6f5] px-5 pb-12 text-[#252b29]" role="status" aria-label="Loading page"><div className="-mx-5 h-16 border-b border-[#173f35]/15 bg-[#f4f6f5]/90" /><div className="mx-auto mt-10 max-w-6xl"><div className="grid min-h-[42vh] gap-8 rounded-3xl border border-[#dfe5e2] bg-white p-6 sm:grid-cols-2 sm:items-center sm:p-12"><div className="space-y-5"><div className="h-4 w-28 rounded bg-[#edf0ef]" /><div className="h-10 max-w-lg rounded bg-[#edf0ef]" /><div className="h-10 max-w-sm rounded bg-[#edf0ef]" /><div className="h-4 max-w-md rounded bg-[#edf0ef]" /></div><div className="min-h-56 rounded-2xl bg-[#edf0ef]" /></div></div><span className="sr-only">Loading page…</span></div>}>
              <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/register" element={<Register />} />
                <Route path="/register/thanks" element={<Thanks />} />
                <Route path="/help" element={<InfoPage />} />
                <Route path="/terms" element={<InfoPage />} />
                <Route path="/privacy" element={<InfoPage />} />
                <Route path="*" element={<StatusPage status={404} />} />
              </Routes>
            </Suspense>
          </RouteErrorBoundary>
        </Router>
      </LangProvider>
    </MotionConfig>
  </StrictMode>,
)
