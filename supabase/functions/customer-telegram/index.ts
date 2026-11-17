// Telegram OIDC sign-in for guest accounts. The browser starts an Authorization Code + PKCE
// flow, then submits the one-time code here. This function exchanges it with Telegram, validates
// the signed ID token, and opens the corresponding Supabase customer session.
//
// Required Edge Function secrets: TELEGRAM_CLIENT_ID, TELEGRAM_CLIENT_SECRET.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5.9.6'

const ALLOWED_ORIGINS = [/^https:\/\/rmg-psi\.vercel\.app$/, /^https:\/\/restonus\.pages\.dev$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/]
const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.some((rule) => rule.test(origin)) ? origin : 'https://rmg-psi.vercel.app',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
})

const url = Deno.env.get('SUPABASE_URL') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const telegramClientId = Deno.env.get('TELEGRAM_CLIENT_ID') ?? Deno.env.get('TELEGRAM_BOT_ID') ?? ''
const telegramClientSecret = Deno.env.get('TELEGRAM_CLIENT_SECRET') ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
const telegramKeys = createRemoteJWKSet(new URL('https://oauth.telegram.org/.well-known/jwks.json'))

function answer(headers: Record<string, string>, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })
}

async function createTelegramSession(id: string, name: string, username: string | null) {
  const admin = createClient(url, serviceKey, noSession)
  const email = `tg-${id}@telegram.rmg.app`
  const { data: made, error: makeError } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { name },
    app_metadata: { telegram_id: id },
  })
  if (makeError && !/already/i.test(makeError.message)) {
    console.error('customer-telegram: account creation failed', makeError.message)
    throw new Error('The server couldn’t create your account. Try again.')
  }

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  const tokenHash = link?.properties?.hashed_token
  const userId = made?.user?.id ?? link?.user?.id
  if (linkError || !tokenHash || !userId) {
    console.error('customer-telegram: sign-in link creation failed', linkError?.message)
    throw new Error('The server couldn’t sign you in. Try again.')
  }
  // Never sign in an address that was not created for this exact Telegram identity.
  if (link?.user?.app_metadata?.telegram_id !== id) {
    console.error('customer-telegram: Telegram account identity mismatch', userId)
    throw new Error('The server couldn’t verify this Telegram account. Try again.')
  }

  const profileResult = made?.user
    ? await admin.from('customer_profiles').upsert({ user_id: userId, name: name || (username ?? ''), telegram_user_id: id, telegram_username: username }, { onConflict: 'user_id' })
    : await admin.from('customer_profiles').update({ telegram_username: username, updated_at: new Date().toISOString() }).eq('user_id', userId)
  if (profileResult.error) console.error('customer-telegram: profile update failed', profileResult.error.message)

  const client = createClient(url, anonKey, noSession)
  const { data: verified, error: verifyError } = await client.auth.verifyOtp({ type: 'magiclink', token_hash: tokenHash })
  const session = verified?.session
  if (verifyError || !session || session.user?.id !== userId) {
    console.error('customer-telegram: Supabase session creation failed', verifyError?.message)
    throw new Error('The server couldn’t sign you in. Try again.')
  }
  return { session: { access_token: session.access_token, refresh_token: session.refresh_token, expires_in: session.expires_in, expires_at: session.expires_at } }
}

async function exchangeTelegramCode(data: Record<string, unknown>) {
  const code = typeof data.code === 'string' ? data.code : ''
  const verifier = typeof data.verifier === 'string' ? data.verifier : ''
  const nonce = typeof data.nonce === 'string' ? data.nonce : ''
  const redirectUri = typeof data.redirectUri === 'string' ? data.redirectUri : ''
  const state = typeof data.state === 'string' ? data.state : ''
  if (!telegramClientId || !telegramClientSecret) throw new Error('Telegram sign-in isn’t configured on the server yet.')
  if (!code || code.length > 2048 || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || !/^[A-Za-z0-9_-]{20,128}$/.test(state) || !/^[A-Za-z0-9_-]{20,128}$/.test(nonce)) {
    throw new Error('Telegram sign-in expired. Please try again.')
  }
  let redirect: URL
  try {
    redirect = new URL(redirectUri)
  } catch {
    throw new Error('Telegram sign-in used an invalid return address.')
  }
  if (redirect.pathname !== '/account' || redirect.searchParams.get('telegram') !== 'callback' || [...redirect.searchParams.keys()].length !== 1 || redirect.hash || !ALLOWED_ORIGINS.some((rule) => rule.test(redirect.origin))) {
    throw new Error('Telegram sign-in used an unapproved return address.')
  }

  const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirect.toString(), client_id: telegramClientId, code_verifier: verifier })
  const tokenResponse = await fetch('https://oauth.telegram.org/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${telegramClientId}:${telegramClientSecret}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  })
  const tokens = await tokenResponse.json().catch(() => ({}))
  if (!tokenResponse.ok || typeof tokens.id_token !== 'string') throw new Error('Telegram could not complete sign-in. Please try again.')

  let claims: Record<string, unknown>
  try {
    const verified = await jwtVerify(tokens.id_token, telegramKeys, {
      issuer: 'https://oauth.telegram.org',
      audience: telegramClientId,
      algorithms: ['RS256'],
      maxTokenAge: '10 minutes',
    })
    claims = verified.payload as Record<string, unknown>
  } catch {
    throw new Error('Telegram could not verify this sign-in. Please try again.')
  }
  if (claims.nonce !== nonce) throw new Error('Telegram could not verify this sign-in. Please try again.')
  const id = String(claims.id ?? claims.sub ?? '')
  if (!/^\d{1,20}$/.test(id)) throw new Error('Telegram returned an invalid account. Please try again.')
  const name = [claims.given_name, claims.family_name].filter((part) => typeof part === 'string' && part).join(' ').slice(0, 80)
  const username = typeof claims.preferred_username === 'string' ? claims.preferred_username.slice(0, 64) : null
  return createTelegramSession(id, name, username)
}

Deno.serve(async (req) => {
  const headers = cors(req.headers.get('origin'))
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return answer(headers, { error: 'Use POST.', code: 'server' }, 405)
  if (!url || !serviceKey || !anonKey) return answer(headers, { error: 'Customer sign-in isn’t set up on the server.', code: 'server' }, 500)

  let authorization: Record<string, unknown>
  try {
    const text = await req.text()
    if (text.length > 6000) throw new Error('too long')
    authorization = JSON.parse(text)?.authorization
    if (!authorization || typeof authorization !== 'object') throw new Error('no authorization')
  } catch {
    return answer(headers, { error: 'Check what was sent and try again.', code: 'access_denied' }, 400)
  }

  try {
    return answer(headers, await exchangeTelegramCode(authorization))
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Telegram sign-in failed. Please try again.'
    const status = /isn’t configured/.test(message) ? 500 : 401
    return answer(headers, { error: message, code: status === 500 ? 'server' : 'access_denied' }, status)
  }
})
