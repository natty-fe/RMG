import { mount } from './mount'
import customer from './routes/customer'
import qr from './routes/qr'
import staff from './routes/staff'

mount(
  <>
    {customer}
    {qr}
    {staff}
  </>,
)
