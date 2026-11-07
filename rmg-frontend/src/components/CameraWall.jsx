import { useEffect, useRef, useState } from 'react'
import { Video, VideoOff, Plus, Trash2, Maximize2, X, AlertTriangle, Camera, ChevronLeft, ChevronRight } from 'lucide-react'
import { useLang } from '../lib/i18n'

// Live camera views for the manager. Restaurant cameras share a live picture in a few ways, and each
// gets its own player:
//   stream  an MJPEG or snapshot address (most IP cameras), shown as a picture that keeps updating
//   video   an HLS link (.m3u8) from a recorder (NVR) or cloud camera service
//   page    a viewer page from a cloud camera service, shown inside the tile
//   device  this tablet's or laptop's own camera, for trying the wall out
// The list stays on this device only: camera links often carry a password.
const KEY = 'rmg-cameras'

const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? []
  } catch {
    return []
  }
}
const save = (list) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    /* storage unavailable: the list lasts until the page closes */
  }
}

// A link's kind, guessed from how it looks
export function kindOf(url) {
  if (/\.m3u8(\?|$)/i.test(url)) return 'video'
  if (/mjpe?g|snapshot|\.cgi|\.jpe?g(\?|$)|video\.cgi|stream/i.test(url)) return 'stream'
  return 'page'
}

// A secure page can't show a camera served over plain http: the browser blocks it
const blocked = (url) => typeof window !== 'undefined' && window.location.protocol === 'https:' && /^http:\/\//i.test(url)

function DeviceCamera({ onError }) {
  const ref = useRef(null)
  useEffect(() => {
    let stream
    let live = true
    navigator.mediaDevices
      ?.getUserMedia({ video: true, audio: false })
      .then((s) => {
        if (!live) return s.getTracks().forEach((tr) => tr.stop())
        stream = s
        if (ref.current) ref.current.srcObject = s
      })
      .catch(() => onError('device'))
    if (!navigator.mediaDevices) onError('device')
    return () => {
      live = false
      stream?.getTracks().forEach((tr) => tr.stop())
    }
  }, [onError])
  return <video ref={ref} autoPlay muted playsInline className="h-full w-full object-cover" />
}

function VideoStream({ url, onError, onPlaying }) {
  const ref = useRef(null)
  useEffect(() => {
    const video = ref.current
    let hls
    // Safari and iPhones play HLS themselves; other browsers get hls.js, loaded only when needed
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = url
    } else {
      import('hls.js').then(({ default: Hls }) => {
        if (!Hls.isSupported()) return onError('video')
        hls = new Hls({ liveDurationInfinity: true })
        hls.on(Hls.Events.ERROR, (_, data) => data.fatal && onError('video'))
        hls.loadSource(url)
        hls.attachMedia(video)
      }, () => onError('video'))
    }
    return () => hls?.destroy()
  }, [url, onError])
  return <video ref={ref} autoPlay muted playsInline onPlaying={onPlaying} onError={() => onError('video')} className="h-full w-full object-cover" />
}

function Feed({ camera }) {
  const { t } = useLang()
  const [error, setError] = useState(null)
  const [shown, setShown] = useState(false)
  // A camera that never answers (switched off, wrong address) says so instead of staying black
  useEffect(() => {
    if (shown || error || camera.kind === 'device' || camera.kind === 'page') return undefined
    const id = setTimeout(() => setError('timeout'), 12000)
    return () => clearTimeout(id)
  }, [shown, error, camera.kind])
  if (camera.kind !== 'device' && blocked(camera.url))
    return (
      <div className="grid h-full place-items-center p-4 text-center text-xs text-white/80">
        <span>
          <AlertTriangle size={18} className="mx-auto mb-2 text-[#e8c48f]" aria-hidden="true" />
          {t('cam_needs_https')}
        </span>
      </div>
    )
  if (error)
    return (
      <div className="grid h-full place-items-center p-4 text-center text-xs text-white/80">
        <span>
          <VideoOff size={18} className="mx-auto mb-2" aria-hidden="true" />
          {t(error === 'device' ? 'cam_device_error' : 'cam_offline')}
        </span>
      </div>
    )
  if (camera.kind === 'device') return <DeviceCamera onError={setError} />
  if (camera.kind === 'video') return <VideoStream url={camera.url} onError={setError} onPlaying={() => setShown(true)} />
  if (camera.kind === 'stream') return <img src={camera.url} alt="" onLoad={() => setShown(true)} onError={() => setError('stream')} className="h-full w-full object-cover" />
  return <iframe src={camera.url} title={camera.name} allow="autoplay; fullscreen" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin" className="h-full w-full border-0" />
}

function Tile({ camera, onRemove, onExpand, big = false }) {
  const { t } = useLang()
  return (
    <figure className={`relative isolate overflow-hidden rounded-xl bg-[#0b231e] ${big ? 'h-full' : 'aspect-video'}`}>
      <Feed camera={camera} />
      {!big && <button type="button" onClick={onExpand} aria-label={`${t('cam_expand')} · ${camera.name}`} className="absolute inset-0 z-[1] cursor-zoom-in focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#e8c48f]" />}
      <figcaption className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 bg-gradient-to-b from-black/60 to-transparent p-2.5">
        <span className="truncate text-xs font-semibold text-white">{camera.name}</span>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ef4444] motion-reduce:animate-none" aria-hidden="true" /> {t('cam_live')}
        </span>
      </figcaption>
      {!big && (
        <div className="absolute bottom-2 right-2 z-[2] flex gap-1.5">
          <button type="button" onClick={onExpand} aria-label={`${t('cam_expand')} · ${camera.name}`} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg bg-black/45 text-white hover:bg-black/65">
            <Maximize2 size={14} aria-hidden="true" />
          </button>
          <button type="button" onClick={onRemove} aria-label={`${t('cam_remove')} · ${camera.name}`} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg bg-black/45 text-white hover:bg-[#c74747]">
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </figure>
  )
}

function AddCamera({ onAdd, onCancel }) {
  const { t } = useLang()
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [kind, setKind] = useState('auto')
  const device = kind === 'device'
  const submit = (e) => {
    e.preventDefault()
    if (!name.trim() || (!device && !/^https?:\/\//i.test(url.trim()))) return
    onAdd({ id: `cam-${Date.now().toString(36)}`, name: name.trim(), kind: device ? 'device' : kind === 'auto' ? kindOf(url.trim()) : kind, url: device ? '' : url.trim() })
  }
  const field = 'mt-1 h-10 w-full rounded-lg border border-border bg-white px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15'
  return (
    <form onSubmit={submit} className="mt-4 grid gap-3 rounded-xl border border-border bg-muted/40 p-4 sm:grid-cols-[1fr_1fr_auto]">
      <label className="text-xs font-semibold">
        {t('cam_name')}
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('cam_name_hint')} className={field} required />
      </label>
      <label className="text-xs font-semibold">
        {t('cam_type')}
        <select value={kind} onChange={(e) => setKind(e.target.value)} className={`${field} cursor-pointer`}>
          <option value="auto">{t('cam_type_auto')}</option>
          <option value="stream">{t('cam_type_stream')}</option>
          <option value="video">{t('cam_type_video')}</option>
          <option value="page">{t('cam_type_page')}</option>
          <option value="device">{t('cam_type_device')}</option>
        </select>
      </label>
      <div className="flex items-end gap-2">
        <button type="submit" className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover">
          <Plus size={15} aria-hidden="true" /> {t('cam_add')}
        </button>
        <button type="button" onClick={onCancel} className="h-10 cursor-pointer rounded-lg px-3 text-sm font-semibold text-muted-foreground hover:bg-muted">
          {t('action_cancel')}
        </button>
      </div>
      {!device && (
        <label className="text-xs font-semibold sm:col-span-3">
          {t('cam_url')}
          <input value={url} onChange={(e) => setUrl(e.target.value)} type="url" inputMode="url" placeholder="https://" className={field} required />
          <span className="mt-1 block font-normal text-muted-foreground">{t('cam_url_hint')}</span>
        </label>
      )}
    </form>
  )
}

// The manager's wall of live camera views
export default function CameraWall({ wide = false }) {
  const { t } = useLang()
  const [cameras, setCameras] = useState(load)
  const [adding, setAdding] = useState(false)
  const [expanded, setExpanded] = useState(null)
  const update = (next) => {
    setCameras(next)
    save(next)
  }
  const big = cameras.find((c) => c.id === expanded)

  const stage = useRef(null)
  const at = cameras.findIndex((c) => c.id === expanded)
  const step = (by) => cameras.length > 1 && setExpanded(cameras[(at + by + cameras.length) % cameras.length].id)
  const close = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => null)
    setExpanded(null)
  }

  // An opened camera fills the whole screen. Leaving full screen (Esc) closes it.
  const open = Boolean(big)
  useEffect(() => {
    if (!open) return undefined
    stage.current?.requestFullscreen?.().catch(() => null)
    const onChange = () => {
      if (!document.fullscreenElement) setExpanded(null)
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') setExpanded(null)
      if (e.key === 'ArrowRight') step(1)
      if (e.key === 'ArrowLeft') step(-1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  return (
    <div>
      {cameras.length === 0 && !adding ? (
        <div className="mt-4 flex flex-col items-center gap-3 rounded-xl border border-dashed border-border p-8 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-accent-soft text-primary">
            <Video size={22} aria-hidden="true" />
          </span>
          <p className="max-w-md text-sm text-muted-foreground">{t('cam_empty')}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => setAdding(true)} className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover">
              <Plus size={15} aria-hidden="true" /> {t('cam_add')}
            </button>
            <button type="button" onClick={() => update([{ id: 'cam-device', name: t('cam_this_device'), kind: 'device', url: '' }])} className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-4 text-sm font-semibold hover:bg-muted">
              <Camera size={15} aria-hidden="true" /> {t('cam_try_device')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <ul className={`mt-4 grid gap-3 sm:grid-cols-2 ${wide ? '2xl:grid-cols-3' : 'xl:grid-cols-3'}`}>
            {cameras.map((c) => (
              <li key={c.id}>
                <Tile camera={c} onExpand={() => setExpanded(c.id)} onRemove={() => update(cameras.filter((x) => x.id !== c.id))} />
              </li>
            ))}
          </ul>
          {adding ? (
            <AddCamera
              onAdd={(c) => {
                update([...cameras, c])
                setAdding(false)
              }}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <button type="button" onClick={() => setAdding(true)} className="mt-3 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-border px-4 text-sm font-semibold text-muted-foreground hover:border-primary hover:text-primary">
              <Plus size={15} aria-hidden="true" /> {t('cam_add')}
            </button>
          )}
        </>
      )}

      {big && (
        <div ref={stage} role="dialog" aria-modal="true" aria-label={big.name} className="fixed inset-0 z-[70] flex flex-col bg-black p-2 sm:p-4">
          <div className="mb-2 flex items-center gap-3 text-white">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ef4444] motion-reduce:animate-none" aria-hidden="true" /> {t('cam_live')}
            </span>
            <p className="min-w-0 flex-1 truncate font-semibold">{big.name}</p>
            {cameras.length > 1 && <span className="text-sm text-white/60">{at + 1} / {cameras.length}</span>}
            <button type="button" onClick={close} aria-label={t('fp_close')} className="grid h-11 w-11 cursor-pointer place-items-center rounded-xl bg-white/10 hover:bg-white/20">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="relative min-h-0 flex-1">
            <Tile camera={big} big />
            {cameras.length > 1 && (
              <>
                <button type="button" onClick={() => step(-1)} aria-label={t('cam_prev')} className="absolute left-3 top-1/2 z-[3] grid h-12 w-12 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-black/50 text-white backdrop-blur hover:bg-black/75">
                  <ChevronLeft size={24} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => step(1)} aria-label={t('cam_next')} className="absolute right-3 top-1/2 z-[3] grid h-12 w-12 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-black/50 text-white backdrop-blur hover:bg-black/75">
                  <ChevronRight size={24} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
          {cameras.length > 1 && (
            <ul className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {cameras.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => setExpanded(c.id)} aria-current={c.id === big.id} className={`min-h-9 cursor-pointer whitespace-nowrap rounded-lg px-3 text-xs font-semibold ${c.id === big.id ? 'bg-[#e8c48f] text-[#0b231e]' : 'bg-white/10 text-white hover:bg-white/20'}`}>
                    {c.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
