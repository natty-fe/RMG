// Public restaurant-registration endpoint. It stores the lead through a guarded SQL function
// and sends email server-side through Brevo, so no provider credential reaches the marketing page.
import { createClient } from 'npm:@supabase/supabase-js@2'

const url = Deno.env.get('SUPABASE_URL') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const brevoKey = Deno.env.get('BREVO_API_KEY') ?? ''
const senderEmail = Deno.env.get('BREVO_SENDER_EMAIL') ?? ''
const senderName = Deno.env.get('BREVO_SENDER_NAME') || 'RMG'
const leadsEmail = Deno.env.get('BREVO_LEADS_EMAIL') ?? ''
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

const allowed = [/^https:\/\/restonus(?:-marketing|-ms)?\.pages\.dev$/, /^https:\/\/rms-marketing\.pages\.dev$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/]
const originAllowed = (origin: string | null) => !origin || allowed.some((rule) => rule.test(origin))
const cors = (origin: string | null) => ({
  ...(origin && originAllowed(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin',
})
const text = (value: unknown, limit: number) => String(value ?? '').normalize('NFKC').trim().slice(0, limit)
const email = (value: unknown) => text(value, 254).toLowerCase()
const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)

async function send(to: string, subject: string, htmlContent: string, textContent: string) {
  if (!brevoKey || !senderEmail) throw new Error('Email delivery is not configured.')
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sender: { email: senderEmail, name: senderName }, to: [{ email: to }], subject, htmlContent, textContent }),
    signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok) throw new Error('Email delivery failed.')
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin')
  const headers = { ...cors(origin), 'Content-Type': 'application/json' }
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })
  if (!originAllowed(origin)) return answer({ error: 'failed' }, 403)
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return answer({ error: 'Use POST.' }, 405)
  try {
    const body = await req.json() as Record<string, unknown>
    const name = text(body.name, 80)
    const restaurant = text(body.restaurant, 120)
    const ownerEmail = email(body.email)
    const phone = text(body.phone, 30)
    const city = text(body.city, 60)
    const branches = Math.min(Math.max(Number(body.branches) || 1, 1), 500)
    const lang = text(body.lang, 5)
    if (!validEmail(ownerEmail)) return answer({ error: 'email' }, 400)
    const { data, error } = await admin.rpc('submit_lead_with_email', {
      p_name: name, p_restaurant: restaurant, p_email: ownerEmail, p_phone: phone,
      p_city: city || null, p_branches: branches, p_lang: lang || null,
    })
    if (error) throw error
    if (!data?.ok) return answer(data ?? { error: 'failed' }, 400)
    // The lead is saved even if Brevo is temporarily unavailable. The owner still sees the
    // thank-you page; failures are logged for operators to retry rather than losing the lead.
    const subject = `We received your RMG registration - ${restaurant}`
    try {
      await send(ownerEmail, subject,
        `<p>Hello ${name},</p><p>Thanks for registering <strong>${restaurant}</strong> with RMG. Our team will contact you using the phone number you provided to help set up your restaurant.</p><p>You do not need to pay anything to register.</p><p>- ${senderName}</p>`,
        `Hello ${name},\n\nThanks for registering ${restaurant} with RMG. Our team will contact you using the phone number you provided to help with setup. You do not need to pay anything to register.\n\n- ${senderName}`)
      if (leadsEmail && leadsEmail !== ownerEmail) {
        await send(leadsEmail, `New RMG restaurant registration: ${restaurant}`,
          `<p><strong>${restaurant}</strong> registered.</p><p>Owner: ${name}<br>Email: ${ownerEmail}<br>Phone: ${phone}<br>City: ${city || '-'}<br>Branches: ${branches}</p>`,
          `${restaurant} registered. Owner: ${name}; Email: ${ownerEmail}; Phone: ${phone}; City: ${city || '-'}; Branches: ${branches}`)
      }
    } catch {
      console.error('Lead saved but notification delivery failed')
    }
    return answer({ ok: true })
  } catch {
    console.error('Marketing lead submission failed')
    return answer({ error: 'failed' }, 500)
  }
})
