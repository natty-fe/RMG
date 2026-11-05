import { backendOn, call } from './odoo'

const KEY = 'gebeta-customer-account'
const EVENT = 'gebeta-customer-session'

export function customerSession() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY))
  } catch {
    return null
  }
}

function remember(answer) {
  if (!answer?.token || !answer.profile) return null
  const session = { ...answer.profile, token: answer.token }
  sessionStorage.setItem(KEY, JSON.stringify(session))
  window.dispatchEvent(new Event(EVENT))
  return session
}

export const registerCustomer = (values) => call('/gebeta/customer/register', values)
export const verifyCustomerEmail = (email, code, password) => call('/gebeta/customer/verify-email', { email, code, password })
export const loginCustomer = async (email, password) => remember(await call('/gebeta/customer/login', { email, password }))
export const loginCustomerTelegram = async (identity) => remember(await call('/gebeta/customer/telegram', { identity }))
export const beginCustomerGoogleLogin = () => {
  const base = import.meta.env.VITE_ODOO_PATH ?? '/odoo'
  window.location.assign(`${base}/gebeta/customer/google/start`)
}
export const finishCustomerGoogleLogin = async () => remember(await call('/gebeta/customer/google/finish'))
export const saveCustomerProfile = async (values) => {
  const session = customerSession()
  const profile = await call('/gebeta/customer/profile/save', { ...values, token: session?.token })
  const next = { ...session, ...profile }
  sessionStorage.setItem(KEY, JSON.stringify(next))
  window.dispatchEvent(new Event(EVENT))
  return next
}
export const customerOrders = () => call('/gebeta/customer/orders', { token: customerSession()?.token })

export async function logoutCustomer() {
  const session = customerSession()
  if (backendOn && session?.token) await call('/gebeta/customer/logout', { token: session.token }).catch(() => null)
  sessionStorage.removeItem(KEY)
  window.dispatchEvent(new Event(EVENT))
}

export const onCustomerSession = (fn) => {
  window.addEventListener(EVENT, fn)
  return () => window.removeEventListener(EVENT, fn)
}
