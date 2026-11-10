import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { AlertTriangle, ArrowUp, Languages, BarChart3, Bell, Boxes, Check, Copy, Database, Newspaper, PackageSearch, Receipt, RotateCcw, Share2, Sparkles, Sunset, Table2, Wallet, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import GurshaLogo from './GurshaLogo'
import { formatETB, useLang } from '../lib/i18n'
import { useStore } from '../lib/store'
import { getSession } from '../lib/session'
import { backendOn, call } from '../lib/odoo'
import { demoReport } from '../lib/report'
import { aiAvailable, buildSnapshot } from '../lib/manager-ai'
import { askLastAgain, dismissAiError, markAiPlayed, sendToAi, useAiThread } from '../lib/ai-thread'

const EASE = [0.22, 1, 0.36, 1]

// Gursha's look: white glass tinted green, with a gold accent
export const GLASS = 'border border-white/70 bg-white/65 shadow-[0_10px_40px_-18px_rgb(11_35_30/0.35)] backdrop-blur-xl'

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
  return (args) => sendToAi({ ...args, lang, replyLang: replyLang(), snapshot: getSnapshot() })
}

// Gursha AI's logo with a soft gold-and-green glow that breathes gently. `spin` adds a turning
// gold ring while Gursha AI is working.
export function Orb({ size = 56, still = false, spin = false }) {
  const reduce = useReducedMotion()
  const calm = still || reduce
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} aria-hidden="true">
      {!still && (
        <motion.span
          className="absolute inset-[-40%] rounded-full bg-[radial-gradient(circle,rgb(232_196_143/0.55),rgb(44_107_85/0.22)_45%,transparent_70%)] blur-md"
          animate={calm ? undefined : { opacity: [0.5, 1, 0.5], scale: [0.9, 1.06, 0.9] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
      {spin && !reduce && (
        <motion.span
          className="absolute inset-[-14%] rounded-[38%] border-2 border-transparent border-r-[#2c6b55]/60 border-t-[#e3b46f]"
          animate={{ rotate: 360 }}
          transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}
        />
      )}
      <motion.span className="relative block drop-shadow-[0_6px_14px_rgb(11_35_30/0.35)]" animate={calm || spin ? undefined : { y: [0, -3, 0] }} transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}>
        <GurshaLogo size={size} />
      </motion.span>
    </span>
  )
}

// The greeting on an empty conversation: the time of day and the manager's name, then the question
export function Greeting({ big = true }) {
  const { t } = useLang()
  const first = getSession()?.name?.split(' ')[0]
  const hour = new Date().getHours()
  const hello = t(hour < 12 ? 'ai_morning' : hour < 18 ? 'ai_afternoon' : 'ai_evening')
  return (
    <div className={`flex flex-col items-center text-center ${big ? 'gap-5' : 'gap-3'}`}>
      <motion.span initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7, ease: EASE }}>
        <Orb size={big ? 72 : 48} />
      </motion.span>
      <div className={big ? 'text-2xl leading-snug sm:text-3xl' : 'text-lg leading-snug'}>
        <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.55, ease: EASE }} className="font-display font-semibold text-foreground">
          {first ? `${hello}, ${first}` : hello}
        </motion.p>
        <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.85, duration: 0.55, ease: EASE }} className="font-display font-semibold text-foreground">
          {t('ai_mind_a')}{' '}
          <span className="bg-gradient-to-r from-[#c68b42] via-[#d9a25c] to-[#2c6b55] bg-clip-text text-transparent">{t('ai_mind_b')}</span>
        </motion.p>
      </div>
    </div>
  )
}

// Appears after the greeting
export function Rise({ delay = 1.2, children, className }) {
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.5, ease: EASE }} className={className}>
      {children}
    </motion.div>
  )
}

// The assistant's answers use "- " bullets and **bold**. Rendered as React elements, never as HTML.
function Formatted({ text }) {
  const inline = (line, key) =>
    line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith('**') && part.endsWith('**') ? <strong key={`${key}-${i}`} className="font-semibold text-[#0b231e]">{part.slice(2, -2)}</strong> : <span key={`${key}-${i}`}>{part}</span>,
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
    if (line.trim()) blocks.push(<p key={i} className={`my-2 ${/:\s*$/.test(line) ? 'mt-4 font-semibold text-[#0b231e]' : ''}`}>{inline(line, i)}</p>)
  })
  flush()
  return <div className="text-[0.94rem] leading-relaxed text-foreground/85">{blocks}</div>
}

// An answer that writes itself out, a few words at a time. Shown whole at once when it isn't new,
// or when the person prefers less motion.
function Typed({ text, play, onTick, onDone }) {
  const reduce = useReducedMotion()
  const animate = play && !reduce
  const [shown, setShown] = useState(animate ? 0 : text.length)
  const done = useRef(!animate)
  useEffect(() => {
    if (!animate) return undefined
    // About two to three seconds whatever the length
    const step = Math.max(2, Math.ceil(text.length / 160))
    const timer = setInterval(() => {
      setShown((n) => {
        const next = Math.min(text.length, n + step)
        if (next >= text.length) clearInterval(timer)
        return next
      })
    }, 16)
    return () => clearInterval(timer)
  }, [animate, text])
  useEffect(() => {
    onTick?.()
    if (shown >= text.length && !done.current) {
      done.current = true
      onDone?.()
    }
  }, [shown, text.length, onTick, onDone])
  useEffect(() => () => (done.current ? undefined : onDone?.()), [onDone])
  let part = text.slice(0, shown)
  // Don't show half of a "**bold**" marker while it is being written
  if ((part.match(/\*\*/g) ?? []).length % 2) part += '**'
  return (
    <>
      <Formatted text={part} />
      {shown < text.length && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-[#c68b42] align-middle" aria-hidden="true" />}
    </>
  )
}

const SOURCE_ICONS = { sales: Wallet, bills: Receipt, orders: BarChart3, tables: Table2, stock: Boxes, calls: Bell }

// "What I looked at": a row of the figures the answer was based on, like sources under a search
function LookedAt({ used, compact, play }) {
  const { t, lang } = useLang()
  if (!used?.length) return null
  return (
    <div>
      <p className="flex items-center gap-2 text-sm font-semibold text-[#0b231e]">
        <Database size={16} className="text-[#c68b42]" aria-hidden="true" /> {t('ai_looked')}
      </p>
      <ul className={`mt-2 flex gap-2 ${compact ? 'flex-wrap' : 'overflow-x-auto pb-1 [scrollbar-width:thin]'}`}>
        {used.map((s, i) => {
          const Icon = SOURCE_ICONS[s.id] ?? Database
          return (
            <motion.li
              key={s.id}
              initial={play ? { opacity: 0, y: 10, scale: 0.96 } : false}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: i * 0.08, duration: 0.4, ease: EASE }}
              className={`shrink-0 rounded-xl border border-white/80 bg-gradient-to-br from-white/90 to-[#eef5f1]/80 shadow-sm backdrop-blur ${compact ? 'px-2.5 py-1.5' : 'min-w-[8.5rem] px-3 py-2.5'}`}
            >
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon size={13} className="text-[#c68b42]" aria-hidden="true" /> {t(`ai_src_${s.id}`)}
              </span>
              <span className={`tabular block font-semibold text-[#0b231e] ${compact ? 'text-xs' : 'mt-0.5 text-sm'}`}>{s.money ? formatETB(s.value ?? 0, lang) : s.value}</span>
            </motion.li>
          )
        })}
      </ul>
    </div>
  )
}

const URGENCY = { now: 'bg-danger-soft text-danger', soon: 'bg-warning-soft text-warning', later: 'bg-muted text-muted-foreground' }

function StockAnswer({ stock, play }) {
  const { t } = useLang()
  return (
    <>
      <p className="text-[0.94rem] leading-relaxed text-foreground/85">{stock.summary}</p>
      {stock.items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{t('po_nothing_low')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border/60 overflow-hidden rounded-xl border border-white/80 bg-white/80">
          {stock.items.map((it, i) => (
            <motion.li key={it.ingredient_id} initial={play ? { opacity: 0, x: -8 } : false} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.07, duration: 0.35 }} className="flex flex-wrap items-start gap-x-3 gap-y-1 p-3 text-sm">
              <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold uppercase ${URGENCY[it.urgency] ?? URGENCY.later}`}>{t(`ai_urgency_${it.urgency}`)}</span>
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{it.name}</span>
                <span className="block text-xs text-muted-foreground">{it.reason}</span>
              </span>
              <span className="tabular shrink-0 text-right text-xs text-muted-foreground">
                {t('ai_have')} {it.have} · <b className="text-foreground">{t('ai_buy')} {it.suggest}</b> {it.unit}
              </span>
            </motion.li>
          ))}
        </ul>
      )}
      <Link to="/staff/inventory" className="mt-2 inline-flex min-h-9 items-center gap-0.5 text-xs font-semibold text-[#2c6b55] hover:underline">
        {t('ai_stock_open')} <ChevronRight size={14} aria-hidden="true" />
      </Link>
    </>
  )
}

const plain = (m) => [m.stock ? [m.stock.summary, ...m.stock.items.map((i) => `- ${i.name}: ${i.suggest} ${i.unit} (${i.reason})`)].join('\n') : m.text, m.heads_up && `Heads up: ${m.heads_up}`].filter(Boolean).join('\n\n').replace(/\*\*/g, '')

// Under a finished answer: copy it, share it, or ask the same thing again
function Actions({ message, last }) {
  const { t, lang } = useLang()
  const { busy } = useAiThread()
  const getSnapshot = useAiSnapshot()
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(plain(message))
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard blocked: nothing to do
    }
  }
  const canShare = typeof navigator !== 'undefined' && Boolean(navigator.share)
  const btn = 'inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-white/80 hover:text-[#0b231e] disabled:opacity-40'
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="mt-2 flex flex-wrap items-center gap-1">
      <button type="button" onClick={copy} className={btn}>
        {copied ? <Check size={14} className="text-[#2c6b55]" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {t(copied ? 'ai_copied' : 'ai_copy')}
      </button>
      {canShare && (
        <button type="button" onClick={() => navigator.share({ title: t('ai_title'), text: plain(message) }).catch(() => null)} className={btn}>
          <Share2 size={14} aria-hidden="true" /> {t('ai_share')}
        </button>
      )}
      {last && (
        <button type="button" disabled={busy} onClick={() => askLastAgain({ lang, snapshot: getSnapshot() })} className={btn}>
          <RotateCcw size={14} aria-hidden="true" /> {t('ai_again')}
        </button>
      )}
    </motion.div>
  )
}

function Problem({ error, onRetry }) {
  const { t } = useLang()
  const key = { not_configured: 'ai_err_setup', too_many: 'ai_err_limit', busy: 'ai_err_busy', offline: 'ai_err_offline', unreachable: 'ai_err_unreachable', refused: 'ai_err_refused' }[error.code] ?? 'ai_err_server'
  return (
    <div role="alert" className="flex flex-wrap items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft/90 p-3 text-sm text-warning">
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

function Answer({ message, compact, last, onTick }) {
  const { t } = useLang()
  const [finished, setFinished] = useState(!message.fresh)
  const play = message.fresh
  const done = useRef(() => {
    setFinished(true)
    markAiPlayed(message.id)
  }).current
  return (
    <motion.li initial={play ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} className="space-y-4">
      <LookedAt used={message.used} compact={compact} play={play} />
      <div className={message.heads_up && !compact ? 'grid grid-cols-1 items-start gap-3 md:grid-cols-[minmax(0,1fr)_16rem]' : 'space-y-3'}>
        <motion.div initial={play ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay: play ? 0.35 : 0, duration: 0.4, ease: EASE }} className={`relative overflow-hidden rounded-2xl border border-white/80 bg-white/75 shadow-[0_10px_30px_-18px_rgb(11_35_30/0.4)] backdrop-blur ${compact ? 'p-3 pl-4' : 'p-4 pl-5 sm:p-5 sm:pl-6'}`}>
          <span className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-[#e3b46f] via-[#c68b42] to-[#2c6b55]" aria-hidden="true" />
          <p className="flex items-center gap-2 text-sm font-semibold text-[#0b231e]">
            <Orb size={24} still />
            {t('ai_title')}
          </p>
          <div className="mt-1.5">
            {message.stock ? (
              <StockAnswer stock={message.stock} play={play} />
            ) : (
              <Typed text={message.text} play={play} onTick={onTick} onDone={done} />
            )}
          </div>
          {(finished || message.stock) && <Actions message={message} last={last} />}
        </motion.div>
        {message.heads_up && (
          <aside className={`rounded-2xl border border-amber-300/60 bg-amber-50/90 p-3.5 shadow-sm ${compact ? '' : 'md:sticky md:top-4'}`} aria-label={t('ai_heads_up')}>
            <p className="mb-1.5 flex items-center gap-2 text-sm font-bold text-amber-900"><AlertTriangle size={16} aria-hidden="true" />{t('ai_heads_up')}</p>
            <Formatted text={message.heads_up} />
          </aside>
        )}
      </div>
    </motion.li>
  )
}

function Thinking() {
  const { t } = useLang()
  return (
    <motion.li initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} role="status" className="flex items-center gap-3 text-sm text-muted-foreground">
      <Orb size={26} still spin />
      <span className="bg-gradient-to-r from-[#2c6b55] via-[#c68b42] to-[#2c6b55] bg-[length:200%_100%] bg-clip-text text-transparent motion-safe:animate-[ai-shimmer_2s_linear_infinite]">{t('ai_thinking')}</span>
    </motion.li>
  )
}

// The conversation: the manager's message on the right, each answer under "What I looked at"
export function AiThread({ compact = false }) {
  const { messages, busy, error } = useAiThread()
  const send = useAiSend()
  const end = useRef(null)
  const follow = useRef(() => {
    const container = end.current?.closest('[data-ai-scroll-container]')
    if (container) container.scrollTop = container.scrollHeight
  }).current
  useEffect(() => {
    const container = end.current?.closest('[data-ai-scroll-container]')
    if (container) container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' })
  }, [messages.length, busy])
  const lastAnswer = messages.findLast((m) => m.role === 'assistant')?.id
  return (
    <ol className={compact ? 'space-y-5' : 'space-y-8'} aria-live="polite">
      {messages.map((m) =>
        m.role === 'user' ? (
          <motion.li key={m.id} initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.4, ease: EASE }} className="flex justify-end">
            <p className={`max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-gradient-to-br from-[#2c6b55] to-[#173f35] px-4 py-2.5 text-white shadow-[0_10px_24px_-12px_rgb(11_35_30/0.7)] ${compact ? 'text-sm' : 'text-[0.95rem]'}`}>
              {m.kind !== 'ask' && <Sparkles size={14} className="mr-1.5 inline text-[#e8c48f]" aria-hidden="true" />}
              {m.content}
            </p>
          </motion.li>
        ) : (
          <Answer key={m.id} message={m} compact={compact} last={m.id === lastAnswer && !busy} onTick={follow} />
        ),
      )}
      {busy && <Thinking />}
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
const REPLY_KEY = 'rmg-ai-reply-lang'
export const replyLang = () => {
  try {
    return localStorage.getItem(REPLY_KEY) || 'auto'
  } catch {
    return 'auto'
  }
}

// Which language Gursha AI answers in: the question's own language (Auto), or always one language
function ReplyLanguage() {
  const { t } = useLang()
  const [value, setValue] = useState(replyLang)
  return (
    <label className="relative inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#2c6b55]/15 bg-[#eef5f1]/80 pl-2.5 pr-2 text-xs font-semibold text-[#173f35] hover:bg-[#e3eee8]" title={t('ai_reply_in')}>
      <Languages size={15} className="text-[#c68b42]" aria-hidden="true" />
      <span className="sr-only">{t('ai_reply_in')}</span>
      <select
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          try {
            localStorage.setItem(REPLY_KEY, e.target.value)
          } catch {
            // Not saved on this device; it still applies until the page closes
          }
        }}
        className="cursor-pointer appearance-none bg-transparent pr-1 outline-none focus:outline-none"
      >
        <option value="auto">{t('ai_reply_auto')}</option>
        <option value="en">English</option>
        <option value="am">አማርኛ</option>
        <option value="om">Afaan Oromoo</option>
      </select>
    </label>
  )
}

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
    <div
      role="group"
      aria-label={t('ai_ask_label')}
      // A solid box with a clear edge, so it is obvious where to type
      className={`flex flex-wrap items-end gap-2 rounded-2xl border-2 border-[#173f35]/30 bg-white shadow-[0_8px_24px_-14px_rgb(11_35_30/0.35)] transition-[border-color,box-shadow] focus-within:border-[#2c6b55] focus-within:ring-4 focus-within:ring-[#2c6b55]/15 ${big ? 'p-3' : 'p-2'}`}
    >
      <label className="min-w-0 flex-1 max-sm:basis-full">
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
          className={`ai-composer-input block max-h-40 w-full resize-none bg-transparent px-2 py-2 outline-none placeholder:text-muted-foreground focus:outline-none focus-visible:outline-none ${big ? 'text-base' : 'text-sm'}`}
        />
      </label>
      {/* On a phone these sit on their own row, so the message gets the full width */}
      <div className="ml-auto flex shrink-0 items-center gap-2">
      <ReplyLanguage />
      <button type="button" onClick={submit} disabled={busy || !text.trim()} aria-label={t('ai_send')} className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-xl bg-gradient-to-br from-[#173f35] to-[#0b231e] text-[#e8c48f] shadow-[0_6px_16px_-6px_rgb(11_35_30/0.7)] transition hover:brightness-125 disabled:cursor-not-allowed disabled:opacity-40">
        <ArrowUp size={18} aria-hidden="true" />
      </button>
      </div>
    </div>
  )
}

const chip = 'cursor-pointer border border-white/80 bg-white/70 text-left text-sm text-[#0b231e] shadow-sm backdrop-blur transition hover:-translate-y-px hover:border-[#c68b42]/40 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50'

// Ready-made jobs: today's briefing, what to restock, planning the evening
export function AiTasks({ row = false, delay = 0 }) {
  const { t } = useLang()
  const { busy } = useAiThread()
  const send = useAiSend()
  const tasks = [
    { id: 'briefing', icon: Newspaper, label: t('ai_briefing_make'), go: () => send({ kind: 'briefing', label: t('ai_briefing_make') }) },
    { id: 'stock', icon: PackageSearch, label: t('ai_stock_make'), go: () => send({ kind: 'stock', label: t('ai_stock_make') }) },
    { id: 'rush', icon: Sunset, label: t('ai_task_rush'), go: () => send({ kind: 'ask', question: t('ai_task_rush') }) },
  ]
  return (
    <div className={row ? 'flex flex-wrap justify-center gap-2' : 'grid grid-cols-2 gap-2'}>
      {tasks.map(({ id, icon: Icon, label, go }, i) => (
        <motion.button
          key={id}
          type="button"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: delay + i * 0.07, duration: 0.35 }}
          disabled={busy || !aiAvailable}
          onClick={go}
          className={`${chip} flex items-start gap-2 rounded-xl ${row ? 'min-h-10 items-center px-3' : 'p-3'} ${!row && id === 'rush' ? 'col-span-2' : ''}`}
        >
          <Icon size={16} className={`shrink-0 text-[#c68b42] ${row ? '' : 'mt-0.5'}`} aria-hidden="true" />
          {label}
        </motion.button>
      ))}
    </div>
  )
}

export function AiQuestions({ row = false, delay = 0 }) {
  const { t } = useLang()
  const { busy } = useAiThread()
  const send = useAiSend()
  const ideas = ['ai_q_today', 'ai_q_least', 'ai_q_kitchen', 'ai_q_promote', 'ai_q_payments']
  return (
    <ul className={row ? 'flex flex-wrap justify-center gap-2' : 'space-y-2'}>
      {ideas.map((k, i) => (
        <motion.li key={k} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: delay + i * 0.06, duration: 0.35 }}>
          <button type="button" disabled={busy || !aiAvailable} onClick={() => send({ kind: 'ask', question: t(k) })} className={`${chip} w-full ${row ? 'min-h-9 rounded-full px-3.5' : 'rounded-xl px-3 py-2.5'}`}>
            {t(k)}
          </button>
        </motion.li>
      ))}
    </ul>
  )
}

export function AiDisclaimer() {
  const { t } = useLang()
  return (
    <p className="flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground">
      <Sparkles size={12} className="mt-0.5 shrink-0 text-[#c68b42]" aria-hidden="true" /> {t('ai_disclaimer')}
    </p>
  )
}

// The tinted backdrop behind Gursha: soft green and gold light under white glass
export function AiBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]" aria-hidden="true">
      <div className="absolute inset-0 bg-[linear-gradient(160deg,#eef6f1_0%,#ffffff_45%,#fbf5ea_100%)]" />
      <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#2c6b55]/20 blur-3xl" />
      <div className="absolute -bottom-28 right-0 h-96 w-96 rounded-full bg-[#c68b42]/20 blur-3xl" />
      <div className="absolute left-1/3 top-1/3 h-64 w-64 rounded-full bg-[#9fd0b8]/20 blur-3xl" />
      {/* A faint woven diamond pattern, like the border of a tibeb cloth */}
      <div className="absolute inset-0 opacity-[0.06]" style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'%3E%3Cpath d='M14 2l12 12-12 12L2 14z' fill='none' stroke='%23173f35' stroke-width='1.2'/%3E%3Cpath d='M14 9l5 5-5 5-5-5z' fill='%23c68b42'/%3E%3C/svg%3E")` }} />
    </div>
  )
}
