import { lazy } from 'react'
import { Route } from 'react-router-dom'
import platter from '../assets/guest/platter.webp'

// Each area of the app loads when it is opened: a guest scanning a table doesn't download the
// staff console over mobile data
const GuestHome = lazy(() => import('../pages/GuestHome'))
const Directory = lazy(() => import('../pages/Directory'))
const RestaurantOrder = lazy(() => import('../pages/RestaurantOrder'))
const CustomerAccount = lazy(() => import('../pages/CustomerAccount'))
const SiteInfo = lazy(() => import('../pages/SiteInfo'))

// The home page's photo is its largest paint: fetch it alongside the page's code, not after it
if (window.location.pathname === '/' && !platter.startsWith('data:')) {
  document.head.append(Object.assign(document.createElement('link'), { rel: 'preload', as: 'image', href: platter, fetchPriority: 'high' }))
}

export default (
  <>
    <Route path="/" element={<GuestHome />} />
    <Route path="/restaurants" element={<Directory />} />
    <Route path="/restaurants/:restaurantId" element={<RestaurantOrder />} />
    <Route path="/account" element={<CustomerAccount />} />
    <Route path="/help" element={<SiteInfo />} />
    <Route path="/terms" element={<SiteInfo />} />
    <Route path="/privacy" element={<SiteInfo />} />
  </>
)
