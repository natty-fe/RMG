import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Maximize2, Plus, Sparkles, X } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { clearAiThread, useAiThread } from '../lib/ai-thread'
import { AiComposer, AiDisclaimer, AiQuestions, AiTasks, AiThread } from './AiChat'

// The manager's AI assistant as a floating button on every staff screen except the AI page itself.
// It opens a small panel with the same conversation as the full page.
export default function AiFab() {
  const { t } = useLang()
  const { pathname } = useLocation()
  const { messages, busy } = useAiThread()
  const [open, setOpen] = useState(false)
  const button = useRef(null)
  const panel = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    panel.current?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  // Back to the button when the panel closes, for keyboard users
  const wasOpen = useRef(false)
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus()
    wasOpen.current = open
  }, [open])
  // Opening the full page closes the panel
  useEffect(() => {
    setOpen(false)
  }, [pathname])

  if (pathname.startsWith('/staff/ai')) return null
  const close = () => setOpen(false)
  const empty = messages.length === 0 && !busy

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('ai_title')}
        aria-expanded={open}
        className={`fixed bottom-24 right-4 z-[60] h-12 items-center gap-2 rounded-xl bg-[#0b231e] px-3.5 text-sm font-semibold text-white shadow-[0_14px_34px_-10px_rgb(11_35_30/0.7)] ring-1 ring-white/10 transition hover:-translate-y-0.5 hover:bg-[#173f35] lg:bottom-6 lg:right-6 lg:px-4 ${open ? 'hidden' : 'inline-flex'}`}
      >
        <Sparkles size={18} className="text-[#e8c48f]" aria-hidden="true" />
        <span className="hidden lg:inline">{t('ai_fab')}</span>
        {busy && <span className="h-2 w-2 animate-pulse rounded-full bg-[#e8c48f] motion-reduce:animate-none" aria-hidden="true" />}
      </button>

      {open && (
        <>
          {/* Phones: a full-height sheet over a dim backdrop. Laptops: a card in the corner. */}
          <div className="fixed inset-0 z-[60] bg-black/30 lg:hidden" onClick={close} aria-hidden="true" />
          <section
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-modal="false"
            aria-labelledby="ai-fab-title"
            className="fixed inset-x-0 bottom-0 top-12 z-[61] flex flex-col overflow-hidden rounded-t-2xl border border-border bg-white shadow-2xl outline-none lg:inset-auto lg:bottom-6 lg:right-6 lg:h-[min(680px,calc(100dvh-3rem))] lg:w-[440px] lg:rounded-2xl"
          >
            <header className="flex items-center gap-2 border-b border-border px-3 py-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#173f35] text-[#e8c48f]">
                <Sparkles size={16} aria-hidden="true" />
              </span>
              <h2 id="ai-fab-title" className="min-w-0 flex-1 truncate text-sm font-semibold">{t('ai_title')}</h2>
              {messages.length > 0 && (
                <button type="button" onClick={clearAiThread} disabled={busy} aria-label={t('ai_new')} title={t('ai_new')} className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50">
                  <Plus size={17} aria-hidden="true" />
                </button>
              )}
              <Link to="/staff/ai" aria-label={t('ai_open_full')} title={t('ai_open_full')} className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
                <Maximize2 size={16} aria-hidden="true" />
              </Link>
              <button type="button" onClick={close} aria-label={t('fp_close')} className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
              {empty ? (
                <div>
                  <p className="font-display text-lg font-bold">{t('ai_hello')}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{t('ai_hello_d')}</p>
                  <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('ai_tasks')}</p>
                  <div className="mt-2">
                    <AiTasks row />
                  </div>
                  <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('ai_questions')}</p>
                  <div className="mt-2">
                    <AiQuestions />
                  </div>
                </div>
              ) : (
                <AiThread compact />
              )}
            </div>
            <div className="space-y-2 border-t border-border p-3">
              <AiComposer />
              <AiDisclaimer />
            </div>
          </section>
        </>
      )}
    </>
  )
}
