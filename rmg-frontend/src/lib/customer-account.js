import { backendOn, call, customerGoogleUrl, customerRecoveryLinkPresent, usesSupabase } from './odoo'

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

// --- The demo (no backend): accounts live on this device, so buyers can try the whole flow ------
// Nothing here is sent anywhere. Passwords are kept only as a salted hash.
const DEMO_ACCOUNTS = 'rmg-demo-customer-accounts'
const DEMO_STORE = 'gebeta-demo-store-v6'

const demoAccounts = () => {
  try {
    return JSON.parse(localStorage.getItem(DEMO_ACCOUNTS)) ?? {}
  } catch {
    return {}
  }
}
async function demoHash(email, password) {
  const text = `rmg-demo:${email}:${password}`
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  }
  // Pages opened from disk may lack Web Crypto: a plain string hash is enough for a demo
  let h = 0
  for (const ch of text) h = (Math.imul(31, h) + ch.charCodeAt(0)) | 0
  return `s${h >>> 0}`
}
// The message is a translation key; the account page shows it in the guest's language
const demoError = (key) => Object.assign(new Error(key), { code: 'demo' })

async function demoRegister({ name, email, phone, password }) {
  const key = String(email).trim().toLowerCase()
  const accounts = demoAccounts()
  if (accounts[key]) throw demoError('customer_demo_exists')
  accounts[key] = { name: String(name).trim(), email: key, phone: String(phone ?? '').trim(), hash: await demoHash(key, password) }
  localStorage.setItem(DEMO_ACCOUNTS, JSON.stringify(accounts))
  // The demo has no email to send a code to, so the account is ready at once
  return remember({ token: `demo:${key}`, profile: { name: accounts[key].name, email: key, phone: accounts[key].phone, photo: accounts[key].photo ?? null } })
}

async function demoLogin(email, password) {
  const key = String(email).trim().toLowerCase()
  const account = demoAccounts()[key]
  if (!account || account.hash !== (await demoHash(key, password))) throw demoError('customer_demo_wrong')
  return remember({ token: `demo:${key}`, profile: { name: account.name, email: key, phone: account.phone, photo: account.photo ?? null } })
}

function demoSaveProfile(values) {
  const session = customerSession()
  const accounts = demoAccounts()
  const key = session?.email
  if (key && accounts[key]) {
    accounts[key] = { ...accounts[key], name: values.name ?? accounts[key].name, phone: values.phone ?? accounts[key].phone }
    localStorage.setItem(DEMO_ACCOUNTS, JSON.stringify(accounts))
  }
  return { name: values.name, phone: values.phone }
}

function demoSavePhoto(photo) {
  const session = customerSession()
  const accounts = demoAccounts()
  const key = session?.email
  if (key && accounts[key]) {
    accounts[key] = { ...accounts[key], photo: photo ?? null }
    localStorage.setItem(DEMO_ACCOUNTS, JSON.stringify(accounts))
  }
  return { photo: photo ?? null }
}

// Orders placed by a guest on this device (the demo keeps them all here), newest first
function demoOrders() {
  try {
    const tickets = JSON.parse(localStorage.getItem(DEMO_STORE))?.tickets ?? []
    const phone = customerSession()?.phone
    return tickets
      .filter((x) => !x.by || (phone && x.customer?.phone === phone))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
      .map((x) => ({ id: x.id, createdAt: x.createdAt ?? Date.now(), status: x.status }))
  } catch {
    return []
  }
}

export const customerDemo = !backendOn

export const registerCustomer = (values) => (backendOn ? call('/gebeta/customer/register', values) : demoRegister(values))
export const verifyCustomerEmail = (email, code, password) => call('/gebeta/customer/verify-email', { email, code, password })
export const loginCustomer = async (email, password) => (backendOn ? remember(await call('/gebeta/customer/login', { email, password })) : demoLogin(email, password))
export const startCustomerPasswordRecovery = (email) => call('/gebeta/customer/recovery/start', { email })
export const finishCustomerPasswordRecovery = (password) => call('/gebeta/customer/recovery/finish', { password })
export { customerRecoveryLinkPresent }
export const loginCustomerTelegram = async (identity) => remember(await call('/gebeta/customer/telegram', { identity }))
export const beginCustomerGoogleLogin = () => {
  if (usesSupabase) return window.location.assign(customerGoogleUrl())
  const base = import.meta.env.VITE_ODOO_PATH ?? '/odoo'
  window.location.assign(`${base}/gebeta/customer/google/start`)
}
// Telegram: the guest goes to Telegram to confirm, and comes back to /account#tgAuthResult=…
export const telegramBotId = import.meta.env.VITE_TELEGRAM_BOT_ID
export const beginCustomerTelegramLogin = () => {
  const back = `${window.location.origin}/account${window.location.search}`
  const q = new URLSearchParams({ bot_id: telegramBotId, origin: window.location.origin, return_to: back, request_access: 'write' })
  window.location.assign(`https://oauth.telegram.org/auth?${q}`)
}
// What Telegram sent back in the address, or null
export function telegramResult() {
  const m = window.location.hash.match(/tgAuthResult=([A-Za-z0-9_-]+)/)
  if (!m) return null
  window.history.replaceState({}, '', window.location.pathname + window.location.search)
  try {
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(decodeURIComponent(escape(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)))))
  } catch {
    return false
  }
}
export const finishCustomerGoogleLogin = async () => remember(await call('/gebeta/customer/google/finish'))
export const saveCustomerProfile = async (values) => {
  const session = customerSession()
  const profile = backendOn ? await call('/gebeta/customer/profile/save', { ...values, token: session?.token }) : demoSaveProfile(values)
  const next = { ...session, ...profile }
  sessionStorage.setItem(KEY, JSON.stringify(next))
  window.dispatchEvent(new Event(EVENT))
  return next
}
export const saveCustomerPhoto = async (photo) => {
  const session = customerSession()
  const profile = backendOn
    ? await call('/gebeta/customer/photo/save', { token: session?.token, photo: photo ?? null })
    : demoSavePhoto(photo)
  const next = { ...session, ...profile }
  sessionStorage.setItem(KEY, JSON.stringify(next))
  window.dispatchEvent(new Event(EVENT))
  return next
}
export const customerOrders = async () => (backendOn ? call('/gebeta/customer/orders', { token: customerSession()?.token }) : demoOrders())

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
