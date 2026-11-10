import { lazy } from 'react'
import { Route, Routes } from 'react-router-dom'
const AdminConsole = lazy(() => import('../pages/admin/AdminConsole'))
const NotFound = lazy(() => import('../pages/NotFound'))

export default function AdminRoutes() {
  return (
    <Routes>
      <Route path="/" element={<AdminConsole />} />
      <Route path="/admin" element={<AdminConsole />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
