// RMG manager assistant: answers a manager's questions about their restaurant, writes the daily
// briefing, and suggests what to restock. Runs as a Supabase Edge Function so the Anthropic API key
// never reaches a browser.
//
// Request (POST, JSON):
//   { mode: "ask" | "briefing" | "stock", lang: "en" | "am" | "om",
//     snapshot: {...restaurant figures...}, question?: string, history?: [{ role, content }] }
// Answer: { text } for ask/briefing, { stock: { summary, items[] } } for stock, or { error }.
//
// Secrets (set once):  npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
// Deploy:              npx supabase functions deploy manager-ai --no-verify-jwt
//
// While RMG runs as the public demo, anyone can call this, so it is rate-limited per address and per
// day (table ai_requests). Once staff sign in through Supabase (roadmap stage 0), it must also check
// that the caller is a manager and build the snapshot from the database instead of trusting the page.
import Anthropic from 'npm:@anthropic-ai/sdk'
import { createClient } from 'npm:@supabase/supabase-js@2'

const MODEL = 'claude-opus-5-5'
const MAX_SNAPSHOT = 80_000 // characters of JSON
const MAX_QUESTION = 1_000
const PER_ADDRESS_PER_HOUR = 30
const ALL_PER_DAY = 1_500

const ALLOWED_ORIGINS = [/^https:\/\/rmg-psi\.vercel\.app$/, /^https:\/\/rmg-[a-z0-9-]+\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/]
const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.some((r) => r.test(origin)) ? origin : 'https://rmg-psi.vercel.app',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
})

const LANGUAGE = { en: 'English', am: 'Amharic (አማርኛ, Ethiopic script)', om: 'Afaan Oromo (Latin script)' } as const

// Stable instructions: the first, cached part of every request
const SYSTEM = `You are the RMG assistant for a restaurant manager in Ethiopia. RMG is the restaurant's management system: dine-in table ordering by QR code, a kitchen queue, bills and payments (cash and digital: telebirr, CBE Birr, bank), stock with recipes, staff, and reports.

You are given a JSON snapshot of the restaurant's own data. Rules:
- Answer only from the snapshot. If the data needed isn't there, say what is missing and how the manager could get it in RMG. Never invent figures.
- Money is Ethiopian birr; write it as "ETB 1,234.50". Dates: the snapshot gives both Ethiopian (E.C.) and Gregorian dates; use the Ethiopian date first.
- Be brief and practical: lead with the answer, then at most a few short bullet points. Use **bold** only for key numbers.
- Suggest, never decide: for anything touching prices, refunds, staff or orders, say what you suggest and that the manager decides.
- Be fair about staff: describe patterns, never accuse a named person; suggest checking the records.
- Write in the language the request names.
- Plain text with "- " bullets and **bold** only: no tables, headings or code blocks.`

const BRIEFING = `Write today's briefing for the manager from the snapshot:
1. One line on how the period went (sales, orders, average bill) compared with what the data allows.
2. What sold best and what is slipping.
3. Problems to look at today: stock running low or out, slow or rejected kitchen orders, open bills, cash or payment issues, guest calls.
4. Up to three concrete actions for today.
Keep it under 180 words.`

const STOCK = `From the snapshot, suggest what to restock. For each ingredient that is out, low, or will run out soon at the current rate of sales (use recipes and best sellers), give how much to buy to get back to its "full" level, in the ingredient's own unit. Most urgent first. Skip ingredients that are fine. Write "summary" and each "reason" in the requested language; keep ingredient ids exactly as in the snapshot.`

const STOCK_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ingredient_id: { type: 'string' },
          name: { type: 'string' },
          have: { type: 'number' },
          suggest: { type: 'number' },
          unit: { type: 'string' },
          urgency: { type: 'string', enum: ['now', 'soon', 'later'] },
          reason: { type: 'string' },
        },
        required: ['ingredient_id', 'name', 'have', 'suggest', 'unit', 'urgency', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['summary', 'items'],
  additionalProperties: false,
}

const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } })

// The last address in x-forwarded-for is the one Supabase's proxy saw
const addressOf = (req: Request) => req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown'

async function withinLimits(address: string) {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString()
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString()
  const [mine, all] = await Promise.all([
    db.from('ai_requests').select('id', { count: 'exact', head: true }).eq('address', address).gte('at', hourAgo),
    db.from('ai_requests').select('id', { count: 'exact', head: true }).gte('at', dayAgo),
  ])
  if ((mine.count ?? 0) >= PER_ADDRESS_PER_HOUR || (all.count ?? 0) >= ALL_PER_DAY) return false
  await db.from('ai_requests').insert({ address })
  // Now and then, drop rows older than a week
  if (Math.random() < 0.02) await db.rpc('prune_ai_requests')
  return true
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin')
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(origin) })
  if (req.method !== 'POST') return json({ error: 'method' }, 405, origin)

  let body: { mode?: string; lang?: string; snapshot?: unknown; question?: string; history?: { role: string; content: string }[] }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'bad_request' }, 400, origin)
  }
  const mode = body.mode
  const lang = (body.lang && body.lang in LANGUAGE ? body.lang : 'en') as keyof typeof LANGUAGE
  const snapshot = JSON.stringify(body.snapshot ?? {})
  const question = String(body.question ?? '').trim().slice(0, MAX_QUESTION)
  if (!['ask', 'briefing', 'stock'].includes(mode ?? '')) return json({ error: 'bad_request' }, 400, origin)
  if (snapshot.length > MAX_SNAPSHOT) return json({ error: 'too_large' }, 413, origin)
  if (mode === 'ask' && !question) return json({ error: 'bad_request' }, 400, origin)

  if (!Deno.env.get('ANTHROPIC_API_KEY')) return json({ error: 'not_configured' }, 503, origin)
  try {
    if (!(await withinLimits(addressOf(req)))) return json({ error: 'too_many' }, 429, origin)
  } catch {
    return json({ error: 'server' }, 500, origin)
  }

  // Earlier turns of an "ask" conversation: text only, last 8 messages
  const history: Anthropic.Beta.BetaMessageParam[] = (Array.isArray(body.history) ? body.history : [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-8)
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content.slice(0, 4_000) }))
  // A conversation must start with the user
  while (history.length && history[0].role !== 'user') history.shift()

  const task = mode === 'briefing' ? BRIEFING : mode === 'stock' ? STOCK : question
  // Snapshot first (cached with the instructions, so follow-up questions reuse it), then the task
  const snapshotBlock: Anthropic.Beta.BetaTextBlockParam = { type: 'text', text: `Restaurant snapshot (JSON):\n${snapshot}`, cache_control: { type: 'ephemeral' } }
  const messages: Anthropic.Beta.BetaMessageParam[] = history.length
    ? [{ role: 'user', content: [snapshotBlock, { type: 'text', text: history[0].content }] }, ...history.slice(1), { role: 'user', content: `${task}\n\nAnswer in ${LANGUAGE[lang]}.` }]
    : [{ role: 'user', content: [snapshotBlock, { type: 'text', text: `${task}\n\nAnswer in ${LANGUAGE[lang]}.` }] }]

  const client = new Anthropic()
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16_000,
      // If a request is declined by a safety check, the API retries it on a suitable model
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: mode === 'stock' ? { effort: 'medium', format: { type: 'json_schema', schema: STOCK_SCHEMA } } : { effort: 'medium' },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages,
    })
    if (response.stop_reason === 'refusal') return json({ error: 'refused' }, 200, origin)
    const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('').trim()
    if (mode === 'stock') {
      try {
        return json({ stock: JSON.parse(text) }, 200, origin)
      } catch {
        return json({ error: 'server' }, 502, origin)
      }
    }
    return json({ text }, 200, origin)
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return json({ error: 'busy' }, 429, origin)
    if (error instanceof Anthropic.AuthenticationError) return json({ error: 'not_configured' }, 503, origin)
    if (error instanceof Anthropic.APIError) return json({ error: 'server', status: error.status }, 502, origin)
    return json({ error: 'server' }, 500, origin)
  }
})
