import { useRoutes } from 'react-router-dom'
import routes from '../routes/admin'

export default function AdminRoutes() {
  return useRoutes(routes)
}
