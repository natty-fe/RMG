import { mount } from './mount'
import { lazy } from 'react'
import { useLocation } from 'react-router-dom'

const CustomerRoutes = lazy(() => import('./route-trees/customer'))
const QrRoutes = lazy(() => import('./route-trees/qr'))
const StaffRoutes = lazy(() => import('./route-trees/staff'))
const AdminRoutes = lazy(() => import('./route-trees/admin'))

function ActiveRoutes() {
  const { pathname } = useLocation()
  const isQrDomain = window.location.hostname === 'rmg-qr.vercel.app'
  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/')
  const isStaff = pathname === '/staff' || pathname.startsWith('/staff/')
  const isQr = isQrDomain || pathname === '/scan' || pathname === '/order' || pathname.startsWith('/order/')
  const RouteTree = isAdmin ? AdminRoutes : isStaff ? StaffRoutes : isQr ? QrRoutes : CustomerRoutes
  return <RouteTree />
}

mount(<ActiveRoutes />)
