import { lazy } from 'react'
import { Route, Routes } from 'react-router-dom'
import routes from '../routes/staff'

const NotFound = lazy(() => import('../pages/NotFound'))

export default function StaffRoutes() {
  return <Routes>{routes}<Route path="*" element={<NotFound />} /></Routes>
}
