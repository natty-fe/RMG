import { createClient } from 'npm:@supabase/supabase-js@2'

const url = Deno.env.get('SUPABASE_URL') ?? ''
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const verifierUrl = Deno.env.get('GEBETA_PAYMENT_VERIFIER_URL') ?? ''
const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && [/^https:\/\/rmg-(psi|wuk3)\.vercel\.app$/, /^https:\/\/stafs\.pages\.dev$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/].some((rule) => rule.test(origin)) ? origin : 'https://stafs.pages.dev',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
})
const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })

function verifierEndpoint() {
  const endpoint = new URL(verifierUrl)
  if (endpoint.pathname === '/') endpoint.pathname = '/verify'
  return endpoint.toString()
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('origin')), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return answer({ error: 'Use POST.' }, 405)
  if (!url || !anonKey || !serviceKey) return answer({ error: 'Payment checking is not configured.' }, 500)

  const bearer = req.headers.get('authorization') ?? ''
  const token = bearer.match(/^Bearer\s+(\S+)$/i)?.[1]
  let user: { id: string } | null = null
  if (token) {
    const { data: userResult, error: userError } = await auth.auth.getUser(token)
    if (!userError && userResult.user) user = userResult.user
  }

  let billNumber = ''
  let key = ''
  let branchId = 0
  let guestVisit: { branch: string; table: string; visit: string; ref: string } | null = null
  try {
    const body = await req.json()
    billNumber = String(body?.bill ?? '').trim().slice(0, 40)
    key = String(body?.key ?? '').trim().slice(0, 160)
    branchId = Number(body?.branchId)
    if (body?.guestAuto === true) guestVisit = {
      branch: String(body?.branch ?? '').trim().slice(0, 40),
      table: String(body?.table ?? '').trim().slice(0, 40),
      visit: String(body?.visit ?? '').trim().slice(0, 100),
      ref: String(body?.ref ?? '').trim().slice(0, 40),
    }
  } catch { /* return the same safe validation response below */ }
  let effectiveBranch = branchId
  let isGuestAuto = Boolean(guestVisit)
  let selectedPayment: any = null

  if (guestVisit) {
    if (!guestVisit.branch || !guestVisit.table || !guestVisit.visit || !guestVisit.ref) return answer({ error: 'The guest payment details are incomplete.' }, 400)
    const { data: branch } = await admin.from('branches').select('id').eq('key', guestVisit.branch).maybeSingle()
    if (!branch) return answer({ error: 'This restaurant could not be found.' }, 404)
    effectiveBranch = branch.id
    const { data: table } = await admin.from('tables').select('id').eq('branch_id', effectiveBranch).eq('key', guestVisit.table).maybeSingle()
    if (!table) return answer({ error: 'This table could not be found.' }, 404)
    const { data: visit } = await admin.from('visits').select('id').eq('branch_id', effectiveBranch).eq('table_id', table.id).eq('token', guestVisit.visit).is('ended_at', null).maybeSingle()
    if (!visit) return answer({ error: 'This table session has ended. Ask the cashier to check the payment.' }, 403)
    const { data: bill } = await admin.from('bills').select('id,status').eq('branch_id', effectiveBranch).eq('visit_id', visit.id).eq('status', 'open').maybeSingle()
    if (!bill) return answer({ error: 'This table has no open bill.' }, 404)
    const { data: payment, error: paymentError } = await admin.from('payments')
      .select('id,branch_id,amount,method,provider,ref,status,verification_checked_at')
      .eq('branch_id', effectiveBranch).eq('bill_id', bill.id).eq('ref', guestVisit.ref).eq('payer', 'guest').maybeSingle()
    if (paymentError || !payment) return answer({ error: 'The submitted payment could not be found.' }, 404)
    if (payment.verification_checked_at) return answer({ checked: true }, 200)
    selectedPayment = payment
  } else {
    if (!user) return answer({ error: 'Sign in again before checking this payment.' }, 401)
    if (!billNumber || !key || !Number.isSafeInteger(branchId) || branchId <= 0) return answer({ error: 'Select a payment to check again.' }, 400)
    const { data: staffRow, error: staffError } = await admin.from('staff')
      .select('id,branch_id,roles').eq('user_id', user.id).eq('branch_id', branchId).eq('active', true).maybeSingle()
    if (staffError || !staffRow || !Array.isArray(staffRow.roles)) return answer({ error: 'This staff session is not active.' }, 403)
    const staff = staffRow
    const { data: bill, error: billError } = await admin.from('bills').select('id,status,table_id')
      .eq('branch_id', staff.branch_id).eq('number', billNumber).maybeSingle()
    if (billError || !bill) return answer({ error: 'This bill could not be found.' }, 404)
    if (bill.status !== 'open') return answer({ error: 'This bill is already closed.' }, 409)
    const { data: payment, error: paymentError } = await admin.from('payments')
      .select('id,branch_id,amount,method,provider,ref,status,verification_checked_at,taken_by')
      .eq('branch_id', staff.branch_id).eq('bill_id', bill.id).eq('key', key).maybeSingle()
    if (paymentError || !payment) return answer({ error: 'This payment could not be found on the selected bill.' }, 404)
    const hasCashierRole = staff.roles.some((role) => ['cashier', 'manager', 'owner'].includes(role))
    const isOwnWaiterPayment = staff.roles.includes('waiter') && payment.taken_by === staff.id && bill.table_id !== null
    if (!hasCashierRole && !isOwnWaiterPayment) return answer({ error: 'Only a cashier can check this payment.' }, 403)
    selectedPayment = payment
  }

  const payment = selectedPayment
  if (payment.method !== 'digital' || payment.status !== 'initiated') return answer({ error: 'Only a waiting digital payment can be checked again.' }, 409)

  const { data: provider } = await admin.from('payment_providers').select('key,name,account')
    .eq('branch_id', effectiveBranch).eq('key', payment.provider).maybeSingle()
  const providerName = String(provider?.name ?? '').toLowerCase()
  const providerKey = String(payment.provider ?? '').toLowerCase()
  const bank = providerKey === 'telebirr' || providerName.includes('telebirr')
    ? 'TELEBIRR'
    : providerKey.includes('cbe') || providerName.includes('cbe bank') || providerName.includes('cbe birr')
      ? 'CBE' : null

  const finish = async (status: 'verified' | 'failed' | 'manual', message: string, transactionNumber = '') => {
    const { error } = await admin.from('payments').update({
      verification_status: status,
      verification_message: message.slice(0, 240),
      verification_checked_at: new Date().toISOString(),
      receipt_transaction_id: transactionNumber.slice(0, 60) || null,
    }).eq('id', payment.id).eq('status', 'initiated')
    if (error) return answer({ error: 'The check result could not be saved. Please refresh and try again.' }, 500)
    // A verified receipt is only guidance. Cashier approval remains a separate action.
    return answer(isGuestAuto ? { checked: true } : { checked: true, status, message })
  }

  if (!bank) return finish('manual', 'Automatic receipt checks support Telebirr and CBE Bank only. Check this payment in the provider app.')
  if (!provider?.account?.trim()) return finish('manual', 'Set the branch receiving account in payment settings before automatic checks.')
  if (!verifierUrl) return finish('manual', 'Automatic receipt checking is not configured; cashier review is required.')
  if (!payment.ref) return finish('failed', 'This payment has no transaction ID to check.')

  const { error: checkingError } = await admin.from('payments').update({
    verification_status: 'checking', verification_message: 'Checking the provider receipt…', verification_checked_at: new Date().toISOString(),
  }).eq('id', payment.id).eq('status', 'initiated')
  if (checkingError) return answer({ error: 'The payment could not be queued for checking. Refresh and try again.' }, 500)

  try {
    const response = await fetch(verifierEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bank, reference: payment.ref, amountCents: payment.amount, expectedAccount: provider.account.trim(), receiptUrl: '' }),
      signal: AbortSignal.timeout(75_000),
    })
    const result = await response.json().catch(() => ({}))
    const status = ['verified', 'failed', 'manual'].includes(result?.status) ? result.status : 'manual'
    const message = typeof result?.message === 'string' ? result.message : 'The provider receipt could not be confirmed automatically.'
    return finish(status, message, String(result?.transactionNumber ?? ''))
  } catch {
    return finish('manual', 'Automatic check could not reach the receipt service; cashier review is required.')
  }
})
