import { lazy } from 'react'
import { useRoutes } from 'react-router-dom'
import routes from '../routes/customer'

const NotFound = lazy(() => import('../pages/NotFound'))

export default function CustomerRoutes() {
  return useRoutes([...routes, { path: '*', element: <NotFound /> }])
}
