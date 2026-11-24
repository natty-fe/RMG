import { useCallback, useEffect, useMemo, useState } from 'react'
import { BookOpenCheck, Plus, Trash2, RefreshCw, AlertTriangle } from 'lucide-react'
import { PageHeader } from '../../components/StaffChrome'
import { useLang, formatETB } from '../../lib/i18n'
import { backendOn, call, usesSupabase } from '../../lib/odoo'
import CalendarDatePicker from '../../components/CalendarDatePicker'
import { addDaysToISO, dateToISO, formatDate } from '../../lib/dates'

const today = () => dateToISO(new Date())
const ago = (days) => addDaysToISO(today(), -days)
const blankLine = (account) => ({ account, debit: '', credit: '' })

export default function Ledger() {
  const { t, lang } = useLang()
  const [from, setFrom] = useState(ago(30))
  const [to, setTo] = useState(today())
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [memo, setMemo] = useState('')
  const [entryDate, setEntryDate] = useState(today())
  const [lines, setLines] = useState([blankLine('6000'), blankLine('1000')])
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    if (!usesSupabase) return
    setError('')
    try { setData(await call('/gebeta/ledger', { from, to })) }
    catch (e) { setError(e.message) }
  }, [from, to])

  useEffect(() => { load() }, [load])

  const accounts = data?.accounts ?? []
  const entries = data?.entries ?? []
  const statements = useMemo(() => accounts.reduce((out, a) => {
    const debit = Number(a.debit ?? 0) / 100
    const credit = Number(a.credit ?? 0) / 100
    const pd = Number(a.periodDebit ?? 0) / 100
    const pc = Number(a.periodCredit ?? 0) / 100
    if (a.category === 'asset') out.assets += debit - credit
    if (a.category === 'liability') out.liabilities += credit - debit
    if (a.category === 'equity') out.equity += credit - debit
    if (a.category === 'revenue') out.revenue += pc - pd
    if (a.category === 'expense') out.expenses += pd - pc
    out.debits += debit
    out.credits += credit
    return out
  }, { assets: 0, liabilities: 0, equity: 0, revenue: 0, expenses: 0, debits: 0, credits: 0 }), [accounts])

  const save = async (event) => {
    event.preventDefault()
    setBusy(true); setError(''); setNotice('')
    try {
      const result = await call('/gebeta/ledger/post', { date: entryDate, memo, lines })
      setNotice(`${t('ledger_posted')} ${result.number}`)
      setMemo('')
      setLines([blankLine('6000'), blankLine('1000')])
      await load()
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const exportCsv = () => {
    const quote = (value) => {
      const raw = String(value ?? '')
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
      return `"${safe.replaceAll('"', '""')}"`
    }
    const rows = [[t('ledger_date'),t('ledger_journal_number'),t('ledger_memo'),t('ledger_account'),t('ledger_debit'),t('ledger_credit')]]
    for (const entry of entries) for (const line of entry.lines) rows.push([
      entry.date, entry.number, entry.memo, `${line.account} ${line.name}${line.memo ? ` · ${line.memo}` : ''}`,
      (Number(line.debit ?? 0) / 100).toFixed(2), (Number(line.credit ?? 0) / 100).toFixed(2),
    ])
    const blob = new Blob([`\uFEFF${rows.map((row) => row.map(quote).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url; anchor.download = `RMG-ledger-${from}-to-${to}.csv`; anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const changeLine = (index, key, value) => setLines((current) => current.map((line, i) => i === index ? { ...line, [key]: value } : line))
  const money = (amount) => formatETB((Number(amount) || 0) / 100, lang)

  if (!backendOn) return <main className="mx-auto max-w-5xl p-5"><PageHeader title={t('ledger_title')} /><p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">{t('ledger_backend_required')}</p></main>

  return <main className="mx-auto max-w-6xl p-4 pb-24 sm:p-6">
    <PageHeader title={t('ledger_title')} desc={t('ledger_desc')}>
      <button type="button" onClick={exportCsv} disabled={!entries.length} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-semibold disabled:opacity-40">{t('ledger_export')}</button>
      <button type="button" onClick={load} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-semibold"><RefreshCw size={15} />{t('ledger_refresh')}</button>
    </PageHeader>

    <div className="mb-4 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
      <AlertTriangle size={18} className="mt-0.5 shrink-0" /><p>{t('ledger_scope_note')}</p>
    </div>

    {!usesSupabase && <p role="alert" className="mb-4 rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">{t('ledger_backend_required')}</p>}
    {error && <p role="alert" className="mb-4 rounded-xl border border-danger/30 bg-danger-soft p-3 text-sm text-danger">{error}</p>}
    {notice && <p role="status" className="mb-4 rounded-xl border border-success/30 bg-success-soft p-3 text-sm text-success">{notice}</p>}

    <section className="mb-5 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h2 className="mb-3 font-bold">{t('ledger_period')}</h2>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="grid gap-1 text-xs font-semibold text-muted-foreground">{t('ledger_from')}<CalendarDatePicker value={from} onChange={setFrom} lang={lang} className="min-h-11 w-full justify-between" /></label>
        <label className="grid gap-1 text-xs font-semibold text-muted-foreground">{t('ledger_to')}<CalendarDatePicker value={to} onChange={setTo} lang={lang} className="min-h-11 w-full justify-between" /></label>
        <p className="pb-2 text-xs text-muted-foreground">{t('ledger_max_period')}</p>
      </div>
    </section>

    <section aria-label={t('ledger_financial_summary')} className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
      {[[t('ledger_revenue_period'), statements.revenue], [t('ledger_expenses_period'), statements.expenses], [t('ledger_net_period'), statements.revenue - statements.expenses]].map(([label, amount]) => <article key={label} className="rounded-2xl border border-border bg-card p-4"><p className="text-xs font-semibold text-muted-foreground">{label}</p><p className="mt-2 tabular-nums text-lg font-extrabold">{formatETB(amount, lang)}</p></article>)}
    </section>

    <details className="mb-5 rounded-2xl border border-border bg-card">
      <summary className="cursor-pointer list-none px-4 py-4 font-bold">{t('ledger_more_tools')} <span className="float-right text-primary">+</span></summary>
      <div className="border-t border-border">
    <section className="overflow-hidden rounded-t-2xl">
      <div className="border-b border-border px-4 py-4"><h2 className="font-bold">{t('ledger_trial_balance')}</h2><p className="mt-1 text-xs text-muted-foreground">{t('ledger_as_of')} {formatDate(to, lang)}</p></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-sm"><thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr><th className="px-4 py-3">{t('ledger_account')}</th><th className="px-4 py-3">{t('ledger_type')}</th><th className="px-4 py-3 text-right">{t('ledger_debits')}</th><th className="px-4 py-3 text-right">{t('ledger_credits')}</th><th className="px-4 py-3 text-right">{t('ledger_balance')}</th></tr></thead><tbody>{accounts.map((a) => { const dr = Number(a.debit ?? 0); const cr = Number(a.credit ?? 0); const naturalDebit = ['asset','expense'].includes(a.category); const balance = naturalDebit ? dr - cr : cr - dr; return <tr key={a.code} className="border-t border-border"><td className="px-4 py-3"><span className="mr-2 font-mono text-xs text-muted-foreground">{a.code}</span>{a.name}</td><td className="px-4 py-3 text-muted-foreground">{t(`ledger_cat_${a.category}`)}</td><td className="px-4 py-3 text-right tabular-nums">{money(dr)}</td><td className="px-4 py-3 text-right tabular-nums">{money(cr)}</td><td className="px-4 py-3 text-right font-semibold tabular-nums">{money(Math.abs(balance))}{balance < 0 ? ` ${t('ledger_cr')}` : ` ${naturalDebit ? t('ledger_dr') : t('ledger_cr')}`}</td></tr> })}</tbody><tfoot className="border-t-2 border-border bg-muted/40 font-bold"><tr><td className="px-4 py-3" colSpan="2">{t('ledger_totals')}</td><td className="px-4 py-3 text-right tabular-nums">{money(statements.debits * 100)}</td><td className="px-4 py-3 text-right tabular-nums">{money(statements.credits * 100)}</td><td className="px-4 py-3 text-right tabular-nums">{Math.round(statements.debits) === Math.round(statements.credits) ? t('ledger_balanced') : t('ledger_out_of_balance')}</td></tr></tfoot></table></div>
    </section>
    <section aria-label={t('ledger_financial_summary')} className="grid grid-cols-1 gap-3 border-t border-border p-4 sm:grid-cols-3">
      {[[t('ledger_assets'), statements.assets], [t('ledger_liabilities'), statements.liabilities], [t('ledger_equity'), statements.equity]].map(([label, amount]) => <article key={label} className="rounded-xl border border-border bg-background p-4"><p className="text-xs font-semibold text-muted-foreground">{label}</p><p className="mt-2 tabular-nums font-bold">{formatETB(amount, lang)}</p></article>)}
    </section>
      </div>
    </details>

    <section className="mb-5 rounded-2xl border border-border bg-card">
      <div className="border-b border-border px-4 py-4"><h2 className="font-bold">{t('ledger_entries')}</h2><p className="mt-1 text-xs text-muted-foreground">{t('ledger_entry_limit')}</p></div>
      {!entries.length ? <p className="p-5 text-sm text-muted-foreground">{t('ledger_no_entries')}</p> : <ul className="divide-y divide-border">{entries.map((entry) => <li key={entry.number} className="p-4"><details><summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2"><span className="min-w-0"><span className="font-mono text-xs text-muted-foreground">{entry.number}</span><span className="ml-2 font-semibold">{entry.memo}</span><span className="ml-2 text-xs text-muted-foreground">{formatDate(entry.date, lang)}</span></span><span className="tabular-nums text-sm font-semibold">{money(entry.debit)}</span></summary><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[460px] text-xs"><tbody>{entry.lines.map((line, i) => <tr key={`${entry.number}-${i}`} className="border-t border-border"><td className="py-2">{line.account} · {line.name}{line.memo ? ` · ${line.memo}` : ''}</td><td className="py-2 text-right tabular-nums">{Number(line.debit) ? money(line.debit) : '—'}</td><td className="py-2 text-right tabular-nums">{Number(line.credit) ? money(line.credit) : '—'}</td></tr>)}</tbody></table></div></details></li>)}</ul>}
    </section>

    <details className="rounded-2xl border border-border bg-card">
      <summary className="cursor-pointer list-none p-4 font-bold">{t('ledger_manual_title')} <span className="float-right text-primary">+</span></summary>
      <section className="border-t border-border p-4 sm:p-5">
      <div className="mb-4 flex items-center gap-2"><BookOpenCheck size={19} className="text-primary" /><p className="text-sm text-muted-foreground">{t('ledger_manual_desc')}</p></div>
      <form onSubmit={save} className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-[180px_1fr]"><label className="grid gap-1 text-xs font-semibold text-muted-foreground">{t('ledger_date')}<CalendarDatePicker value={entryDate} onChange={setEntryDate} lang={lang} className="min-h-11 w-full justify-between" /></label><label className="grid gap-1 text-xs font-semibold text-muted-foreground">{t('ledger_memo')}<input required maxLength={240} value={memo} onChange={(e) => setMemo(e.target.value)} className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground" /></label></div>
        <div className="grid gap-2">{lines.map((line, i) => <div key={i} className="grid grid-cols-[minmax(0,1.4fr)_minmax(75px,1fr)_minmax(75px,1fr)_40px] gap-2">
          <label className="sr-only" htmlFor={`ledger-account-${i}`}>{t('ledger_account')}</label><select id={`ledger-account-${i}`} value={line.account} onChange={(e) => changeLine(i,'account',e.target.value)} className="min-h-11 min-w-0 rounded-xl border border-border bg-background px-2 text-xs sm:text-sm">{accounts.map((a) => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</select>
          <label className="sr-only" htmlFor={`ledger-debit-${i}`}>{t('ledger_debit')}</label><input id={`ledger-debit-${i}`} type="number" min="0" step="0.01" inputMode="decimal" placeholder={t('ledger_debit')} value={line.debit} onChange={(e) => changeLine(i,'debit',e.target.value)} className="min-h-11 min-w-0 rounded-xl border border-border bg-background px-2 text-right text-xs sm:text-sm" />
          <label className="sr-only" htmlFor={`ledger-credit-${i}`}>{t('ledger_credit')}</label><input id={`ledger-credit-${i}`} type="number" min="0" step="0.01" inputMode="decimal" placeholder={t('ledger_credit')} value={line.credit} onChange={(e) => changeLine(i,'credit',e.target.value)} className="min-h-11 min-w-0 rounded-xl border border-border bg-background px-2 text-right text-xs sm:text-sm" />
          <button type="button" aria-label={t('ledger_remove_line')} disabled={lines.length<=2} onClick={() => setLines((current) => current.filter((_,j) => j!==i))} className="grid min-h-11 place-items-center rounded-lg text-muted-foreground hover:bg-muted disabled:opacity-30"><Trash2 size={16}/></button>
        </div>)}</div>
        <div className="flex flex-wrap gap-2"><button type="button" disabled={lines.length>=20} onClick={() => setLines((current) => [...current,blankLine('6000')])} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-sm font-semibold disabled:opacity-40"><Plus size={16}/>{t('ledger_add_line')}</button><button type="submit" disabled={busy||!accounts.length||!usesSupabase} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50">{busy?t('ledger_saving'):t('ledger_post_entry')}</button></div>
      </form>
      </section>
    </details>
  </main>
}
