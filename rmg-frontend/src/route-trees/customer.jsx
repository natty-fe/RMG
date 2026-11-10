import { lazy } from 'react'
import { useRoutes } from 'react-router-dom'
const GuestHome = lazy(() => import('../pages/GuestHome'))
const Directory = lazy(() => import('../pages/Directory'))
const RestaurantOrder = lazy(() => import('../pages/RestaurantOrder'))
const CustomerAccount = lazy(() => import('../pages/CustomerAccount'))
const SiteInfo = lazy(() => import('../pages/SiteInfo'))

const NotFound = lazy(() => import('../pages/NotFound'))

export default function CustomerRoutes() {
  return useRoutes([
    { path: '/', element: <GuestHome /> },
    { path: '/restaurants', element: <Directory /> },
    { path: '/restaurants/:restaurantId', element: <RestaurantOrder /> },
    { path: '/account', element: <CustomerAccount /> },
    { path: '/help', element: <SiteInfo /> },
    { path: '/terms', element: <SiteInfo /> },
    { path: '/privacy', element: <SiteInfo /> },
    { path: '*', element: <NotFound /> },
  ])
}
