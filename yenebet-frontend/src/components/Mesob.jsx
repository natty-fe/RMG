import { motion } from 'framer-motion'

// A mesob, the woven basket a shared meal is served from, seen from above: rings of woven triangles
// around a centre that holds whatever the page puts there.
const RINGS = [
  { from: 58, to: 74, count: 18, colors: ['#f59e0b', '#7f1d1d'] },
  { from: 74, to: 90, count: 24, colors: ['#fef3c7', '#b91c1c'] },
  { from: 90, to: 104, count: 30, colors: ['#15803d', '#f59e0b'] },
  { from: 104, to: 120, count: 36, colors: ['#b91c1c', '#fef3c7'] },
  { from: 120, to: 134, count: 42, colors: ['#f59e0b', '#451a03'] },
  { from: 134, to: 150, count: 48, colors: ['#fef3c7', '#7f1d1d'] },
]

const at = (radius, angle) => `${(150 + radius * Math.cos(angle)).toFixed(2)},${(150 + radius * Math.sin(angle)).toFixed(2)}`

function Ring({ from, to, count, colors }) {
  const step = (Math.PI * 2) / count
  return Array.from({ length: count }, (_, i) => {
    const a = i * step
    const up = `${at(from, a)} ${at(from, a + step)} ${at(to, a + step / 2)}`
    const down = `${at(to, a + step / 2)} ${at(to, a + step * 1.5)} ${at(from, a + step)}`
    return (
      <g key={i}>
        <polygon points={up} fill={colors[0]} />
        <polygon points={down} fill={colors[1]} />
      </g>
    )
  })
}

export default function Mesob({ children, className = '' }) {
  return (
    <div className={`relative aspect-square ${className}`}>
      <motion.svg viewBox="0 0 300 300" aria-hidden="true" className="absolute inset-0 h-full w-full drop-shadow-2xl" animate={{ rotate: 360 }} transition={{ duration: 140, ease: 'linear', repeat: Infinity }}>
        {RINGS.map((ring) => (
          <Ring key={ring.from} {...ring} />
        ))}
      </motion.svg>
      {/* The centre stays upright while the weave turns around it */}
      <div className="absolute inset-[19%] grid place-items-center overflow-hidden rounded-full bg-[#fff8ec] text-[#2b0a0a] shadow-inner">{children}</div>
    </div>
  )
}

// The woven border from Ethiopian tibeb cloth
export function Tibeb({ className = '' }) {
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='24' height='12'><rect width='24' height='12' fill='%232b0a0a'/><path d='M0 6 L6 0 L12 6 L6 12Z' fill='%23f59e0b'/><path d='M12 6 L18 0 L24 6 L18 12Z' fill='%23b91c1c'/></svg>"
  return <div aria-hidden="true" className={`h-3 w-full ${className}`} style={{ backgroundImage: `url("data:image/svg+xml,${svg}")`, backgroundSize: '24px 12px' }} />
}
