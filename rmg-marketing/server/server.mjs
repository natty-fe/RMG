// The marketing site's own backend: serves the built site and keeps the restaurants that registered
// in its own SQLite file. It shares nothing with the restaurant app or Odoo, on purpose.
//
//   PORT          where it listens (default 8787)
//   DB_PATH       the database file (default data/leads.db)
//   ADMIN_TOKEN   lets you read the list; with none set, the list can't be read at all
//   TRUST_PROXY   set to 1 behind nginx or similar, so rate limits see the visitor's address
import { createServer } from 'node:http'
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { timingSafeEqual, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

const HERE = dirname(fileURLToPath(import.meta.url))
const SITE = resolve(HERE, '../dist')
const MAX_BODY = 16 * 1024
const LIMIT = { tries: 5, windowMs: 60 * 60 * 1000 } // registrations per address
const STATUSES = ['new', 'called', 'signed', 'not_interested']
const PHONE = /^\+?[\d\s()-]{7,20}$/
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
}
const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; script-src 'self' 'inline-speculation-rules'; connect-src 'self' https://*.supabase.co; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
}

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    name TEXT NOT NULL,
    restaurant TEXT NOT NULL,
    phone TEXT NOT NULL,
    city TEXT,
    branches INTEGER NOT NULL DEFAULT 1,
    lang TEXT,
    status TEXT NOT NULL DEFAULT 'new',
    note TEXT,
    UNIQUE (phone, restaurant)
  )`)
  // A database made before these columns existed
  const columns = db.prepare('PRAGMA table_info(leads)').all().map((c) => c.name)
  if (!columns.includes('status')) db.exec("ALTER TABLE leads ADD COLUMN status TEXT NOT NULL DEFAULT 'new'")
  if (!columns.includes('note')) db.exec('ALTER TABLE leads ADD COLUMN note TEXT')
  return db
}

const clean = (value, max) => String(value ?? '').trim().slice(0, max)

export function validate(body) {
  const lead = {
    name: clean(body.name, 80),
    restaurant: clean(body.restaurant, 120),
    phone: clean(body.phone, 30),
    city: clean(body.city, 60),
    branches: Math.min(Math.max(Math.trunc(Number(body.branches)) || 1, 1), 500),
    lang: clean(body.lang, 5),
  }
  if (!lead.name) return { error: 'name' }
  if (!lead.restaurant) return { error: 'restaurant' }
  if (!PHONE.test(lead.phone)) return { error: 'phone' }
  return { lead }
}

// A cell starting with these runs as a formula when the file is opened in a spreadsheet
const cell = (value) => {
  const text = String(value ?? '')
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return `"${safe.replaceAll('"', '""')}"`
}

const sameToken = (a, b) => {
  const hash = (s) => createHash('sha256').update(s).digest()
  return timingSafeEqual(hash(a), hash(b))
}

export function makeServer({ db, adminToken = process.env.ADMIN_TOKEN, trustProxy = process.env.TRUST_PROXY === '1', site = SITE } = {}) {
  const hits = new Map()
  const addLead = db.prepare('INSERT INTO leads (name, restaurant, phone, city, branches, lang) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (phone, restaurant) DO NOTHING')
  const allLeads = db.prepare('SELECT id, created_at, name, restaurant, phone, city, branches, lang, status, note FROM leads ORDER BY id DESC')
  const editLead = db.prepare('UPDATE leads SET status = ?, note = ? WHERE id = ?')

  const send = (res, status, body, type = 'application/json') => {
    res.writeHead(status, { ...HEADERS, 'Content-Type': type })
    res.end(type === 'application/json' ? JSON.stringify(body) : body)
  }

  // The proxy adds the address it saw to the end; anything before that came from the visitor and can be made up
  const addressOf = (req) => (trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim()) || req.socket.remoteAddress

  const allowed = (address, now = Date.now()) => {
    const recent = (hits.get(address) ?? []).filter((at) => now - at < LIMIT.windowMs)
    recent.push(now)
    hits.set(address, recent)
    return recent.length <= LIMIT.tries
  }
  // Forget addresses that have gone quiet, so the list doesn't grow forever
  setInterval(() => {
    const now = Date.now()
    for (const [address, times] of hits) if (times.every((at) => now - at >= LIMIT.windowMs)) hits.delete(address)
  }, 10 * 60 * 1000).unref()

  const readJson = (req) =>
    new Promise((done) => {
      let size = 0
      const parts = []
      req.on('data', (chunk) => {
        size += chunk.length
        if (size <= MAX_BODY) return parts.push(chunk)
        // Stop reading: the answer goes out and the connection closes, rather than taking in the rest
        req.pause()
        done(null)
      })
      req.on('end', () => {
        try {
          done(JSON.parse(Buffer.concat(parts).toString() || '{}'))
        } catch {
          done(null)
        }
      })
      req.on('error', () => done(null))
    })

  const register = async (req, res) => {
    const body = await readJson(req)
    if (!body || typeof body !== 'object') return send(res, 400, { error: 'bad_request' })
    // Hidden from people, filled in by bots: looks like success, saves nothing
    if (body.website) return send(res, 200, { ok: true })
    const { lead, error } = validate(body)
    if (error) return send(res, 400, { error })
    // Only complete registrations count: a few typing mistakes must not lock an owner out
    if (!allowed(addressOf(req))) return send(res, 429, { error: 'too_many' })
    addLead.run(lead.name, lead.restaurant, lead.phone, lead.city, lead.branches, lead.lang)
    send(res, 200, { ok: true })
  }

  const isAdmin = (req) => Boolean(adminToken) && sameToken(String(req.headers.authorization ?? '').replace(/^Bearer /, ''), adminToken)

  // After a call: where this restaurant stands
  const updateLead = async (req, res, id) => {
    if (!isAdmin(req)) return send(res, 404, { error: 'not_found' })
    const body = await readJson(req)
    if (!body || !STATUSES.includes(body.status)) return send(res, 400, { error: 'status' })
    const done = editLead.run(body.status, clean(body.note, 300) || null, id)
    send(res, done.changes ? 200 : 404, done.changes ? { ok: true } : { error: 'not_found' })
  }

  const listLeads = (req, res, csv) => {
    if (!isAdmin(req)) return send(res, 404, { error: 'not_found' })
    const rows = allLeads.all()
    if (!csv) return send(res, 200, rows)
    const head = ['id', 'created_at', 'name', 'restaurant', 'phone', 'city', 'branches', 'lang', 'status', 'note']
    send(res, 200, [head.join(','), ...rows.map((r) => head.map((k) => cell(r[k])).join(','))].join('\n'), 'text/csv; charset=utf-8')
  }

  const serveFile = (url, res) => {
    const asked = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '')
    let file = join(site, asked)
    if (!file.startsWith(site + sep) || !existsSync(file) || !statSync(file).isFile()) file = join(site, 'index.html') // the site handles its own addresses
    if (!existsSync(file)) return send(res, 404, { error: 'not_built' })
    const cache = file.includes(`${join('dist', 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache'
    res.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': cache })
    createReadStream(file).on('error', () => res.destroy()).pipe(res)
  }

  const handle = async (req, res) => {
    const url = new URL(req.url, 'http://local')
    if (url.pathname === '/health') {
      try {
        db.prepare('SELECT 1').get()
        return send(res, 200, { ok: true })
      } catch {
        return send(res, 503, { ok: false })
      }
    }
    if (url.pathname === '/api/leads' && req.method === 'POST') return register(req, res)
    if (url.pathname === '/api/leads' && req.method === 'GET') return listLeads(req, res, false)
    if (url.pathname === '/api/leads.csv' && req.method === 'GET') return listLeads(req, res, true)
    const lead = url.pathname.match(/^\/api\/leads\/(\d+)$/)
    if (lead && req.method === 'PATCH') return updateLead(req, res, Number(lead[1]))
    if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'not_found' })
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method' })
    serveFile(url, res)
  }

  // A malformed address, or a database that won't answer, fails that one request and never the whole site
  return createServer((req, res) => {
    handle(req, res).catch((error) => {
      const bad = error instanceof URIError || error?.code === 'ERR_INVALID_URL'
      if (!bad) console.error(new Date().toISOString(), req.method, req.url, error)
      if (res.headersSent) return res.destroy()
      send(res, bad ? 400 : 500, { error: bad ? 'bad_request' : 'server' })
    })
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 8787)
  const db = openDb(process.env.DB_PATH ?? resolve(HERE, '../data/leads.db'))
  process.on('uncaughtException', (error) => console.error(new Date().toISOString(), 'uncaught', error))
  makeServer({ db }).listen(port, () => console.log(`RMG marketing site on http://localhost:${port}`))
}
