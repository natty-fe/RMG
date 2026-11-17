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
export const loginCustomerTelegram = async (authorization) => remember(await call('/gebeta/customer/telegram', { authorization }))
export const beginCustomerGoogleLogin = () => {
  const back = new URLSearchParams(window.location.search).get('back')
  if (usesSupabase) return window.location.assign(customerGoogleUrl(back))
  const base = import.meta.env.VITE_ODOO_PATH ?? '/odoo'
  const query = back ? `?back=${encodeURIComponent(back)}` : ''
  window.location.assign(`${base}/gebeta/customer/google/start${query}`)
}
// Telegram OIDC uses authorization code + PKCE. Keep the verifier and state in this tab only.
export const telegramBotId = import.meta.env.VITE_TELEGRAM_BOT_ID
const TELEGRAM_STATE = 'gebeta-telegram-state'
const TELEGRAM_VERIFIER = 'gebeta-telegram-verifier'
const TELEGRAM_NONCE = 'gebeta-telegram-nonce'
const TELEGRAM_RETURN = 'gebeta-telegram-return'
const randomToken = (size = 32) => {
  const bytes = crypto.getRandomValues(new Uint8Array(size))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export const beginCustomerTelegramLogin = async () => {
  const state = randomToken()
  const nonce = randomToken()
  const verifier = randomToken(48)
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const back = new URLSearchParams(window.location.search).get('back')
  if (back && /^\/order\/[\w-]+\/[\w-]+(?:\?[\w=&%.-]*)?$/.test(back)) sessionStorage.setItem(TELEGRAM_RETURN, back)
  else sessionStorage.removeItem(TELEGRAM_RETURN)
  const redirectUri = `${window.location.origin}/account?telegram=callback`
  sessionStorage.setItem(TELEGRAM_STATE, state)
  sessionStorage.setItem(TELEGRAM_VERIFIER, verifier)
  sessionStorage.setItem(TELEGRAM_NONCE, nonce)
  const q = new URLSearchParams({ client_id: telegramBotId, redirect_uri: redirectUri, response_type: 'code', scope: 'openid profile', state, nonce, code_challenge: challenge, code_challenge_method: 'S256' })
  window.location.assign(`https://oauth.telegram.org/auth?${q}`)
}
// Read and clear Telegram's OIDC callback. The state and PKCE verifier never leave this tab.
export function telegramResult() {
  const current = new URL(window.location.href)
  if (current.searchParams.get('telegram') !== 'callback') return null
  const code = current.searchParams.get('code')
  const state = current.searchParams.get('state')
  const error = current.searchParams.get('error')
  const expectedState = sessionStorage.getItem(TELEGRAM_STATE)
  const verifier = sessionStorage.getItem(TELEGRAM_VERIFIER)
  const nonce = sessionStorage.getItem(TELEGRAM_NONCE)
  const back = sessionStorage.getItem(TELEGRAM_RETURN)
  const redirectUri = `${window.location.origin}/account?telegram=callback`
  sessionStorage.removeItem(TELEGRAM_STATE)
  sessionStorage.removeItem(TELEGRAM_VERIFIER)
  sessionStorage.removeItem(TELEGRAM_NONCE)
  sessionStorage.removeItem(TELEGRAM_RETURN)
  current.searchParams.delete('telegram')
  current.searchParams.delete('code')
  current.searchParams.delete('state')
  current.searchParams.delete('error')
  current.searchParams.delete('error_description')
  if (back && /^\/order\/[\w-]+\/[\w-]+(?:\?[\w=&%.-]*)?$/.test(back)) current.searchParams.set('back', back)
  window.history.replaceState({}, '', `${current.pathname}${current.search}${current.hash}`)
  if (error || !code || !state || !expectedState || state !== expectedState || !verifier || !nonce) return false
  return { code, state, verifier, nonce, redirectUri, back: back && /^\/order\/[\w-]+\/[\w-]+(?:\?[\w=&%.-]*)?$/.test(back) ? back : null }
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
