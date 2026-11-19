import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import QRCode from 'qrcode'
import { Printer, Download, Pencil, Trash2, X, ExternalLink, QrCode as QrIcon, Check, Globe, DownloadCloud } from 'lucide-react'
import { Button, Logo } from '../../components/ui'
import { useLang } from '../../lib/i18n'
import { useStore, areaName } from '../../lib/store'
import { demoRestaurantId, findRestaurant } from '../../lib/data'
import { backendOn, fetchFloor } from '../../lib/odoo'
import { getSession, waiters } from '../../lib/session'

// The address a table's QR code opens: the restaurant's public site if set, otherwise this device.
// With the backend it carries the table's secret, so a table's address can't be guessed.
export function tableUrl(siteUrl, table) {
  if (backendOn && !table?.secret) return ''
  const branchId = getSession()?.branchId
  if (backendOn && !branchId) return ''
  const path = backendOn ? `/order/${branchId}/${table.id}?k=${encodeURIComponent(table.secret)}` : `/order/${demoRestaurantId}/${table.id}`
  const requestedBase = String(siteUrl ?? '').trim()
  if (window.location.protocol === 'file:') return `${window.location.href.split('#')[0].replace(/staff.html$/, 'qr-menu.html')}#${path}`
  const configuredBase = requestedBase || import.meta.env.VITE_QR_MENU_URL || window.location.origin
  try {
    const normalized = /^[a-z][a-z\d+.-]*:\/\//i.test(configuredBase) ? configuredBase : `https://${configuredBase}`
    const parsed = new URL(normalized)
    if (!['http:', 'https:'].includes(parsed.protocol)) return ''
    // QR menus are deployed at the site's root. Keeping a pasted path such as `/scan`
    // here would produce `/scan/order/...`, which opens the instructions instead of a table.
    return parsed.origin + path
  } catch {
    return ''
  }
}

const INK = '#0b231e'

// A table's QR card as a picture the manager can save and print anywhere: the restaurant's name,
// the table, the code and how to use it, in the brand colours
async function cardImage(url, { restaurant, restaurantAm, table, t }) {
  const qr = await QRCode.toDataURL(url, { width: 900, margin: 1, errorCorrectionLevel: 'M', color: { dark: INK, light: '#ffffff' } })
  const img = await new Promise((resolve, reject) => {
    const i = new Image()
    i.onload = () => resolve(i)
    i.onerror = reject
    i.src = qr
  })
  const W = 1200
  const H = 1650
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  const round = (x, y, w, h, r) => {
    g.beginPath()
    g.moveTo(x + r, y)
    g.arcTo(x + w, y, x + w, y + h, r)
    g.arcTo(x + w, y + h, x, y + h, r)
    g.arcTo(x, y + h, x, y, r)
    g.arcTo(x, y, x + w, y, r)
    g.closePath()
  }
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, W, H)
  round(24, 24, W - 48, H - 48, 56)
  g.lineWidth = 6
  g.strokeStyle = '#c68b42'
  g.stroke()
  // Header: the RMG badge and the restaurant's name
  round(110, 96, 150, 92, 24)
  g.fillStyle = '#173f35'
  g.fill()
  g.fillStyle = '#e8c48f'
  g.font = '800 46px "Segoe UI", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('RMG', 185, 143)
  g.textAlign = 'left'
  g.fillStyle = INK
  g.font = '700 58px "Segoe UI", system-ui, sans-serif'
  g.fillText(restaurant, 290, restaurantAm ? 124 : 143, W - 380)
  if (restaurantAm) {
    g.fillStyle = '#2c6b55'
    g.font = '500 40px "Nyala", "Ebrima", "Noto Sans Ethiopic", sans-serif'
    g.fillText(restaurantAm, 290, 178, W - 380)
  }
  // The code
  g.drawImage(img, (W - 900) / 2, 250, 900, 900)
  // The table and how to use it
  g.textAlign = 'center'
  g.fillStyle = INK
  g.font = '800 110px "Segoe UI", system-ui, sans-serif'
  g.fillText(`${t('menu_table')} ${table}`, W / 2, 1265)
  g.fillStyle = '#2c6b55'
  g.font = '500 42px "Segoe UI", "Nyala", "Ebrima", sans-serif'
  g.fillText(t('qr_card_scan'), W / 2, 1360, W - 160)
  g.fillText(t('qr_card_scan_result'), W / 2, 1425, W - 160)
  g.fillStyle = '#7a8a84'
  g.font = '400 26px "Segoe UI", system-ui, sans-serif'
  g.fillText(url, W / 2, 1520, W - 160)
  return c.toDataURL('image/png')
}

function QR({ value, className = '' }) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    let live = true
    if (!value) {
      setSvg('')
      return () => { live = false }
    }
    QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: INK, light: '#ffffff' } }).then((s) => live && setSvg(s))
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
      <p className="mt-1 text-sm text-muted-foreground">{t('qr_card_scan_result')}</p>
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
  const { tables, saveTable, areas, assignments } = useStore()
  const [form, setForm] = useState(() => ({
    ...blank,
    area: areas[0]?.id,
    ...editing,
    waiterId: Object.keys(assignments).find((id) => assignments[id]?.includes(editing?.id)) ?? '',
  }))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const submit = async (e) => {
    e.preventDefault()
    if (saving) return
    const name = String(form.name).trim()
    if (!/^[\w-]{1,6}$/.test(name)) return setError(t('qr_err_number'))
    if (!form.waiterId || !waiters.some((waiter) => waiter.id === form.waiterId)) {
      return setError('Choose an active waiter for this table before saving it.')
    }
    const id = editing?.id ?? `t${name.toLowerCase()}`
    if (!editing && tables.some((x) => x.id === id)) return setError(t('qr_err_taken'))
    // A new area, shape or size gets a fresh free spot on the floor plan
    const moved = editing && (editing.area !== form.area || editing.shape !== form.shape || editing.seats !== form.seats)
    setSaving(true)
    setError('')
    try {
      const saved = await saveTable({ id, name, area: form.area, seats: form.seats, shape: form.shape, waiterId: form.waiterId, ...(moved && { x: undefined, y: undefined, w: undefined, h: undefined }) })
      if (backendOn && !saved?.secret) {
        setError('The table was saved, but its QR code could not be created. Refresh the page or ask a manager to check table access.')
        return
      }
      onDone(id)
    } catch (e) {
      setError(e?.message || 'Could not save the table. Please try again.')
    } finally {
      setSaving(false)
    }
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
      <label className="block">
        <span className="text-sm font-bold">{t('assign_waiter')}</span>
        <select
          value={form.waiterId}
          onChange={(e) => set('waiterId', e.target.value)}
          required
          aria-invalid={Boolean(error && !form.waiterId)}
          className="clay-inset mt-1.5 h-12 w-full rounded-2xl border-0 px-4 font-semibold outline-none focus:ring-4 focus:ring-primary/15"
        >
          <option value="">Choose a waiter</option>
          {waiters.map((waiter) => <option key={waiter.id} value={waiter.id}>{waiter.name}</option>)}
        </select>
        <span className="mt-1 block text-xs text-muted-foreground">{t('qr_waiter_help')}</span>
      </label>
      <div className="flex gap-2 pt-1">
        {editing && (
          <Button type="button" variant="secondary" className="flex-1" onClick={() => onDone(null)}>
            {t('qr_cancel')}
          </Button>
        )}
        <Button type="submit" className="flex-1" disabled={saving}>
          <QrIcon size={18} aria-hidden="true" /> {saving ? 'Saving…' : editing ? t('item_save') : t('qr_create')}
        </Button>
      </div>
    </form>
  )
}

export default function TablesQR({ embedded = false }) {
  const { t, pick } = useLang()
  const { tables, settings, updateSetting, removeTableFromQr, areas } = useStore()
  const [editing, setEditing] = useState(null)
  const [preview, setPreview] = useState(null)
  const [confirmRemove, setConfirmRemove] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [removeErrors, setRemoveErrors] = useState({})
  const [printIds, setPrintIds] = useState([])
  const [justMade, setJustMade] = useState(null)
  const [freshTables, setFreshTables] = useState(null)
  const [qrLoadError, setQrLoadError] = useState(false)
  useEffect(() => {
    if (!backendOn) return
    let active = true
    fetchFloor(getSession()?.branchId).then((floor) => {
      if (active) {
        setFreshTables(floor.tables ?? [])
        setQrLoadError(false)
      }
    }).catch((error) => {
      if (active) setQrLoadError(true)
      console.error('Could not refresh QR table access:', error)
    })
    return () => { active = false }
  }, [])
  const urlFor = (id) => {
    const table = tables.find((x) => x.id === id) ?? { id }
    const fresh = freshTables?.find((x) => x.id === id)
    // In backend mode, only print keys fetched from the live floor. The store may still hold
    // a cached key from before a database restore or environment change.
    if (backendOn && !fresh?.secret) return ''
    return tableUrl(settings.siteUrl, backendOn ? { ...table, ...fresh } : table)
  }
  // The preview link is read only; the QR printed for guests stays unchanged.
  const previewUrlFor = (id) => {
    const url = urlFor(id)
    return url ? `${url}${url.includes('?') ? '&' : '?'}staff_preview=1` : ''
  }

  // Render the chosen cards into the print area, then open the print dialog
  useEffect(() => {
    if (!printIds.length) return
    const done = () => setPrintIds([])
    window.addEventListener('afterprint', done, { once: true })
    const id = requestAnimationFrame(() => window.print())
    return () => cancelAnimationFrame(id)
  }, [printIds])

  // Saves the table's printable QR card to this device as a picture
  const restaurant = findRestaurant(demoRestaurantId)
  const download = async (table) => {
    const href = await cardImage(urlFor(table.id), {
      restaurant: backendOn ? getSession().branch : restaurant.name.en,
      restaurantAm: backendOn ? null : restaurant.name.am,
      table: table.name,
      t,
    })
    const a = document.createElement('a')
    a.href = href
    a.download = `table-${table.name}-qr-card.png`
    document.body.appendChild(a)
    a.click()
    a.remove()
  }
  const [downloadingAll, setDownloadingAll] = useState(false)
  const downloadAll = async () => {
    setDownloadingAll(true)
    for (const table of sorted) {
      await download(table)
      // A short pause between files, so the browser keeps every one
      await new Promise((r) => setTimeout(r, 350))
    }
    setDownloadingAll(false)
  }

  const sorted = [...tables].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  const confirmTableRemoval = async (tableId) => {
    if (removing) return
    setRemoving(tableId)
    setRemoveErrors((current) => ({ ...current, [tableId]: '' }))
    try {
      const result = await removeTableFromQr(tableId)
      if (result.error) setRemoveErrors((current) => ({ ...current, [tableId]: result.error }))
      else setConfirmRemove(null)
    } catch (error) {
      setRemoveErrors((current) => ({ ...current, [tableId]: error?.message || 'Could not remove this table. Please try again.' }))
    } finally {
      setRemoving(null)
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          {!embedded && <h1 className="font-display text-2xl font-bold sm:text-3xl">{t('f_menu_t')}</h1>}
          <p className="text-muted-foreground">{t('qr_sub')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={downloadAll} disabled={downloadingAll || !sorted.length}>
            <DownloadCloud size={17} aria-hidden="true" /> {t('qr_download_all')}
          </Button>
          <Button variant="secondary" onClick={() => setPrintIds(sorted.map((x) => x.id))}>
            <Printer size={17} aria-hidden="true" /> {t('qr_print_all')}
          </Button>
        </div>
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
              placeholder={import.meta.env.VITE_QR_MENU_URL || (window.location.protocol === 'file:' ? 'https://' : window.location.origin)}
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
                    {urlFor(table.id)
                      ? <QR value={urlFor(table.id)} className="h-20 w-20 overflow-hidden rounded-xl" />
                      : <span className="grid h-20 w-20 place-items-center px-1 text-center text-xs text-muted-foreground">{qrLoadError ? 'QR unavailable' : freshTables ? 'QR access missing' : 'QR loading…'}</span>}
                  </button>
                  <div className="min-w-0">
                    <p className="whitespace-nowrap font-display text-2xl font-bold">
                      {t('menu_table')} {table.name}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {areaName(areas.find((a) => a.id === table.area), t, pick)} · {t(`shape_${table.shape}`)}
                    </p>
                  </div>
                </div>
                {backendOn && (qrLoadError || (freshTables && !urlFor(table.id))) && (
                  <p role="alert" className="mt-3 rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs font-semibold text-destructive">
                    {qrLoadError
                      ? 'QR access could not load. Check your connection and refresh this table.'
                      : 'QR access is unavailable for this account. Sign in with a manager account or ask an admin to check its role.'}
                  </p>
                )}
                {confirmRemove === table.id ? (
                  <div className="mt-4">
                    <p className="text-sm font-semibold">{t('qr_remove_q')}</p>
                    {removeErrors[table.id] && <p role="alert" className="mt-2 rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm font-semibold text-destructive">{removeErrors[table.id]}</p>}
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" variant="secondary" className="flex-1" disabled={removing === table.id} onClick={() => (setConfirmRemove(null), setRemoveErrors((current) => ({ ...current, [table.id]: '' })))}>
                        {t('qr_cancel')}
                      </Button>
                      <Button size="sm" className="flex-1" disabled={removing === table.id} onClick={() => confirmTableRemoval(table.id)}>
                        <Trash2 size={15} aria-hidden="true" /> {removing === table.id ? t('qr_removing') : t('remove')}
                      </Button>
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
              <Button className="w-full" onClick={() => download(tables.find((x) => x.id === preview))}>
                <Download size={17} aria-hidden="true" /> {t('qr_download_card')}
              </Button>
              <div className="grid w-full grid-cols-2 gap-2">
                <Button size="sm" variant="secondary" onClick={() => setPrintIds([preview])}>
                  <Printer size={15} aria-hidden="true" /> {t('qr_print')}
                </Button>
                <Button size="sm" variant="secondary" as="a" href={previewUrlFor(preview)} target="_blank" rel="noreferrer">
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
