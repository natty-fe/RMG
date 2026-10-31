import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import QRCode from 'qrcode'
import { Plus, Minus, Printer, Download, Pencil, Trash2, X, ExternalLink, QrCode as QrIcon, Check, Globe } from 'lucide-react'
import { Button, Logo } from '../../components/ui'
import { useLang } from '../../lib/i18n'
import { useStore, areaName } from '../../lib/store'
import { demoRestaurantId, findRestaurant } from '../../lib/data'
import { backendOn } from '../../lib/odoo'
import { getSession } from '../../lib/session'

// The address a table's QR code opens: the restaurant's public site if set, otherwise this device.
// With the backend it carries the table's secret, so a table's address can't be guessed.
export function tableUrl(siteUrl, table) {
  const path = backendOn ? `/order/${getSession().branchId}/${table.id}?k=${table.secret}` : `/order/${demoRestaurantId}/${table.id}`
  if (siteUrl) return siteUrl.trim().replace(/\/+$/, '') + path
  if (window.location.protocol === 'file:') return `${window.location.href.split('#')[0].replace(/staff.html$/, 'qr-menu.html')}#${path}`
  return window.location.origin + path
}

function QR({ value, className = '' }) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    let live = true
    QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#2b0a0a', light: '#ffffff' } }).then((s) => live && setSvg(s))
    return () => {
      live = false
    }
  }, [value])
  // The SVG string comes from the QR library, not from user input
  return <div role="img" aria-label={value} className={`[&>svg]:h-full [&>svg]:w-full ${className}`} dangerouslySetInnerHTML={{ __html: svg }} />
}

// The printable card that sits on the table
function TableCard({ table, url }) {
  const { t } = useLang()
  const restaurant = findRestaurant(demoRestaurantId)
  const name = backendOn ? getSession().branch : `${restaurant.name.en} · ${restaurant.name.am}`
  return (
    // A paper card: it keeps the light colours even inside the dark staff console
    <div className="flex w-full max-w-xs flex-col items-center rounded-[2rem] bg-[#fff] p-6 text-center text-[#2b0a0a] [--color-foreground:#2b0a0a] [--color-muted-foreground:#57534e] shadow-[0_20px_50px_-20px_rgb(90_40_20/0.35)] print:break-inside-avoid print:shadow-none print:ring-1 print:ring-stone-300">
      <Logo />
      <p className="mt-1 text-sm font-semibold text-muted-foreground">
        {name}
      </p>
      <p className="mt-4 font-display text-4xl font-bold">
        {t('menu_table')} {table.name}
      </p>
      <QR value={url} className="mt-4 aspect-square w-full max-w-[220px] rounded-2xl" />
      <p className="mt-4 font-bold">{t('qr_card_scan')}</p>
      <p className="mt-2 break-all text-[10px] text-muted-foreground">{url}</p>
    </div>
  )
}

function Segmented({ value, onChange, options, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="clay-inset flex rounded-2xl p-1">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`min-h-11 flex-1 cursor-pointer rounded-xl px-3 text-sm font-bold transition-colors ${value === v ? 'clay-sm text-foreground' : 'text-muted-foreground'}`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

const blank = { name: '', seats: 4, shape: 'square' }

function TableForm({ editing, onDone }) {
  const { t, pick } = useLang()
  const { tables, saveTable, areas } = useStore()
  const [form, setForm] = useState(editing ?? { ...blank, area: areas[0]?.id })
  const [error, setError] = useState('')
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const submit = (e) => {
    e.preventDefault()
    const name = String(form.name).trim()
    if (!/^[\w-]{1,6}$/.test(name)) return setError(t('qr_err_number'))
    const id = editing?.id ?? `t${name.toLowerCase()}`
    if (!editing && tables.some((x) => x.id === id)) return setError(t('qr_err_taken'))
    // A new area, shape or size gets a fresh free spot on the floor plan
    const moved = editing && (editing.area !== form.area || editing.shape !== form.shape || editing.seats !== form.seats)
    saveTable({ id, name, area: form.area, seats: form.seats, shape: form.shape, ...(moved && { x: undefined, y: undefined, w: undefined, h: undefined }) })
    onDone(id)
  }

  return (
    <form onSubmit={submit} className="clay space-y-4 p-5" noValidate>
      <h2 className="font-bold">{editing ? `${t('qr_edit')} · ${t('menu_table')} ${editing.name}` : t('qr_add')}</h2>
      <label className="block">
        <span className="text-sm font-bold">{t('qr_number')}</span>
        <input
          value={form.name}
          onChange={(e) => {
            set('name', e.target.value)
            setError('')
          }}
          disabled={Boolean(editing)}
          inputMode="numeric"
          placeholder="9"
          aria-invalid={Boolean(error)}
          className="clay-inset mt-1.5 h-12 w-full rounded-2xl border-0 px-4 text-lg font-bold outline-none focus:ring-4 focus:ring-primary/15 disabled:opacity-60"
        />
        {editing && <span className="mt-1 block text-xs text-muted-foreground">{t('qr_number_fixed')}</span>}
      </label>
      {error && (
        <p role="alert" className="text-sm font-semibold text-primary">
          {error}
        </p>
      )}
      <div>
        <span className="text-sm font-bold">{t('qr_area')}</span>
        <div className="mt-1.5">
          <Segmented value={form.area} onChange={(v) => set('area', v)} label={t('qr_area')} options={areas.map((a) => [a.id, areaName(a, t, pick)])} />
        </div>
      </div>
      <div>
        <span className="text-sm font-bold">{t('qr_shape')}</span>
        <div className="mt-1.5">
          <Segmented
            value={form.shape}
            onChange={(v) => set('shape', v)}
            label={t('qr_shape')}
            options={[
              ['round', t('qr_round')],
              ['square', t('qr_square')],
              ['long', t('qr_long')],
              ['booth', t('shape_booth')],
            ]}
          />
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-bold capitalize">{t('seats')}</span>
        <span className="clay-sm inline-flex items-center rounded-2xl">
          <button type="button" onClick={() => set('seats', Math.max(1, form.seats - 1))} aria-label="−" className="clay-press grid h-11 w-11 cursor-pointer place-items-center rounded-2xl">
            <Minus size={16} />
          </button>
          <span className="tabular w-8 text-center font-bold">{form.seats}</span>
          <button type="button" onClick={() => set('seats', Math.min(20, form.seats + 1))} aria-label="+" className="clay-press grid h-11 w-11 cursor-pointer place-items-center rounded-2xl">
            <Plus size={16} />
          </button>
        </span>
      </div>
      <div className="flex gap-2 pt-1">
        {editing && (
          <Button type="button" variant="secondary" className="flex-1" onClick={() => onDone(null)}>
            {t('qr_cancel')}
          </Button>
        )}
        <Button type="submit" className="flex-1">
          <QrIcon size={18} aria-hidden="true" /> {editing ? t('item_save') : t('qr_create')}
        </Button>
      </div>
    </form>
  )
}

export default function TablesQR({ embedded = false }) {
  const { t, pick } = useLang()
  const { tables, settings, updateSetting, removeTable, areas } = useStore()
  const [editing, setEditing] = useState(null)
  const [preview, setPreview] = useState(null)
  const [confirmRemove, setConfirmRemove] = useState(null)
  const [busy, setBusy] = useState(null)
  const [printIds, setPrintIds] = useState([])
  const [justMade, setJustMade] = useState(null)
  const urlFor = (id) => tableUrl(settings.siteUrl, tables.find((x) => x.id === id) ?? { id })

  // Render the chosen cards into the print area, then open the print dialog
  useEffect(() => {
    if (!printIds.length) return
    const done = () => setPrintIds([])
    window.addEventListener('afterprint', done, { once: true })
    const id = requestAnimationFrame(() => window.print())
    return () => cancelAnimationFrame(id)
  }, [printIds])

  const download = async (table) => {
    const href = await QRCode.toDataURL(urlFor(table.id), { width: 1024, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#2b0a0a', light: '#ffffff' } })
    const a = document.createElement('a')
    a.href = href
    a.download = `table-${table.name}-qr.png`
    a.click()
  }

  const sorted = [...tables].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          {!embedded && <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('f_menu_t')}</h1>}
          <p className="text-muted-foreground">{t('qr_sub')}</p>
        </div>
        <Button variant="secondary" onClick={() => setPrintIds(sorted.map((x) => x.id))}>
          <Printer size={17} aria-hidden="true" /> {t('qr_print_all')}
        </Button>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] print:hidden">
        <div className="space-y-5">
          <TableForm
            key={editing?.id ?? 'new'}
            editing={editing}
            onDone={(id) => {
              setEditing(null)
              if (id) {
                setJustMade(id)
                setPreview(id)
              }
            }}
          />
          <label className="clay block p-5">
            <span className="flex items-center gap-2 font-bold">
              <Globe size={17} aria-hidden="true" /> {t('qr_site')}
            </span>
            <span className="mt-1 block text-sm text-muted-foreground">{t('qr_site_d')}</span>
            <input
              value={settings.siteUrl}
              onChange={(e) => updateSetting('siteUrl', e.target.value)}
              placeholder={window.location.protocol === 'file:' ? 'https://' : window.location.origin}
              inputMode="url"
              className="clay-inset mt-3 h-12 w-full rounded-2xl border-0 px-4 outline-none focus:ring-4 focus:ring-primary/15"
            />
          </label>
        </div>

        {/* Cards size to the space beside the form, not the whole screen */}
        <div className="@container min-w-0">
        <ul className="grid grid-cols-1 gap-4 @md:grid-cols-2 @3xl:grid-cols-3">
          <AnimatePresence initial={false}>
            {sorted.map((table) => (
              <motion.li
                key={table.id}
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className={`clay flex flex-col p-4 ${justMade === table.id ? 'ring-4 ring-success/30' : ''}`}
              >
                <div className="flex items-start gap-3">
                  <button onClick={() => setPreview(table.id)} aria-label={`${t('qr_preview')} ${t('menu_table')} ${table.name}`} className="clay-sm shrink-0 cursor-pointer rounded-2xl p-1.5">
                    <QR value={urlFor(table.id)} className="h-20 w-20 overflow-hidden rounded-xl" />
                  </button>
                  <div className="min-w-0">
                    <p className="whitespace-nowrap font-display text-2xl font-bold">
                      {t('menu_table')} {table.name}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {areaName(areas.find((a) => a.id === table.area), t, pick)} · {table.seats} {t('seats')} · {t(`shape_${table.shape}`)}
                    </p>
                  </div>
                </div>
                {confirmRemove === table.id ? (
                  <div className="mt-4">
                    <p className="text-sm font-semibold">{busy === table.id ? t('qr_busy') : t('qr_remove_q')}</p>
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" variant="secondary" className="flex-1" onClick={() => (setConfirmRemove(null), setBusy(null))}>
                        {t('qr_cancel')}
                      </Button>
                      {busy !== table.id && (
                        <Button size="sm" className="flex-1" onClick={() => (removeTable(table.id) ? setConfirmRemove(null) : setBusy(table.id))}>
                          <Trash2 size={15} aria-hidden="true" /> {t('remove')}
                        </Button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 grid grid-cols-4 gap-2">
                    {[
                      [Printer, t('qr_print'), () => setPrintIds([table.id])],
                      [Download, t('qr_download'), () => download(table)],
                      [Pencil, t('edit'), () => setEditing(table)],
                      [Trash2, t('remove'), () => setConfirmRemove(table.id)],
                    ].map(([Icon, label, onClick]) => (
                      <button key={label} onClick={onClick} aria-label={`${label} · ${t('menu_table')} ${table.name}`} title={label} className="clay-sm clay-press grid h-11 cursor-pointer place-items-center rounded-2xl text-muted-foreground hover:text-foreground">
                        <Icon size={18} aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        </div>
      </div>

      <AnimatePresence>
        {preview && tables.some((x) => x.id === preview) && (
          <motion.div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-black/30 p-4 print:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPreview(null)}>
            <motion.div
              role="dialog"
              aria-label={t('qr_preview')}
              initial={{ y: 30, scale: 0.95 }}
              animate={{ y: 0, scale: 1 }}
              exit={{ y: 30, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-strong relative flex w-full max-w-sm flex-col items-center gap-4 rounded-[2rem] p-5"
            >
              <button onClick={() => setPreview(null)} aria-label="Close" className="clay-sm absolute right-3 top-3 z-10 grid h-11 w-11 cursor-pointer place-items-center rounded-full">
                <X size={20} />
              </button>
              {justMade === preview && (
                <p className="flex items-center gap-2 self-start rounded-full bg-success-soft px-3 py-1 text-sm font-bold text-success">
                  <Check size={15} aria-hidden="true" /> {t('qr_ready')}
                </p>
              )}
              <TableCard table={tables.find((x) => x.id === preview)} url={urlFor(preview)} />
              <div className="grid w-full grid-cols-3 gap-2">
                <Button size="sm" variant="secondary" onClick={() => setPrintIds([preview])}>
                  <Printer size={15} aria-hidden="true" /> {t('qr_print')}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => download(tables.find((x) => x.id === preview))}>
                  <Download size={15} aria-hidden="true" /> PNG
                </Button>
                <Button size="sm" variant="secondary" as="a" href={urlFor(preview)} target="_blank" rel="noreferrer">
                  <ExternalLink size={15} aria-hidden="true" /> {t('qr_open')}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Only this part is printed */}
      <div className="print-area hidden grid-cols-2 gap-6 print:grid">
        {printIds
          .map((id) => tables.find((x) => x.id === id))
          .filter(Boolean)
          .map((table) => (
            <TableCard key={table.id} table={table} url={urlFor(table.id)} />
          ))}
      </div>
    </div>
  )
}
