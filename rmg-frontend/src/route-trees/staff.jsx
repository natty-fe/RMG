import { lazy } from 'react'
import { useRoutes } from 'react-router-dom'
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
  return useRoutes([
    { path: '/staff', element: <StaffSignIn /> },
    {
      element: <StaffLayout />,
      children: [
        { path: '/staff/apps', element: <AppLauncher /> },
        { path: '/staff/dine-in', element: <DineIn /> },
        { path: '/staff/kitchen', element: <Kitchen /> },
        { path: '/staff/cashier', element: <Cashier /> },
        { path: '/staff/manager', element: <Manager /> },
        { path: '/staff/team', element: <Team /> },
        { path: '/staff/settings', element: <Settings /> },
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
    { path: '*', element: <NotFound /> },
  ])
}
