import { lazy } from 'react'
import { Route } from 'react-router-dom'

const AdminConsole = lazy(() => import('../pages/admin/AdminConsole'))
const NotFound = lazy(() => import('../pages/NotFound'))

export default (
  <>
    <Route path="/" element={<AdminConsole />} />
    <Route path="/admin" element={<AdminConsole />} />
    <Route path="*" element={<NotFound />} />
  </>
)
