import { lazy } from 'react'
import { Route, Routes } from 'react-router-dom'
const StaffSignIn = lazy(() => import('../pages/StaffSignIn'))
const StaffLayout = lazy(() => import('../pages/staff/StaffLayout'))
const Kitchen = lazy(() => import('../pages/staff/Kitchen'))
const DineIn = lazy(() => import('../pages/staff/DineIn'))
const AppLauncher = lazy(() => import('../pages/staff/AppLauncher'))
const Settings = lazy(() => import('../pages/staff/Settings'))
const Team = lazy(() => import('../pages/staff/Team'))
const MenuAndQR = lazy(() => import('../pages/staff/MenuAndQR'))
const Inventory = lazy(() => import('../pages/staff/Inventory'))
const Cashier = lazy(() => import('../pages/staff/Cashier'))
const Manager = lazy(() => import('../pages/staff/Manager'))
const Issues = lazy(() => import('../pages/staff/Issues'))
const AiPage = lazy(() => import('../pages/staff/AiPage'))
const Cameras = lazy(() => import('../pages/staff/Cameras'))
const Updates = lazy(() => import('../pages/staff/Updates'))
const SiteInfo = lazy(() => import('../pages/SiteInfo'))

const NotFound = lazy(() => import('../pages/NotFound'))

export default function StaffRoutes() {
  return (
    <Routes>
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
        <Route path="/staff/ai" element={<AiPage />} />
        <Route path="/staff/cameras" element={<Cameras />} />
        <Route path="/staff/updates" element={<Updates />} />
        <Route path="/staff/help" element={<SiteInfo staff embedded />} />
        <Route path="/staff/terms" element={<SiteInfo staff embedded />} />
        <Route path="/staff/privacy" element={<SiteInfo staff embedded />} />
      </Route>
      <Route path="/help" element={<SiteInfo staff />} />
      <Route path="/terms" element={<SiteInfo staff />} />
      <Route path="/privacy" element={<SiteInfo staff />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
