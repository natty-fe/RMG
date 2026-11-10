import { lazy } from 'react'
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

export default [
  { path: '/', element: <GuestHome /> },
  { path: '/restaurants', element: <Directory /> },
  { path: '/restaurants/:restaurantId', element: <RestaurantOrder /> },
  { path: '/account', element: <CustomerAccount /> },
  { path: '/help', element: <SiteInfo /> },
  { path: '/terms', element: <SiteInfo /> },
  { path: '/privacy', element: <SiteInfo /> },
]
