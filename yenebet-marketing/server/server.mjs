// The marketing site's own backend: serves the built site and keeps the restaurants that registered
// in its own SQLite file. It shares nothing with the restaurant app or Odoo, on purpose.
//
//   PORT          where it listens (default 8787)
//   DB_PATH       the database file (default data/leads.db)
//   ADMIN_TOKEN   lets you read the list; with none set, the list can't be read at all
//   TRUST_PROXY   set to 1 behind nginx or similar, so rate limits see the visitor's address
import { createServer } from 'node:http'
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { timingSafeEqual, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

const HERE = dirname(fileURLToPath(import.meta.url))
const SITE = resolve(HERE, '../dist')
const MAX_BODY = 16 * 1024
const LIMIT = { tries: 5, windowMs: 60 * 60 * 1000 } // registrations per address
const STATUSES = ['new', 'called', 'signed', 'not_interested']
const PHONE = /^\+?[\d\s()-]{7,20}$/
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' }
const HEADERS = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin' }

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

  const addressOf = (req) => (trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()) || req.socket.remoteAddress

  const allowed = (address, now = Date.now()) => {
    const recent = (hits.get(address) ?? []).filter((at) => now - at < LIMIT.windowMs)
    recent.push(now)
    hits.set(address, recent)
    return recent.length <= LIMIT.tries
  }

  const readJson = (req) =>
    new Promise((done) => {
      let size = 0
      const parts = []
      req.on('data', (chunk) => {
        size += chunk.length
        if (size <= MAX_BODY) parts.push(chunk)
      })
      req.on('end', () => {
        if (size > MAX_BODY) return done(null)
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
    if (!file.startsWith(site) || !existsSync(file) || !statSync(file).isFile()) file = join(site, 'index.html') // the site handles its own addresses
    if (!existsSync(file)) return send(res, 404, { error: 'not_built' })
    const cache = file.includes(`${join('dist', 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache'
    res.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': cache })
    createReadStream(file).pipe(res)
  }

  return createServer((req, res) => {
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
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 8787)
  const db = openDb(process.env.DB_PATH ?? resolve(HERE, '../data/leads.db'))
  makeServer({ db }).listen(port, () => console.log(`Yenebet marketing site on http://localhost:${port}`))
}
