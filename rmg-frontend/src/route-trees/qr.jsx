import { lazy } from 'react'
import { useRoutes } from 'react-router-dom'
import routes from '../routes/qr'

const NotFound = lazy(() => import('../pages/NotFound'))

export default function QrRoutes() {
  return useRoutes([...routes, { path: '*', element: <NotFound /> }])
}
