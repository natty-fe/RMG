import { lazy, StrictMode, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { LangProvider } from './lib/i18n'
import Landing from './Landing'
import InfoPage from './Info'
import './index.css'

const Register = lazy(() => import('./Register'))
const Thanks = lazy(() => import('./Register').then((m) => ({ default: m.Thanks })))

// Opened from disk there is no server to handle paths, so fall back to #/ URLs
const Router = window.location.protocol === 'file:' ? HashRouter : BrowserRouter

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <LangProvider>
        <Router>
          <ScrollToTop />
          <Suspense fallback={null}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/register" element={<Register />} />
              <Route path="/register/thanks" element={<Thanks />} />
              <Route path="/help" element={<InfoPage />} />
              <Route path="/terms" element={<InfoPage />} />
              <Route path="/privacy" element={<InfoPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </Router>
      </LangProvider>
    </MotionConfig>
  </StrictMode>,
)
