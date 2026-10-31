import { lazy } from 'react'
import { Route } from 'react-router-dom'

const ScanMenu = lazy(() => import('../pages/ScanMenu'))
const RestaurantOrder = lazy(() => import('../pages/RestaurantOrder'))

export default (
  <>
    <Route path="/scan" element={<ScanMenu />} />
    <Route path="/order" element={<ScanMenu />} />
    <Route path="/order/:restaurantId/:tableId" element={<RestaurantOrder />} />
  </>
)
