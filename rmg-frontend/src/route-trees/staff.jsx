import { lazy } from 'react'
import { useRoutes } from 'react-router-dom'
import routes from '../routes/staff'

const NotFound = lazy(() => import('../pages/NotFound'))

export default function StaffRoutes() {
  return useRoutes([...routes, { path: '*', element: <NotFound /> }])
}
