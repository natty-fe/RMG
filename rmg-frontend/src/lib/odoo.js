// Talking to RMG's backend: Supabase (VITE_BACKEND=supabase) or the older Odoo module
// (VITE_BACKEND=odoo, see rmg-backend/addons/gebeta). Without either the app runs as the in-browser
// demo it always was, so the pages built for disk keep working offline.
//
// Screens only ever use call('/gebeta/...', params); the answers have the same shape on both.
// * Odoo: requests go to /odoo/..., which Vite (and the production web server) forwards to Odoo, so
//   the browser sees one site and Odoo's session cookie works without cross-site rules.
// * Supabase: each path is a Postgres function (/gebeta/order/place -> gebeta_order_place), called
//   with { p: params }. Staff sign in through Supabase Auth; see docs/SUPABASE_BUILD.md.

// File builds stay as an offline demo when double-clicked. The same files can use their configured
// backend when hosted, so QR orders and waiter calls reach the restaurant from the public QR site.
const hosted = typeof window !== 'undefined' && window.location.protocol !== 'file:'
const kind = (import.meta.env.MODE !== 'file' || hosted) && ['odoo', 'supabase'].includes(import.meta.env.VITE_BACKEND) ? import.meta.env.VITE_BACKEND : null
export const backendOn = kind !== null
const supabaseOn = kind === 'supabase'
export const usesSupabase = supabaseOn
const base = import.meta.env.VITE_ODOO_PATH ?? '/odoo'

// Where the shared store is saved on this device
export const STORE_KEY = backendOn ? 'gebeta-store-v7' : 'gebeta-demo-store-v6'

// The restaurant and table a guest's page is open on. Set by that page; other pages don't poll.
let scope = null
export const setGuestScope = (next) => (scope = next)
export const guestScope = () => scope

export class BackendError extends Error {
  constructor(message, { code, status, diagnostic } = {}) {
    const normalized = status && (status === 402 || status === 404 || status >= 500) ? httpErrorMessage(status) : message
    super(normalized)
    this.code = code // e.g. 'session_expired', 'access_denied', 'not_found'
    this.status = status
    this.diagnostic = diagnostic
  }
}

function httpErrorMessage(status) {
  const code = Number(status)
  const messages = {
    400: 'Bad request (400). Check the information and try again.',
    401: 'Sign-in required (401). Please sign in again to continue.',
    402: 'Payment required (402). Complete the payment or contact support.',
    403: 'Access denied (403). Your account can’t perform this action.',
    404: 'Ordering is temporarily unavailable. Please try again or ask your waiter for help.',
    408: 'Request timed out (408). Check your connection and try again.',
    409: 'Conflict (409). Refresh the page and try again.',
    429: 'Too many requests (429). Wait a moment, then try again.',
    500: 'Server error (500). We’re having trouble right now. Please try again shortly.',
    502: 'Service error (502). Please try again shortly.',
    503: 'Service unavailable (503). Please try again shortly.',
    504: 'Request timed out (504). Please try again shortly.',
  }
  return messages[code] ?? `Request failed (${code}). Please try again. If the problem continues, contact support.`
}

const TIMEOUT_MS = 20000

// One JSON call to a /gebeta/... route
export const call = (path, params = {}) => (supabaseOn ? callSupabase(path, params) : callOdoo(path, params))

// Odoo wraps answers as JSON-RPC: { result } or { error }.
async function callOdoo(path, params) {
  let res
  try {
    res = await fetch(`${base}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params }),
      // A weak connection can leave a request hanging with no answer; treat that as being offline
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new BackendError('The server can’t be reached. Check the connection.', { code: 'offline' })
  }
  if (!res.ok) throw new BackendError(httpErrorMessage(res.status), { code: 'server', status: res.status })
  let body
  try {
    body = await res.json()
  } catch {
    // A page instead of an answer: usually a proxy in the way
    throw new BackendError('The server sent something unexpected. Try again.', { code: 'server', status: res.status })
  }
  if (body.error) {
    const data = body.error.data ?? {}
    const expired = data.name === 'odoo.http.SessionExpiredException'
    const denied = /AccessError|AccessDenied|UserError|ValidationError/.test(data.name ?? '')
    throw new BackendError(data.message || body.error.message, { code: expired ? 'session_expired' : denied ? 'access_denied' : 'server' })
  }
  return body.result
}

// --- Supabase ------------------------------------------------------------------------------

const sbUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')
const sbKey = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''
// Supabase Auth session for this browser tab: { access, refresh, expiresAt }.
// Staff identity is already tab-scoped in sessionStorage. Keeping the auth token in localStorage
// let another role signed in from a neighboring tab replace the token used by this tab's requests.
const SB_SESSION = 'gebeta-sb-session'
// Remove the old shared token left by builds that stored auth in localStorage. It must not be
// reused by any tab because it may belong to a different staff member.
try {
  localStorage.removeItem(SB_SESSION)
} catch {
  // Storage can be unavailable in restricted browser contexts; the session still stays tab-local.
}
const REFRESH_EARLY_MS = 60000 // refresh a token this long before it runs out
// Staff sign in with their staff ID; their Auth account uses an address made from it, never mailed
const staffEmail = (id) => `${String(id).trim().toLowerCase()}@staff.rmg.app`
// Paths that sign in (then ask the database who this is) or sign out, instead of calling a function
const SIGN_IN = { '/gebeta/login': 'gebeta_login_info', '/gebeta/platform/login': 'gebeta_platform_login_info' }
const SIGN_OUT = new Set(['/gebeta/logout'])

const offline = () => new BackendError('The server can’t be reached. Check the connection.', { code: 'offline' })
const ended = () => new BackendError('Your session has ended. Sign in again.', { code: 'session_expired' })

function sbSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SB_SESSION))
  } catch {
    return null
  }
}
function keepSession(answer) {
  if (!answer) return sessionStorage.removeItem(SB_SESSION)
  const expiresAt = answer.expires_at ? answer.expires_at * 1000 : Date.now() + (answer.expires_in ?? 3600) * 1000
  sessionStorage.setItem(SB_SESSION, JSON.stringify({ access: answer.access_token, refresh: answer.refresh_token, expiresAt }))
}

async function sbFetch(path, body, token, method = 'POST', timeoutMs = TIMEOUT_MS) {
  if (!sbUrl || !sbKey) throw new BackendError('The server address isn’t set up in this build.', { code: 'server' })
  let res
  try {
    res = await fetch(`${sbUrl}${path}`, {
      method,
      headers: { apikey: sbKey, Authorization: `Bearer ${token || sbKey}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    throw offline()
  }
  let answer = null
  try {
    answer = await res.json()
  } catch {
    // An empty answer (a function that returned nothing, or sign-out) or a page from a proxy
  }
  return { res, answer }
}

// One refresh at a time, however many calls notice the token running out together.
// True when there is a fresh token; false when the server refused (the session is then forgotten).
let refreshing = null
function refreshSession() {
  refreshing ??= (async () => {
    const refresh = sbSession()?.refresh
    if (!refresh) return false
    const { res, answer } = await sbFetch('/auth/v1/token?grant_type=refresh_token', { refresh_token: refresh })
    if (res.ok && answer?.access_token) {
      keepSession(answer)
      return true
    }
    if (res.status >= 400 && res.status < 500) keepSession(null)
    return false
  })().finally(() => (refreshing = null))
  return refreshing
}

// The staff token to send, refreshed shortly before it runs out. None: the call goes as a guest.
async function accessToken() {
  const session = sbSession()
  if (!session?.access) return null
  if (session.expiresAt - Date.now() < REFRESH_EARLY_MS) await refreshSession()
  return sbSession()?.access ?? null
}

// The manager AI Edge Function verifies this JWT and the manager role server-side.
export const supabaseAccessToken = ({ refresh = false } = {}) => {
  if (!usesSupabase) return Promise.resolve(null)
  if (!refresh) return accessToken()
  return refreshSession().then((ok) => (ok ? sbSession()?.access ?? null : null))
}

// The admin/moderator MFA flow gets its session only after the server verifies both factors.
export function acceptPlatformSession(session) {
  if (!usesSupabase || !session?.access_token) throw new BackendError('Platform sign-in did not finish.', { code: 'server' })
  keepSession(session)
}

export async function clearPlatformAuthSession() {
  if (!usesSupabase) return
  const token = await accessToken()
  try {
    if (token && sbUrl && sbKey) await fetch(`${sbUrl}/auth/v1/logout`, { method: 'POST', headers: { apikey: sbKey, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) })
  } catch { /* local logout must still finish if the network is unavailable */ }
  keepSession(null)
}

async function rpc(name, params, retried = false) {
  const token = await accessToken()
  const { res, answer } = await sbFetch(`/rest/v1/rpc/${name}`, { p: params ?? {} }, token)
  if (res.ok) return answer
  // The token was refused (expired, or its session ended): one refresh and try again
  if (token && (res.status === 401 || /jwt expired/i.test(answer?.message ?? ''))) {
    if (!retried && (await refreshSession())) return rpc(name, params, true)
    keepSession(null)
    throw ended()
  }
  // Only deliberate application errors use P0001. Other Postgres/PostgREST errors can include
  // SQL, schema details, identifiers, or submitted values, so never show them to the user.
  const diagnostic = {
    path: `/rest/v1/rpc/${name}`,
    status: res.status,
    code: typeof answer?.code === 'string' ? answer.code.slice(0, 40) : null,
    message: typeof answer?.message === 'string'
      ? answer.message.replace(/Bearer\s+[^\s"']+/gi, 'Bearer [redacted]')
          .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted token]')
          .replace(/https?:\/\/[^\s"']+/gi, '[redacted URL]').slice(0, 500)
      : null,
  }
  if (answer?.code === 'P0001' && answer?.message) {
    throw new BackendError(answer.message, { code: /^[a-z_]{1,40}$/.test(answer.hint ?? '') ? answer.hint : 'server', status: res.status, diagnostic })
  }
  if (answer?.message) throw new BackendError('We couldn’t complete that request. Please try again.', { code: 'server', status: res.status, diagnostic })
  throw new BackendError(httpErrorMessage(res.status), { code: 'server', status: res.status, diagnostic })
}

// Staff ID + password. Answers the profile, or null for a wrong ID or password (as Odoo did).
async function signInSupabase(params, infoFunction) {
  const id = String(params?.staff_id ?? '').trim()
  if (!id || !params?.password) return null
  const { res, answer } = await sbFetch('/auth/v1/token?grant_type=password', { email: staffEmail(id), password: params.password })
  if (!res.ok) {
    if (res.status === 429) throw new BackendError('Too many tries. Please wait a few minutes.', { code: 'access_denied', status: 429 })
    if (res.status >= 400 && res.status < 500) return null
    throw new BackendError(answer?.msg || answer?.message || httpErrorMessage(res.status), { code: 'server', status: res.status })
  }
  keepSession(answer)
  const profile = await rpc(infoFunction, {})
  // The password was valid, but the person's restaurant account has been disabled. This
  // response is only available to the authenticated account itself, never before password
  // verification, so it does not disclose staff status to someone guessing IDs.
  if (profile?.status === 'deactivated') {
    await signOutSupabase()
    throw new BackendError(profile.message || 'This staff account has been deactivated. Contact your manager.', { code: 'access_denied' })
  }
  // A real account, but not staff here: don't leave it signed in
  if (!profile) await signOutSupabase()
  return profile
}

async function signInManagerEmailSupabase(email, password) {
  const { res, answer } = await sbFetch('/functions/v1/manager-auth', { action: 'email_login', email, password })
  if (!res.ok || answer?.error) {
    if (res.status === 429) throw new BackendError('Too many tries. Please wait a few minutes.', { code: 'access_denied', status: 429 })
    return null
  }
  if (!answer?.session?.access_token) return null
  keepSession(answer.session)
  const profile = await rpc('gebeta_login_info', {})
  if (!profile) await signOutSupabase()
  return profile
}

async function signOutSupabase() {
  const token = sbSession()?.access
  keepSession(null)
  if (token) await sbFetch('/auth/v1/logout?scope=local', undefined, token).catch(() => null)
  return true
}

// --- Customer accounts: email + password (with a 6-digit code by email) or Google, through Supabase
// Auth. A signed-in customer's token goes with every call, so the orders they place are theirs.
const authError = (answer, status) => {
  const text = answer?.msg || answer?.error_description || answer?.message || ''
  if (status === 429) return new BackendError('Too many tries. Please wait a few minutes.', { code: 'access_denied', status })
  if (/invalid login credentials/i.test(text)) return new BackendError('Wrong email or password.', { code: 'access_denied', status })
  if (/email not confirmed/i.test(text)) return new BackendError('Confirm your email first: enter the code we sent you.', { code: 'access_denied', status })
  if (/already registered|already exists/i.test(text)) return new BackendError('An account with this email already exists. Sign in instead.', { code: 'access_denied', status })
  if (/token has expired|invalid/i.test(text)) return new BackendError('That code is wrong or has expired.', { code: 'access_denied', status })
  return new BackendError(text || httpErrorMessage(status), { code: status >= 500 ? 'server' : 'access_denied', status })
}

// Signs the customer in with a Supabase session and answers { token, profile } for the account page
async function customerSignedIn(session) {
  keepSession(session)
  const profile = await rpc('gebeta_customer_me', {})
  return { token: session.access_token, profile }
}

async function customerRegister({ name, email, phone, password }) {
  const { res, answer } = await sbFetch('/auth/v1/signup', { email: String(email).trim(), password, data: { name: String(name ?? '').trim(), phone: String(phone ?? '').trim() } })
  if (!res.ok) throw authError(answer, res.status)
  // Email confirmation off: signed in at once. On (the normal case): the page asks for the code.
  if (answer?.access_token) {
    const done = await customerSignedIn(answer)
    if (phone) await rpc('gebeta_customer_profile_save', { name, phone }).catch(() => null)
    return done
  }
  // An existing address gets a user with no identities back, so nobody can learn who has an account
  return { verify: true }
}

async function customerVerify({ email, code }) {
  const { res, answer } = await sbFetch('/auth/v1/verify', { type: 'signup', email: String(email).trim(), token: String(code).trim() })
  if (!res.ok || !answer?.access_token) throw authError(answer, res.status)
  keepSession(answer)
  // The name and phone given at sign-up go into the profile now that the account exists
  const meta = answer.user?.user_metadata ?? {}
  if (meta.name) await rpc('gebeta_customer_profile_save', { name: meta.name, phone: meta.phone ?? '' }).catch(() => null)
  return true
}

async function customerLogin({ email, password }) {
  const { res, answer } = await sbFetch('/auth/v1/token?grant_type=password', { email: String(email).trim(), password })
  if (!res.ok) throw authError(answer, res.status)
  return customerSignedIn(answer)
}

// Customer recovery uses Supabase Auth's recovery email. SMTP delivery is configured with
// Brevo server-side, so the browser never receives a Brevo credential.
async function customerStartPasswordRecovery({ email }) {
  if (!supabaseOn) throw new BackendError('Password recovery is available when the live service is connected.', { code: 'server' })
  const redirectTo = `${window.location.origin}/account?mode=reset`
  const { res, answer } = await sbFetch('/auth/v1/recover', { email: String(email).trim(), redirect_to: redirectTo })
  if (!res.ok) throw authError(answer, res.status)
  return { message: 'If this email belongs to an account, we sent a password reset link.' }
}

// Supabase places the short-lived recovery session in the URL fragment. Keep it tab-local and
// remove it from the browser address immediately.
export function customerRecoveryLinkPresent() {
  if (!supabaseOn || typeof window === 'undefined') return false
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  if (hash.get('type') !== 'recovery' || !hash.get('access_token')) return false
  keepSession({ access_token: hash.get('access_token'), refresh_token: hash.get('refresh_token'), expires_in: Number(hash.get('expires_in')) || 3600 })
  window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}`)
  return true
}

async function customerFinishPasswordRecovery({ password }) {
  if (String(password ?? '').length < 6) throw new BackendError('Use a password with at least 6 characters.', { code: 'access_denied' })
  const token = await accessToken()
  const { res, answer } = await sbFetch('/auth/v1/user', { password: String(password) }, token, 'PUT')
  if (!res.ok) throw authError(answer, res.status)
  return true
}

// Google: Supabase sends the customer to Google and back to /account?google=success#access_token=…
export function customerGoogleUrl(returnTo) {
  const callback = new URL('/account', window.location.origin)
  if (returnTo && /^\/order\/[\w-]+\/[\w-]+(?:\?[\w=&%.-]*)?$/.test(returnTo)) callback.searchParams.set('back', returnTo)
  callback.searchParams.set('google', 'success')
  return `${sbUrl}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(callback.toString())}`
}
async function customerGoogleFinish() {
  const hash = new URLSearchParams(window.location.hash.slice(1))
  window.history.replaceState({}, '', window.location.pathname + window.location.search)
  if (!hash.get('access_token')) throw new BackendError('Google sign-in did not finish.', { code: 'access_denied' })
  return customerSignedIn({ access_token: hash.get('access_token'), refresh_token: hash.get('refresh_token'), expires_in: Number(hash.get('expires_in')) || 3600 })
}

// Telegram: the customer-telegram Edge Function exchanges and verifies Telegram's OIDC code.
async function customerTelegram({ authorization }) {
  const { res, answer } = await sbFetch('/functions/v1/customer-telegram', { authorization })
  if (!res.ok || !answer?.session?.access_token) throw new BackendError(answer?.error || httpErrorMessage(res.status), { code: answer?.code || 'server', status: res.status })
  return customerSignedIn(answer.session)
}

const CUSTOMER = {
  '/gebeta/customer/telegram': customerTelegram,
  '/gebeta/customer/register': customerRegister,
  '/gebeta/customer/verify-email': customerVerify,
  '/gebeta/customer/login': customerLogin,
  '/gebeta/customer/recovery/start': customerStartPasswordRecovery,
  '/gebeta/customer/recovery/finish': customerFinishPasswordRecovery,
  '/gebeta/customer/google/finish': customerGoogleFinish,
  '/gebeta/customer/logout': signOutSupabase,
}

async function recheckSupabasePayment({ bill, key, branchId }) {
  const token = await accessToken()
  const { res, answer } = await sbFetch('/functions/v1/payment-recheck', { bill, key, branchId }, token, 'POST', 90_000)
  if (!res.ok || answer?.error) {
    throw new BackendError(answer?.error || httpErrorMessage(res.status), { code: res.status === 401 ? 'session_expired' : 'server', status: res.status })
  }
  return answer
}

async function autoCheckSupabaseGuestPayment({ branch, table, visit, ref }) {
  const token = await accessToken()
  const { res, answer } = await sbFetch('/functions/v1/payment-recheck', { guestAuto: true, branch, table, visit, ref }, token, 'POST', 90_000)
  if (!res.ok || answer?.error) throw new BackendError(answer?.error || httpErrorMessage(res.status), { code: 'server', status: res.status })
  return answer
}

function callSupabase(path, params) {
  if (CUSTOMER[path]) return CUSTOMER[path](params ?? {})
  if (path === '/gebeta/payment/recheck') return recheckSupabasePayment(params ?? {})
  if (path === '/gebeta/payment/auto-check') return autoCheckSupabaseGuestPayment(params ?? {})
  if (SIGN_IN[path]) return signInSupabase(params, SIGN_IN[path])
  if (SIGN_OUT.has(path)) return signOutSupabase()
  return rpc(`gebeta_${path.replace(/^\/gebeta\//, '').replace(/[^A-Za-z0-9]+/g, '_')}`, params)
}

// --- Staff sign-in -------------------------------------------------------------------------

export const login = (staffId, password) => call('/gebeta/login', { staff_id: staffId, password })
export const loginManagerEmail = (email, password) => supabaseOn ? signInManagerEmailSupabase(email, password) : Promise.resolve(null)
const managerAuth = async (action, values = {}) => {
  // Verification requests use the signed-in manager's session. Public sign-in
  // and recovery requests simply use the anonymous project key.
  const token = await accessToken()
  const { res, answer } = await sbFetch('/functions/v1/manager-auth', { action, ...values }, token)
  if (!res.ok || answer?.error) throw new BackendError(answer?.error || httpErrorMessage(res.status), { code: res.status === 429 ? 'access_denied' : 'server', status: res.status })
  return answer
}
export const managerEmailStatus = () => managerAuth('status')
export const startManagerEmailVerification = (email) => managerAuth('start_verification', { email })
export const finishManagerEmailVerification = (challengeId, code) => managerAuth('finish_verification', { challenge_id: challengeId, code })
export const startManagerPasswordRecovery = (email) => managerAuth('recovery_start', { email })
export const finishManagerPasswordRecovery = (email, code, password) => managerAuth('recovery_finish', { email, code, password })

export const logout = () => call('/gebeta/logout').catch(() => null)
export const me = () => call('/gebeta/me')
export const submitStockReport = (payload) => call('/gebeta/stock/report', payload)
export const fetchStockReports = () => call('/gebeta/stock/reports', { state: 'open' })
export const managerCashierClosings = (date) => call('/gebeta/manager/cashier-closing', { date })
export const resolveStockReport = (report) => call('/gebeta/stock/report/resolve', { report })
export const fetchTeam = () => call('/gebeta/team/list')
export const staffSchedule = (action = 'list', values = {}) => call('/gebeta/staff/schedule', { action, ...values })
export const addTeamMember = (person) => call('/gebeta/team/add', { person })
export const updateTeamMember = (id, values) => call('/gebeta/team/update', { id, values })
export const setTeamMemberActive = (id, active) => call('/gebeta/team/active', { id, active })
// Account protection actions are deliberately separate from normal staff edits.
// Deactivation always records why it happened; permanent deletion is owner-only
// for managers and requires an explicit confirmation on the server.
export const staffAccountAction = (id, action, reason = '', confirmed = false) => call('/gebeta/team/account-action', { id, action, reason, confirmed })

// --- The signed-in person's own name and password ---------------------------------------------

const STAFF_SESSION = 'gebeta-staff' // kept by lib/session.js
function rememberName(name) {
  try {
    const session = JSON.parse(sessionStorage.getItem(STAFF_SESSION))
    if (session) sessionStorage.setItem(STAFF_SESSION, JSON.stringify({ ...session, name }))
  } catch {
    // nothing saved to update
  }
  window.dispatchEvent(new Event('gebeta-session'))
}
const signedInId = () => {
  try {
    return JSON.parse(sessionStorage.getItem(STAFF_SESSION))?.id ?? ''
  } catch {
    return ''
  }
}

// The person's own name, 1 to 60 characters. Resolves to { name }.
export async function updateMyName(name) {
  const clean = String(name ?? '').trim()
  if (!clean || clean.length > 60) throw new BackendError('Use a name of 1 to 60 characters.', { code: 'access_denied' })
  if (kind === 'odoo') {
    const profile = await call('/gebeta/me/update', { name: clean })
    rememberName(profile.name)
    return { name: profile.name }
  }
  if (supabaseOn) {
    const profile = await call('/gebeta/me/update', { name: clean })
    rememberName(profile.name)
    return { name: profile.name }
  }
  rememberName(clean) // the demo: this device only
  return { name: clean }
}

// The same rules the server uses for staff passwords (gebeta_password_problem)
const COMMON_PASSWORDS = new Set(['password', 'password1', 'password12', 'password123', 'password1234', 'passw0rd123', '1234567890', '0123456789', '12345678910', '1234512345', '0987654321', '1111111111', '0000000000', '1122334455', 'qwertyuiop', 'qwerty1234', 'qwerty12345', '1q2w3e4r5t', 'asdfghjkl1', 'iloveyou12', 'letmein123', 'welcome123', 'welcome1234', 'admin12345', 'administrator', 'abc1234567', 'abcdefghij', 'changeme123', 'football12', 'sunshine12', 'princess12', 'monkey1234', 'ethiopia123', 'ethiopia1234', 'addisababa', 'addisababa1', 'habesha123', 'habesha1234', 'gebeta1234', 'gebeta12345', 'rmg1234567', 'demo123456', 'demo1234567', 'restaurant', 'restaurant1', 'manager123', 'manager1234', 'waiter1234', 'kitchen123', 'cashier123', 'staff12345'])
export function passwordProblem(password, staffId = '') {
  const pw = String(password ?? '')
  const low = pw.toLowerCase()
  const id = String(staffId).toLowerCase()
  if (pw.length < 6) return 'Use a password of at least 6 characters.'
  if (pw.length > 72) return 'Use a password of at most 72 characters.'
  if (id && (low.includes(id) || low.includes(id.replace('-', '')))) return 'Don’t put the staff ID in the password.'
  if (/^(.)\1*$/.test(low) || COMMON_PASSWORDS.has(low)) return 'This password is too easy to guess. Pick another.'
  return null
}

// The person's own password: the current one is checked first by signing in with it.
export async function changePassword(current, next) {
  if (!supabaseOn) {
    throw new BackendError(kind === 'odoo' ? 'Changing your password isn’t available on this server yet. Ask your manager.' : 'Changing the password isn’t available in the demo.', { code: 'access_denied' })
  }
  const id = signedInId()
  if (!id) throw ended()
  if (!current) throw new BackendError('Enter your current password.', { code: 'access_denied' })
  const problem = passwordProblem(next, id)
  if (problem) throw new BackendError(problem, { code: 'access_denied' })
  if (next === current) throw new BackendError('The new password must be different from the current one.', { code: 'access_denied' })

  const signIn = await sbFetch('/auth/v1/token?grant_type=password', { email: staffEmail(id), password: current })
  if (!signIn.res.ok) {
    if (signIn.res.status === 429) throw new BackendError('Too many tries. Please wait a few minutes.', { code: 'access_denied', status: 429 })
    if (signIn.res.status >= 400 && signIn.res.status < 500) throw new BackendError('Your current password isn’t right.', { code: 'access_denied', status: signIn.res.status })
    throw new BackendError(httpErrorMessage(signIn.res.status), { code: 'server', status: signIn.res.status })
  }
  keepSession(signIn.answer)
  const { res, answer } = await sbFetch('/functions/v1/staff-password', { password: next }, signIn.answer.access_token)
  if (!res.ok) {
    if (res.status === 429) throw new BackendError('Too many tries. Please wait a few minutes.', { code: 'access_denied', status: 429 })
    const said = answer?.error || answer?.msg || answer?.message || answer?.error_description || ''
    if (/different from the old/i.test(said)) throw new BackendError('The new password must be different from the current one.', { code: 'access_denied', status: res.status })
    if (/weak|pwned|leaked|at least/i.test(said)) throw new BackendError('This password is too easy to guess. Pick another.', { code: 'access_denied', status: res.status })
    throw new BackendError(said || httpErrorMessage(res.status), { code: res.status >= 500 ? 'server' : 'access_denied', status: res.status })
  }
  // The session made with the current password stays this device's session
}

// --- The floor (areas, tables, waiter assignments) -----------------------------------------

// { areas, tables, assignments, staff, stamp } in the same shapes the store uses
export const fetchFloor = (branch) => call('/gebeta/floor', branch ? { branch } : {})

const tableFields = ['name', 'area', 'seats', 'shape', 'x', 'y', 'w', 'h', 'service']
const same = (a, b, fields) => fields.every((f) => (a[f] ?? null) === (b[f] ?? null))

// What changed on the floor between two store states, as one batch for /gebeta/floor/apply
export function floorChanges(prev, next) {
  const changes = { tables: { upsert: [], remove: [] }, areas: { upsert: [], remove: [] }, assignments: {} }
  const before = new Map(prev.tables.map((t) => [t.id, t]))
  for (const t of next.tables) {
    const was = before.get(t.id)
    if (!was || !same(was, t, tableFields)) changes.tables.upsert.push(Object.fromEntries(['id', ...tableFields].map((f) => [f, t[f] ?? null])))
    before.delete(t.id)
  }
  changes.tables.remove = [...before.keys()]

  const areasBefore = new Map(prev.areas.map((a) => [a.id, a]))
  for (const a of next.areas) {
    const was = areasBefore.get(a.id)
    if (!was || JSON.stringify(was.name ?? null) !== JSON.stringify(a.name ?? null)) changes.areas.upsert.push({ id: a.id, name: a.name ?? null })
    areasBefore.delete(a.id)
  }
  changes.areas.remove = [...areasBefore.keys()]

  const owner = (assignments) => new Map(Object.entries(assignments).flatMap(([w, ids]) => ids.map((id) => [id, w])))
  const was = owner(prev.assignments)
  const now = owner(next.assignments)
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    if (was.get(id) !== now.get(id) && next.tables.some((t) => t.id === id)) changes.assignments[id] = now.get(id) ?? null
  }

  const empty = !changes.tables.upsert.length && !changes.tables.remove.length && !changes.areas.upsert.length && !changes.areas.remove.length && !Object.keys(changes.assignments).length
  return empty ? null : changes
}

// Sends a batch; the answer is the floor as the server now has it (rejected changes are simply absent)
export const applyFloor = (changes) => call('/gebeta/floor/apply', { changes })

// --- Orders, tickets, bills and calls (stage 2) --------------------------------------------
// Every action answers with { service: { tickets, bills, requests } } for the branch (staff) or
// for the guest's own table and orders.

// One request that brings only what changed since the versions in `stamps`
export const poll = (params) => call('/gebeta/poll', params)
export const fetchBranches = (key = null) => call('/gebeta/branches', key ? { key } : {})

// A guest's place at a table: the QR code's secret and the visit it let them join
const VISITS = 'gebeta-visits'
const VISIT_COOKIE = 'gebeta-visit-'
const DEVICE_KEY = 'gebeta-party-device'
const partyDeviceKey = () => {
  try {
    let key = localStorage.getItem(DEVICE_KEY)
    if (!key) {
      key = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}-${Math.random()}`
      localStorage.setItem(DEVICE_KEY, key)
    }
    return key
  } catch {
    return `${Date.now()}-${Math.random()}-${Math.random()}`
  }
}
const visits = () => {
  try {
    return JSON.parse(localStorage.getItem(VISITS)) ?? {}
  } catch {
    return {}
  }
}
const visitCookieName = (id) => `${VISIT_COOKIE}${encodeURIComponent(id)}`
const readVisitCookie = (id) => {
  try {
    const prefix = `${visitCookieName(id)}=`
    const item = document.cookie.split('; ').find((cookie) => cookie.startsWith(prefix))
    return item ? JSON.parse(decodeURIComponent(item.slice(prefix.length))) : null
  } catch {
    return null
  }
}
const saveVisit = (id, value) => {
  localStorage.setItem(VISITS, JSON.stringify({ ...visits(), [id]: value }))
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${visitCookieName(id)}=${encodeURIComponent(JSON.stringify(value))}; Path=/; Max-Age=2592000; SameSite=Lax${secure}`
  } catch {
    // Keep local storage as the primary store if cookies are unavailable.
  }
}
export const visitFor = (branch, table) => {
  const id = `${branch}/${table}`
  return visits()[id] ?? readVisitCookie(id)
}
export const rememberVisit = (branch, table, value) => {
  const visit = { ...visitFor(branch, table), ...value }
  // A refreshed visit may not include a party code. Do not keep a code from an older visit.
  if (!Object.hasOwn(value, 'code')) delete visit.code
  saveVisit(`${branch}/${table}`, visit)
}
export const forgetVisit = (branch, table) => saveVisit(`${branch}/${table}`, { secret: visitFor(branch, table)?.secret, visit: null, code: null })
export const joinTable = (branch, table, code, separate = false) => {
  const v = visitFor(branch, table)
  return call('/gebeta/table/join', { branch, table, secret: v?.secret ?? '', visit: v?.visit ?? null, code: code ?? null, device_key: partyDeviceKey(), separate })
}
export const checkTableStatus = (branch, table, secret) => call('/gebeta/table/status', { branch, table, secret: secret ?? visitFor(branch, table)?.secret ?? '' })

export const setTableShared = (table, shared) => call('/gebeta/table/shared', { table, shared })

// A key for sending these lines. It stays the same until the order succeeds, so tapping again after
// a timeout can't order twice; changing the order makes a new one.
const KEYS = 'gebeta-order-keys'
const keys = () => {
  try {
    return JSON.parse(localStorage.getItem(KEYS)) ?? {}
  } catch {
    return {}
  }
}
const random = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
export function requestKey(where, lines) {
  const body = JSON.stringify(lines.map(wireLine))
  const saved = keys()[where]
  if (saved?.body === body) return saved.key
  const key = random()
  localStorage.setItem(KEYS, JSON.stringify({ ...keys(), [where]: { key, body } }))
  return key
}
export const clearRequestKey = (where) => {
  const { [where]: _done, ...rest } = keys()
  localStorage.setItem(KEYS, JSON.stringify(rest))
}

// Staff work done with no connection waits here and is sent, in order, when it comes back. Only
// actions the server can safely receive twice are queued. Each remembers who did it, so nothing is
// sent under the name of whoever signs in next.
const OUTBOX = 'gebeta-outbox'
export const outbox = () => {
  try {
    const stored = JSON.parse(localStorage.getItem(OUTBOX))
    if (!Array.isArray(stored)) return []
    // Older or interrupted writes can leave null/invalid entries in local storage.
    // Keep those out of staff sync so reading `who` never crashes the whole poll.
    const valid = stored.filter((action) => action && typeof action === 'object' && !Array.isArray(action) && typeof action.who === 'string' && typeof action.path === 'string')
    if (valid.length !== stored.length) localStorage.setItem(OUTBOX, JSON.stringify(valid))
    return valid
  } catch {
    return []
  }
}
const saveOutbox = (list) => localStorage.setItem(OUTBOX, JSON.stringify(list))
export const queueAction = (who, path, params) => saveOutbox([...outbox(), { who, path, params }])

// Answers with what the server refused. Stops at the first sign the connection is still down.
export async function flushOutbox(who) {
  const refused = []
  for (const action of outbox().filter((a) => a.who === who)) {
    try {
      await call(action.path, action.params)
    } catch (e) {
      if (e.code === 'offline' || e.code === 'session_expired') break
      refused.push(e.message)
    }
    saveOutbox(outbox().filter((a) => JSON.stringify(a) !== JSON.stringify(action)))
  }
  return refused
}

// The orders a guest placed on this device, with the token that lets them cancel one
const MINE = 'gebeta-my-tickets'
export const myTickets = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(MINE))
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}
export const rememberTicket = (id, token) => localStorage.setItem(MINE, JSON.stringify([...myTickets().filter((t) => t.id !== id), { id, token }].slice(-20)))
export const tokenFor = (id) => myTickets().find((t) => t.id === id)?.token

// An order line as the server needs it. Prices are left out on purpose: the server works them out.
export const wireLine = (l) => ({
  key: l.key,
  itemId: l.itemId,
  optionId: l.optionId ?? null,
  upgradeIds: l.upgradeIds ?? [],
  removed: l.removed ?? [],
  note: l.note ?? null,
  qty: l.qty,
  option: l.option ?? null,
})

// --- Menu and stock (stage 4): each answers with the whole catalogue ---------------------------
export const saveDishApi =(item) => call('/gebeta/menu/save', { item })
export const deleteDishApi = (id) => call('/gebeta/menu/delete', { id })
export const saveIngredientApi = (ingredient, start) => call('/gebeta/ingredient/save', { ingredient, start })
export const deleteIngredientApi = (id) => call('/gebeta/ingredient/delete', { id })
export const setStockApi = (ingredient, qty) => call('/gebeta/stock/set', { ingredient, qty })

// --- VAT and fiscal receipts (stage 3) ------------------------------------------------------
export const getTax = () => call('/gebeta/tax')
export const saveTax = (settings) => call('/gebeta/tax/save', { settings })
export const fiscalList = (limit = 50) => call('/gebeta/fiscal/list', { limit })
export const fiscalRetry = () => call('/gebeta/fiscal/retry')
export const fiscalCancel = (number, reason) => call('/gebeta/fiscal/cancel', { number, reason })

export const verifyReceipts = () => call('/gebeta/fiscal/verify')

// --- Shifts: opening the till and closing the day ------------------------------------------
export const getShift = () => call('/gebeta/shift')
export const openShift = (openingCash) => call('/gebeta/shift/open', { openingCash })
export const closeShift = (countedCash, differenceReason = '') => call('/gebeta/shift/close', { countedCash, differenceReason })
export const shiftHistory = (limit = 50, day = null) => call('/gebeta/shift/history', { limit, ...(day ? { day } : {}) })
export const recordShiftCashMovement = (kind, amount, note, reference = '') => call('/gebeta/shift/cash-movement', { kind, amount, note, reference })
export const staffHistory = (days = 30) => call('/gebeta/staff/history', { days })
export const staffWorkSession = (action = 'current', role, acknowledged = false, extra = {}) => call('/gebeta/work/session', { action, role, acknowledged, ...extra })

// --- Purchasing: suppliers, purchase orders, goods arriving -----------------------------------
// Each answers with { purchasing: { suppliers, orders, suggestions }, stock }
export const getPurchasing = () => call('/gebeta/purchasing')
export const saveSupplier = (supplier) => call('/gebeta/supplier/save', { supplier })
export const archiveSupplier = (id) => call('/gebeta/supplier/archive', { id })
export const setSupply = (ingredient, supplier, cost) => call('/gebeta/ingredient/supply', { ingredient, supplier, cost })
export const createPurchase = (supplier, lines, confirm) => call('/gebeta/purchase/create', { supplier, lines, confirm })
export const confirmPurchase = (id) => call('/gebeta/purchase/confirm', { id })
export const cancelPurchase = (id) => call('/gebeta/purchase/cancel', { id })
export const receivePurchase = (id, lines, final) => call('/gebeta/purchase/receive', { id, lines, final })
