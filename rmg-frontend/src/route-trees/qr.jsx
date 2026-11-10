import { lazy } from 'react'
import { Route, Routes } from 'react-router-dom'
import routes from '../routes/qr'

const NotFound = lazy(() => import('../pages/NotFound'))

export default function QrRoutes() {
  return <Routes>{routes}<Route path="*" element={<NotFound />} /></Routes>
}
