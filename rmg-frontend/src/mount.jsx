// First, before anything reads saved data: storage that works on every phone
import './lib/safe-storage'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter, Routes, Route } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { LangProvider } from './lib/i18n'
import { StoreProvider } from './lib/store'
import ErrorBoundary from './components/ErrorBoundary'
import './lib/prefs'
import './index.css'

const NotFound = lazy(() => import('./pages/NotFound'))

// Opened from disk there is no server to handle paths, so fall back to #/ URLs
// The single-file builds (opened from disk, or hosted as one page) keep their own address after the #
const singleFile = window.location.protocol === 'file:' || import.meta.env.MODE === 'file'
const Router = singleFile ? HashRouter : BrowserRouter

// The installed app keeps working when the connection drops
if (import.meta.env.PROD && !singleFile && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => null))
}

// Starts the app with these routes: all of them on the server, one area in each HTML file
export function mount(routes) {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <MotionConfig reducedMotion="user">
        <LangProvider>
          <ErrorBoundary>
            <StoreProvider>
              <Router>
                <Suspense fallback={null}>
                  <Routes>
                    {routes}
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense>
              </Router>
            </StoreProvider>
          </ErrorBoundary>
        </LangProvider>
      </MotionConfig>
    </StrictMode>,
  )
}
