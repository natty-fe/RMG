import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { makeServer, openDb, validate } from './server.mjs'

const good = { name: 'Hanna', restaurant: 'Blue Nile', phone: '+251 911 000 000', city: 'Adama', branches: 2 }

describe('validate', () => {
  it('accepts a complete registration', () => assert.equal(validate(good).lead.restaurant, 'Blue Nile'))
  it('needs a name', () => assert.equal(validate({ ...good, name: ' ' }).error, 'name'))
  it('needs a restaurant', () => assert.equal(validate({ ...good, restaurant: '' }).error, 'restaurant'))
  it('needs a real phone number', () => assert.equal(validate({ ...good, phone: 'call me' }).error, 'phone'))
  it('keeps branches sensible', () => {
    assert.equal(validate({ ...good, branches: -4 }).lead.branches, 1)
    assert.equal(validate({ ...good, branches: 99999 }).lead.branches, 500)
  })
})

describe('server', () => {
  let db, server, base
  const post = (body, headers = {}) => fetch(`${base}/api/leads`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) })
  const admin = { authorization: 'Bearer secret-token' }

  const start = async (options = {}) => {
    db = openDb(':memory:')
    server = makeServer({ db, adminToken: 'secret-token', trustProxy: true, ...options })
    await new Promise((ok) => server.listen(0, ok))
    base = `http://127.0.0.1:${server.address().port}`
  }
  before(start)
  beforeEach(async () => {
    server.close()
    await start()
  })
  after(() => server.close())

  it('saves a registration', async () => {
    assert.equal((await post(good)).status, 200)
    const rows = await (await fetch(`${base}/api/leads`, { headers: admin })).json()
    assert.equal(rows.length, 1)
    assert.equal(rows[0].restaurant, 'Blue Nile')
  })

  it('counts a repeat once', async () => {
    await post(good)
    await post(good)
    assert.equal((await (await fetch(`${base}/api/leads`, { headers: admin })).json()).length, 1)
  })

  it('says what is wrong', async () => {
    const r = await post({ ...good, phone: 'x' })
    assert.equal(r.status, 400)
    assert.equal((await r.json()).error, 'phone')
  })

  it('refuses broken JSON', async () => assert.equal((await post('{nope')).status, 400))

  it('refuses an oversized body', async () => assert.equal((await post({ ...good, name: 'x'.repeat(20000) })).status, 400))

  it('quietly drops bots', async () => {
    assert.equal((await post({ ...good, website: 'http://spam' })).status, 200)
    assert.equal((await (await fetch(`${base}/api/leads`, { headers: admin })).json()).length, 0)
  })

  it('limits one address, not everyone', async () => {
    const from = (ip, n) => post({ ...good, phone: `0911 000 0${n}0` }, { 'x-forwarded-for': ip })
    for (let n = 0; n < 5; n++) assert.equal((await from('1.1.1.1', n)).status, 200)
    assert.equal((await from('1.1.1.1', 6)).status, 429)
    assert.equal((await from('2.2.2.2', 7)).status, 200)
  })

  it('keeps the list private', async () => {
    assert.equal((await fetch(`${base}/api/leads`)).status, 404)
    assert.equal((await fetch(`${base}/api/leads`, { headers: { authorization: 'Bearer wrong' } })).status, 404)
  })

  it('has no way in without a token set', async () => {
    server.close()
    await start({ adminToken: '' })
    assert.equal((await fetch(`${base}/api/leads`, { headers: { authorization: 'Bearer ' } })).status, 404)
  })

  it('makes CSV safe to open in a spreadsheet', async () => {
    await post({ ...good, restaurant: '=HYPERLINK("http://x")' })
    const text = await (await fetch(`${base}/api/leads.csv`, { headers: admin })).text()
    assert.ok(text.includes(`"'=HYPERLINK(""http://x"")"`), text)
  })

  it('records how a call went', async () => {
    await post(good)
    const [{ id }] = await (await fetch(`${base}/api/leads`, { headers: admin })).json()
    const patch = (body, headers = admin) => fetch(`${base}/api/leads/${id}`, { method: 'PATCH', headers, body: JSON.stringify(body) })
    assert.equal((await patch({ status: 'signed' }, {})).status, 404)
    assert.equal((await patch({ status: 'nonsense' })).status, 400)
    assert.equal((await patch({ status: 'signed', note: 'Starts Monday' })).status, 200)
    const [row] = await (await fetch(`${base}/api/leads`, { headers: admin })).json()
    assert.equal(row.status, 'signed')
    assert.equal(row.note, 'Starts Monday')
  })

  it('reports health', async () => assert.equal((await fetch(`${base}/health`)).status, 200))

  it('survives a malformed address', async () => {
    assert.equal((await fetch(`${base}/%E0%A4%A`)).status, 400)
    assert.equal((await fetch(`${base}/health`)).status, 200)
  })

  it('counts the address the proxy saw, not one the visitor made up', async () => {
    const from = (forged, n) => post({ ...good, phone: `0911 000 0${n}0` }, { 'x-forwarded-for': `${forged}, 1.1.1.1` })
    for (let n = 0; n < 5; n++) assert.equal((await from(`9.9.9.${n}`, n)).status, 200)
    assert.equal((await from('9.9.9.9', 6)).status, 429)
  })

  it('sends security headers', async () => {
    const r = await fetch(`${base}/health`)
    assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/)
    assert.ok(r.headers.get('strict-transport-security'))
  })
})
