import { useEffect, useRef, useState } from 'react'
import { Sparkles, Send, RefreshCw, MessageSquare, Newspaper, PackageSearch, AlertTriangle, Loader2, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useLang } from '../lib/i18n'
import { askAssistant, aiAvailable } from '../lib/manager-ai'

const BRIEFING_KEY = 'rmg-ai-briefing'

// Which AI answered, shown under each answer
const PROVIDER_NAMES = { groq: 'Groq', gemini: 'Gemini', openrouter: 'OpenRouter', anthropic: 'Claude' }
const answeredBy = ({ provider, model }) => (provider ? [PROVIDER_NAMES[provider] ?? provider, model].filter(Boolean).join(' · ') : '')

// Which provider and model answered is not shown to users (it says how the system is built); it is
// written to the browser console for whoever is debugging
function By({ label }) {
  useEffect(() => {
    if (label) console.debug(`RMG AI answered by ${label}`)
  }, [label])
  return null
}

// The assistant's answers use "- " bullets and **bold**. Rendered as React elements, never as HTML.
function Formatted({ text }) {
  const inline = (line, key) =>
    line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith('**') && part.endsWith('**') ? <strong key={`${key}-${i}`}>{part.slice(2, -2)}</strong> : <span key={`${key}-${i}`}>{part}</span>,
    )
  const blocks = []
  let list = []
  const flush = () => {
    if (list.length) blocks.push(<ul key={`ul-${blocks.length}`} className="my-1.5 list-disc space-y-1 pl-5">{list}</ul>)
    list = []
  }
  text.split('\n').forEach((raw, i) => {
    const line = raw.trimEnd()
    const bullet = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)$/)
    if (bullet) return list.push(<li key={i}>{inline(bullet[1], i)}</li>)
    flush()
    if (line.trim()) blocks.push(<p key={i} className="my-1.5">{inline(line, i)}</p>)
  })
  flush()
  return <div className="text-sm leading-relaxed">{blocks}</div>
}

function Problem({ code }) {
  const { t } = useLang()
  const key = { not_configured: 'ai_err_setup', too_many: 'ai_err_limit', busy: 'ai_err_busy', offline: 'ai_err_offline', unreachable: 'ai_err_unreachable', refused: 'ai_err_refused' }[code] ?? 'ai_err_server'
  return (
    <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
      <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {t(key)}
    </p>
  )
}

function Thinking() {
  const { t } = useLang()
  return (
    <p role="status" className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> {t('ai_thinking')}
    </p>
  )
}

function Ask({ getSnapshot }) {
  const { t, lang } = useLang()
  const [chat, setChat] = useState([]) // [{ role, content }]
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const end = useRef(null)
  // Braces matter: newer browsers return a promise from scrollIntoView, which React would take for a clean-up
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [chat, busy])

  const send = async (text) => {
    const q = text.trim()
    if (!q || busy) return
    setQuestion('')
    setError(null)
    setBusy(true)
    const history = chat
    setChat((c) => [...c, { role: 'user', content: q }])
    try {
      const reply = await askAssistant({ mode: 'ask', lang, snapshot: getSnapshot(), question: q, history: history.map(({ role, content }) => ({ role, content })) })
      setChat((c) => [...c, { role: 'assistant', content: reply.text, by: answeredBy(reply) }])
    } catch (e) {
      setError(e.code ?? 'server')
      setChat((c) => c.slice(0, -1))
      setQuestion(q)
    } finally {
      setBusy(false)
    }
  }

  const ideas = ['ai_q_today', 'ai_q_least', 'ai_q_kitchen', 'ai_q_promote']
  return (
    <div className="mt-4">
      {chat.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {ideas.map((k) => (
            <button key={k} type="button" disabled={busy} onClick={() => send(t(k))} className="min-h-9 cursor-pointer rounded-full border border-border bg-white px-3 text-xs font-semibold text-foreground hover:border-primary hover:text-primary disabled:opacity-50">
              {t(k)}
            </button>
          ))}
        </div>
      )}
      {chat.length > 0 && (
        <ol className="max-h-[26rem] space-y-3 overflow-y-auto pr-1" aria-live="polite">
          {chat.map((m, i) => (
            <li key={i} className={m.role === 'user' ? 'ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm text-white' : 'max-w-[92%] rounded-2xl rounded-bl-md border border-border bg-[#f8faf9] px-3.5 py-2'}>
              {m.role === 'user' ? m.content : (
                <>
                  <Formatted text={m.content} />
                  <By label={m.by} />
                </>
              )}
            </li>
          ))}
          <li ref={end} aria-hidden="true" />
        </ol>
      )}
      {busy && <Thinking />}
      {error && <Problem code={error} />}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(question)
        }}
        className="mt-3 flex gap-2"
      >
        <label className="min-w-0 flex-1">
          <span className="sr-only">{t('ai_ask_label')}</span>
          <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={1000} placeholder={t('ai_ask_placeholder')} className="h-11 w-full rounded-xl border border-border bg-white px-3.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15" />
        </label>
        <button type="submit" disabled={busy || !question.trim()} aria-label={t('ai_send')} className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl bg-primary text-white hover:bg-primary-hover disabled:opacity-50">
          <Send size={17} aria-hidden="true" />
        </button>
      </form>
    </div>
  )
}

function Briefing({ getSnapshot }) {
  const { t, lang } = useLang()
  const today = new Date().toISOString().slice(0, 10)
  // One briefing a day per language is kept on this device, so reopening the page costs nothing
  const [saved, setSaved] = useState(() => {
    try {
      const b = JSON.parse(localStorage.getItem(BRIEFING_KEY))
      return b?.day === today && b?.lang === lang ? b : null
    } catch {
      return null
    }
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const make = async () => {
    setBusy(true)
    setError(null)
    try {
      const reply = await askAssistant({ mode: 'briefing', lang, snapshot: getSnapshot() })
      const next = { day: today, lang, text: reply.text, by: answeredBy(reply), at: Date.now() }
      setSaved(next)
      localStorage.setItem(BRIEFING_KEY, JSON.stringify(next))
    } catch (e) {
      setError(e.code ?? 'server')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-4">
      {saved ? (
        <div className="rounded-xl border border-border bg-[#f8faf9] p-4">
          <Formatted text={saved.text} />
          <By label={saved.by} />
        </div>
      ) : (
        !busy && <p className="text-sm text-muted-foreground">{t('ai_briefing_intro')}</p>
      )}
      {busy && <Thinking />}
      {error && <Problem code={error} />}
      <button type="button" onClick={make} disabled={busy} className="mt-3 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50">
        {saved ? <RefreshCw size={15} aria-hidden="true" /> : <Newspaper size={15} aria-hidden="true" />} {t(saved ? 'ai_briefing_again' : 'ai_briefing_make')}
      </button>
    </div>
  )
}

const URGENCY = { now: 'bg-danger-soft text-danger', soon: 'bg-warning-soft text-warning', later: 'bg-muted text-muted-foreground' }

function StockHelp({ getSnapshot }) {
  const { t, lang } = useLang()
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const make = async () => {
    setBusy(true)
    setError(null)
    try {
      const reply = await askAssistant({ mode: 'stock', lang, snapshot: getSnapshot() })
      setResult({ ...reply.stock, by: answeredBy(reply) })
    } catch (e) {
      setError(e.code ?? 'server')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-4">
      {!result && !busy && <p className="text-sm text-muted-foreground">{t('ai_stock_intro')}</p>}
      {result && (
        <>
          <p className="text-sm">{result.summary}</p>
          <By label={result.by} />
          {result.items.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{t('po_nothing_low')}</p>
          ) : (
            <ul className="mt-3 divide-y divide-border/70 rounded-xl border border-border">
              {result.items.map((it) => (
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
          <Link to="/staff/inventory" className="mt-3 inline-flex min-h-9 items-center gap-0.5 text-xs font-semibold text-primary hover:underline">
            {t('ai_stock_open')} <ChevronRight size={14} aria-hidden="true" />
          </Link>
        </>
      )}
      {busy && <Thinking />}
      {error && <Problem code={error} />}
      <div>
        <button type="button" onClick={make} disabled={busy} className="mt-3 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50">
          {result ? <RefreshCw size={15} aria-hidden="true" /> : <PackageSearch size={15} aria-hidden="true" />} {t(result ? 'ai_stock_again' : 'ai_stock_make')}
        </button>
      </div>
    </div>
  )
}

// The manager's AI assistant: ask, daily briefing, stock help. Suggests; the manager decides.
export default function AiAssistant({ getSnapshot }) {
  const { t } = useLang()
  const [tab, setTab] = useState('ask')
  const tabs = [
    ['ask', MessageSquare, t('ai_tab_ask')],
    ['briefing', Newspaper, t('ai_tab_briefing')],
    ['stock', PackageSearch, t('ai_tab_stock')],
  ]
  return (
    <div>
      <div role="tablist" aria-label={t('ai_title')} className="mt-3 inline-flex flex-wrap gap-1 rounded-xl border border-border bg-muted/50 p-1">
        {tabs.map(([id, Icon, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-muted-foreground hover:text-foreground">
            <Icon size={14} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      {!aiAvailable ? (
        <Problem code="not_configured" />
      ) : tab === 'ask' ? (
        <Ask getSnapshot={getSnapshot} />
      ) : tab === 'briefing' ? (
        <Briefing getSnapshot={getSnapshot} />
      ) : (
        <StockHelp getSnapshot={getSnapshot} />
      )}
      <p className="mt-4 flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Sparkles size={12} aria-hidden="true" /> {t('ai_disclaimer')}
      </p>
    </div>
  )
}
