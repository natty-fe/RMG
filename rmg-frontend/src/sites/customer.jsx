// The customer hostname serves both restaurant discovery and QR table ordering.
import { useLocation } from 'react-router-dom'
import { mount } from '../mount'
import CustomerRoutes from '../route-trees/customer'
import QrRoutes from '../route-trees/qr'

function CustomerSite() {
  const { pathname } = useLocation()
  const isQrOrder = pathname === '/scan' || pathname === '/order' || pathname.startsWith('/order/')
  return isQrOrder ? <QrRoutes /> : <CustomerRoutes />
}

mount(<CustomerSite />)
