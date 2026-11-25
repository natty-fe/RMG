const REF_PATTERN = /^[A-Za-z0-9_-]{4,40}$/

const providerText = (provider) => typeof provider === 'object' && provider
  ? `${provider.id || ''} ${provider.name || ''}`.toLowerCase()
  : String(provider || '').toLowerCase()
const isTelebirr = (provider) => providerText(provider).includes('telebirr')
const isCbe = (provider) => {
  const id = String(typeof provider === 'object' ? provider?.id || '' : provider || '').toLowerCase()
  const name = String(typeof provider === 'object' ? provider?.name || '' : '').toLowerCase()
  return ['cbe', 'cbe-bank', 'cbe_bank'].includes(id) || name.includes('cbe bank') || name.includes('commercial bank of ethiopia')
}

function referenceFromUrl(value, provider) {
  let url
  try { url = new URL(value) } catch { return null }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  let ref = ''
  if (isTelebirr(provider) && url.hostname.toLowerCase() === 'transactioninfo.ethiotelecom.et') {
    const parts = url.pathname.split('/').filter(Boolean)
    if (parts.length === 2 && parts[0].toLowerCase() === 'receipt') ref = parts[1]
  } else if (isCbe(provider) && url.hostname.toLowerCase() === 'mbreciept.cbe.com.et') {
    const parts = url.pathname.split('/').filter(Boolean)
    if (parts.length === 1) ref = parts[0]
  } else if (isCbe(provider) && url.hostname.toLowerCase() === 'apps.cbe.com.et' && url.port === '100') {
    ref = url.searchParams.get('id') || ''
  }
  if (!REF_PATTERN.test(ref)) return null
  return { ref, receiptUrl: url.toString() }
}

function telebirrQrReference(rawValue) {
  try {
    const base64 = rawValue.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(rawValue.length / 4) * 4, '=')
    const hex = atob(base64).trim()
    if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) return null
    const bytes = Uint8Array.from(hex.match(/.{2}/g), (byte) => Number.parseInt(byte, 16))
    const readTlv = (chunk, depth = 0) => {
      if (depth > 3) return null
      for (let i = 0; i + 2 <= chunk.length;) {
        const tag = chunk[i++]
        const length = chunk[i++]
        if (i + length > chunk.length) return null
        const value = chunk.subarray(i, i + length)
        i += length
        if (tag === 0x00) {
          const candidate = new TextDecoder().decode(value).trim()
          if (/^[A-Za-z0-9]{8,12}$/.test(candidate)) return candidate
        }
        const nested = readTlv(value, depth + 1)
        if (nested) return nested
      }
      return null
    }
    return readTlv(bytes)
  } catch {
    return null
  }
}

export function parsePaymentReference(value, provider, { qr = false } = {}) {
  const raw = String(value || '').trim()
  if (!raw) return null
  const link = referenceFromUrl(raw, provider)
  if (link) return link
  if (qr && isTelebirr(provider)) {
    const ref = telebirrQrReference(raw)
    if (ref) return { ref, receiptUrl: '' }
  }
  if (REF_PATTERN.test(raw)) return { ref: raw, receiptUrl: '' }
  return null
}

export function supportsReceiptQr(provider) {
  return isTelebirr(provider) || isCbe(provider)
}
