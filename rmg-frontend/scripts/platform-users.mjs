import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { findAuthUserByEmail } from './platform-auth-user.mjs'
import { resolveSupabaseProjectUrl } from './supabase-project-url.mjs'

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
const configuredBase = resolveSupabaseProjectUrl(env.SUPABASE_URL)
const base = configuredBase || resolveSupabaseProjectUrl(env.VITE_SUPABASE_URL)
const anon = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
const service = env.SUPABASE_SERVICE_ROLE_KEY
if (env.SUPABASE_URL && !configuredBase && base) {
  console.warn('SUPABASE_URL is not a project API URL; using VITE_SUPABASE_URL for this run. Update SUPABASE_URL in your local configuration.')
}
if (!base) {
  console.error('Invalid Supabase project URL. Set SUPABASE_URL to your project API URL (for example, https://<project-ref>.supabase.co), not the Supabase dashboard URL.')
  process.exit(1)
}
if (!anon || !service) {
  console.error('Missing Supabase credentials. Set SUPABASE_ANON_KEY (or VITE_SUPABASE_ANON_KEY) and SUPABASE_SERVICE_ROLE_KEY in supabase/functions/.env or your terminal environment.')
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
async function request(path, { method = 'GET', body, key = service, prefer } = {}) {
  const response = await fetch(`${base}${path}`, { method, headers: { ...headers(key), ...(prefer && { Prefer: prefer }) }, ...(body !== undefined && { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20_000) })
  const text = await response.text()
  let value
  try { value = text ? JSON.parse(text) : null } catch { value = text }
  if (typeof value === 'string' && /^<!doctype html|^<html/i.test(value.trim())) {
    throw new Error('Supabase returned a dashboard page instead of API data. Check that SUPABASE_URL is your project API URL.')
  }
  if (!response.ok) throw new Error(value?.msg || value?.message || value?.error_description || value?.error || `Supabase request failed (${response.status})`)
  return value
}
const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && !value.toLowerCase().endsWith('@staff.rmg.app')
const validPhone = (value) => /^\+?[0-9\s()-]{7,20}$/.test(value) && value.replace(/\D/g, '').length >= 7

async function make(role) {
  if (!['admin', 'moderator'].includes(role)) throw new Error('Usage: npm.cmd run make -- admin|moderator')
  const name = await ask('Full name')
  const email = (await ask('Email address for login codes')).toLowerCase()
  const phone = await ask('Phone number (include country code if needed)')
  if (!name || name.length > 80 || !validEmail(email) || !validPhone(phone)) throw new Error('Enter a valid name, reachable email address, and phone number.')
  const initial = password()
  const emailOwner = await request(`/rest/v1/platform_team?email=eq.${encodeURIComponent(email)}&select=user_id,staff_id,role,active`)
  if (!Array.isArray(emailOwner)) throw new Error('Supabase returned an unexpected account lookup response. No account changes were made.')
  const existing = emailOwner?.[0]
  if (existing && (!existing.user_id || !existing.staff_id || !existing.role || typeof existing.active !== 'boolean')) {
    throw new Error('Supabase returned incomplete platform account data. No account changes were made.')
  }
  if (existing) {
    if (!existing.active) {
      if (!await confirm(`This email belongs to an inactive ${existing.role} account. Reactivate it as ${role}, update the name and phone, issue a new password, and require security setup`)) return
      await request(`/auth/v1/admin/users/${existing.user_id}`, { method: 'PUT', body: { email, password: initial, email_confirm: true, ban_duration: 'none', user_metadata: { name, phone } } })
      const restored = await request(`/rest/v1/platform_team?user_id=eq.${encodeURIComponent(existing.user_id)}&active=eq.false`, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: { active: true, role, name, email, phone, security_question: null, security_answer_salt: null, security_answer_hash: null },
      })
      if (!Array.isArray(restored) || restored.length !== 1) throw new Error('The password was updated, but the platform account was not reactivated. Contact an administrator before signing in.')
      console.log(`\n${role === 'admin' ? 'Administrator' : 'Moderator'} reactivated.`)
      console.log(`Staff ID: ${existing.staff_id}\nEmail: ${email}\nPhone: ${phone}\nNew password: ${initial}`)
      console.log('The user will choose a security question and answer at the next sign-in.')
      return
    }
    if (!await confirm(`This email belongs to an active ${existing.role}. Update the name and phone and issue a new password`)) return
    await request(`/auth/v1/admin/users/${existing.user_id}`, { method: 'PUT', body: { email, password: initial, email_confirm: true, user_metadata: { name, phone } } })
    await request('/rest/v1/rpc/gebeta_platform_terminal_update_contact', { method: 'POST', body: { p_staff_id: existing.staff_id, p_email: email, p_name: name, p_phone: phone } })
    console.log(`\nAccount updated.\nStaff ID: ${existing.staff_id}\nEmail: ${email}\nPhone: ${phone}\nNew password: ${initial}`)
    console.log('The user will choose a security question and answer at the next sign-in.')
    return
  }
  const authUsers = await request('/auth/v1/admin/users?per_page=1000')
  const existingAuthUser = findAuthUserByEmail(authUsers, email)
  if (existingAuthUser) {
    if (!await confirm(`This email already has an Auth account but no platform account. Link it as ${role}, update the name and phone, and issue a new password`)) return
    const account = await request('/rest/v1/rpc/gebeta_platform_bootstrap_add', { method: 'POST', body: { p_user: existingAuthUser.id, p_name: name, p_role: role, p_email: email, p_phone: phone } })
    if (typeof account?.id !== 'string') {
      throw new Error('The platform account response was incomplete. Check the platform team before retrying.')
    }
    try {
      await request(`/auth/v1/admin/users/${existingAuthUser.id}`, { method: 'PUT', body: { email, password: initial, email_confirm: true, ban_duration: 'none', user_metadata: { name, phone } } })
    } catch (error) {
      let removed
      try {
        removed = await request(`/rest/v1/platform_team?staff_id=eq.${encodeURIComponent(account.id)}`, {
          method: 'DELETE',
          prefer: 'return=representation',
        })
      } catch (cleanupError) {
        throw new Error(`The Auth update failed (${error.message}) and platform record cleanup also failed. Contact an administrator before signing in.`, { cause: cleanupError })
      }
      if (!Array.isArray(removed) || removed.length !== 1) {
        throw new Error('The Auth update failed, and the new platform record could not be confirmed as removed. Contact an administrator before signing in.', { cause: error })
      }
      throw new Error('The existing Auth account was not updated, and the new platform record was removed.', { cause: error })
    }
    console.log(`\n${role === 'admin' ? 'Administrator' : 'Moderator'} created using the existing Auth account.`)
    console.log(`Staff ID: ${account.id}\nEmail: ${email}\nPhone: ${phone}\nInitial password: ${initial}`)
    console.log('Save this password securely. The user will choose a security question and answer at first sign-in.')
    return
  }
  const user = await request('/auth/v1/admin/users', { method: 'POST', body: { email, password: initial, email_confirm: true, user_metadata: { name, phone } } })
  let account
  try {
    account = await request('/rest/v1/rpc/gebeta_platform_bootstrap_add', { method: 'POST', body: { p_user: user.id, p_name: name, p_role: role, p_email: email, p_phone: phone } })
  } catch (error) {
    try { await request(`/auth/v1/admin/users/${user.id}`, { method: 'DELETE' }) } catch { /* keep original provisioning error */ }
    throw error
  }
  console.log(`\n${role === 'admin' ? 'Administrator' : 'Moderator'} created.`)
  console.log(`Staff ID: ${account.id}\nEmail: ${email}\nPhone: ${phone}\nInitial password: ${initial}`)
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
  console.error(`\n${error.message}${error.cause ? ` ${error.cause.message}` : ''}`)
  process.exitCode = 1
} finally {
  rl.close()
}
