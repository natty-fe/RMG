import { lazy } from 'react'
import { Route, Routes } from 'react-router-dom'
const ScanMenu = lazy(() => import('../pages/ScanMenu'))
const RestaurantOrder = lazy(() => import('../pages/RestaurantOrder'))

const NotFound = lazy(() => import('../pages/NotFound'))

export default function QrRoutes() {
  return (
    <Routes>
      <Route path="/scan" element={<ScanMenu />} />
      <Route path="/order" element={<ScanMenu />} />
      <Route path="/order/:restaurantId/:tableId" element={<RestaurantOrder />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
