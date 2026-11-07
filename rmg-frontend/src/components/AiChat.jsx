import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowUp, BarChart3, Bell, Boxes, Database, Loader2, Newspaper, PackageSearch, Receipt, RotateCcw, Sparkles, Sunset, Table2, Wallet, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatETB, useLang } from '../lib/i18n'
import { useStore } from '../lib/store'
import { getSession } from '../lib/session'
import { backendOn, call } from '../lib/odoo'
import { demoReport } from '../lib/report'
import { aiAvailable, buildSnapshot } from '../lib/manager-ai'
import { dismissAiError, sendToAi, useAiThread } from '../lib/ai-thread'

// Today's figures for the assistant. With the backend they come from the server.
export function useAiSnapshot() {
  const store = useStore()
  const session = getSession()
  const [report, setReport] = useState(null)
  useEffect(() => {
    if (!backendOn) return undefined
    let live = true
    call('/gebeta/report', { days: 1 }).then((r) => live && setReport(r), () => null)
    return () => {
      live = false
    }
  }, [])
  return () => buildSnapshot(store, backendOn ? report : demoReport(store), { branch: session?.branch, days: 1 })
}

export function useAiSend() {
  const { lang } = useLang()
  const getSnapshot = useAiSnapshot()
  return (args) => sendToAi({ ...args, lang, snapshot: getSnapshot() })
}

// The assistant's answers use "- " bullets and **bold**. Rendered as React elements, never as HTML.
function Formatted({ text }) {
  const inline = (line, key) =>
    line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith('**') && part.endsWith('**') ? <strong key={`${key}-${i}`} className="font-semibold text-foreground">{part.slice(2, -2)}</strong> : <span key={`${key}-${i}`}>{part}</span>,
    )
  const blocks = []
  let list = []
  const flush = () => {
    if (list.length) blocks.push(<ul key={`ul-${blocks.length}`} className="my-2 list-disc space-y-1 pl-5 marker:text-[#c68b42]">{list}</ul>)
    list = []
  }
  text.split('\n').forEach((raw, i) => {
    const line = raw.trimEnd()
    const bullet = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)$/)
    if (bullet) return list.push(<li key={i}>{inline(bullet[1], i)}</li>)
    flush()
    // A line ending in ":" that leads a list reads as a small heading ("Also, a heads-up:")
    if (line.trim()) blocks.push(<p key={i} className={`my-2 ${/:\s*$/.test(line) ? 'mt-4 font-semibold text-foreground' : ''}`}>{inline(line, i)}</p>)
  })
  flush()
  return <div className="text-[0.94rem] leading-relaxed text-foreground/85">{blocks}</div>
}

const SOURCE_ICONS = { sales: Wallet, bills: Receipt, orders: BarChart3, tables: Table2, stock: Boxes, calls: Bell }

// "What I looked at": a row of the figures the answer was based on, like sources under a search
function LookedAt({ used, compact }) {
  const { t, lang } = useLang()
  if (!used?.length) return null
  return (
    <div>
      <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Database size={16} className="text-[#2c6b55]" aria-hidden="true" /> {t('ai_looked')}
      </p>
      <ul className={`mt-2 flex gap-2 ${compact ? 'flex-wrap' : 'overflow-x-auto pb-1 [scrollbar-width:thin]'}`}>
        {used.map((s) => {
          const Icon = SOURCE_ICONS[s.id] ?? Database
          return (
            <li key={s.id} className={`shrink-0 rounded-xl border border-border bg-[#f6f8f7] ${compact ? 'px-2.5 py-1.5' : 'min-w-[8.5rem] px-3 py-2.5'}`}>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon size={13} className="text-[#c68b42]" aria-hidden="true" /> {t(`ai_src_${s.id}`)}
              </span>
              <span className={`tabular block font-semibold text-foreground ${compact ? 'text-xs' : 'mt-0.5 text-sm'}`}>{s.money ? formatETB(s.value ?? 0, lang) : s.value}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

const URGENCY = { now: 'bg-danger-soft text-danger', soon: 'bg-warning-soft text-warning', later: 'bg-muted text-muted-foreground' }

function StockAnswer({ stock }) {
  const { t } = useLang()
  return (
    <>
      <p className="text-[0.94rem] leading-relaxed text-foreground/85">{stock.summary}</p>
      {stock.items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{t('po_nothing_low')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border/70 overflow-hidden rounded-xl border border-border bg-white">
          {stock.items.map((it) => (
            <li key={it.ingredient_id} className="flex flex-wrap items-start gap-x-3 gap-y-1 p-3 text-sm">
              <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold uppercase ${URGENCY[it.urgency] ?? URGENCY.later}`}>{t(`ai_urgency_${it.urgency}`)}</span>
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{it.name}</span>
                <span className="block text-xs text-muted-foreground">{it.reason}</span>
              </span>
              <span className="tabular shrink-0 text-right text-xs text-muted-foreground">
                {t('ai_have')} {it.have} · <b className="text-foreground">{t('ai_buy')} {it.suggest}</b> {it.unit}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link to="/staff/inventory" className="mt-2 inline-flex min-h-9 items-center gap-0.5 text-xs font-semibold text-primary hover:underline">
        {t('ai_stock_open')} <ChevronRight size={14} aria-hidden="true" />
      </Link>
    </>
  )
}

function Problem({ error, onRetry }) {
  const { t } = useLang()
  const key = { not_configured: 'ai_err_setup', too_many: 'ai_err_limit', busy: 'ai_err_busy', offline: 'ai_err_offline', unreachable: 'ai_err_unreachable', refused: 'ai_err_refused' }[error.code] ?? 'ai_err_server'
  return (
    <div role="alert" className="flex flex-wrap items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
      <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{t(key)}</span>
      {onRetry && error.retry && (
        <button type="button" onClick={() => (dismissAiError(), onRetry(error.retry))} className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg px-2 font-semibold hover:bg-white/60">
          <RotateCcw size={14} aria-hidden="true" /> {t('ai_retry')}
        </button>
      )}
    </div>
  )
}

// The conversation: the manager's message on the right, each answer under "What I looked at"
export function AiThread({ compact = false }) {
  const { t } = useLang()
  const { messages, busy, error } = useAiThread()
  const send = useAiSend()
  const end = useRef(null)
  // Braces matter: newer browsers return a promise from scrollIntoView, which React would take for a clean-up
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [messages.length, busy])
  return (
    <ol className={compact ? 'space-y-5' : 'space-y-8'} aria-live="polite">
      {messages.map((m) =>
        m.role === 'user' ? (
          <li key={m.id} className="flex justify-end">
            <p className={`max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-[#e3eee8] px-4 py-2.5 text-foreground ${compact ? 'text-sm' : 'text-[0.95rem]'}`}>
              {m.kind !== 'ask' && <Sparkles size={14} className="mr-1.5 inline text-[#2c6b55]" aria-hidden="true" />}
              {m.content}
            </p>
          </li>
        ) : (
          <li key={m.id} className="space-y-4">
            <LookedAt used={m.used} compact={compact} />
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-[#173f35] text-[#e8c48f]">
                  <Sparkles size={13} aria-hidden="true" />
                </span>
                {t('ai_answer')}
              </p>
              <div className="mt-1.5">{m.stock ? <StockAnswer stock={m.stock} /> : <Formatted text={m.text} />}</div>
            </div>
          </li>
        ),
      )}
      {busy && (
        <li role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 size={16} className="animate-spin text-[#2c6b55] motion-reduce:animate-none" aria-hidden="true" /> {t('ai_thinking')}
        </li>
      )}
      {error && (
        <li>
          <Problem error={error} onRetry={send} />
        </li>
      )}
      <li ref={end} aria-hidden="true" />
    </ol>
  )
}

// Where the manager types. Enter sends; Shift+Enter starts a new line.
export function AiComposer({ big = false, autoFocus = false }) {
  const { t } = useLang()
  const { busy, messages } = useAiThread()
  const send = useAiSend()
  const [text, setText] = useState('')
  const box = useRef(null)
  useEffect(() => {
    if (autoFocus) box.current?.focus()
  }, [autoFocus])
  const submit = () => {
    if (!text.trim() || busy) return
    send({ kind: 'ask', question: text })
    setText('')
  }
  if (!aiAvailable) return <Problem error={{ code: 'not_configured' }} />
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      className={`flex items-end gap-2 rounded-2xl border border-border bg-white shadow-[0_8px_30px_-12px_rgb(11_35_30/0.18)] focus-within:border-[#2c6b55] focus-within:ring-4 focus-within:ring-[#2c6b55]/10 ${big ? 'p-3' : 'p-2'}`}
    >
      <label className="min-w-0 flex-1">
        <span className="sr-only">{t('ai_ask_label')}</span>
        <textarea
          ref={box}
          rows={big ? 2 : 1}
          value={text}
          maxLength={1000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
          placeholder={messages.length ? t('ai_follow') : t('ai_ask_placeholder')}
          className={`block max-h-40 w-full resize-none bg-transparent px-2 py-2 outline-none placeholder:text-muted-foreground ${big ? 'text-base' : 'text-sm'}`}
        />
      </label>
      <button type="submit" disabled={busy || !text.trim()} aria-label={t('ai_send')} className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-xl bg-[#0b231e] text-white transition-colors hover:bg-[#173f35] disabled:cursor-not-allowed disabled:opacity-40">
        <ArrowUp size={18} aria-hidden="true" />
      </button>
    </form>
  )
}

// Ready-made jobs: today's briefing, what to restock, planning the evening
export function AiTasks({ row = false }) {
  const { t } = useLang()
  const { busy } = useAiThread()
  const send = useAiSend()
  const tasks = [
    { id: 'briefing', icon: Newspaper, label: t('ai_briefing_make'), go: () => send({ kind: 'briefing', label: t('ai_briefing_make') }) },
    { id: 'stock', icon: PackageSearch, label: t('ai_stock_make'), go: () => send({ kind: 'stock', label: t('ai_stock_make') }) },
    { id: 'rush', icon: Sunset, label: t('ai_task_rush'), go: () => send({ kind: 'ask', question: t('ai_task_rush') }) },
  ]
  return (
    <div className={row ? 'flex flex-wrap gap-2' : 'grid grid-cols-2 gap-2'}>
      {tasks.map(({ id, icon: Icon, label, go }) => (
        <button
          key={id}
          type="button"
          disabled={busy || !aiAvailable}
          onClick={go}
          className={`flex cursor-pointer items-start gap-2 rounded-xl border border-border bg-[#f6f8f7] text-left text-sm text-foreground transition-colors hover:border-[#2c6b55]/40 hover:bg-[#eef4f1] disabled:cursor-not-allowed disabled:opacity-50 ${row ? 'min-h-10 items-center px-3' : 'p-3'} ${!row && id === 'rush' ? 'col-span-2' : ''}`}
        >
          <Icon size={16} className={`shrink-0 text-[#c68b42] ${row ? '' : 'mt-0.5'}`} aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  )
}

export function AiQuestions({ row = false }) {
  const { t } = useLang()
  const { busy } = useAiThread()
  const send = useAiSend()
  const ideas = ['ai_q_today', 'ai_q_least', 'ai_q_kitchen', 'ai_q_promote', 'ai_q_payments']
  return (
    <ul className={row ? 'flex flex-wrap gap-2' : 'space-y-2'}>
      {ideas.map((k) => (
        <li key={k}>
          <button
            type="button"
            disabled={busy || !aiAvailable}
            onClick={() => send({ kind: 'ask', question: t(k) })}
            className={`w-full cursor-pointer text-left text-sm text-foreground transition-colors hover:border-[#2c6b55]/40 hover:bg-[#eef4f1] disabled:cursor-not-allowed disabled:opacity-50 ${row ? 'min-h-9 rounded-full border border-border bg-white px-3.5' : 'rounded-xl border border-transparent bg-[#f6f8f7] px-3 py-2.5'}`}
          >
            {t(k)}
          </button>
        </li>
      ))}
    </ul>
  )
}

export function AiDisclaimer() {
  const { t } = useLang()
  return (
    <p className="flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground">
      <Sparkles size={12} className="mt-0.5 shrink-0" aria-hidden="true" /> {t('ai_disclaimer')}
    </p>
  )
}
