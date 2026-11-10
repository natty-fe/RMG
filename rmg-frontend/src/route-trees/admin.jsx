import { lazy } from 'react'
import { useRoutes } from 'react-router-dom'
const AdminConsole = lazy(() => import('../pages/admin/AdminConsole'))
const NotFound = lazy(() => import('../pages/NotFound'))

export default function AdminRoutes() {
  return useRoutes([
    { path: '/', element: <AdminConsole /> },
    { path: '/admin', element: <AdminConsole /> },
    { path: '*', element: <NotFound /> },
  ])
}
