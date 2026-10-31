// Alert tones, made in the browser so nothing has to be downloaded. Browsers keep sound off until the
// page has been touched once, so the first tap anywhere unlocks it.
import { read } from './prefs'

let audio = null

function context() {
  audio ??= new (window.AudioContext ?? window.webkitAudioContext)()
  return audio
}

if (typeof window !== 'undefined') {
  const unlock = () => {
    try {
      context().resume()
    } catch {
      // No sound on this device; the screen still shows the order
    }
  }
  window.addEventListener('pointerdown', unlock, { once: true })
  window.addEventListener('keydown', unlock, { once: true })
}

export function ding(times = 2) {
  if (!read().sound) return
  try {
    const ctx = context()
    for (let i = 0; i < times; i++) {
      const start = ctx.currentTime + i * 0.28
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = 880
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.5, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22)
      osc.connect(gain).connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.24)
    }
  } catch {
    // No sound on this device; the screen still shows the order
  }
}
