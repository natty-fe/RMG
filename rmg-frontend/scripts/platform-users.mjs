import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const env = { ...process.env }
for (const file of ['supabase/.env.local', 'supabase/functions/.env', 'rmg-frontend/.env.production', 'rmg-frontend/.env.local']) {
  try {
    for (const line of (await readFile(resolve(root, file), 'utf8')).split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/)
      if (match && !env[match[1]]) env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2')
    }
  } catch { /* optional local env file */ }
}
const base = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
const anon = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
const service = env.SUPABASE_SERVICE_ROLE_KEY
if (!base || !anon || !service) {
  console.error('Missing Supabase configuration. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in supabase/functions/.env or your terminal environment.')
  process.exit(1)
}

const questions = {
  first_pet: 'What was the name of your first pet?',
  first_school: 'What was the name of your first school?',
  childhood_friend: 'What was the first name of your childhood best friend?',
  favorite_teacher: 'What was your favorite teacher’s last name?',
  childhood_city: 'In what city did you spend most of your childhood?',
}
const rl = createInterface({ input, output })
const ask = async (label) => (await rl.question(`${label}: `)).trim()
const confirm = async (label) => /^y(es)?$/i.test(await ask(`${label} (yes/no)`))
const password = () => `${randomBytes(24).toString('base64url')}aA7!`
const headers = (key = service) => ({ apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' })
async function request(path, { method = 'GET', body, key = service } = {}) {
  const response = await fetch(`${base}${path}`, { method, headers: headers(key), ...(body !== undefined && { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20_000) })
  const text = await response.text()
  let value
  try { value = text ? JSON.parse(text) : null } catch { value = text }
  if (!response.ok) throw new Error(value?.msg || value?.message || value?.error_description || value?.error || `Supabase request failed (${response.status})`)
  return value
}
const validId = (value) => /^[A-Z]{1,3}-\d{3,6}$/.test(value)
const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && !value.toLowerCase().endsWith('@staff.rmg.app')

async function make(role) {
  if (!['admin', 'moderator'].includes(role)) throw new Error('Usage: npm.cmd run make -- admin|moderator')
  const staffId = (await ask('Staff ID (for example P-1001)')).toUpperCase()
  const name = await ask('Full name')
  const email = (await ask('Email address for login codes')).toLowerCase()
  if (!validId(staffId) || !name || name.length > 80 || !validEmail(email)) throw new Error('Enter a valid staff ID, name, and reachable email address.')
  const initial = password()
  const existing = await request(`/rest/v1/platform_team?staff_id=eq.${encodeURIComponent(staffId)}&active=eq.true&select=user_id,role`)
  const emailOwner = await request(`/rest/v1/platform_team?email=eq.${encodeURIComponent(email)}&select=user_id`)
  if (existing?.[0]) {
    if (!await confirm(`This ID is already an active ${existing[0].role}. Update its email and issue a new password`)) return
    if (emailOwner?.some((row) => row.user_id !== existing[0].user_id)) throw new Error('That email address belongs to another platform account.')
    await request(`/auth/v1/admin/users/${existing[0].user_id}`, { method: 'PUT', body: { email, password: initial, email_confirm: true } })
    await request('/rest/v1/rpc/gebeta_platform_terminal_update', { method: 'POST', body: { p_staff_id: staffId, p_email: email } })
    console.log(`\nAccount updated.\nStaff ID: ${staffId}\nEmail: ${email}\nNew password: ${initial}`)
    console.log('The user will choose a security question and answer at the next sign-in.')
    return
  }
  if (emailOwner?.length) throw new Error('That email address belongs to another platform account.')
  const user = await request('/auth/v1/admin/users', { method: 'POST', body: { email, password: initial, email_confirm: true, user_metadata: { staff_id: staffId, name } } })
  try {
    await request('/rest/v1/rpc/gebeta_platform_bootstrap_add', { method: 'POST', body: { p_user: user.id, p_staff_id: staffId, p_name: name, p_role: role, p_email: email } })
  } catch (error) {
    try { await request(`/auth/v1/admin/users/${user.id}`, { method: 'DELETE' }) } catch { /* keep original provisioning error */ }
    throw error
  }
  console.log(`\n${role === 'admin' ? 'Administrator' : 'Moderator'} created.`)
  console.log(`Staff ID: ${staffId}\nEmail: ${email}\nInitial password: ${initial}`)
  console.log('Save this password securely. The user will choose a security question and answer at first sign-in.')
}

async function reset(emailArg) {
  const email = (emailArg || await ask('Account email address')).trim().toLowerCase()
  if (!validEmail(email)) throw new Error('Enter the reachable email address registered to this account.')
  const rows = await request(`/rest/v1/platform_team?email=eq.${encodeURIComponent(email)}&active=eq.true&select=staff_id,email,security_question`)
  const account = rows?.[0]
  if (!account?.email) throw new Error('No active platform account was found for that email address.')
  if (!account.security_question || !questions[account.security_question]) throw new Error('This account has no security question. Ask an administrator to update its email from the terminal first.')
  console.log(`Security check: ${questions[account.security_question]}`)
  const answer = await ask('Answer')
  const challenge = await request('/functions/v1/platform-auth', { method: 'POST', key: anon, body: { action: 'recovery_start', email, security_answer: answer } })
  if (!challenge.challengeId) throw new Error('The security answer did not match. No password was changed.')
  console.log(`A six-digit code was sent to ${challenge.emailHint}.`)
  const code = await ask('Six-digit email code')
  if (!/^\d{6}$/.test(code)) throw new Error('Enter the six-digit code from the email.')
  const fresh = password()
  await request('/functions/v1/platform-auth', { method: 'POST', key: anon, body: { action: 'recovery_finish', challenge_id: challenge.challengeId, code, password: fresh } })
  console.log(`\nPassword updated for ${email}.\nNew password: ${fresh}`)
  console.log('The user will choose a new security question and answer at the next sign-in.')
}

try {
  const [action, arg] = process.argv.slice(2)
  if (action === 'make') await make(arg)
  else if (action === 'reset') await reset(arg)
  else throw new Error('Usage: npm.cmd run make -- admin|moderator  OR  npm.cmd run reset -- admin@example.com')
} catch (error) {
  console.error(`\n${error.message}`)
  process.exitCode = 1
} finally {
  rl.close()
}
