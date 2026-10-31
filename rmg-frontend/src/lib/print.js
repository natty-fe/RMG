// Prints on an 80 mm receipt printer through the browser, with the page's own styles. A hidden frame
// keeps the rest of the screen off the paper. Choose the printer once in the device's print dialog.
const PAPER = `@page { size: 80mm auto; margin: 2mm } html, body { width: 76mm; margin: 0; background: #fff; color: #000; font-size: 12px }`

export function printHtml(html) {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0'
  document.body.append(frame)
  const doc = frame.contentDocument
  doc.open()
  doc.write(`<!doctype html><html><head><meta charset="utf-8">${[...document.querySelectorAll('style, link[rel=stylesheet]')].map((n) => n.outerHTML).join('')}<style>${PAPER}</style></head><body>${html}</body></html>`)
  doc.close()
  // A moment for the copied styles to apply; not every browser fires load for a written document
  setTimeout(() => {
    frame.contentWindow.focus()
    frame.contentWindow.print()
    setTimeout(() => frame.remove(), 60000)
  }, 300)
}

export const printNode = (node) => printHtml(node.outerHTML)

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// A kitchen ticket: big and plain, for greasy paper read at arm's length
export function kitchenTicketHtml(ticket, { label, pick, time }) {
  const lines = ticket.items
    .map((it) => `<p style="margin:6px 0;font-size:16px;font-weight:700">${esc(it.qty)} × ${esc(pick(it.name))}${it.option ? `<br><span style="font-size:13px;font-weight:400">${esc(pick(it.option))}</span>` : ''}${it.note ? `<br><span style="font-size:13px">“${esc(it.note)}”</span>` : ''}</p>`)
    .join('')
  return `<div style="padding:2mm;font-family:system-ui,sans-serif"><p style="margin:0;font-size:22px;font-weight:800">${esc(label)}</p><p style="margin:2px 0 8px">${esc(ticket.id)} · ${esc(time)}</p><hr>${lines}${ticket.note ? `<hr><p style="font-weight:700">${esc(pick(ticket.note))}</p>` : ''}</div>`
}
