import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

// Dish photos that move on by themselves and can be swiped; touching it pauses the auto-play for a while
export default function PhotoCarousel({ photos, className = '', interval = 3500, backgroundColor }) {
  const [[index, dir], setPage] = useState([0, 1])
  const [pausedUntil, setPausedUntil] = useState(0)
  const pointerStart = useRef(null)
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
  const onPointerDown = (event) => {
    if (count < 2 || !event.isPrimary || event.target.closest('button')) return
    pointerStart.current = { id: event.pointerId, x: event.clientX }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerUp = (event) => {
    if (pointerStart.current?.id !== event.pointerId) return
    const distance = event.clientX - pointerStart.current.x
    pointerStart.current = null
    if (distance < -40) go(1, true)
    else if (distance > 40) go(-1, true)
  }

  return (
    <div
      className={`relative touch-none select-none overflow-hidden bg-muted ${className}`}
      style={backgroundColor ? { backgroundColor } : undefined}
      aria-roledescription="carousel"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { pointerStart.current = null }}
    >
      <AnimatePresence initial={false} custom={dir} mode="popLayout">
        <motion.img
          key={photos[current]}
          src={photos[current]}
          alt=""
          custom={dir}
          variants={{
            enter: { opacity: 0, scale: 1.015 },
            center: { opacity: 1, scale: 1 },
            exit: { opacity: 0, scale: 0.995 },
          }}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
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
