// The report chain and the admin and moderator console. With the backend every call goes to Odoo,
// which decides who may do what. The in-browser demo keeps the same things on this device, so the
// console can be tried from the page built for disk. The demo can't see a server, so it has no health.
import { acceptPlatformSession, backendOn, call, clearPlatformAuthSession, supabaseAccessToken, usesSupabase } from './odoo'
import { getSession } from './session'
import { restaurants as demoRestaurants } from './data'
import { dateToISO } from './dates'

// --- Signing in to the console ------------------------------------------------------------------
const SESSION = 'gebeta-platform'
export function consoleSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION))
  } catch {
    return null
  }
}
const remember = (person) => (person && sessionStorage.setItem(SESSION, JSON.stringify(person)), person)

export const PLATFORM_SECURITY_QUESTIONS = {
  first_pet: 'What was the name of your first pet?',
  first_school: 'What was the name of your first school?',
  childhood_friend: 'What was the first name of your childhood best friend?',
  favorite_teacher: 'What was your favorite teacher’s last name?',
  childhood_city: 'In what city did you spend most of your childhood?',
}

async function platformAuth(body, accessToken = null) {
  const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/platform-auth`, {
    method: 'POST',
    headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, 'Content-Type': 'application/json', ...(accessToken && { Authorization: `Bearer ${accessToken}` }) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  })
  const answer = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(answer.error || `Sign-in failed (${response.status}). Try again.`)
  return answer
}

export async function beginConsoleSignIn(id, password) {
  const staffId = id.trim().toUpperCase()
  if (!backendOn || !usesSupabase) return { person: await consoleSignIn(staffId, password) }
  const challenge = await platformAuth({ action: 'start_login', staff_id: staffId, password })
  return challenge.challengeId ? challenge : { person: null }
}

export async function completeConsoleSignIn(values) {
  const result = await platformAuth({ action: 'verify_login', ...values })
  acceptPlatformSession(result.session)
  return remember(result.profile)
}

export async function platformAuthAction(body) {
  return platformAuth(body, await supabaseAccessToken())
}

export async function consoleSignIn(id, password) {
  const staffId = id.trim().toUpperCase()
  if (backendOn) return remember(await call('/gebeta/platform/login', { staff_id: staffId, password }))
  return remember(demo().team.find((p) => p.id === staffId) ?? null)
}

export function consoleSignOut() {
  sessionStorage.removeItem(SESSION)
  if (usesSupabase) clearPlatformAuthSession()
  else if (backendOn) call('/gebeta/logout').catch(() => null)
}

// --- The demo's copy, on this device ------------------------------------------------------------
const DEMO = 'gebeta-demo-platform'
export const PLATFORM_STORAGE_KEY = DEMO
export const REPORTS_CHANGED_EVENT = 'gebeta-reports-changed'
const notifyReportsChanged = () => window.dispatchEvent(new Event(REPORTS_CHANGED_EVENT))
const start = () => ({
  reports: [],
  ads: [],
  added: [],
  hidden: [],
  places: {},
  team: __STAFF_AREA__
    ? [
        { id: 'P-0001', name: 'Liya', role: 'admin' },
        { id: 'P-0002', name: 'Samuel', role: 'moderator' },
      ]
    : [],
})
function demo() {
  try {
    return { ...start(), ...JSON.parse(localStorage.getItem(DEMO)) }
  } catch {
    return start()
  }
}
function change(fn) {
  const next = demo()
  fn(next)
  localStorage.setItem(DEMO, JSON.stringify(next))
  return next
}
const demoReport = (fields) => {
  const report = { id: Date.now(), kind: 'issue', author: '', table: null, note: '', reply: '', repliedBy: '', forwardedBy: '', status: 'new', branch: 'Habesha Kitchen (demo)', branchId: 'habesha-kitchen', at: Date.now(), ...fields }
  change((d) => d.reports.unshift(report))
  notifyReportsChanged()
  return report
}
const editReport = (id, fields) => {
  change((d) => {
    d.reports = d.reports.map((r) => (r.id === id ? { ...r, ...fields } : r))
  })
  notifyReportsChanged()
}
const demoBranches = () => {
  const d = demo()
  return [...demoRestaurants, ...d.added].map((r) => ({ ...r, ...d.places[r.id], listed: !d.hidden.includes(r.id) }))
}
const live = (fn) => (...args) => {
  if (!backendOn) throw new Error('backend only')
  return fn(...args)
}

// --- The restaurant's side ------------------------------------------------------------------------
// The restaurants guests can see, in the demo. With the backend they come from the store.
export const demoDirectory = () => demoBranches().filter((r) => r.listed)

// A guest tells the restaurant's manager
export const guestReport = async (branch, text, contact, table, visit, account) => {
  const serviceMode = table ? 'dinein' : 'takeaway'
  if (backendOn) {
    const result = await call('/gebeta/report/guest', { branch, text, contact, table: table ?? null, visit: visit ?? null, account_token: account?.token ?? null })
    notifyReportsChanged()
    return result
  }
  return demoReport({
    kind: 'complaint',
    source: 'guest',
    author: account?.name || contact || '',
    account: Boolean(account?.name),
    contact: contact ?? '',
    serviceMode,
    table,
    text,
  })
}

// Staff tell their manager; managers and owners reach the admins directly
export async function staffReport(text) {
  if (backendOn) {
    const result = await call('/gebeta/report/send', { text })
    notifyReportsChanged()
    return result
  }
  const session = getSession()
  const direct = session.roles.includes('manager')
  const source = session.roles.includes('owner') ? 'owner' : session.roles.at(-1)
  return demoReport({ source, author: session.name, text, ...(direct && { status: 'forwarded', forwardedBy: session.name, forwardedAt: Date.now() }) })
}

export const inbox = async () => (backendOn ? call('/gebeta/report/inbox') : demo().reports)
export async function forwardReport(id, note) {
  if (backendOn) {
    const result = await call('/gebeta/report/forward', { id, note })
    notifyReportsChanged()
    return result
  }
  editReport(id, { status: 'forwarded', note, forwardedBy: getSession()?.name, forwardedAt: Date.now() })
}
export async function handleReport(id, note) {
  if (backendOn) {
    const result = await call('/gebeta/report/handled', { id, note })
    notifyReportsChanged()
    return result
  }
  editReport(id, { status: 'handled', note })
}

export const myPlace = async () => (backendOn ? call('/gebeta/branch/mine') : demoBranches()[0])
export async function saveMyPlace(values) {
  if (backendOn) return call('/gebeta/branch/place', { values })
  change((d) => {
    d.places['habesha-kitchen'] = { ...d.places['habesha-kitchen'], ...values }
  })
  return demoBranches()[0]
}

export const showingAds = async () => {
  if (backendOn) return call('/gebeta/ads')
  const today = dateToISO(new Date())
  return demo().ads.filter((a) => a.live && (!a.start || a.start <= today) && (!a.stop || a.stop >= today))
}

// --- The console -------------------------------------------------------------------------------------
const SENT_UP = ['forwarded', 'in_progress', 'resolved']
export const consoleReports = async () => (backendOn ? call('/gebeta/platform/reports') : demo().reports.filter((r) => SENT_UP.includes(r.status)))
export async function replyReport(id, reply, status) {
  if (backendOn) return call('/gebeta/platform/reply', { id, reply, status })
  editReport(id, { status, ...(reply && { reply, repliedBy: consoleSession()?.name }) })
}
export const consoleRestaurants = async () => (backendOn ? call('/gebeta/platform/restaurants') : demoBranches())
export async function setListed(key, listed) {
  if (backendOn) return call('/gebeta/platform/listing', { key, listed })
  change((d) => {
    d.hidden = listed ? d.hidden.filter((k) => k !== key) : [...d.hidden, key]
  })
  return demoBranches()
}
export async function addRestaurant(data) {
  if (backendOn) return call('/gebeta/platform/restaurant/add', { restaurant: data })
  if (!data.name?.trim() || !data.key) throw new Error('A restaurant needs a name and a web address.')
  if (demoBranches().some((r) => r.id === data.key)) throw new Error('Another restaurant already has this web address.')
  change((d) => d.added.push({ id: data.key, name: { en: data.name, am: data.nameAm || data.name }, area: { en: data.area?.en ?? '', am: data.area?.en ?? '' }, cuisine: { en: data.cuisine?.en ?? '', am: data.cuisine?.en ?? '' }, address: data.address ?? '', lat: data.lat ?? null, lng: data.lng ?? null, tone: 'from-red-700 to-amber-600', open: true, takeaway: true, tables: [] }))
  return demoBranches()
}
export async function saveRestaurant(key, values) {
  if (backendOn) return call('/gebeta/platform/restaurant/save', { key, values })
  change((d) => {
    d.places[key] = { ...d.places[key], ...values, ...(values.name && { name: { en: values.name, am: values.name } }) }
  })
  return demoBranches()
}
export const consoleAds = async () => (backendOn ? call('/gebeta/platform/ads') : demo().ads)
export async function saveAd(ad) {
  if (backendOn) return call('/gebeta/platform/ad/save', { ad })
  return change((d) => {
    d.ads = ad.id ? d.ads.map((a) => (a.id === ad.id ? { ...a, ...ad } : a)) : [{ live: true, ...ad, id: Date.now() }, ...d.ads]
  }).ads
}
export async function deleteAd(id) {
  if (backendOn) return call('/gebeta/platform/ad/delete', { id })
  return change((d) => {
    d.ads = d.ads.filter((a) => a.id !== id)
  }).ads
}
export const consoleTeam = async () => (backendOn ? call('/gebeta/platform/team') : demo().team)
export async function addTeam(person) {
  if (backendOn) return call('/gebeta/platform/team/add', { person })
  return change((d) => d.team.push({ id: person.id.toUpperCase(), name: person.name, role: person.role })).team
}
export async function removeTeam(id) {
  if (backendOn) return call('/gebeta/platform/team/remove', { id })
  return change((d) => {
    d.team = d.team.filter((p) => p.id !== id)
  }).team
}
export const serverHealth = live(() => call('/gebeta/platform/health'))
