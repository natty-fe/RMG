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

// Each area of the app loads when it is opened: a guest scanning a table doesn't download the
// staff console over mobile data
const GuestHome = lazy(() => import('./pages/GuestHome'))
const Directory = lazy(() => import('./pages/Directory'))
const RestaurantOrder = lazy(() => import('./pages/RestaurantOrder'))
const StaffSignIn = lazy(() => import('./pages/StaffSignIn'))
const StaffLayout = lazy(() => import('./pages/staff/StaffLayout'))
const Kitchen = lazy(() => import('./pages/staff/Kitchen'))
const DineIn = lazy(() => import('./pages/staff/DineIn'))
const AppLauncher = lazy(() => import('./pages/staff/AppLauncher'))
const Settings = lazy(() => import('./pages/staff/Settings'))
const Team = lazy(() => import('./pages/staff/Team'))
const MenuAndQR = lazy(() => import('./pages/staff/MenuAndQR'))
const Inventory = lazy(() => import('./pages/staff/Inventory'))
const Cashier = lazy(() => import('./pages/staff/Cashier'))
const Manager = lazy(() => import('./pages/staff/Manager'))
const Issues = lazy(() => import('./pages/staff/Issues'))
const AdminConsole = lazy(() => import('./pages/admin/AdminConsole'))
const NotFound = lazy(() => import('./pages/NotFound'))

// Opened from disk there is no server to handle paths, so fall back to #/ URLs
// The single-file builds (opened from disk, or hosted as one page) keep their own address after the #
const singleFile = window.location.protocol === 'file:' || import.meta.env.MODE === 'file'
const Router = singleFile ? HashRouter : BrowserRouter

// The installed app keeps working when the connection drops
if (import.meta.env.PROD && !singleFile && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => null))
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <LangProvider>
        <ErrorBoundary>
          <StoreProvider>
            <Router>
              <Suspense fallback={null}>
                <Routes>
                  <Route path="/" element={<GuestHome />} />
                  <Route path="/restaurants" element={<Directory />} />
                  <Route path="/restaurants/:restaurantId" element={<RestaurantOrder />} />
                  <Route path="/order/:restaurantId/:tableId" element={<RestaurantOrder />} />
                  <Route path="/staff" element={<StaffSignIn />} />
                  <Route element={<StaffLayout />}>
                    <Route path="/staff/apps" element={<AppLauncher />} />
                    <Route path="/staff/dine-in" element={<DineIn />} />
                    <Route path="/staff/kitchen" element={<Kitchen />} />
                    <Route path="/staff/cashier" element={<Cashier />} />
                    <Route path="/staff/manager" element={<Manager />} />
                    <Route path="/staff/team" element={<Team />} />
                    <Route path="/staff/settings" element={<Settings />} />
                    <Route path="/staff/menu" element={<MenuAndQR />} />
                    <Route path="/staff/inventory" element={<Inventory />} />
                    <Route path="/staff/issues" element={<Issues />} />
                  </Route>
                  <Route path="/admin" element={<AdminConsole />} />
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
