// Server-enforced password policy for staff accounts. The caller must present a valid staff
// session; Supabase Auth performs the password update after this function checks the new value.

const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && [/^https:\/\/rmg-(psi|wuk3)\.vercel\.app$/, /^https:\/\/stafs\.pages\.dev$/].some((rule) => rule.test(origin)) ? origin : 'https://rmg-psi.vercel.app',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
})

const url = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '')
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const commonPasswords = new Set([
  'password', 'password123', 'password1234', 'passw0rd123', '1234567890', '0123456789',
  '1234512345', '0987654321', '1111111111', '0000000000', 'qwertyuiop', 'qwerty1234',
  'qwerty12345', '1q2w3e4r5t', 'asdfghjkl1', 'iloveyou12', 'letmein123', 'welcome123',
  'welcome1234', 'admin12345', 'administrator', 'abcdefghij', 'changeme123', 'ethiopia123',
  'ethiopia1234', 'addisababa', 'addisababa1', 'habesha123', 'habesha1234', 'gebeta1234',
  'gebeta12345', 'rmg1234567', 'demo123456', 'demo1234567', 'restaurant', 'restaurant1',
  'manager123', 'manager1234', 'waiter1234', 'kitchen123', 'cashier123', 'staff12345',
])

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('origin')), 'Content-Type': 'application/json' }
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return answer({ error: 'Use POST.' }, 405)
  if (!url || !anonKey) return answer({ error: 'Password updates are not configured.' }, 500)

  const authorization = req.headers.get('authorization') ?? ''
  if (!/^Bearer\s+\S+$/i.test(authorization)) return answer({ error: 'Sign in again before changing your password.' }, 401)

  let password: unknown
  try {
    const body = await req.json()
    password = body?.password
  } catch {
    return answer({ error: 'Check the new password and try again.' }, 400)
  }
  if (typeof password !== 'string') return answer({ error: 'Check the new password and try again.' }, 400)

  const userResponse = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: authorization } })
  if (!userResponse.ok) return answer({ error: 'Your session has ended. Sign in again.' }, 401)
  const user = await userResponse.json()
  const email = typeof user.email === 'string' ? user.email : ''
  const staffId = email.endsWith('@staff.rmg.app') ? email.slice(0, -'@staff.rmg.app'.length).toLowerCase() : ''
  if (!staffId) return answer({ error: 'This account is not set up as staff.' }, 403)

  const lowered = password.toLowerCase()
  if (password.length < 6) return answer({ error: 'Use a password of at least 6 characters.' }, 400)
  if (password.length > 72) return answer({ error: 'Use a password of at most 72 characters.' }, 400)
  if (lowered.includes(staffId) || lowered.includes(staffId.replace('-', ''))) return answer({ error: 'Do not put your staff ID in the password.' }, 400)
  if (commonPasswords.has(lowered) || /^(.)\1+$/.test(lowered)) return answer({ error: 'This password is too easy to guess. Pick another.' }, 400)

  const update = await fetch(`${url}/auth/v1/user`, {
    method: 'PUT',
    headers: { apikey: anonKey, Authorization: authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  })
  const result = await update.json().catch(() => ({}))
  if (!update.ok) return answer({ error: result.msg || result.message || 'The password could not be updated.' }, update.status)
  return answer({ updated: true })
})
