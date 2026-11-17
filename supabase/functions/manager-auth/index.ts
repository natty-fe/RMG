// Verified email sign-in and recovery for restaurant managers and owners.
import { createClient } from 'npm:@supabase/supabase-js@2'

const url = Deno.env.get('SUPABASE_URL') ?? ''
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const brevoKey = Deno.env.get('BREVO_API_KEY') ?? ''
const senderEmail = Deno.env.get('BREVO_SENDER_EMAIL') ?? ''
const senderName = Deno.env.get('BREVO_SENDER_NAME') || 'RMG'
const internalEmail = (id: string) => `${id.trim().toLowerCase()}@staff.rmg.app`
const genericRecovery = { message: 'If this email belongs to an active manager or owner account, we sent a verification code.' }
const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && [/^https:\/\/rmg-(psi|wuk3)\.vercel\.app$/, /^https:\/\/stafs\.pages\.dev$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/].some((rule) => rule.test(origin)) ? origin : 'https://stafs.pages.dev',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin',
})
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
const encoder = new TextEncoder()
const normalize = (value: unknown) => String(value ?? '').normalize('NFKC').trim().toLowerCase()
const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && !value.endsWith('@staff.rmg.app')
const timingSafe = (a: string, b: string) => {
  const x = encoder.encode(a), y = encoder.encode(b)
  if (x.length !== y.length) return false
  let difference = 0
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i]
  return difference === 0
}
async function hmac(value: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(serviceKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)))].map((b) => b.toString(16).padStart(2, '0')).join('')
}
async function currentUser(req: Request) {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || ''
  const { data, error } = await auth.auth.getUser(token)
  if (error || !data.user) throw new Error('Sign in again to continue.')
  return data.user
}
async function managerRow(userId: string) {
  const { data, error } = await admin.from('staff').select('user_id,staff_id,name,roles,branch_id,branches(name)').eq('user_id', userId).eq('active', true).overlaps('roles', ['manager', 'owner']).limit(1).maybeSingle()
  if (error || !data) throw new Error('This option is available only to active managers and owners.')
  return data as Record<string, unknown>
}
async function activeManagerByEmail(email: string) {
  const { data: contact } = await admin.from('manager_recovery_emails').select('user_id,email,verified_at').eq('email', email).not('verified_at', 'is', null).maybeSingle()
  if (!contact?.user_id) return null
  const { data: person } = await admin.from('staff').select('user_id,staff_id,name,roles,branch_id').eq('user_id', contact.user_id).eq('active', true).overlaps('roles', ['manager', 'owner']).limit(1).maybeSingle()
  return person ? { person: person as Record<string, unknown>, contact } : null
}
async function sendCode(email: string, code: string, subject: string) {
  if (!brevoKey || !senderEmail) throw new Error('Email delivery is not configured. Contact the system owner.')
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST', headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sender: { email: senderEmail, name: senderName }, to: [{ email }], subject,
      textContent: `Your RMG verification code is ${code}. It expires in 10 minutes. If you did not request it, ignore this email.`,
      htmlContent: `<p>Your RMG verification code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:5px">${code}</p><p>It expires in 10 minutes. If you did not request it, ignore this email.</p>` }),
    signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok) throw new Error('We could not send the email. Please try again shortly.')
}
async function recordAttempt(req: Request, identity: string, action: string) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',').pop()?.trim() || 'unknown'
  const addressHash = await hmac(`${ip}:${identity}:${action}`)
  await admin.from('manager_email_attempts').insert({ address_hash: addressHash, action })
  const { count } = await admin.from('manager_email_attempts').select('id', { count: 'exact', head: true }).eq('address_hash', addressHash).eq('action', action).gte('created_at', new Date(Date.now() - 15 * 60_000).toISOString())
  if ((count ?? 0) > 8) throw new Error('Too many attempts. Wait 15 minutes before trying again.')
}
async function createChallenge(userId: string, email: string, action: 'verify_email' | 'recovery') {
  const id = crypto.randomUUID()
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
  const { error } = await admin.from('manager_email_challenges').insert({ id, user_id: userId, email, action, otp_hash: await hmac(`${id}:${code}`), expires_at: new Date(Date.now() + 10 * 60_000).toISOString() })
  if (error) throw error
  try { await sendCode(email, code, action === 'recovery' ? 'Your RMG password reset code' : 'Verify your RMG manager email') }
  catch (error) { await admin.from('manager_email_challenges').delete().eq('id', id); throw error }
  return id
}
async function consumeChallenge(id: string, code: string, action: 'verify_email' | 'recovery', userId?: string) {
  const query = admin.from('manager_email_challenges').select('*').eq('id', id).eq('action', action)
  const { data: row } = userId ? await query.eq('user_id', userId).maybeSingle() : await query.maybeSingle()
  if (!row || row.consumed_at || row.attempts >= 5 || new Date(row.expires_at).getTime() <= Date.now()) throw new Error('This code is incorrect or has expired. Request a new one.')
  if (!timingSafe(await hmac(`${id}:${code}`), String(row.otp_hash))) {
    await admin.from('manager_email_challenges').update({ attempts: Number(row.attempts) + 1 }).eq('id', id).is('consumed_at', null)
    throw new Error('This code is incorrect or has expired. Request a new one.')
  }
  const { data } = await admin.from('manager_email_challenges').update({ consumed_at: new Date().toISOString() }).eq('id', id).is('consumed_at', null).select('id').maybeSingle()
  if (!data) throw new Error('This code is incorrect or has expired. Request a new one.')
  return row as Record<string, unknown>
}
async function status(req: Request) {
  const user = await currentUser(req); await managerRow(user.id)
  const { data } = await admin.from('manager_recovery_emails').select('email,verified_at').eq('user_id', user.id).maybeSingle()
  return { email: data?.email ?? '', verified: Boolean(data?.verified_at) }
}
async function startVerification(body: Record<string, unknown>, req: Request) {
  const user = await currentUser(req); await managerRow(user.id)
  const email = normalize(body.email)
  if (!validEmail(email)) throw new Error('Enter a real work or personal email address.')
  await recordAttempt(req, `${user.id}:${email}`, 'verify_email')
  const { data: existing } = await admin.from('manager_recovery_emails').select('user_id').eq('email', email).maybeSingle()
  if (existing && existing.user_id !== user.id) throw new Error('That email is already used by another manager account.')
  await admin.from('manager_recovery_emails').upsert({ user_id: user.id, email, verified_at: null, updated_at: new Date().toISOString() })
  return { challengeId: await createChallenge(user.id, email, 'verify_email'), message: 'We sent a six-digit verification code to that email.' }
}
async function finishVerification(body: Record<string, unknown>, req: Request) {
  const user = await currentUser(req); await managerRow(user.id)
  const row = await consumeChallenge(String(body.challenge_id ?? ''), String(body.code ?? '').trim(), 'verify_email', user.id)
  await admin.from('manager_recovery_emails').update({ verified_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('user_id', user.id).eq('email', String(row.email))
  return { email: row.email, verified: true }
}
async function emailLogin(body: Record<string, unknown>, req: Request) {
  const email = normalize(body.email), password = String(body.password ?? '')
  if (!validEmail(email) || !password) return { profile: null }
  await recordAttempt(req, email, 'email_login')
  const found = await activeManagerByEmail(email)
  if (!found) return { profile: null }
  const { data, error } = await auth.auth.signInWithPassword({ email: internalEmail(String(found.person.staff_id)), password })
  if (error || !data.session) return { profile: null }
  return { session: data.session }
}
async function startRecovery(body: Record<string, unknown>, req: Request) {
  const email = normalize(body.email)
  if (!validEmail(email)) return genericRecovery
  await recordAttempt(req, email, 'recovery')
  const found = await activeManagerByEmail(email)
  if (!found) return genericRecovery
  try {
    await createChallenge(String(found.person.user_id), email, 'recovery')
  } catch (error) {
    // Keep delivery/configuration failures from making valid addresses distinguishable
    // from addresses without a manager account.
    console.error('Manager password recovery email could not be sent:', error)
  }
  return genericRecovery
}
async function finishRecovery(body: Record<string, unknown>) {
  const email = normalize(body.email)
  const { data: pending } = await admin.from('manager_email_challenges').select('id').eq('email', email).eq('action', 'recovery').is('consumed_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (!pending?.id) throw new Error('This code is incorrect or has expired. Request a new one.')
  const row = await consumeChallenge(String(pending.id), String(body.code ?? '').trim(), 'recovery')
  const password = String(body.password ?? '')
  const { data: person } = await admin.from('staff').select('staff_id').eq('user_id', row.user_id).eq('active', true).overlaps('roles', ['manager', 'owner']).limit(1).maybeSingle()
  const id = String(person?.staff_id ?? '')
  if (!id || password.length < 10 || password.length > 72 || password.toLowerCase().includes(id.toLowerCase().replace('-', ''))) throw new Error('Use a strong new password of 10 to 72 characters that does not include your staff ID.')
  const { error } = await admin.auth.admin.updateUserById(String(row.user_id), { password })
  if (error) throw new Error('The password could not be updated. Please try again.')
  return { ok: true }
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('origin')), 'Content-Type': 'application/json' }
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return answer({ error: 'Use POST.' }, 405)
  if (!url || !anonKey || !serviceKey) return answer({ error: 'Manager email sign-in is not configured.' }, 500)
  try {
    const body = await req.json() as Record<string, unknown>
    const result = await ({ status: (_body, request) => status(request), start_verification: startVerification, finish_verification: finishVerification, email_login: emailLogin, recovery_start: startRecovery, recovery_finish: finishRecovery } as Record<string, (b: Record<string, unknown>, r: Request) => Promise<unknown>>)[String(body.action)]?.(body, req)
    if (result === undefined) return answer({ error: 'Unknown account action.' }, 400)
    return answer(result)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The request could not be completed.'
    return answer({ error: message }, message.startsWith('Too many attempts') ? 429 : 400)
  }
})
