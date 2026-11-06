import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Sparkles, X } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { useStore } from '../lib/store'
import { getSession } from '../lib/session'
import { backendOn, call } from '../lib/odoo'
import { demoReport } from '../lib/report'
import { buildSnapshot } from '../lib/manager-ai'

// The assistant's code loads only the first time the manager opens it
const AiAssistant = lazy(() => import('./AiAssistant'))

// The manager's AI assistant as a floating button on every staff screen. The panel stays mounted once
// opened, so a conversation survives moving between screens.
export default function AiFab() {
  const { t } = useLang()
  const store = useStore()
  const session = getSession()
  const [open, setOpen] = useState(false)
  const [opened, setOpened] = useState(false)
  const [report, setReport] = useState(null)
  const button = useRef(null)
  const panel = useRef(null)

  // With the backend, today's figures come from the server when the panel opens
  useEffect(() => {
    if (!open || !backendOn) return undefined
    let live = true
    call('/gebeta/report', { days: 1 }).then((r) => live && setReport(r), () => null)
    return () => {
      live = false
    }
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    panel.current?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const close = () => setOpen(false)
  // Back to the button when the panel closes, for keyboard users
  const wasOpen = useRef(false)
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus()
    wasOpen.current = open
  }, [open])
  const getSnapshot = () => buildSnapshot(store, backendOn ? report : demoReport(store), { branch: session?.branch, days: 1 })

  return (
    <>
      <button
          ref={button}
          type="button"
          onClick={() => (setOpen(true), setOpened(true))}
          aria-label={t('ai_title')}
          aria-expanded={open}
          className={`group fixed bottom-24 right-4 z-[60] h-14 items-center gap-2 rounded-full bg-gradient-to-br from-[#173f35] to-[#2c6b55] pl-4 pr-4 text-white shadow-[0_12px_30px_-8px_rgb(23_63_53/0.6)] ring-4 ring-white/70 transition-transform hover:-translate-y-0.5 lg:bottom-6 lg:right-6 lg:pr-5 ${open ? 'hidden' : 'inline-flex'}`}
        >
          <span className="relative grid h-7 w-7 place-items-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-[#c68b42]/40 motion-reduce:animate-none" aria-hidden="true" />
            <Sparkles size={20} className="relative text-[#e8c48f]" aria-hidden="true" />
          </span>
          <span className="hidden text-sm font-semibold lg:inline">{t('ai_fab')}</span>
        </button>

      {opened && (
        <div className={open ? '' : 'hidden'}>
          {/* Phones: a full-height sheet over a dim backdrop. Laptops: a card in the corner. */}
          <div className="fixed inset-0 z-[60] bg-black/30 lg:hidden" onClick={close} aria-hidden="true" />
          <section
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-modal="false"
            aria-labelledby="ai-fab-title"
            className="fixed inset-x-0 bottom-0 top-12 z-[61] flex flex-col overflow-hidden rounded-t-2xl border border-border bg-card shadow-2xl outline-none lg:inset-auto lg:bottom-6 lg:right-6 lg:h-[min(680px,calc(100dvh-3rem))] lg:w-[440px] lg:rounded-2xl"
          >
            <header className="flex items-start gap-3 bg-gradient-to-br from-[#0b231e] to-[#173f35] px-4 py-3.5 text-white">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#c68b42]/20 text-[#e8c48f]">
                <Sparkles size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="ai-fab-title" className="text-sm font-semibold">{t('ai_title')}</h2>
                <p className="mt-0.5 text-[11px] leading-snug text-white/70">{t('ai_note')}</p>
              </div>
              <button type="button" onClick={close} aria-label={t('fp_close')} className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-white/10">
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
              <Suspense fallback={<div className="mt-4 h-24 animate-pulse rounded-xl bg-muted" />}>
                <AiAssistant getSnapshot={getSnapshot} />
              </Suspense>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
