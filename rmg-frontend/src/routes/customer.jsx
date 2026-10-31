import { lazy } from 'react'
import { Route } from 'react-router-dom'

// Each area of the app loads when it is opened: a guest scanning a table doesn't download the
// staff console over mobile data
const GuestHome = lazy(() => import('../pages/GuestHome'))
const Directory = lazy(() => import('../pages/Directory'))
const RestaurantOrder = lazy(() => import('../pages/RestaurantOrder'))

export default (
  <>
    <Route path="/" element={<GuestHome />} />
    <Route path="/restaurants" element={<Directory />} />
    <Route path="/restaurants/:restaurantId" element={<RestaurantOrder />} />
  </>
)
