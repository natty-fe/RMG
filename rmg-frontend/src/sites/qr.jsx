// qr-menu.html: the table menu and nothing else
import { Navigate, Route } from 'react-router-dom'
import { mount } from '../mount'
import routes from '../routes/qr'

mount(
  <>
    <Route path="/" element={<Navigate to="/scan" replace />} />
    {routes}
  </>,
)
