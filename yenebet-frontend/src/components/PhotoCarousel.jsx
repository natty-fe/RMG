import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

// Dish photos that move on by themselves and can be swiped; touching it pauses the auto-play for a while
export default function PhotoCarousel({ photos, className = '', interval = 3500 }) {
  const [[index, dir], setPage] = useState([0, 1])
  const [pausedUntil, setPausedUntil] = useState(0)
  const count = photos.length
  const go = (step, byHand) => {
    setPage(([i]) => [(i + step + count) % count, step])
    if (byHand) setPausedUntil(Date.now() + 8000)
  }

  useEffect(() => {
    if (count < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = setInterval(() => {
      if (Date.now() >= pausedUntil) go(1)
    }, interval)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, pausedUntil, interval])

  // A photo removed by the manager while the sheet is open
  const current = index % Math.max(count, 1)

  return (
    <div className={`relative overflow-hidden bg-muted ${className}`} aria-roledescription="carousel">
      <AnimatePresence initial={false} custom={dir} mode="popLayout">
        <motion.img
          key={photos[current]}
          src={photos[current]}
          alt=""
          custom={dir}
          variants={{
            enter: (d) => ({ x: d > 0 ? '100%' : '-100%', scale: 1.05 }),
            center: { x: 0, scale: 1 },
            exit: (d) => ({ x: d > 0 ? '-30%' : '30%', opacity: 0.4 }),
          }}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ type: 'spring', stiffness: 260, damping: 32 }}
          drag={count > 1 ? 'x' : false}
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.6}
          onDragEnd={(_, { offset, velocity }) => {
            const swipe = offset.x + velocity.x * 0.2
            if (swipe < -60) go(1, true)
            else if (swipe > 60) go(-1, true)
          }}
          draggable={false}
          className="absolute inset-0 h-full w-full cursor-grab touch-pan-y select-none object-cover active:cursor-grabbing"
        />
      </AnimatePresence>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/40 to-transparent" aria-hidden="true" />
      {count > 1 && (
        <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
          {photos.map((p, i) => (
            <button
              key={p}
              type="button"
              aria-label={`${i + 1} / ${count}`}
              aria-current={i === current}
              onClick={() => go(i - current, true)}
              className="grid h-11 min-w-11 cursor-pointer place-items-center px-0.5"
            >
              <span className={`block h-2 rounded-full bg-white shadow transition-all duration-300 ${i === current ? 'w-6' : 'w-2 opacity-60'}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
