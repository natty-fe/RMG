const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char])

export function paymentReceiptHtml({ billLabel, billId, amount, method, reference, seller, branch, tin, labels }) {
  const rows = [
    [labels.bill, [billLabel, billId].filter(Boolean).join(' · ')],
    [labels.amount, amount],
    [labels.method, method],
    ...(reference ? [[labels.reference, reference]] : []),
  ]
  const sellerInfo = [seller, branch, tin].filter(Boolean).map(escapeHtml).join('<br>')
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(labels.receipt)}</title><style>@page{size:80mm auto;margin:3mm}body{max-width:74mm;margin:0 auto;padding:3mm;font:14px system-ui,sans-serif;color:#111}.seller{text-align:center;font-weight:700}h1{text-align:center;font-size:18px}p{display:flex;justify-content:space-between;gap:8px}strong{text-align:right}</style></head><body><header class="seller">${sellerInfo}</header><h1>${escapeHtml(labels.receipt)}</h1><hr>${rows.map(([label, value]) => `<p><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></p>`).join('')}<hr><p style="justify-content:center">${escapeHtml(labels.confirmed)}</p></body></html>`
}

export function printPaymentReceipt(details) {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0'
  document.body.append(frame)
  const doc = frame.contentDocument
  doc.open()
  doc.write(paymentReceiptHtml(details))
  doc.close()
  setTimeout(() => {
    frame.contentWindow.focus()
    frame.contentWindow.print()
    setTimeout(() => frame.remove(), 60000)
  }, 300)
}

export function downloadPaymentReceipt(details, fileName = 'receipt') {
  const blob = new Blob([paymentReceiptHtml(details)], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${String(fileName).replace(/[^\w.-]+/g, '-')}.html`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
