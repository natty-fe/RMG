import { lazy } from 'react'
import { Route, Routes } from 'react-router-dom'
import routes from '../routes/customer'

const NotFound = lazy(() => import('../pages/NotFound'))

export default function CustomerRoutes() {
  return <Routes>{routes}<Route path="*" element={<NotFound />} /></Routes>
}
