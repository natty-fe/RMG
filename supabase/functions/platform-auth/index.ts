// Admin/moderator sign-in and password recovery. A real password is checked first, then every
// platform login needs the account's chosen security answer and a six-digit Brevo email code.
import { createClient } from 'npm:@supabase/supabase-js@2'

const url = Deno.env.get('SUPABASE_URL') ?? ''
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const brevoKey = Deno.env.get('BREVO_API_KEY') ?? ''
const senderEmail = Deno.env.get('BREVO_SENDER_EMAIL') ?? ''
const senderName = Deno.env.get('BREVO_SENDER_NAME') || 'RMG'
const QUESTIONS: Record<string, string> = {
  first_pet: 'What was the name of your first pet?',
  first_school: 'What was the name of your first school?',
  childhood_friend: 'What was the first name of your childhood best friend?',
  favorite_teacher: 'What was your favorite teacher’s last name?',
  childhood_city: 'In what city did you spend most of your childhood?',
}
const noSession = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
const admin = createClient(url, serviceKey, noSession)
const auth = createClient(url, anonKey, noSession)

const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && [/^https:\/\/rmg-admin\.vercel\.app$/, /^https:\/\/rmg-psi\.vercel\.app$/, /^https:\/\/admean\.pages\.dev$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/].some((rule) => rule.test(origin)) ? origin : 'https://rmg-admin.vercel.app',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
})

const encoder = new TextEncoder()
const norm = (value: unknown) => String(value ?? '').normalize('NFKC').trim().toLowerCase()
const constantTime = (a: string, b: string) => {
  const x = encoder.encode(a), y = encoder.encode(b)
  if (x.length !== y.length) return false
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}
async function hmac(value: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(serviceKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)))].map((b) => b.toString(16).padStart(2, '0')).join('')
}
async function answerHash(answer: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(norm(answer)), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: encoder.encode(salt), iterations: 210_000, hash: 'SHA-256' }, key, 256)
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
const maskEmail = (email: string) => {
  const [name, domain = ''] = email.split('@')
  return `${name.slice(0, 1)}${'*'.repeat(Math.max(2, Math.min(8, name.length - 1)))}@${domain}`
}
const genericRecovery = { message: 'If the details match an active account, a verification code has been sent.' }

async function sendCode(email: string, code: string, subject: string) {
  if (!brevoKey || !senderEmail) throw new Error('Email verification is not configured. Contact the system administrator.')
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: senderEmail, name: senderName },
      to: [{ email }], subject,
      textContent: `Your RMG code is ${code}. It expires in 10 minutes. If you did not request this code, ignore this email.`,
      htmlContent: `<p>Your RMG verification code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:5px">${code}</p><p>It expires in 10 minutes. If you did not request this code, ignore this email.</p>`,
    }),
    signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok) {
    console.error('Brevo send failed:', response.status, (await response.text()).slice(0, 300))
    throw new Error('We couldn’t send the email code. Please try again shortly.')
  }
}

async function recordAttempt(userId: string | null, req: Request, identity: string, action: string) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',').pop()?.trim() || 'unknown'
  const addressHash = await hmac(`${ip}:${identity.toLowerCase()}`)
  const inserted = await admin.from('platform_auth_attempts').insert({ user_id: userId, address_hash: addressHash, action })
  if (inserted.error) throw inserted.error
  const since = new Date(Date.now() - 15 * 60_000).toISOString()
  const { count, error } = await admin.from('platform_auth_attempts').select('id', { count: 'exact', head: true })
    .eq('address_hash', addressHash).eq('action', action).gte('created_at', since)
  if (error) throw error
  if ((count ?? 0) > 10) throw new Error('Too many attempts. Wait 15 minutes before trying again.')
}

async function createChallenge(userId: string, action: 'login' | 'recovery', email: string) {
  const id = crypto.randomUUID()
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
  const { error } = await admin.from('platform_auth_challenges').insert({
    id, user_id: userId, action, otp_hash: await hmac(`${id}:${code}`),
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
  })
  if (error) throw error
  try {
    await sendCode(email, code, action === 'login' ? 'Your RMG sign-in code' : 'Your RMG password reset code')
  } catch (error) {
    await admin.from('platform_auth_challenges').delete().eq('id', id)
    throw error
  }
  return id
}

async function challengeAttempt(id: string, row: Record<string, unknown>, valid: boolean) {
  if (!valid) {
    await admin.from('platform_auth_challenges').update({ attempts: Number(row.attempts) + 1 }).eq('id', id).is('consumed_at', null)
    throw new Error('The code or answer is incorrect, or the request has expired.')
  }
  const { data, error } = await admin.from('platform_auth_challenges').update({ consumed_at: new Date().toISOString() })
    .eq('id', id).is('consumed_at', null).lt('attempts', 5).gt('expires_at', new Date().toISOString()).select('id').maybeSingle()
  if (error) throw error
  if (!data) throw new Error('This verification request has expired. Sign in again to get a new code.')
}

async function startLogin(body: Record<string, unknown>, req: Request) {
  const staffId = typeof body.staff_id === 'string' ? body.staff_id.trim().toUpperCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!staffId || !password || staffId.length > 20 || password.length > 200) return { profile: null }
  const { data: team, error } = await admin.from('platform_team')
    .select('user_id,staff_id,name,role,email,security_question').eq('staff_id', staffId).eq('active', true).maybeSingle()
  await recordAttempt(team?.user_id ?? null, req, staffId, 'login')
  if (error || !team?.user_id || !team.email) return { profile: null }
  const { data: signed, error: authError } = await auth.auth.signInWithPassword({ email: team.email, password })
  if (authError || !signed.session) return { profile: null }
  await auth.auth.signOut({ scope: 'local' })
  const challengeId = await createChallenge(team.user_id, 'login', team.email)
  return {
    challengeId, emailHint: maskEmail(team.email),
    question: team.security_question ? QUESTIONS[team.security_question] ?? null : null,
    needsSetup: !team.security_question,
  }
}

async function verifyLogin(body: Record<string, unknown>) {
  const id = typeof body.challenge_id === 'string' ? body.challenge_id : ''
  const staffId = typeof body.staff_id === 'string' ? body.staff_id.trim().toUpperCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const code = typeof body.code === 'string' ? body.code.trim() : ''
  const securityAnswer = typeof body.security_answer === 'string' ? body.security_answer : ''
  const { data: row, error } = await admin.from('platform_auth_challenges').select('*').eq('id', id).eq('action', 'login').maybeSingle()
  if (error || !row || row.consumed_at || row.attempts >= 5 || new Date(row.expires_at).getTime() <= Date.now()) {
    throw new Error('This verification request has expired. Sign in again to get a new code.')
  }
  const { data: team, error: teamError } = await admin.from('platform_team')
    .select('user_id,staff_id,name,role,email,security_question,security_answer_salt,security_answer_hash')
    .eq('user_id', row.user_id).eq('staff_id', staffId).eq('active', true).maybeSingle()
  if (teamError || !team?.email || !password) throw new Error('Sign-in could not be completed. Start again.')

  const otpOK = constantTime(await hmac(`${id}:${code}`), String(row.otp_hash))
  const setup = !team.security_question
  let questionId = team.security_question as string | null
  let salt = team.security_answer_salt as string | null
  let hash = team.security_answer_hash as string | null
  if (setup) {
    questionId = typeof body.security_question === 'string' ? body.security_question : null
    if (!questionId || !QUESTIONS[questionId]) throw new Error('Choose a security question to finish setting up sign-in.')
    if (norm(securityAnswer).length < 3 || norm(securityAnswer).length > 120) throw new Error('Enter an answer between 3 and 120 characters.')
    salt = crypto.randomUUID()
    hash = await answerHash(securityAnswer, salt)
  } else {
    if (!salt || !hash || norm(securityAnswer).length < 1) return await challengeAttempt(id, row, false)
    const supplied = await answerHash(securityAnswer, salt)
    if (!constantTime(supplied, hash)) return await challengeAttempt(id, row, false)
  }
  if (!otpOK) return await challengeAttempt(id, row, false)

  const { data: signed, error: authError } = await auth.auth.signInWithPassword({ email: team.email, password })
  if (authError || !signed.session) return await challengeAttempt(id, row, false)
  await challengeAttempt(id, row, true)
  if (setup) {
    const { error: saveError } = await admin.from('platform_team').update({
      security_question: questionId, security_answer_salt: salt, security_answer_hash: hash,
    }).eq('user_id', team.user_id).is('security_question', null)
    if (saveError) {
      await auth.auth.signOut({ scope: 'local' })
      throw saveError
    }
  }
  return { session: signed.session, profile: { id: team.staff_id, name: team.name, role: team.role } }
}

async function startRecovery(body: Record<string, unknown>, req: Request) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const securityAnswer = typeof body.security_answer === 'string' ? body.security_answer : ''
  const { data: team } = await admin.from('platform_team')
    .select('user_id,staff_id,email,security_question,security_answer_salt,security_answer_hash')
    .eq('email', email).eq('active', true).maybeSingle()
  await recordAttempt(team?.user_id ?? null, req, email || 'unknown', 'recovery')
  if (!team?.user_id || !team.email || !team.security_question || !team.security_answer_salt || !team.security_answer_hash) {
    return genericRecovery
  }
  const supplied = await answerHash(securityAnswer, team.security_answer_salt)
  if (!constantTime(supplied, team.security_answer_hash)) return genericRecovery
  const challengeId = await createChallenge(team.user_id, 'recovery', team.email)
  return { ...genericRecovery, challengeId, emailHint: maskEmail(team.email) }
}

async function finishRecovery(body: Record<string, unknown>) {
  const id = typeof body.challenge_id === 'string' ? body.challenge_id : ''
  const code = typeof body.code === 'string' ? body.code.trim() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (password.length < 16 || password.length > 100) throw new Error('The generated password did not meet the password rules. Start again.')
  const { data: row, error } = await admin.from('platform_auth_challenges').select('*').eq('id', id).eq('action', 'recovery').maybeSingle()
  if (error || !row || row.consumed_at || row.attempts >= 5 || new Date(row.expires_at).getTime() <= Date.now()) {
    throw new Error('This reset request has expired. Start again from the terminal.')
  }
  if (!constantTime(await hmac(`${id}:${code}`), String(row.otp_hash))) return await challengeAttempt(id, row, false)
  // Consume the one-time challenge before changing credentials so concurrent retries cannot
  // reuse the same email code to race multiple password updates.
  await challengeAttempt(id, row, true)
  const { data: userResult, error: userError } = await admin.auth.admin.updateUserById(row.user_id, { password })
  if (userError || !userResult.user) throw new Error('The password could not be updated. Please retry the reset.')
  await admin.from('platform_team').update({ security_question: null, security_answer_salt: null, security_answer_hash: null }).eq('user_id', row.user_id)
  return { ok: true }
}

async function changePassword(body: Record<string, unknown>, req: Request) {
  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || ''
  const current = typeof body.current_password === 'string' ? body.current_password : ''
  const next = typeof body.new_password === 'string' ? body.new_password : ''
  if (!bearer || current.length < 1 || next.length < 12 || next.length > 72 || current === next) {
    throw new Error('Enter your current password and a different new password of 12 to 72 characters.')
  }
  const { data: identity, error: identityError } = await auth.auth.getUser(bearer)
  if (identityError || !identity.user) throw new Error('Your sign-in expired. Sign in again before changing the password.')
  const { data: team, error: teamError } = await admin.from('platform_team').select('email').eq('user_id', identity.user.id).eq('active', true).maybeSingle()
  if (teamError || !team?.email) throw new Error('An active platform account was not found.')
  const { error: passwordError } = await auth.auth.signInWithPassword({ email: team.email, password: current })
  if (passwordError) throw new Error('Your current password is incorrect.')
  const { error } = await admin.auth.admin.updateUserById(identity.user.id, { password: next })
  if (error) throw new Error('The password could not be updated. Please try again.')
  return { ok: true }
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('origin')), 'Content-Type': 'application/json' }
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return answer({ error: 'Use POST.' }, 405)
  if (!url || !anonKey || !serviceKey) return answer({ error: 'Platform sign-in is not configured.' }, 500)
  let body: Record<string, unknown>
  try {
    const raw = await req.text()
    if (raw.length > 8_000) return answer({ error: 'Check the information and try again.' }, 400)
    body = JSON.parse(raw)
  } catch {
    return answer({ error: 'Check the information and try again.' }, 400)
  }
  try {
    switch (body.action) {
      case 'start_login': return answer(await startLogin(body, req))
      case 'verify_login': return answer(await verifyLogin(body))
      case 'recovery_start': return answer(await startRecovery(body, req))
      case 'recovery_finish': return answer(await finishRecovery(body))
      case 'change_password': return answer(await changePassword(body, req))
      default: return answer({ error: 'Unknown sign-in action.' }, 400)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Sign-in could not be completed.'
    const status = message.startsWith('Too many attempts') ? 429 : 400
    return answer({ error: message }, status)
  }
})
