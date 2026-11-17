// The customer hostname serves both restaurant discovery and QR table ordering.
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { mount } from '../mount'
import CustomerRoutes from '../route-trees/customer'
import QrRoutes from '../route-trees/qr'

const STAFF_SITE = 'https://stafs.pages.dev'

function StaffRedirect() {
  const { pathname, search, hash } = useLocation()
  const destination = new URL(`${pathname}${search}${hash}`, STAFF_SITE).href

  useEffect(() => {
    if (window.location.protocol !== 'file:') window.location.replace(destination)
  }, [destination])

  return <main className="grid min-h-dvh place-items-center p-6 text-center" role="status">Opening the staff site…</main>
}

function CustomerSite() {
  const { pathname } = useLocation()
  if ((pathname === '/staff' || pathname.startsWith('/staff/')) && window.location.protocol !== 'file:') {
    return <StaffRedirect />
  }
  const isQrOrder = pathname === '/scan' || pathname === '/order' || pathname.startsWith('/order/')
  return isQrOrder ? <QrRoutes /> : <CustomerRoutes />
}

mount(<CustomerSite />)
