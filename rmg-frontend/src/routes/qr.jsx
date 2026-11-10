import { lazy } from 'react'

const ScanMenu = lazy(() => import('../pages/ScanMenu'))
const RestaurantOrder = lazy(() => import('../pages/RestaurantOrder'))

export default [
  { path: '/scan', element: <ScanMenu /> },
  { path: '/order', element: <ScanMenu /> },
  { path: '/order/:restaurantId/:tableId', element: <RestaurantOrder /> },
]
