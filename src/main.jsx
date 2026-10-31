// First, before anything reads saved data: storage that works on every phone
import './lib/safe-storage'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter, Routes, Route } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { LangProvider } from './lib/i18n'
import { StoreProvider } from './lib/store'
import Landing from './pages/Landing'
import Directory from './pages/Directory'
import RestaurantOrder from './pages/RestaurantOrder'
import StaffSignIn from './pages/StaffSignIn'
import StaffLayout from './pages/staff/StaffLayout'
import Kitchen from './pages/staff/Kitchen'
import DineIn from './pages/staff/DineIn'
import AppLauncher from './pages/staff/AppLauncher'
import Settings from './pages/staff/Settings'
import Team from './pages/staff/Team'
import MenuAndQR from './pages/staff/MenuAndQR'
import Inventory from './pages/staff/Inventory'
import Cashier from './pages/staff/Cashier'
import Manager from './pages/staff/Manager'
import './lib/prefs'
import './index.css'

// Opened from disk there is no server to handle paths, so fall back to #/ URLs
// The single-file builds (opened from disk, or hosted as one page) keep their own address after the #
const Router = window.location.protocol === 'file:' || import.meta.env.MODE === 'file' ? HashRouter : BrowserRouter

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <LangProvider>
        <StoreProvider>
            <Router>
              <Routes>
                <Route path="/" element={<Landing />} />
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
                </Route>
              </Routes>
            </Router>
        </StoreProvider>
      </LangProvider>
    </MotionConfig>
  </StrictMode>,
)
