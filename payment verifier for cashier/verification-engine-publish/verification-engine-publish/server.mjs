import http from 'node:http'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { VerificationEngine } = require('./dist/index.js')
const engine = new VerificationEngine()
const PORT = Number(process.env.PORT || 8787)

function reply(res, code, value) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(value))
}

function sameAccount(expected, actual) {
  const clean = (value) => String(value || '').trim().toUpperCase().replace(/\s/g, '')
  const left = clean(expected)
  const right = clean(actual)
  if (!left || !right) return false
  const normalize = (value) => value.replace(/[^A-Z0-9]/g, '')
  if (normalize(left) === normalize(right)) return true
  if (!right.includes('*')) return false
  const expectedDigits = left.replace(/\D/g, '')
  const visibleDigits = right.replace(/\D/g, '')
  return visibleDigits.length >= 4 && visibleDigits.length <= expectedDigits.length && expectedDigits.endsWith(visibleDigits)
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 4096) throw new Error('request too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') return reply(res, 200, { ok: true })
  if (req.method !== 'POST' || req.url !== '/verify') return reply(res, 404, { status: 'manual', message: 'Not found.' })
  let input
  try { input = await readBody(req) } catch { return reply(res, 400, { status: 'manual', message: 'Invalid verification request.' }) }

  const bank = input.bank === 'TELEBIRR' ? 'TELEBIRR' : input.bank === 'CBE' ? 'CBE' : null
  const reference = String(input.reference || '').trim()
  const amountCents = Number(input.amountCents)
  const expectedAccount = String(input.expectedAccount || '').trim()
  const receiptUrl = String(input.receiptUrl || '').trim()
  if (!bank || !/^[A-Za-z0-9_-]{4,40}$/.test(reference) || !Number.isSafeInteger(amountCents) || amountCents <= 0 || !expectedAccount || expectedAccount.length > 60) {
    return reply(res, 400, { status: 'manual', message: 'The payment details or branch receiving account are incomplete.' })
  }
  if (receiptUrl) {
    try {
      const parsed = new URL(receiptUrl)
      const receiptPath = parsed.pathname.split('/').filter(Boolean)
      const allowed = bank === 'TELEBIRR'
        ? parsed.protocol === 'https:' && parsed.hostname === 'transactioninfo.ethiotelecom.et' && receiptPath.length === 2 && receiptPath[0] === 'receipt' && receiptPath[1] === reference
        : parsed.protocol === 'https:' && (
            parsed.hostname === 'mbreciept.cbe.com.et' && receiptPath.length === 1 && receiptPath[0] === reference ||
            parsed.hostname === 'apps.cbe.com.et' && parsed.port === '100' && parsed.searchParams.get('id') === reference
          )
      if (!allowed) return reply(res, 400, { status: 'manual', message: 'The receipt link does not match the selected payment provider.' })
    } catch {
      return reply(res, 400, { status: 'manual', message: 'The receipt link is invalid.' })
    }
  }
  if (bank === 'TELEBIRR' && !/^[A-Za-z0-9]{8,12}$/.test(reference)) {
    return reply(res, 200, { status: 'manual', message: 'This Telebirr reference format needs a cashier check.' })
  }
  try {
    const result = await engine.verify({ bank, amount: amountCents / 100, verMethod: receiptUrl ? 'LINK' : 'TRANSACTION_REF', rawProof: receiptUrl || reference, countryCode: 'ET' })
    if (result.status !== 'SUCCESS') {
      const amountMismatch = /^Receipt amount /i.test(result.reason || '')
      return reply(res, 200, {
        status: amountMismatch ? 'failed' : 'manual',
        message: amountMismatch ? 'The receipt amount does not match this payment; cashier review is required.' : 'The provider receipt could not be read; cashier review is required.',
      })
    }
    const receipt = result.receipt.receipt
    const returnedReference = String(receipt.transactionNumber || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()
    const submittedReference = reference.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
    if (!returnedReference || (!receiptUrl && returnedReference !== submittedReference)) {
      return reply(res, 200, { status: 'failed', transactionNumber: receipt.transactionNumber || '', message: 'The receipt transaction number does not match; cashier review is required.' })
    }
    if (!receipt.receiverAccount) {
      return reply(res, 200, { status: 'manual', transactionNumber: receipt.transactionNumber || '', message: 'The receipt does not show a destination account; cashier review is required.' })
    }
    if (!sameAccount(expectedAccount, receipt.receiverAccount)) {
      return reply(res, 200, { status: 'failed', transactionNumber: receipt.transactionNumber || '', message: 'The receipt destination does not match this branch account; cashier review is required.' })
    }
    return reply(res, 200, { status: 'verified', transactionNumber: receipt.transactionNumber || '', message: 'Receipt, transaction number, amount, and destination matched. Cashier approval is still required.' })
  } catch {
    return reply(res, 200, { status: 'manual', message: 'The provider receipt is temporarily unavailable; cashier review is required.' })
  }
})

server.requestTimeout = 70000
server.headersTimeout = 72000
server.listen(PORT, '0.0.0.0')
