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
      const start = ctx.currentTime + i * 0.38
      // A short, warm bell chime with a few quiet partials instead of a harsh beep.
      for (const [frequency, volume] of [[880, 0.18], [1320, 0.07], [1760, 0.035]]) {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.value = frequency
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(volume, start + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42)
        osc.connect(gain).connect(ctx.destination)
        osc.start(start)
        osc.stop(start + 0.44)
      }
    }
  } catch {
    // No sound on this device; the screen still shows the order
  }
}
