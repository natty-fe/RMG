import { useCallback, useEffect, useState } from 'react'
import { Send, Check, MessageSquareWarning, Search } from 'lucide-react'
import { Button } from '../../components/ui'
import ReportDialog from '../../components/ReportDialog'
import { PageHeader } from '../../components/StaffChrome'
import { useLang } from '../../lib/i18n'
import { formatDateTime } from '../../lib/dates'
import { forwardReport, handleReport, inbox, staffReport } from '../../lib/platform'

import { reportStatus } from '../../lib/report-status'

function Report({ report, onChanged }) {
  const { t, lang } = useLang()
  const [note, setNote] = useState(null) // { action, text } while a note is being written
  const [error, setError] = useState('')
  const act = async (e) => {
    e.preventDefault()
    try {
      await (note.action === 'forward' ? forwardReport : handleReport)(report.id, note.text)
      setNote(null)
      onChanged()
    } catch (err) {
      setError(err.message)
    }
  }
  return (
    <li className="clay p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-bold">{t(`rep_from_${report.source}`)}</span>
        {report.author && <span className="text-muted-foreground">{report.author}</span>}
        {report.table && (
          <span className="text-muted-foreground">
            · {t('menu_table')} {report.table}
          </span>
        )}
        {report.serviceMode && (
          <span className="text-muted-foreground">
            · {t(report.serviceMode === 'takeaway' ? 'rep_takeaway' : 'rep_dinein')}
          </span>
        )}
        {report.account && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">{t('rep_account')}</span>}
        <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-bold ${reportStatus[report.status]}`}>{t(`rep_status_${report.status}`)}</span>
      </div>
      {report.contact && <p className="mt-1 text-sm text-muted-foreground">{t('rep_contact_label')}: {report.contact}</p>}
      <p className="mt-2">{report.text}</p>
      <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(report.at, lang)}</p>
      {report.note && (
        <p className="mt-2 text-sm">
          <b>{t('rep_your_note')}:</b> {report.note}
        </p>
      )}
      {report.reply && (
        <p className="mt-2 rounded-xl bg-info-soft p-3 text-sm text-info">
          <b>{report.repliedBy}:</b> {report.reply}
        </p>
      )}
      {report.status === 'new' &&
        (note ? (
          <form onSubmit={act} className="mt-3 flex flex-wrap gap-2">
            <input autoFocus value={note.text} maxLength={300} onChange={(e) => setNote({ ...note, text: e.target.value })} placeholder={t('rep_note')} aria-label={t('rep_note')} className="clay-inset h-11 min-w-40 flex-1 rounded-xl border-0 px-3 text-sm outline-none focus:ring-4 focus:ring-primary/15" />
            <Button size="sm" variant="secondary" type="button" onClick={() => setNote(null)}>
              {t('qr_cancel')}
            </Button>
            <Button size="sm" type="submit">
              {t(note.action === 'forward' ? 'rep_forward' : 'rep_handled')}
            </Button>
          </form>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setNote({ action: 'forward', text: '' })}>
              <Send size={15} aria-hidden="true" /> {t('rep_forward')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setNote({ action: 'handled', text: '' })}>
              <Check size={15} aria-hidden="true" /> {t('rep_handled')}
            </Button>
          </div>
        ))}
      {error && (
        <p role="alert" className="mt-2 text-sm font-semibold text-primary">
          {error}
        </p>
      )}
    </li>
  )
}

// What staff and guests raised, and what the admins answered. Only managers and owners see this,
// and only they can reach the admins and moderators.
export default function Issues() {
  const { t } = useLang()
  const [reports, setReports] = useState(null)
  const [error, setError] = useState('')
  const [writing, setWriting] = useState(false)
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const load = useCallback(() => inbox().then(setReports, (e) => setError(e.message)), [])
  useEffect(() => {
    load()
    const id = setInterval(load, 15000)
    return () => clearInterval(id)
  }, [load])
  const waiting = reports?.filter((r) => r.status === 'new').length ?? 0
  const withAdmins = reports?.filter((r) => ['forwarded', 'in_progress'].includes(r.status)).length ?? 0
  const closed = reports?.filter((r) => ['handled', 'resolved'].includes(r.status)).length ?? 0
  const filters = [
    ['all', t('inv_all'), reports?.length ?? 0],
    ['waiting', t('rep_waiting'), waiting],
    ['admins', t('rep_with_admins'), withAdmins],
    ['closed', t('rep_closed'), closed],
  ]
  const visibleReports = (reports ?? []).filter((report) => {
    const matchesFilter = filter === 'all'
      || (filter === 'waiting' && report.status === 'new')
      || (filter === 'admins' && ['forwarded', 'in_progress'].includes(report.status))
      || (filter === 'closed' && ['handled', 'resolved'].includes(report.status))
    const searchText = [report.text, report.author, report.contact, report.table, report.source, report.reply]
      .filter(Boolean).join(' ').toLocaleLowerCase()
    return matchesFilter && searchText.includes(query.trim().toLocaleLowerCase())
  })

  return (
    <>
      <PageHeader title={t('app_reports')} desc={t('rep_desc')} stats={[{ label: t('rep_waiting'), value: waiting, alert: waiting > 0, icon: MessageSquareWarning }, { label: t('rep_with_admins'), value: reports?.filter((r) => ['forwarded', 'in_progress'].includes(r.status)).length ?? 0, icon: Send }]}>
        <Button onClick={() => setWriting(true)}>
          <MessageSquareWarning size={17} aria-hidden="true" /> {t('rep_contact_admins')}
        </Button>
      </PageHeader>
      {error && (
        <p role="alert" className="mb-3 rounded-xl bg-danger-soft p-3 text-sm font-semibold text-primary">
          {error}
        </p>
      )}
      <section className="mb-4 rounded-2xl border border-border bg-card p-3 sm:p-4" aria-label={t('rep_title')}>
        <label className="relative block">
          <Search size={17} aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('rep_search')} aria-label={t('rep_search')} className="clay-inset h-11 w-full rounded-xl border-0 pl-10 pr-3 text-sm outline-none focus:ring-4 focus:ring-primary/15" />
        </label>
        <div role="group" aria-label={t('rep_title')} className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {filters.map(([id, label, count]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-semibold transition-colors ${filter === id ? 'bg-primary text-white' : 'bg-muted text-muted-foreground hover:text-foreground'}`}>
              {label}<span className={`rounded-full px-1.5 py-0.5 text-xs tabular ${filter === id ? 'bg-white/20 text-white' : 'bg-white text-foreground'}`}>{count}</span>
            </button>
          ))}
        </div>
      </section>
      {reports?.length === 0 && <p className="py-10 text-center text-muted-foreground">{t('rep_none')}</p>}
      {reports?.length > 0 && visibleReports.length === 0 && <p className="py-10 text-center text-muted-foreground">{t('rep_no_match')}</p>}
      <ul className="space-y-3">
        {visibleReports.map((r) => (
          <Report key={r.id} report={r} onChanged={load} />
        ))}
      </ul>
      {writing && <ReportDialog title={t('rep_contact_admins')} who={t('rep_to_admins')} onSend={staffReport} onClose={() => (setWriting(false), load())} />}
    </>
  )
}
