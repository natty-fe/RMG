import { lazy } from 'react'

const StaffSignIn = lazy(() => import('../pages/StaffSignIn'))
const StaffLayout = lazy(() => import('../pages/staff/StaffLayout'))
const Kitchen = lazy(() => import('../pages/staff/Kitchen'))
const DineIn = lazy(() => import('../pages/staff/DineIn'))
const AppLauncher = lazy(() => import('../pages/staff/AppLauncher'))
const Settings = lazy(() => import('../pages/staff/Settings'))
const StaffProfile = lazy(() => import('../pages/staff/StaffProfile'))
const RestaurantProfilePage = lazy(() => import('../pages/staff/RestaurantProfilePage'))
const Team = lazy(() => import('../pages/staff/Team'))
const StaffSchedule = lazy(() => import('../pages/staff/StaffSchedule'))
const MenuAndQR = lazy(() => import('../pages/staff/MenuAndQR'))
const Inventory = lazy(() => import('../pages/staff/Inventory'))
const Cashier = lazy(() => import('../pages/staff/Cashier'))
const Manager = lazy(() => import('../pages/staff/Manager'))
const Owner = lazy(() => import('../pages/staff/Owner'))
const Ledger = lazy(() => import('../pages/staff/Ledger'))
const StaffHistory = lazy(() => import('../pages/staff/StaffHistory'))
const Issues = lazy(() => import('../pages/staff/Issues'))
const AiPage = lazy(() => import('../pages/staff/AiPage'))
const Cameras = lazy(() => import('../pages/staff/Cameras'))
const Updates = lazy(() => import('../pages/staff/Updates'))
const SiteInfo = lazy(() => import('../pages/SiteInfo'))

// Every staff screen's code, fetched ahead once someone is signed in, so moving between screens
// doesn't wait for a download
export const staffScreens = [
  () => import('../pages/staff/AppLauncher'),
  () => import('../pages/staff/Manager'),
  () => import('../pages/staff/Owner'),
  () => import('../pages/staff/Ledger'),
  () => import('../pages/staff/StaffHistory'),
  () => import('../pages/staff/DineIn'),
  () => import('../pages/staff/Kitchen'),
  () => import('../pages/staff/Cashier'),
  () => import('../pages/staff/Team'),
  () => import('../pages/staff/StaffSchedule'),
  () => import('../pages/staff/Settings'),
  () => import('../pages/staff/StaffProfile'),
  () => import('../pages/staff/RestaurantProfilePage'),
  () => import('../pages/staff/MenuAndQR'),
  () => import('../pages/staff/Inventory'),
  () => import('../pages/staff/Issues'),
  () => import('../pages/staff/AiPage'),
  () => import('../pages/staff/Cameras'),
  () => import('../pages/staff/Updates'),
  () => import('../components/AiChat'),
]

export default [
  { path: '/staff', element: <StaffSignIn /> },
  {
    element: <StaffLayout />,
    children: [
      { path: '/staff/apps', element: <AppLauncher /> },
      { path: '/staff/dashboard', element: <Manager home /> },
      { path: '/staff/dine-in', element: <DineIn /> },
      { path: '/staff/kitchen', element: <Kitchen /> },
      { path: '/staff/cashier', element: <Cashier /> },
      { path: '/staff/manager', element: <Manager /> },
      { path: '/staff/owner', element: <Owner /> },
      { path: '/staff/ledger', element: <Ledger /> },
      { path: '/staff/history', element: <StaffHistory /> },
      { path: '/staff/team', element: <Team /> },
      { path: '/staff/schedule', element: <StaffSchedule /> },
      { path: '/staff/settings', element: <Settings /> },
      { path: '/staff/profile', element: <StaffProfile /> },
      { path: '/staff/restaurant-profile', element: <RestaurantProfilePage /> },
      { path: '/staff/menu', element: <MenuAndQR /> },
      { path: '/staff/inventory', element: <Inventory /> },
      { path: '/staff/issues', element: <Issues /> },
      { path: '/staff/ai', element: <AiPage /> },
      { path: '/staff/cameras', element: <Cameras /> },
      { path: '/staff/updates', element: <Updates /> },
      { path: '/staff/help', element: <SiteInfo staff embedded /> },
      { path: '/staff/terms', element: <SiteInfo staff embedded /> },
      { path: '/staff/privacy', element: <SiteInfo staff embedded /> },
    ],
  },
  { path: '/help', element: <SiteInfo staff /> },
  { path: '/terms', element: <SiteInfo staff /> },
  { path: '/privacy', element: <SiteInfo staff /> },
]
