// One conversation with the manager's AI assistant, shared by the full AI page and the floating
// button, and kept for the browser tab (sessionStorage) so it survives moving between screens.
import { useSyncExternalStore } from 'react'
import { askAssistant } from './manager-ai'

const KEY = 'rmg-ai-thread'
const EMPTY = { messages: [], busy: false, error: null }

function load() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY))
    return saved?.messages ? { ...EMPTY, messages: saved.messages.map((m) => ({ ...removeLegacyAlert(m), fresh: false })) } : EMPTY
  } catch {
    return EMPTY
  }
}

function removeLegacyAlert(message) {
  const { heads_up: _headsUp, ...clean } = message
  if (!clean.text || clean.role !== 'assistant') return clean
  const marker = clean.text.search(/\n?\[\[HEADS_UP\]\]/i)
  const legacy = clean.text.search(/\n(?:Also,\s*)?a heads-up:\s*\n?/i)
  const cutAt = [marker, legacy].filter((index) => index >= 0).sort((a, b) => a - b)[0]
  return cutAt === undefined ? clean : { ...clean, text: clean.text.slice(0, cutAt).trim() }
}

let state = load()
const listeners = new Set()
function set(change) {
  state = { ...state, ...change }
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ messages: state.messages }))
  } catch {
    // Storage full or blocked: the conversation still works, it just won't survive a reload
  }
  listeners.forEach((l) => l())
}

const subscribe = (l) => (listeners.add(l), () => listeners.delete(l))
export const useAiThread = () => useSyncExternalStore(subscribe, () => state)

// What the answer was based on, shown above it like sources: a few of the figures that were sent
export function lookedAt(snapshot) {
  const items = []
  const k = snapshot.totals
  if (k) items.push({ id: 'sales', value: k.sales, money: true }, { id: 'bills', value: k.bills })
  const orders = Object.values(snapshot.orders_now?.by_status ?? {}).reduce((a, b) => a + b, 0)
  items.push({ id: 'orders', value: orders })
  const t = snapshot.tables
  if (t?.total) items.push({ id: 'tables', value: `${t.total - (t.by_status?.available ?? 0)}/${t.total}` })
  const low = (snapshot.stock ?? []).filter((s) => s.level === 'low' || s.level === 'out').length
  items.push({ id: 'stock', value: low })
  if (snapshot.guest_calls_open) items.push({ id: 'calls', value: snapshot.guest_calls_open })
  return items
}

let nextId = Date.now()

// kind: 'ask' (a question), 'briefing' or 'stock'
export async function sendToAi({ kind, question, label, lang, replyLang, snapshot, retryMessageId }) {
  if (state.busy) return
  const text = (question ?? '').trim()
  if (kind === 'ask' && !text) return
  const retrying = retryMessageId != null
  const mine = retrying
    ? state.messages.find((m) => m.id === retryMessageId)
    : null
  if (retrying && (!mine || mine.role !== 'user')) return
  // Earlier questions and answers, as text, so follow-ups make sense
  const history = state.messages
    .filter((m) => m.id !== retryMessageId)
    .filter((m) => m.kind === 'ask' && (m.role === 'user' || m.text))
    .map((m) => ({ role: m.role, content: m.role === 'user' ? m.content : m.text }))
  const userMessage = mine ?? { id: nextId++, role: 'user', kind, content: kind === 'ask' ? text : label }
  set({ messages: retrying ? state.messages : [...state.messages, userMessage], busy: true, error: null })
  try {
    const reply = await askAssistant({ mode: kind, lang, replyLang, snapshot, question: text, history })
    // Which service answered goes to the console only, for whoever is debugging
    if (reply.provider) console.debug(`RMG AI answered by ${reply.provider} · ${reply.model ?? ''}`)
    // `fresh` answers are written out on screen once; ones restored after a reload appear at once
    const answer = { id: nextId++, role: 'assistant', kind, used: lookedAt(snapshot), text: reply.text ?? '', stock: reply.stock ?? null, request: { kind, question: text, label, replyLang }, fresh: true }
    set({ messages: [...state.messages, answer], busy: false })
  } catch (e) {
    // Keep the question visible when the service fails, with a retry that reuses it instead
    // of taking the conversation back to its empty greeting or adding a duplicate message.
    set({ messages: state.messages, busy: false, error: { code: e.code ?? 'server', retry: { kind, question: text, label, retryMessageId: userMessage.id } } })
  }
}

// Ask the last question again: its answer and question come out, and it is sent once more
export function askLastAgain({ lang, snapshot }) {
  const at = state.messages.findLastIndex((m) => m.role === 'assistant')
  const request = state.messages[at]?.request
  if (at < 1 || !request || state.busy) return
  set({ messages: state.messages.slice(0, at - 1) })
  return sendToAi({ ...request, lang, snapshot })
}

export const markAiPlayed = (id) => {
  if (state.messages.some((m) => m.id === id && m.fresh)) set({ messages: state.messages.map((m) => (m.id === id ? { ...m, fresh: false } : m)) })
}

export const clearAiThread = () => set({ messages: [], error: null })
export const dismissAiError = () => set({ error: null })
