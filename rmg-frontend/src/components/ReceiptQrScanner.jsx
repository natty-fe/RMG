import { useEffect, useRef, useState } from 'react'
import { BrowserQRCodeReader } from '@zxing/browser'
import { QrCode, X } from 'lucide-react'
import { Button } from './ui'

export default function ReceiptQrScanner({ t, onScan, onClose }) {
  const videoRef = useRef(null)
  const onScanRef = useRef(onScan)
  const tRef = useRef(t)
  const [error, setError] = useState('')

  onScanRef.current = onScan
  tRef.current = t

  useEffect(() => {
    let active = true
    let controls
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setError(tRef.current('pay_scan_unavailable'))
          return
        }
        if (!videoRef.current) return
        const reader = new BrowserQRCodeReader()
        controls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, videoRef.current, (result) => {
          if (active && result) {
            active = false
            controls?.stop()
            onScanRef.current(result.getText())
          }
        })
        if (!active) controls?.stop()
      } catch {
        if (active) setError(tRef.current('pay_scan_camera_error'))
      }
    }
    start()
    return () => {
      active = false
      controls?.stop()
    }
  }, [])

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-black/70 p-3" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="w-full max-w-md rounded-2xl bg-card p-4 shadow-xl" role="dialog" aria-modal="true" aria-labelledby="receipt-qr-title">
        <header className="mb-3 flex items-center justify-between gap-3">
          <h2 id="receipt-qr-title" className="flex items-center gap-2 font-bold"><QrCode size={19} />{t('pay_scan_title')}</h2>
          <button type="button" onClick={onClose} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-muted" aria-label={t('fp_close')}><X size={18} /></button>
        </header>
        <video ref={videoRef} className="aspect-[3/4] max-h-[60vh] w-full rounded-xl bg-black object-cover" playsInline muted />
        {error && <p role="alert" className="mt-3 rounded-lg bg-warning-soft p-3 text-sm font-semibold text-warning">{error}</p>}
        <p className="mt-3 text-sm text-muted-foreground">{t('pay_scan_hint')}</p>
        <Button type="button" variant="secondary" className="mt-3 w-full" onClick={onClose}>{t('qr_cancel')}</Button>
      </section>
    </div>
  )
}
