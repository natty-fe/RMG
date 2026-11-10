import { useContext } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Plus, Wallet, Receipt, BarChart3, Table2, Boxes, Bell, Database } from 'lucide-react'
import { formatETB, useLang } from '../../lib/i18n'
import { HeaderActions } from '../../components/StaffChrome'
import { AiBackdrop, AiComposer, AiDisclaimer, AiQuestions, AiTasks, AiThread, GLASS, Greeting, Orb, Rise, useAiSnapshot } from '../../components/AiChat'
import { clearAiThread, lookedAt, useAiThread } from '../../lib/ai-thread'

const ICONS = { sales: Wallet, bills: Receipt, orders: BarChart3, tables: Table2, stock: Boxes, calls: Bell }
const EASE = [0.22, 1, 0.36, 1]

function Panel({ title, children, delay = 0 }) {
  return (
    <motion.section initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ delay, duration: 0.5, ease: EASE }} className={`rounded-[1.1rem] p-4 ${GLASS}`}>
      <h2 className="text-sm font-semibold text-[#0b231e]">{title}</h2>
      <div className="mt-3">{children}</div>
    </motion.section>
  )
}

// What Gursha can see right now: the same figures it is sent with every question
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
            <li key={s.id} className="rounded-xl border border-white/80 bg-gradient-to-br from-white/90 to-[#eef5f1]/80 px-3 py-2.5">
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon size={13} className="text-[#c68b42]" aria-hidden="true" /> {t(`ai_src_${s.id}`)}
              </span>
              <span className="tabular mt-0.5 block truncate text-sm font-semibold text-[#0b231e]">{s.money ? formatETB(s.value ?? 0, lang) : s.value}</span>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs leading-snug text-muted-foreground">{t('ai_glance_d')}</p>
    </Panel>
  )
}

// Gursha as its own page. An empty conversation is a greeting with the question box in the middle;
// once the manager asks, the conversation takes over and the side column slides in.
export default function AiPage() {
  const { t } = useLang()
  const actions = useContext(HeaderActions)
  const { messages, busy } = useAiThread()
  const empty = messages.length === 0 && !busy
  return (
    <div className="relative isolate flex min-h-full flex-col gap-4 rounded-[1.25rem] p-1">
      <AiBackdrop />
      <header className={`relative z-30 flex flex-wrap items-center gap-3 rounded-[1.1rem] px-4 py-3 sm:px-6 ${GLASS}`}>
        <Orb size={44} still />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl font-bold tracking-tight text-[#0b231e]">{t('ai_title')}</h1>
          <p className="truncate text-sm text-muted-foreground">{t('ai_role')}</p>
        </div>
        <span className="hidden items-center gap-1.5 rounded-full border border-[#2c6b55]/15 bg-[#eef5f1]/80 px-3 py-1 text-xs font-semibold text-[#173f35] sm:inline-flex">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2c6b55]/50 motion-reduce:animate-none" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#2c6b55]" />
          </span>
          {t('ai_live')}
        </span>
        <AnimatePresence>
          {!empty && (
            <motion.button
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              type="button"
              onClick={clearAiThread}
              disabled={busy}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-br from-[#173f35] to-[#0b231e] px-4 text-sm font-semibold text-white shadow-[0_8px_20px_-8px_rgb(11_35_30/0.7)] hover:brightness-125 disabled:opacity-50"
            >
              <Plus size={16} className="text-[#e8c48f]" aria-hidden="true" /> {t('ai_new')}
            </motion.button>
          )}
        </AnimatePresence>
        <div className="flex items-center gap-1">{actions}</div>
      </header>

      <div className={`grid min-h-0 flex-1 gap-4 ${empty ? '' : 'xl:grid-cols-[minmax(0,1fr)_20rem]'}`}>
        <motion.section layout transition={{ duration: 0.5, ease: EASE }} className={`flex min-h-[32rem] flex-col rounded-[1.1rem] lg:h-[calc(100dvh-13rem)] ${GLASS}`} aria-label={t('ai_title')}>
          <div data-ai-scroll-container className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-10">
            <AnimatePresence mode="wait">
              {empty ? (
                <motion.div key="hello" exit={{ opacity: 0, y: -16, transition: { duration: 0.25 } }} className="mx-auto flex h-full max-w-2xl flex-col justify-center py-6">
                  <Greeting />
                  <Rise delay={1.25} className="mt-8">
                    <AiComposer big autoFocus />
                  </Rise>
                  <div className="mt-5">
                    <AiTasks row delay={1.5} />
                  </div>
                  <div className="mt-3">
                    <AiQuestions row delay={1.7} />
                  </div>
                </motion.div>
              ) : (
                <motion.div key="chat" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mx-auto max-w-3xl">
                  <AiThread />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          {!empty && (
            <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE }} className="mx-auto w-full max-w-3xl px-4 pb-3 sm:px-10">
              <AiComposer />
            </motion.div>
          )}
          <div className="mx-auto w-full max-w-3xl px-4 pb-4 sm:px-10">
            <AiDisclaimer />
          </div>
        </motion.section>

        <AnimatePresence>
          {!empty && (
            <motion.aside key="side" exit={{ opacity: 0, x: 24 }} className="space-y-4 overscroll-contain xl:h-[calc(100dvh-13rem)] xl:overflow-y-auto xl:overflow-x-hidden xl:pr-1 xl:[scrollbar-width:thin]" aria-label={t('ai_tasks')}>
              <Glance />
              <Panel title={t('ai_tasks')} delay={0.1}>
                <AiTasks />
              </Panel>
              <Panel title={t('ai_questions')} delay={0.2}>
                <AiQuestions />
              </Panel>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
