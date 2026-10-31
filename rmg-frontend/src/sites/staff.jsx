// staff.html: staff sign-in, the staff screens and the admin console
import { Navigate, Route } from 'react-router-dom'
import { mount } from '../mount'
import routes from '../routes/staff'

mount(
  <>
    <Route path="/" element={<Navigate to="/staff" replace />} />
    {routes}
  </>,
)
