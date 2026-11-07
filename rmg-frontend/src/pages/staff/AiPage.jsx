import { useContext } from 'react'
import { Plus, Sparkles, Wallet, Receipt, BarChart3, Table2, Boxes, Bell, Database } from 'lucide-react'
import { formatETB, useLang } from '../../lib/i18n'
import { HeaderActions } from '../../components/StaffChrome'
import { AiComposer, AiDisclaimer, AiQuestions, AiTasks, AiThread, useAiSnapshot } from '../../components/AiChat'
import { clearAiThread, lookedAt, useAiThread } from '../../lib/ai-thread'
import { getSession } from '../../lib/session'

const ICONS = { sales: Wallet, bills: Receipt, orders: BarChart3, tables: Table2, stock: Boxes, calls: Bell }

function Panel({ title, children }) {
  return (
    <section className="rounded-[1rem] border border-border bg-white p-4">
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}

// What the assistant can see right now: the same figures it is sent with every question
function Glance() {
  const { t, lang } = useLang()
  const getSnapshot = useAiSnapshot()
  const items = lookedAt(getSnapshot())
  return (
    <Panel title={t('ai_glance')}>
      <ul className="grid grid-cols-2 gap-2">
        {items.map((s) => {
          const Icon = ICONS[s.id] ?? Database
          return (
            <li key={s.id} className="rounded-xl bg-[#f6f8f7] px-3 py-2.5">
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon size={13} className="text-[#c68b42]" aria-hidden="true" /> {t(`ai_src_${s.id}`)}
              </span>
              <span className="tabular mt-0.5 block truncate text-sm font-semibold">{s.money ? formatETB(s.value ?? 0, lang) : s.value}</span>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs leading-snug text-muted-foreground">{t('ai_glance_d')}</p>
    </Panel>
  )
}

// The AI assistant as its own page: the conversation in the middle, ready-made tasks and questions
// at the side. It shares one conversation with the floating button.
export default function AiPage() {
  const { t } = useLang()
  const actions = useContext(HeaderActions)
  const { messages, busy } = useAiThread()
  const session = getSession()
  const empty = messages.length === 0 && !busy
  const first = session?.name?.split(' ')[0]
  return (
    <div className="flex min-h-full flex-col gap-4">
      <header className="flex flex-wrap items-center gap-3 rounded-[1rem] bg-white px-4 py-3 sm:px-6">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#0b231e] to-[#2c6b55] text-[#e8c48f]">
          <Sparkles size={19} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold tracking-tight">{t('ai_title')}</h1>
          <p className="truncate text-sm text-muted-foreground">{t('ai_note')}</p>
        </div>
        {messages.length > 0 && (
          <button type="button" onClick={clearAiThread} disabled={busy} className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-[#0b231e] px-4 text-sm font-semibold text-white hover:bg-[#173f35] disabled:opacity-50">
            <Plus size={16} aria-hidden="true" /> {t('ai_new')}
          </button>
        )}
        <div className="flex items-center gap-1">{actions}</div>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="flex min-h-[32rem] flex-col rounded-[1rem] bg-white lg:h-[calc(100dvh-13rem)]" aria-label={t('ai_title')}>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-10">
            {empty ? (
              <div className="mx-auto flex h-full max-w-2xl flex-col justify-center py-6">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#173f35] text-[#e8c48f] shadow-[0_12px_30px_-10px_rgb(23_63_53/0.6)]">
                  <Sparkles size={26} aria-hidden="true" />
                </span>
                <h2 className="mt-5 font-display text-3xl font-bold tracking-tight">
                  {first ? `${t('ai_hello')}, ${first}` : t('ai_hello')}
                </h2>
                <p className="mt-2 text-muted-foreground">{t('ai_hello_d')}</p>
                <div className="mt-6">
                  <AiComposer big autoFocus />
                </div>
                <div className="mt-4 xl:hidden">
                  <AiTasks row />
                </div>
                <div className="mt-3">
                  <AiQuestions row />
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-3xl">
                <AiThread />
              </div>
            )}
          </div>
          {!empty && (
            <div className="mx-auto w-full max-w-3xl px-4 pb-4 sm:px-10">
              <AiComposer />
            </div>
          )}
          <div className="mx-auto w-full max-w-3xl px-4 pb-4 sm:px-10">
            <AiDisclaimer />
          </div>
        </section>

        <aside className="space-y-4" aria-label={t('ai_tasks')}>
          <Glance />
          <Panel title={t('ai_tasks')}>
            <AiTasks />
          </Panel>
          <Panel title={t('ai_questions')}>
            <AiQuestions />
          </Panel>
        </aside>
      </div>
    </div>
  )
}
