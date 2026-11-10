// staff.html: staff sign-in, the staff screens and the admin console
import { Navigate } from 'react-router-dom'
import { mount } from '../mount'
import routes from '../routes/staff'

mount([{ path: '/', element: <Navigate to="/staff" replace /> }, ...routes])
