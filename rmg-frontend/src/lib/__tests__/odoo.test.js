import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearRequestKey, flushOutbox, outbox, queueAction, rememberVisit, requestKey, visitFor } from '../odoo'

const lines = [{ key: 'a', itemId: 'a', qty: 1 }]

beforeEach(() => localStorage.clear())

describe('requestKey', () => {
  it('stays the same until the order succeeds', () => {
    expect(requestKey('t1', lines)).toBe(requestKey('t1', lines))
  })

  it('changes when the order changes', () => {
    expect(requestKey('t1', lines)).not.toBe(requestKey('t1', [{ ...lines[0], qty: 2 }]))
  })

  it('is new for the next order', () => {
    const first = requestKey('t1', lines)
    clearRequestKey('t1')
    expect(requestKey('t1', lines)).not.toBe(first)
  })
})

describe('table visits', () => {
  it('removes an obsolete access code when saving a visit', () => {
    localStorage.setItem('gebeta-visits', JSON.stringify({ 'branch/table': { secret: 'qr-secret', visit: 'visit-token', code: '1234' } }))

    rememberVisit('branch', 'table', { visit: 'visit-token' })

    expect(visitFor('branch', 'table')).toEqual({ secret: 'qr-secret', visit: 'visit-token' })
  })
})

describe('outbox', () => {
  const answer = (result) => ({ ok: true, json: async () => ({ result }) })

  it('sends in order and empties', async () => {
    const sent = []
    vi.stubGlobal('fetch', vi.fn(async (url) => (sent.push(url), answer({}))))
    queueAction('W-1', '/a', {})
    queueAction('W-1', '/b', {})
    expect(await flushOutbox('W-1')).toEqual([])
    expect(sent.map((u) => u.split('/').pop())).toEqual(['a', 'b'])
    expect(outbox()).toEqual([])
  })

  it('keeps everything when the connection is still down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    queueAction('W-1', '/a', {})
    await flushOutbox('W-1')
    expect(outbox()).toHaveLength(1)
  })

  it('never sends one person’s work as another', async () => {
    const fetcher = vi.fn(async () => answer({}))
    vi.stubGlobal('fetch', fetcher)
    queueAction('W-1', '/a', {})
    await flushOutbox('W-2')
    expect(fetcher).not.toHaveBeenCalled()
    expect(outbox()).toHaveLength(1)
  })

  it('reports what the server refused, and moves on', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ error: { message: 'No', data: { name: 'odoo.exceptions.UserError', message: 'No' } } }) })))
    queueAction('W-1', '/a', {})
    expect(await flushOutbox('W-1')).toEqual(['No'])
    expect(outbox()).toEqual([])
  })
})
