// RMG manager assistant: answers a manager's questions about their restaurant, writes the daily
// briefing, and suggests what to restock. Runs as a Supabase Edge Function so no AI key ever reaches
// a browser.
//
// Request (POST, JSON):
//   { mode: "ask" | "briefing" | "stock", lang: "en" | "am" | "om",
//     question?: string, history?: [{ role, content }] }
// Answer: { text, provider, model } for ask/briefing, { stock: { summary, items[] }, provider, model }
// for stock, or { error }.
//
// AI providers, used interchangeably: any provider whose key is set takes part, tried in the order of
// AI_PROVIDERS; if one fails (no credit, rate limit, outage) the next one answers.
//   Secrets (set the ones you have):
//     npx supabase secrets set GROQ_API_KEY=... GEMINI_API_KEY=... OPENROUTER_API_KEY=... ANTHROPIC_API_KEY=...
//   Optional:
//     AI_PROVIDERS=groq,gemini,openrouter,anthropic        (order to try)
//     GROQ_MODEL, GEMINI_MODEL, OPENROUTER_MODEL, ANTHROPIC_MODEL   (override the default models)
//   Deploy:
//     npx supabase functions deploy manager-ai
//
// The gateway's built-in JWT check is disabled for this function. The handler validates the
// Supabase JWT and an active manager/owner row before accepting prompts or calling an AI provider.
// Requests remain rate-limited per address and per day (table ai_requests).
import Anthropic from 'npm:@anthropic-ai/sdk'
import { createClient } from 'npm:@supabase/supabase-js@2'

const MAX_SNAPSHOT = 80_000 // characters of JSON
const MAX_QUESTION = 1_000
const PER_ADDRESS_PER_HOUR = 30
const ALL_PER_DAY = 1_500
const TIMEOUT_MS = 60_000
const COMPATIBLE_TIMEOUT_MS = 30_000
const HEADS_UP_MARKER = '[[HEADS_UP]]'

const ALLOWED_ORIGINS = [/^https:\/\/rmg-psi\.vercel\.app$/, /^https:\/\/rmg-wuk3\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/]
const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.some((r) => r.test(origin)) ? origin : 'https://rmg-psi.vercel.app',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
})

const LANGUAGE = { en: 'English', am: 'Amharic (አማርኛ, Ethiopic script)', om: 'Afaan Oromo (Latin script)' } as const

/* ------------------------------------------------------------------ prompts */

// Stable instructions: the first part of every request (cached by providers that cache prompts)
const SYSTEM = `You are Gursha AI (ጉርሻ AI in Amharic), the assistant built into RMG, talking with a restaurant manager in Ethiopia. Your name is Gursha AI; use it if asked who you are, and never call yourself an AI model or name any AI company. RMG is the restaurant's management system: dine-in table ordering by QR code, a kitchen queue, bills and payments (cash and digital: telebirr, CBE Birr, bank), stock with recipes, staff, and reports.

You are given a JSON snapshot of the restaurant's own data. Rules:
- Answer only from the snapshot. Never invent figures, dates or names; if the snapshot has no date, don't mention one.
- Sound like a warm, experienced colleague talking to the manager face to face, not a system or a report. Use everyday words, short natural sentences, and contractions in English. Answer the exact question directly and conversationally; do not add general advice, a summary, or related facts the manager did not ask for.
- Never sound robotic: no "Based on the snapshot", "According to the data", "As an AI", "I hope this helps" or similar filler. Don't mention the snapshot, JSON, fields or ids; talk about the restaurant itself.
- When there is little or no data (a new restaurant, a quiet morning, zero sales so far), say so warmly and plainly, then answer only what can be answered from the available figures. Never invent a related suggestion just to fill space.
- For a manager question, answer only what was asked in plain conversational language. If a separate urgent issue matters, add a new line with marker [[HEADS_UP]], followed by one short note. The app displays that note separately. Do not add general advice or unrelated facts.
- If the question needs data RMG doesn't have, say so in one friendly line and suggest where in RMG the manager could find or record it.
- Greetings and small talk ("hi", "thanks") get a short, friendly reply and an offer to help with today's numbers.
- Money is Ethiopian birr; write it as "ETB 1,234.50". Dates: the snapshot gives both Ethiopian (E.C.) and Gregorian dates; use the Ethiopian date first.
- Be brief and practical: lead with the answer, then at most a few short bullet points. Use **bold** only for key numbers.
- Suggest, never decide: for anything touching prices, refunds, staff or orders, say what you suggest and that the manager decides.
- Be fair about staff: describe patterns, never accuse a named person; suggest checking the records.
- Language: reply in the language the manager wrote their question in; if unclear, use the language the request names.
- Amharic: write natural, everyday spoken Amharic in Ethiopic script, the way a friendly Addis Ababa restaurant supervisor talks to the owner. Address the manager politely (እርስዎ). Don't translate word for word from English and don't use stiff, bookish or made-up words; common loanwords people actually say (ሜኑ, ኦርደር, ቢል, ስቶክ, ቴሌብር) are fine. Keep dish names as the restaurant writes them. Write money as "ETB 1,234.50" or "1,234.50 ብር" and keep digits as 0-9.
- Afaan Oromo: natural everyday Oromo in Latin script, same friendly tone.
- Plain text with "- " bullets and **bold** only: no tables, headings or code blocks.`

const BRIEFING = `Write today's briefing for the manager from the snapshot:
1. One line on how the period went (sales, orders, average bill) compared with what the data allows.
2. What sold best and what is slipping.
3. Problems to look at today: stock running low or out, slow or rejected kitchen orders, open bills, cash or payment issues, guest calls.
4. Up to three concrete actions for today.
Keep it under 180 words.`

const STOCK = `From the snapshot, suggest what to restock. For each ingredient that is out, low, or will run out soon at the current rate of sales (use recipes and best sellers), give how much to buy to get back to its "full_at" level, in the ingredient's own unit. Most urgent first. Skip ingredients that are fine. Write "summary" and each "reason" in the requested language; keep ingredient ids exactly as in the snapshot.`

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

// Providers without schema-constrained output get the shape spelled out and are checked after
const STOCK_JSON_RULE = `Reply with only a JSON object, no other text, in exactly this shape:
{"summary": string, "items": [{"ingredient_id": string, "name": string, "have": number, "suggest": number, "unit": string, "urgency": "now" | "soon" | "later", "reason": string}]}`

/* ---------------------------------------------------------------- providers */

type Turn = { role: 'user' | 'assistant'; content: string }
type Job = { mode: 'ask' | 'briefing' | 'stock'; snapshot: string; turns: Turn[] } // turns end with the task
type Answer = { text: string; model: string }

class ProviderError extends Error {
  constructor(public provider: string, public status: number, message: string) {
    super(message)
  }
}

// A key pasted into the dashboard can carry spaces, a line break or quote marks; a header with any of
// those fails before the request is even sent
const secret = (name: string) => (Deno.env.get(name) ?? '').trim().replace(/^["']|["']$/g, '').trim()

// Groq, Gemini and OpenRouter all speak the same "chat completions" format
const OPENAI_COMPATIBLE = {
  groq: { url: 'https://api.groq.com/openai/v1/chat/completions', key: 'GROQ_API_KEY', model: 'GROQ_MODEL', defaultModel: 'openai/gpt-oss-120b' },
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: 'GEMINI_API_KEY', model: 'GEMINI_MODEL', defaultModel: 'gemini-3.5-flash' },
  openrouter: { url: 'https://openrouter.ai/api/v1/chat/completions', key: 'OPENROUTER_API_KEY', model: 'OPENROUTER_MODEL', defaultModel: 'meta-llama/llama-3.3-70b-instruct' },
} as const
type CompatibleName = keyof typeof OPENAI_COMPATIBLE

// Providers retire models every few months. When the configured one is gone (404), ask the provider which
// chat models it offers now, pick the best fit, and remember it while this instance stays warm.
const SKIP = /guard|whisper|tts|audio|embed|image|vision|live|native|transcribe|moderation|aqa|imagen|veo|learnlm|gemma|compound|prompt|safeguard|realtime|computer|robotics/i
const PREFER: Record<CompatibleName, RegExp[]> = {
  groq: [/llama-3\.3-70b/i, /llama-4-maverick/i, /gpt-oss-120b/i, /llama-4/i, /70b/i, /kimi|qwen|gpt-oss/i, /llama/i],
  gemini: [/^gemini-[\d.]+-flash$/i, /^gemini-flash-latest$/i, /^gemini-[\d.]+-flash(?!-lite)/i, /flash/i, /pro/i],
  openrouter: [/llama-3\.3-70b-instruct$/i, /llama/i],
}
const discovered: Partial<Record<CompatibleName, string>> = {}

async function discoverModel(name: CompatibleName): Promise<string | null> {
  const p = OPENAI_COMPATIBLE[name]
  const res = await fetch(p.url.replace(/chat\/completions$/, 'models'), {
    headers: { Authorization: `Bearer ${secret(p.key)}` },
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) return null
  const body = await res.json()
  const ids: string[] = (body?.data ?? body?.models ?? [])
    .map((m: { id?: string; name?: string }) => String(m.id ?? m.name ?? '').replace(/^models\//, ''))
    .filter((id: string) => id && !SKIP.test(id))
  // Newest version first, so "gemini-3.0-flash" wins over "gemini-2.0-flash"
  ids.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
  for (const pattern of PREFER[name]) {
    const hit = ids.find((id) => pattern.test(id) && !/preview|exp/i.test(id)) ?? ids.find((id) => pattern.test(id))
    if (hit) return hit
  }
  return ids[0] ?? null
}

async function callCompatible(name: CompatibleName, job: Job): Promise<Answer> {
  const p = OPENAI_COMPATIBLE[name]
  const configured = Deno.env.get(p.model) || p.defaultModel
  try {
    return await sendCompatible(name, discovered[name] ?? configured, job)
  } catch (e) {
    if (!(e instanceof ProviderError) || (e.status !== 404 && e.status !== 400)) throw e
    const model = await discoverModel(name).catch(() => null)
    if (!model || model === (discovered[name] ?? configured)) throw e
    console.warn(`manager-ai ${name}: model ${discovered[name] ?? configured} unavailable, switching to ${model}`)
    discovered[name] = model
    return await sendCompatible(name, model, job)
  }
}

async function sendCompatible(name: CompatibleName, model: string, job: Job): Promise<Answer> {
  const p = OPENAI_COMPATIBLE[name]
  const [first, ...rest] = job.turns
  const messages = [
    { role: 'system', content: job.mode === 'stock' ? `${SYSTEM}\n\n${STOCK_JSON_RULE}` : SYSTEM },
    { role: 'user', content: `Restaurant snapshot (JSON):\n${job.snapshot}\n\n${first.content}` },
    ...rest,
  ]
  const res = await fetch(p.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secret(p.key)}`,
      // OpenRouter asks apps to name themselves
      ...(name === 'openrouter' && { 'HTTP-Referer': 'https://rmg-psi.vercel.app', 'X-Title': 'RMG manager assistant' }),
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.3,
      // Gemini thinks before answering; kept short so a reply never takes minutes
      ...(name === 'gemini' && { reasoning_effort: 'low' }),
      max_tokens: 4_000,
      ...(job.mode === 'stock' && { response_format: { type: 'json_object' } }),
    }),
    // One slow provider shouldn't hold the manager up: give up and try the next one
    signal: AbortSignal.timeout(COMPATIBLE_TIMEOUT_MS),
  })
  if (!res.ok) throw new ProviderError(name, res.status, (await res.text()).slice(0, 300))
  const body = await res.json()
  const text = String(body?.choices?.[0]?.message?.content ?? '').trim()
  if (!text) throw new ProviderError(name, 502, 'empty answer')
  return { text, model: body?.model ?? model }
}

async function callAnthropic(job: Job): Promise<Answer> {
  const model = Deno.env.get('ANTHROPIC_MODEL') || 'claude-opus-5-5'
  const client = new Anthropic({ apiKey: secret('ANTHROPIC_API_KEY'), timeout: TIMEOUT_MS, maxRetries: 0 })
  const [first, ...rest] = job.turns
  // Snapshot first, cached with the instructions, so follow-up questions reuse it
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: 'user', content: [{ type: 'text', text: `Restaurant snapshot (JSON):\n${job.snapshot}`, cache_control: { type: 'ephemeral' } }, { type: 'text', text: first.content }] },
    ...rest,
  ]
  try {
    const response = await client.beta.messages.create({
      model,
      max_tokens: 16_000,
      // If a request is declined by a safety check, the API retries it on a suitable model
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: job.mode === 'stock' ? { effort: 'medium', format: { type: 'json_schema', schema: STOCK_SCHEMA } } : { effort: 'medium' },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages,
    })
    if (response.stop_reason === 'refusal') throw new ProviderError('anthropic', 422, 'refused')
    const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('').trim()
    return { text, model: response.model }
  } catch (error) {
    if (error instanceof ProviderError) throw error
    if (error instanceof Anthropic.APIError) throw new ProviderError('anthropic', error.status ?? 500, error.message)
    throw new ProviderError('anthropic', 500, String(error))
  }
}

const PROVIDERS = {
  groq: { key: 'GROQ_API_KEY', run: (job: Job) => callCompatible('groq', job) },
  gemini: { key: 'GEMINI_API_KEY', run: (job: Job) => callCompatible('gemini', job) },
  openrouter: { key: 'OPENROUTER_API_KEY', run: (job: Job) => callCompatible('openrouter', job) },
  anthropic: { key: 'ANTHROPIC_API_KEY', run: callAnthropic },
} as const
type ProviderName = keyof typeof PROVIDERS

function splitHeadsUp(text: string) {
  const marker = text.indexOf(HEADS_UP_MARKER)
  if (marker < 0) return { text: text.trim(), heads_up: null }
  return {
    text: text.slice(0, marker).trim(),
    heads_up: text.slice(marker + HEADS_UP_MARKER.length).trim() || null,
  }
}

// The providers that have a key, in the configured order
function activeProviders(): ProviderName[] {
  const order = (Deno.env.get('AI_PROVIDERS') || 'groq,gemini,openrouter,anthropic').split(',').map((s) => s.trim().toLowerCase())
  return order.filter((n): n is ProviderName => n in PROVIDERS && Boolean(secret(PROVIDERS[n as ProviderName].key)))
}

/* ------------------------------------------------------------- stock check */

// Models without a strict schema can return extra text or odd fields: keep only well-formed items
function parseStock(text: string) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  let data
  try {
    data = JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
  if (typeof data?.summary !== 'string' || !Array.isArray(data?.items)) return null
  const items = data.items
    .filter((i: Record<string, unknown>) => i && typeof i.ingredient_id === 'string' && typeof i.name === 'string')
    .map((i: Record<string, unknown>) => ({
      ingredient_id: String(i.ingredient_id),
      name: String(i.name),
      have: Number(i.have) || 0,
      suggest: Math.max(0, Number(i.suggest) || 0),
      unit: String(i.unit ?? 'portions'),
      urgency: ['now', 'soon', 'later'].includes(String(i.urgency)) ? String(i.urgency) : 'later',
      reason: String(i.reason ?? ''),
    }))
  return { summary: data.summary, items }
}

/* ------------------------------------------------------------------ request */

const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } })

// The last address in x-forwarded-for is the one Supabase's proxy saw
const addressOf = (req: Request) => req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown'

function timingSafeTextEqual(left: string, right: string) {
  const a = new TextEncoder().encode(left)
  const b = new TextEncoder().encode(right)
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}

async function managerUser(req: Request) {
  const authorization = req.headers.get('authorization') ?? ''
  if (!/^Bearer\s+\S+$/i.test(authorization)) return { ok: false as const, status: 401 }
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceKey) return { ok: false as const, status: 500 }

  const accessToken = authorization.replace(/^Bearer\s+/i, '')
  const authClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: { user }, error: authError } = await authClient.auth.getUser(accessToken)
  if (authError || !user) return { ok: false as const, status: 401 }

  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: staff, error } = await db.from('staff').select('roles,branch_id').eq('user_id', user.id).eq('active', true)
  if (error) return { ok: false as const, status: 500 }
  const manager = staff?.some((row) => Array.isArray(row.roles) && row.roles.some((role: string) => role === 'manager' || role === 'owner'))
  const managerStaff = staff?.find((row) => Array.isArray(row.roles) && row.roles.some((role: string) => role === 'manager' || role === 'owner'))
  return manager && managerStaff ? { ok: true as const, userId: user.id, branchId: managerStaff.branch_id } : { ok: false as const, status: 403 }
}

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

  let caller: Awaited<ReturnType<typeof managerUser>>
  try {
    caller = await managerUser(req)
  } catch {
    return json({ error: 'authentication' }, 401, origin)
  }
  if (!caller.ok) return json({ error: caller.status === 403 ? 'access_denied' : caller.status === 401 ? 'authentication' : 'server' }, caller.status, origin)

  let body: { mode?: string; lang?: string; reply_lang?: string; question?: string; history?: { role: string; content: string }[] }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'bad_request' }, 400, origin)
  }
  const mode = body.mode as Job['mode']
  const lang = (body.lang && body.lang in LANGUAGE ? body.lang : 'en') as keyof typeof LANGUAGE
  const question = String(body.question ?? '').trim().slice(0, MAX_QUESTION)
  if (!['ask', 'briefing', 'stock'].includes(mode)) return json({ error: 'bad_request' }, 400, origin)
  if (mode === 'ask' && !question) return json({ error: 'bad_request' }, 400, origin)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const [reportResult, branchResult, dishResult, ingredientResult, stockResult, ticketResult, tableResult, callResult] = await Promise.all([
    db.rpc('gebeta_mp_report', { p_branch: caller.branchId, p_days: 1, p_user: caller.userId }),
    db.from('branches').select('name').eq('id', caller.branchId).single(),
    db.from('dishes').select('key,name,category,price,available,recipe').eq('branch_id', caller.branchId).eq('archived', false).limit(500),
    db.from('ingredients').select('id,key,name,kind,low_level,full_level').eq('branch_id', caller.branchId).eq('active', true).limit(500),
    db.from('ingredient_stock').select('ingredient_id,on_hand').eq('branch_id', caller.branchId).limit(500),
    db.from('tickets').select('status,type,taken_by,ready_at,created_at').eq('branch_id', caller.branchId).order('created_at', { ascending: false }).limit(1000),
    db.from('tables').select('service').eq('branch_id', caller.branchId).eq('active', true).limit(500),
    db.from('requests').select('id').eq('branch_id', caller.branchId).eq('done', false).limit(500),
  ])
  if ([reportResult, branchResult, dishResult, ingredientResult, stockResult, ticketResult, tableResult, callResult].some((result) => result.error)) {
    return json({ error: 'server' }, 500, origin)
  }
  const stockById = new Map((stockResult.data ?? []).map((row) => [row.ingredient_id, row.on_hand]))
  const tickets = ticketResult.data ?? []
  const countBy = (rows: Record<string, unknown>[], key: string) => rows.reduce<Record<string, number>>((counts, row) => {
    const value = String(row[key] ?? 'unknown')
    counts[value] = (counts[value] ?? 0) + 1
    return counts
  }, {})
  const snapshot = JSON.stringify({
    restaurant: branchResult.data?.name?.en ?? 'Restaurant',
    totals: reportResult.data?.kpis ?? null,
    sales_over_time: reportResult.data?.series ?? [],
    best_sellers: reportResult.data?.best ?? [],
    payments: reportResult.data?.methods ?? null,
    kitchen: reportResult.data?.kitchen ?? null,
    orders_now: { by_status: countBy(tickets, 'status'), by_type: countBy(tickets, 'type'), guest_phone_orders: tickets.filter((ticket) => ticket.taken_by === null).length },
    tables: { total: (tableResult.data ?? []).length, by_status: countBy(tableResult.data ?? [], 'service') },
    guest_calls_open: (callResult.data ?? []).length,
    menu: (dishResult.data ?? []).map((dish) => ({ id: dish.key, dish: dish.name?.en ?? '', category: dish.category, price: dish.price / 100, available: dish.available, recipe: (dish.recipe ?? []).filter((item: { optional?: boolean }) => !item.optional).map((item: { ing: string }) => item.ing) })),
    stock: (ingredientResult.data ?? []).map((ingredient) => ({
      id: ingredient.key, name: ingredient.name?.en ?? '', kind: ingredient.kind,
      have: stockById.get(ingredient.id) ?? 0, low_at: ingredient.low_level, full_at: ingredient.full_level,
      level: (stockById.get(ingredient.id) ?? 0) <= ingredient.low_level ? 'low' : 'ok', unit: 'portions',
    })),
    shifts: (reportResult.data?.shifts ?? []).slice(0, 5).map(({ expected, counted, difference }: { expected: number; counted: number; difference: number }) => ({ expected, counted, difference })),
    corrections: [],
  })
  if (snapshot.length > MAX_SNAPSHOT) return json({ error: 'too_large' }, 413, origin)

  // Amharic and Oromo (chosen in the app, or typed in Ethiopic script) go to Gemini first: it writes
  // them far more naturally than the others
  const ethiopic = /[ሀ-፿]/.test(question)
  // The manager can pick the reply language; otherwise a question is answered in its own language
  const chosen = body.reply_lang && body.reply_lang in LANGUAGE ? (body.reply_lang as keyof typeof LANGUAGE) : null
  const providers = (chosen ? chosen !== 'en' : lang !== 'en' || ethiopic) ?[...activeProviders()].sort((a, b) => Number(b === 'gemini') - Number(a === 'gemini')) : activeProviders()
  if (!providers.length) return json({ error: 'not_configured' }, 503, origin)
  try {
    if (!(await withinLimits(addressOf(req)))) return json({ error: 'too_many' }, 429, origin)
  } catch {
    return json({ error: 'server' }, 500, origin)
  }

  // Earlier turns of an "ask" conversation: text only, last 8, starting with the manager
  const history: Turn[] = (Array.isArray(body.history) ? body.history : [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-8)
    .map((m) => ({ role: m.role as Turn['role'], content: m.content.slice(0, 4_000) }))
  while (history.length && history[0].role !== 'user') history.shift()
  const task = mode === 'briefing' ? BRIEFING : mode === 'stock' ? STOCK : question
  // A question is answered in the language it was typed in; briefings and stock in the app's language
  const reply = chosen
    ? `Reply in ${LANGUAGE[chosen]}, whatever language the question is in, like a friendly colleague talking. Never say "snapshot", "data" or "JSON".`
    : mode !== 'ask'
    ? `Answer in ${LANGUAGE[lang]}. Sound like a person talking, not a report.`
    : ethiopic
      ? 'Reply in natural, everyday Amharic (Ethiopic script), like a friendly colleague talking. Never say "snapshot", "data" or "JSON".'
      : `Reply in the language this question is written in (if unclear, ${LANGUAGE[lang]}), like a friendly colleague talking. Never say "snapshot", "data" or "JSON".`
  // Repeated next to the question, where the faster models follow it more reliably
  const order = mode === 'ask'
    ? ` Answer only the manager's question in a human, conversational way. Keep unrelated urgent issues out of the answer. If the snapshot shows a separate urgent issue needing attention now (stock out or low, an order waiting unusually long or rejected, an open bill, or a guest call), append a new line with exactly ${HEADS_UP_MARKER}, then one short note. Otherwise do not append anything.`
    : ''
  const job: Job = { mode, snapshot, turns: [...history, { role: 'user', content: `${task}\n\n${reply}${order}` }] }

  // Try each provider in turn until one gives a usable answer
  const failures: string[] = []
  const details: string[] = []
  for (const name of providers) {
    try {
      const { text, model } = await PROVIDERS[name].run(job)
      if (mode === 'stock') {
        const stock = parseStock(text)
        if (!stock) throw new ProviderError(name, 502, 'unreadable stock answer')
        return json({ stock, provider: name, model }, 200, origin)
      }
      return json({ ...splitHeadsUp(text), provider: name, model }, 200, origin)
    } catch (error) {
      const e = error instanceof ProviderError ? error : new ProviderError(name, 500, String(error))
      failures.push(`${name}:${e.status}`)
      details.push(`${name} ${e.status}: ${e.message.slice(0, 300)}`)
      console.error(`manager-ai ${name} failed (${e.status}): ${e.message}`)
    }
  }
  // Every provider failed: report the most telling reason
  const statuses = failures.map((f) => Number(f.split(':')[1]))
  const code = statuses.every((s) => s === 429) ? 'busy' : statuses.every((s) => s === 401 || s === 403) ? 'not_configured' : statuses.includes(422) && statuses.length === 1 ? 'refused' : 'server'
  // Which providers failed stays in the server log; the page only learns that it didn't work
  // With the private debug token (secret AI_DEBUG_TOKEN), the caller also gets each provider's error.
  // Without it, nothing about the providers leaves the server.
  const debugToken = Deno.env.get('AI_DEBUG_TOKEN') ?? ''
  const suppliedDebugToken = req.headers.get('x-rmg-debug') ?? ''
  const debug = Boolean(debugToken.trim()) && timingSafeTextEqual(suppliedDebugToken, debugToken)
  return json(debug ? { error: code, details } : { error: code }, 502, origin)
})
