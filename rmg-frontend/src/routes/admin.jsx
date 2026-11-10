import { lazy } from 'react'

const AdminConsole = lazy(() => import('../pages/admin/AdminConsole'))
const NotFound = lazy(() => import('../pages/NotFound'))

export default [
  { path: '/', element: <AdminConsole /> },
  { path: '/admin', element: <AdminConsole /> },
  { path: '*', element: <NotFound /> },
]
