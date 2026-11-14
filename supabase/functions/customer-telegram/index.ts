// RMG customer sign-in with Telegram. The app calls this for /gebeta/customer/telegram when
// VITE_BACKEND=supabase (see rmg-frontend/src/lib/odoo.js).
//
// Request (POST, JSON): { identity }  what Telegram's login returned: { id, first_name, last_name,
//   username, photo_url, auth_date, hash }
// Answer:
//   { session: { access_token, refresh_token, expires_in, expires_at } }   signed in
//   { error, code }                                                         not signed in
//
// The identity is checked against Telegram's signature (https://core.telegram.org/widgets/login):
// HMAC-SHA256 of the sorted fields, keyed with SHA-256 of the bot token, and no older than a day.
// Each Telegram account gets one RMG customer account (an Auth user with an address made from the
// Telegram ID, never mailed). A one-time magic-link token for it is exchanged for a session at once.
//
// Secret to set: TELEGRAM_BOT_TOKEN (from @BotFather)
//   npx supabase secrets set TELEGRAM_BOT_TOKEN=<token>
// Deploy: npx supabase functions deploy customer-telegram
import { createClient } from 'npm:@supabase/supabase-js@2'

const ALLOWED_ORIGINS = [/^https:\/\/rmg-psi\.vercel\.app$/, /^https:\/\/restonus\.pages\.dev$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/]
const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.some((r) => r.test(origin)) ? origin : 'https://rmg-psi.vercel.app',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
})

const url = Deno.env.get('SUPABASE_URL') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
const MAX_AGE_S = 86400

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

// True when Telegram signed exactly these fields
async function signedByTelegram(identity: Record<string, unknown>) {
  const hash = typeof identity.hash === 'string' ? identity.hash : ''
  if (!/^[0-9a-f]{64}$/.test(hash)) return false
  const check = Object.keys(identity)
    .filter((k) => k !== 'hash' && identity[k] !== undefined && identity[k] !== null)
    .sort()
    .map((k) => `${k}=${identity[k]}`)
    .join('\n')
  const secret = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(botToken))
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(check)))
  // Compare without stopping at the first difference
  let diff = 0
  for (let i = 0; i < 64; i++) diff |= mac.charCodeAt(i) ^ hash.charCodeAt(i)
  return diff === 0
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('origin')), 'Content-Type': 'application/json' }
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return answer({ error: 'Use POST.', code: 'server' }, 405)
  if (!url || !serviceKey || !anonKey || !botToken) return answer({ error: 'Telegram sign-in isn’t set up on the server.', code: 'server' }, 500)

  let identity: Record<string, unknown>
  try {
    const text = await req.text()
    if (text.length > 2000) throw new Error('too long')
    identity = JSON.parse(text)?.identity
    if (!identity || typeof identity !== 'object') throw new Error('no identity')
  } catch {
    return answer({ error: 'Check what was sent and try again.', code: 'access_denied' }, 400)
  }
  // Only the fields Telegram signs
  const fields = ['id', 'first_name', 'last_name', 'username', 'photo_url', 'auth_date', 'hash']
  identity = Object.fromEntries(Object.entries(identity).filter(([k]) => fields.includes(k)))
  const id = String(identity.id ?? '')
  const age = Date.now() / 1000 - Number(identity.auth_date ?? 0)
  if (!/^\d{1,20}$/.test(id) || !(age >= -60 && age < MAX_AGE_S) || !(await signedByTelegram(identity))) {
    return answer({ error: 'Telegram couldn’t confirm who you are. Try again.', code: 'access_denied' }, 401)
  }

  const admin = createClient(url, serviceKey, noSession)
  const email = `tg-${id}@telegram.rmg.app`
  const name = [identity.first_name, identity.last_name].filter((x) => typeof x === 'string' && x).join(' ').slice(0, 80)
  const username = typeof identity.username === 'string' ? identity.username.slice(0, 64) : null

  // First time: the account is made, already confirmed (Telegram vouched for it)
  // app_metadata can only be set by the server, so it proves this account was made for this Telegram ID
  const { data: made, error: makeError } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { name }, app_metadata: { telegram_id: id } })
  if (makeError && !/already/i.test(makeError.message)) {
    console.error('customer-telegram: could not make the account', makeError.message)
    return answer({ error: 'The server couldn’t sign you in. Try again.', code: 'server' }, 500)
  }

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  const tokenHash = link?.properties?.hashed_token
  const userId = made?.user?.id ?? link?.user?.id
  if (linkError || !tokenHash || !userId) {
    console.error('customer-telegram: could not make a sign-in link', linkError?.message)
    return answer({ error: 'The server couldn’t sign you in. Try again.', code: 'server' }, 500)
  }
  // An account with this address that this function didn't make for this Telegram ID is never handed over
  if (link?.user?.app_metadata?.telegram_id !== id) {
    console.error('customer-telegram: address taken by an account not made for this Telegram ID', userId)
    return answer({ error: 'The server couldn’t sign you in. Try again.', code: 'server' }, 500)
  }

  // The customer profile carries the Telegram name and username
  // (a name the customer changed later in their profile is kept)
  const { error: profileError } = made?.user
    ? await admin.from('customer_profiles').upsert({ user_id: userId, name: name || (username ?? ''), telegram_user_id: id, telegram_username: username }, { onConflict: 'user_id' })
    : await admin.from('customer_profiles').update({ telegram_username: username, updated_at: new Date().toISOString() }).eq('user_id', userId)
  if (profileError) console.error('customer-telegram: profile not saved', profileError.message)

  const client = createClient(url, anonKey, noSession)
  const { data: verified, error: verifyError } = await client.auth.verifyOtp({ type: 'magiclink', token_hash: tokenHash })
  const session = verified?.session
  if (verifyError || !session || session.user?.id !== userId) {
    console.error('customer-telegram: could not open a session', verifyError?.message)
    return answer({ error: 'The server couldn’t sign you in. Try again.', code: 'server' }, 500)
  }
  return answer({ session: { access_token: session.access_token, refresh_token: session.refresh_token, expires_in: session.expires_in, expires_at: session.expires_at } })
})
