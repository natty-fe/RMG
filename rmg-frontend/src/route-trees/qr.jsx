import { lazy } from 'react'
import { useRoutes } from 'react-router-dom'
const ScanMenu = lazy(() => import('../pages/ScanMenu'))
const RestaurantOrder = lazy(() => import('../pages/RestaurantOrder'))

const NotFound = lazy(() => import('../pages/NotFound'))

export default function QrRoutes() {
  return useRoutes([
    { path: '/scan', element: <ScanMenu /> },
    { path: '/order', element: <ScanMenu /> },
    { path: '/order/:restaurantId/:tableId', element: <RestaurantOrder /> },
    { path: '*', element: <NotFound /> },
  ])
}
