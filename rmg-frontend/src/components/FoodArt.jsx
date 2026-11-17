import { useEffect, useId, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

// Top-down illustrated dishes drawn in SVG, so the site needs no photos to look appetising.

function rng(seed) {
  let s = (seed * 9973 + 7) % 2147483647
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

// Smooth, slightly irregular closed shape around (cx, cy)
function blob(cx, cy, r, seed, jitter = 0.18, points = 9) {
  const rand = rng(seed)
  const pts = Array.from({ length: points }, (_, i) => {
    const a = (i / points) * Math.PI * 2
    const rr = r * (1 - jitter + rand() * jitter * 2)
    return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]
  })
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  let d = `M${mid(pts[points - 1], pts[0]).map((n) => n.toFixed(1)).join(',')}`
  pts.forEach((p, i) => {
    const m = mid(p, pts[(i + 1) % points])
    d += ` Q${p[0].toFixed(1)},${p[1].toFixed(1)} ${m[0].toFixed(1)},${m[1].toFixed(1)}`
  })
  return d + 'Z'
}

// Scattered dots for texture (spices, mince, crumbs)
function specks(cx, cy, r, n, seed) {
  const rand = rng(seed)
  return Array.from({ length: n }, () => {
    const a = rand() * Math.PI * 2
    const d = Math.sqrt(rand()) * r
    return [cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0.8 + rand() * 1.6]
  })
}

function Stew({ cx, cy, r, color, seed, shine = true }) {
  return (
    <g>
      <path d={blob(cx, cy, r * 1.08, seed + 1, 0.2)} fill={color} opacity="0.35" />
      <path d={blob(cx, cy, r, seed)} fill={color} />
      {shine && <path d={blob(cx - r * 0.25, cy - r * 0.3, r * 0.32, seed + 2, 0.3)} fill="#fff" opacity="0.18" />}
    </g>
  )
}

function Injera({ id }) {
  return (
    <>
      <circle cx="100" cy="100" r="86" fill={`url(#${id}-holes)`} />
      <circle cx="100" cy="100" r="86" fill={`url(#${id}-edge)`} />
    </>
  )
}

const dishes = {
  doro: (id) => (
    <>
      <Injera id={id} />
      <Stew cx={100} cy={102} r={46} color="#7a1a0c" seed={11} />
      <path d={blob(122, 116, 15, 5, 0.25)} fill="#4a1407" />
      <path d={blob(78, 120, 11, 8, 0.25)} fill="#4a1407" />
      <ellipse cx="92" cy="90" rx="15" ry="12" fill="#f3e6d3" transform="rotate(-20 92 90)" />
      <ellipse cx="88" cy="86" rx="6" ry="4" fill="#fff" opacity="0.7" transform="rotate(-20 88 86)" />
      {specks(100, 102, 40, 14, 3).map(([x, y, s], i) => (
        <circle key={i} cx={x} cy={y} r={s * 0.7} fill="#c2410c" opacity="0.6" />
      ))}
    </>
  ),

  beyaynetu: (id) => (
    <>
      <Injera id={id} />
      {['#d98a3a', '#b7411f', '#3f6e25', '#e3b23c', '#e9a93a', '#a8a24a', '#8e2346'].map((c, i, arr) => {
        const a = (i / arr.length) * Math.PI * 2 - Math.PI / 2
        return <Stew key={c} cx={100 + Math.cos(a) * 52} cy={100 + Math.sin(a) * 52} r={17} color={c} seed={20 + i} />
      })}
      <Stew cx={100} cy={100} r={20} color="#6fa83a" seed={40} shine={false} />
      {specks(100, 100, 15, 7, 9).map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3" fill="#d33a2c" />
      ))}
    </>
  ),

  tibs: () => (
    <>
      <circle cx="100" cy="100" r="74" fill="#3a2a22" />
      <circle cx="100" cy="100" r="66" fill="#4a362b" />
      {specks(100, 100, 50, 16, 13).map(([x, y], i) => (
        <path key={i} d={blob(x, y, 8 + (i % 3) * 2, 60 + i, 0.3, 7)} fill={i % 2 ? '#6b3420' : '#7c3d22'} />
      ))}
      {specks(100, 100, 46, 7, 21).map(([x, y], i) => (
        <rect key={i} x={x - 9} y={y - 2.5} width="18" height="5" rx="2.5" fill="#3e8c2e" transform={`rotate(${i * 47} ${x} ${y})`} />
      ))}
      {specks(100, 100, 44, 5, 31).map(([x, y], i) => (
        <ellipse key={i} cx={x} cy={y} rx="9" ry="6" fill="none" stroke="#f3e3c3" strokeWidth="2.2" transform={`rotate(${i * 33} ${x} ${y})`} />
      ))}
      <path d="M70 70 q12 8 26 6 M128 132 q-10 -10 -24 -8" stroke="#4f7a3a" strokeWidth="2" fill="none" strokeLinecap="round" />
    </>
  ),

  kitfo: () => (
    <>
      <path d={blob(88, 100, 40, 51, 0.12)} fill="#a8372c" />
      {specks(88, 100, 34, 40, 4).map(([x, y, s], i) => (
        <circle key={i} cx={x} cy={y} r={s} fill={i % 3 ? '#7b231a' : '#e7b9a0'} opacity="0.8" />
      ))}
      <path d={blob(142, 72, 20, 52, 0.25)} fill="#f7f1e3" />
      {specks(142, 72, 15, 8, 6).map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="2" fill="#e8dcc4" />
      ))}
      <path d={blob(140, 132, 21, 53, 0.25)} fill="#3e6b27" />
      {specks(140, 132, 15, 8, 7).map(([x, y], i) => (
        <path key={i} d={`M${x - 5} ${y} q5 -4 10 0`} stroke="#6b9a45" strokeWidth="1.6" fill="none" />
      ))}
      {specks(88, 100, 30, 10, 8).map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="1.3" fill="#e0301e" />
      ))}
    </>
  ),

  buna: () => (
    <>
      <circle cx="100" cy="100" r="74" fill="#f4ece0" />
      <circle cx="100" cy="100" r="74" fill="none" stroke="#e5d7c4" strokeWidth="2" />
      <rect x="138" y="92" width="26" height="16" rx="8" fill="#fff" stroke="#e5d7c4" strokeWidth="2" />
      <circle cx="100" cy="100" r="44" fill="#fff" stroke="#e5d7c4" strokeWidth="2" />
      <circle cx="100" cy="100" r="36" fill="#3a1f10" />
      <path d={blob(100, 100, 27, 71, 0.12)} fill="#8a5530" opacity="0.55" />
      <path d={blob(94, 94, 9, 72, 0.3)} fill="#c58d5c" opacity="0.5" />
      {[[52, 62], [150, 150], [58, 146], [146, 52]].map(([x, y], i) => (
        <g key={i} transform={`rotate(${i * 50} ${x} ${y})`}>
          <ellipse cx={x} cy={y} rx="7" ry="5" fill="#4a2a16" />
          <path d={`M${x - 6} ${y} q6 -2 12 0`} stroke="#2a160b" strokeWidth="1.2" fill="none" />
        </g>
      ))}
    </>
  ),

  shiro: () => (
    <>
      <circle cx="100" cy="100" r="76" fill="#5b3a29" />
      <circle cx="100" cy="100" r="66" fill="#3f2a1f" />
      <Stew cx={100} cy={100} r={58} color="#d9822b" seed={81} />
      {specks(100, 100, 46, 18, 12).map(([x, y, s], i) => (
        <circle key={i} cx={x} cy={y} r={s * 0.8} fill="#a85a1c" opacity="0.55" />
      ))}
      {specks(100, 100, 36, 4, 14).map(([x, y], i) => (
        <rect key={i} x={x - 7} y={y - 2} width="14" height="4" rx="2" fill="#3e8c2e" transform={`rotate(${i * 61} ${x} ${y})`} />
      ))}
    </>
  ),

  macchiato: () => (
    <>
      <circle cx="100" cy="100" r="74" fill="#f4ece0" />
      <circle cx="100" cy="100" r="74" fill="none" stroke="#e5d7c4" strokeWidth="2" />
      <rect x="138" y="92" width="26" height="16" rx="8" fill="#fff" stroke="#e5d7c4" strokeWidth="2" />
      <circle cx="100" cy="100" r="44" fill="#fff" stroke="#e5d7c4" strokeWidth="2" />
      <circle cx="100" cy="100" r="36" fill="#c08a5b" />
      <path d={blob(100, 100, 26, 91, 0.1)} fill="#f6ead9" />
      <path d="M100 112 C88 102 88 92 95 90 C99 89 100 93 100 95 C100 93 101 89 105 90 C112 92 112 102 100 112Z" fill="#c08a5b" opacity="0.7" />
    </>
  ),

  spris: () => (
    <>
      <circle cx="100" cy="100" r="64" fill="#f8fbff" stroke="#dfe7ee" strokeWidth="3" />
      <circle cx="100" cy="100" r="57" fill="#e9703a" />
      <circle cx="100" cy="100" r="42" fill="#f2b33d" />
      <circle cx="100" cy="100" r="27" fill="#8db33f" />
      <path d="M62 80 a42 42 0 0 1 30 -26" stroke="#fff" strokeWidth="5" fill="none" opacity="0.45" strokeLinecap="round" />
      <path d="M150 58 l-22 26 a34 34 0 0 0 34 -4 z" fill="#9bc53d" stroke="#6f9a26" strokeWidth="2" />
      <rect x="104" y="40" width="7" height="58" rx="3.5" fill="#b91c1c" transform="rotate(28 107 70)" />
    </>
  ),
}

export default function Dish({ kind, label, className = '' }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg viewBox="0 0 200 200" className={className} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <defs>
        <pattern id={`${id}-holes`} width="7" height="7" patternUnits="userSpaceOnUse">
          <rect width="7" height="7" fill="#e9d4a7" />
          <circle cx="2" cy="2" r="1.1" fill="#c9a66d" opacity="0.7" />
          <circle cx="5.5" cy="5" r="0.8" fill="#c9a66d" opacity="0.5" />
        </pattern>
        <radialGradient id={`${id}-edge`}>
          <stop offset="70%" stopColor="#7a4a1a" stopOpacity="0" />
          <stop offset="100%" stopColor="#7a4a1a" stopOpacity="0.35" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="103" r="97" fill="#000" opacity="0.08" />
      <circle cx="100" cy="100" r="97" fill="#fff" />
      <circle cx="100" cy="100" r="90" fill="none" stroke="#f1e8dc" strokeWidth="2" />
      {dishes[kind] ? dishes[kind](id) : <Injera id={id} />}
    </svg>
  )
}

// A menu dish's picture: its photo, else its illustration, else a plain injera plate.
// If the photo can't load (offline, removed), the illustration takes its place.
// A dish served on a raised plate that sits proud of its card: rim, cast shadow and shine.
// Keep the hover movement gentle so the food stays easy to look at while browsing.
// With `cycle`, a dish with several photos turns to the next one by itself and can be swiped.
export function DishPlate({ item, dim = false, cycle = false, className = '' }) {
  const photos = cycle && item.photo ? [item.photo, ...(item.gallery ?? [])] : []
  const many = photos.length > 1
  const [[index, dir], setPage] = useState([0, 1])
  const [pausedUntil, setPausedUntil] = useState(0)
  const start = useRef(null)
  const swiped = useRef(false)
  const go = (step, byHand) => {
    setPage(([i]) => [(i + step + photos.length) % photos.length, step])
    if (byHand) setPausedUntil(Date.now() + 8000)
  }

  useEffect(() => {
    if (!many || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Each dish starts at a different moment so the whole menu doesn't turn at once
    const offset = [...item.id].reduce((n, c) => n + c.charCodeAt(0), 0) % 1500
    let id
    const t = setTimeout(() => {
      id = setInterval(() => {
        if (Date.now() >= pausedUntil) go(1)
      }, 3500)
    }, offset)
    return () => (clearTimeout(t), clearInterval(id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [many, pausedUntil, item.id])

  const current = many ? index % photos.length : 0
  const swipe = many && {
    onPointerDown: (e) => (start.current = e.clientX),
    onPointerUp: (e) => {
      if (start.current == null) return
      const dx = e.clientX - start.current
      start.current = null
      if (Math.abs(dx) > 25) {
        swiped.current = true
        go(dx < 0 ? 1 : -1, true)
      }
    },
    // A swipe shouldn't also open the dish
    onClickCapture: (e) => {
      if (!swiped.current) return
      swiped.current = false
      e.stopPropagation()
      e.preventDefault()
    },
  }

  return (
    <span className={`block [perspective:700px] ${many ? 'touch-pan-y' : ''} ${className}`} {...swipe}>
      <span className="relative block h-full w-full transition-transform duration-200 ease-out group-hover:[transform:rotateX(3deg)_rotateZ(-2deg)_translateY(-2px)_scale(1.02)] group-active:scale-[0.99] motion-reduce:transition-none">
        {/* Shadow the plate casts on the card */}
        <span className="absolute left-1/2 top-[84%] h-[22%] w-[78%] -translate-x-1/2 rounded-[50%] bg-[#3b1206]/40 blur-md transition-[translate,scale,background-color] duration-200 group-hover:translate-y-[10%] group-hover:scale-x-[0.96] group-hover:bg-[#3b1206]/32" aria-hidden="true" />
        {/* Plate rim */}
        <span className="absolute inset-0 rounded-full bg-gradient-to-br from-white via-[#f6eee6] to-[#d9c7b6] shadow-[0_14px_24px_-10px_rgb(60_20_10/0.55),inset_0_3px_5px_rgb(255_255_255/0.95),inset_0_-5px_10px_rgb(90_50_20/0.18)]" aria-hidden="true" />
        {/* Food in the well of the plate */}
        <span className="absolute inset-[10%] overflow-hidden rounded-full bg-[#f3e9df]">
          {many ? (
            <AnimatePresence initial={false} custom={dir}>
              <motion.img
                key={photos[current]}
                src={photos[current]}
                alt=""
                draggable={false}
                custom={dir}
                variants={{
                  enter: (d) => ({ x: 8 * d, scale: 0.98, opacity: 0 }),
                  center: { x: 0, scale: 1, opacity: 1 },
                  exit: (d) => ({ x: -8 * d, scale: 0.98, opacity: 0 }),
                }}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.18, ease: 'easeOut' }}
                className={`absolute inset-0 h-full w-full select-none rounded-full object-cover ${dim ? 'grayscale' : ''}`}
              />
            </AnimatePresence>
          ) : (
            <DishImage item={item} size="h-full w-full" className={`scale-105 shadow-none transition-transform duration-200 group-hover:scale-110 ${dim ? 'grayscale' : ''}`} />
          )}
          <span className="absolute inset-0 rounded-full shadow-[inset_0_6px_12px_rgb(0_0_0/0.45),inset_0_-3px_6px_rgb(255_255_255/0.2)]" aria-hidden="true" />
          <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_22%,rgb(255_255_255/0.5),transparent_42%)] opacity-80 transition-opacity duration-200 group-hover:opacity-90" aria-hidden="true" />
        </span>
        {many && (
          <span className="absolute inset-x-0 -bottom-1 flex justify-center gap-1" aria-hidden="true">
            {photos.map((p, i) => (
              <span key={p} className={`h-1.5 rounded-full bg-foreground/70 transition-all duration-300 ${i === current ? 'w-4' : 'w-1.5 opacity-40'}`} />
            ))}
          </span>
        )}
      </span>
    </span>
  )
}

// Stock photos can be fetched at any width; a restaurant's own upload is used as it is
const STOCK = /^(https:\/\/images\.unsplash\.com\/[^?]+\?(?:.*&)?w=)\d+/
const widths = (src) => (STOCK.test(src) ? [160, 320, 480, 640].map((w) => `${src.replace(STOCK, `$1${w}`)} ${w}w`).join(', ') : undefined)

export function DishImage({ item, className = '', size = 'w-16', shape = 'rounded-full', sizes = '100vw', loading = 'lazy', priority = false }) {
  const [broken, setBroken] = useState(false)
  if (item.photo && !broken)
    return <img src={item.photo} srcSet={widths(item.photo)} sizes={sizes} alt="" loading={loading} fetchPriority={priority ? 'high' : 'auto'} decoding="async" onError={() => setBroken(true)} className={`${size} aspect-square ${shape} object-cover shadow-md ${className}`} />
  return <Dish kind={item.art} label="" className={`${size} ${className}`} />
}
