import { useState } from 'react'
import { X } from 'lucide-react'
import { Button } from './ui'
import { useLang } from '../lib/i18n'
import { useDialog } from '../lib/useDialog'

// "Report a problem". `onSend` delivers the words; `who` says where they go, so nobody has to guess.
export default function ReportDialog({ title, who, contact = false, onSend, onClose }) {
  const { t } = useLang()
  const ref = useDialog(onClose)
  const [text, setText] = useState('')
  const [reach, setReach] = useState('')
  const [state, setState] = useState(null) // 'sending', 'sent', or an error message

  const submit = async (e) => {
    e.preventDefault()
    if (!text.trim() || state === 'sending') return
    setState('sending')
    try {
      await onSend(text.trim(), reach.trim() || undefined)
      setState('sent')
    } catch (err) {
      setState(err.message)
    }
  }

  return (
    <div className="fixed inset-0 z-[80] grid place-items-end bg-black/40 sm:place-items-center" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} className="w-full rounded-t-3xl bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-foreground sm:max-w-md sm:rounded-3xl">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <button onClick={onClose} aria-label={t('fp_close')} className="grid h-11 w-11 cursor-pointer place-items-center rounded-full hover:bg-muted">
            <X size={18} />
          </button>
        </div>
        {state === 'sent' ? (
          <>
            <p role="status" className="mt-3 rounded-xl bg-success-soft p-3 font-semibold text-success">
              {t('rep_sent')}
            </p>
            <Button className="mt-4 w-full" onClick={onClose}>
              {t('rep_done')}
            </Button>
          </>
        ) : (
          <form onSubmit={submit}>
            <p className="mt-1 text-sm text-muted-foreground">{who}</p>
            <label className="mt-3 block">
              <span className="font-semibold">{t('rep_what')}</span>
              <textarea autoFocus rows={4} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} className="clay-inset mt-1 w-full rounded-2xl border-0 p-3 outline-none focus:ring-4 focus:ring-primary/15" />
            </label>
            {contact && (
              <label className="mt-2 block">
                <span className="font-semibold">{t('rep_contact')}</span>
                <input value={reach} maxLength={80} autoComplete="tel" onChange={(e) => setReach(e.target.value)} className="clay-inset mt-1 h-12 w-full rounded-2xl border-0 px-3 outline-none focus:ring-4 focus:ring-primary/15" />
              </label>
            )}
            {state && state !== 'sending' && (
              <p role="alert" className="mt-2 text-sm font-semibold text-primary">
                {state}
              </p>
            )}
            <Button type="submit" className="mt-4 w-full" disabled={!text.trim() || state === 'sending'}>
              {t('rep_send')}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
