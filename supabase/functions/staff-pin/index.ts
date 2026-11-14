// RMG staff PIN sign-in: a staff member switching user on a shared tablet a manager has trusted.
// The app calls this for /gebeta/login/pin when VITE_BACKEND=supabase (see rmg-frontend/src/lib/odoo.js).
//
// Request (POST, JSON): { staff_id, pin, device }   (device: the token /gebeta/device/trust gave)
// Answer:
//   { session: { access_token, refresh_token, expires_in, expires_at }, profile }   signed in
//   { profile: null }                                                               wrong ID, PIN or device
//   { error, code }                                                                 too many tries, or a fault
//
// The checks are in the database (gebeta_pin_check in supabase/staging/20261108000400_back_office.sql):
// the device must be trusted and of the person's branch, the PIN matches its bcrypt hash, at most 5
// wrong PINs per person and device in 10 minutes and 60 tries per address. Only then is a session
// made: a one-time magic-link token is generated for the person's account with the service role and
// exchanged for a session straight away. Nothing is emailed and the password is left alone.
//
// Secrets: none to set. SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided to
// every Edge Function by Supabase.
// Deploy: npx supabase functions deploy staff-pin
//   (the app sends the anon key as its bearer token, so the default JWT check passes)
import { createClient } from 'npm:@supabase/supabase-js@2'

const ALLOWED_ORIGINS = [/^https:\/\/rmg-psi\.vercel\.app$/, /^https:\/\/rmg-wuk3\.vercel\.app$/, /^https:\/\/stafs\.pages\.dev$/, /^https:\/\/admean\.pages\.dev$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/]
const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.some((r) => r.test(origin)) ? origin : 'https://rmg-psi.vercel.app',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
})

const url = Deno.env.get('SUPABASE_URL') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }

// The address the request came from (the last x-forwarded-for entry is the one Supabase saw)
const clientIp = (req: Request) => (req.headers.get('x-forwarded-for') ?? '').split(',').pop()?.trim() || ''

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('origin')), 'Content-Type': 'application/json' }
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return answer({ error: 'Use POST.', code: 'server' }, 405)
  if (!url || !serviceKey || !anonKey) return answer({ error: 'Sign-in isn’t set up on the server.', code: 'server' }, 500)

  let body: Record<string, unknown>
  try {
    const text = await req.text()
    if (text.length > 2000) return answer({ error: 'Check what was sent and try again.', code: 'access_denied' }, 400)
    body = JSON.parse(text)
  } catch {
    return answer({ error: 'Check what was sent and try again.', code: 'access_denied' }, 400)
  }
  const staffId = typeof body?.staff_id === 'string' ? body.staff_id.trim().toUpperCase() : ''
  const pin = typeof body?.pin === 'string' || typeof body?.pin === 'number' ? String(body.pin) : ''
  const device = typeof body?.device === 'string' ? body.device : ''
  // As Odoo: anything missing is simply not a sign-in
  if (!staffId || !pin || !device) return answer({ profile: null })
  if (staffId.length > 20 || pin.length > 12 || device.length > 200) return answer({ profile: null })

  const admin = createClient(url, serviceKey, noSession)
  const { data: check, error: checkError } = await admin.rpc('gebeta_pin_check', { p: { staff_id: staffId, pin, device, ip: clientIp(req) } })
  if (checkError) {
    console.error('staff-pin: check failed', checkError.message)
    return answer({ error: 'The server couldn’t check the PIN. Try again.', code: 'server' }, 500)
  }
  if (!check?.ok) {
    if (check?.error) return answer({ error: check.error, code: check.code ?? 'access_denied' }, 429)
    return answer({ profile: null })
  }

  // A one-time token for this person's account, exchanged for a session at once
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email: check.email })
  const tokenHash = link?.properties?.hashed_token
  if (linkError || !tokenHash) {
    console.error('staff-pin: could not make a sign-in link', linkError?.message)
    return answer({ error: 'The server couldn’t sign you in. Try again.', code: 'server' }, 500)
  }
  const client = createClient(url, anonKey, noSession)
  const { data: verified, error: verifyError } = await client.auth.verifyOtp({ type: 'magiclink', token_hash: tokenHash })
  const session = verified?.session
  if (verifyError || !session || session.user?.id !== check.user_id) {
    console.error('staff-pin: could not open a session', verifyError?.message)
    return answer({ error: 'The server couldn’t sign you in. Try again.', code: 'server' }, 500)
  }
  return answer({
    session: { access_token: session.access_token, refresh_token: session.refresh_token, expires_in: session.expires_in, expires_at: session.expires_at },
    profile: check.profile,
  })
})
