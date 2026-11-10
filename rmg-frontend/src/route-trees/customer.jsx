import { lazy } from 'react'
import { Route, Routes } from 'react-router-dom'
const GuestHome = lazy(() => import('../pages/GuestHome'))
const Directory = lazy(() => import('../pages/Directory'))
const RestaurantOrder = lazy(() => import('../pages/RestaurantOrder'))
const CustomerAccount = lazy(() => import('../pages/CustomerAccount'))
const SiteInfo = lazy(() => import('../pages/SiteInfo'))

const NotFound = lazy(() => import('../pages/NotFound'))

export default function CustomerRoutes() {
  return (
    <Routes>
      <Route path="/" element={<GuestHome />} />
      <Route path="/restaurants" element={<Directory />} />
      <Route path="/restaurants/:restaurantId" element={<RestaurantOrder />} />
      <Route path="/account" element={<CustomerAccount />} />
      <Route path="/help" element={<SiteInfo />} />
      <Route path="/terms" element={<SiteInfo />} />
      <Route path="/privacy" element={<SiteInfo />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
