// Loaded first (see main.jsx). Some browsers refuse the page's saved data: iPhone pages opened
// inside other apps, private windows on older Safari, and pages embedded in a sandbox throw an
// error the moment localStorage is touched, which would break every button. Others fill up
// (photos are large). So:
//   * if a storage can't be used at all, an in-memory one takes its place for this visit;
//   * if saving fails because it is full, the save is skipped instead of crashing the action.

function memoryStorage() {
  const data = new Map()
  return {
    get length() {
      return data.size
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => (data.has(String(k)) ? data.get(String(k)) : null),
    setItem: (k, v) => void data.set(String(k), String(v)),
    removeItem: (k) => void data.delete(String(k)),
    clear: () => data.clear(),
  }
}

function usable(name) {
  try {
    const s = window[name]
    const probe = '__gebeta_probe__'
    s.setItem(probe, '1')
    s.removeItem(probe)
    return true
  } catch {
    return false
  }
}

for (const name of ['localStorage', 'sessionStorage']) {
  if (!usable(name)) {
    try {
      Object.defineProperty(window, name, { value: memoryStorage(), configurable: true })
    } catch {
      // Nothing more can be done; the app's own try/catch blocks still apply
    }
  }
}

// A full storage: keep working from memory for this visit. Skipping the save alone would lose work,
// because every change starts from what was last saved.
if (typeof Storage !== 'undefined') {
  const set = Storage.prototype.setItem
  const get = Storage.prototype.getItem
  const remove = Storage.prototype.removeItem
  const overflow = new Map()
  Storage.prototype.setItem = function (key, value) {
    try {
      set.call(this, key, value)
      overflow.delete(key)
    } catch (e) {
      overflow.set(key, String(value))
      console.warn('Gebeta: could not save', key, e?.name ?? e)
    }
  }
  Storage.prototype.getItem = function (key) {
    return overflow.has(key) ? overflow.get(key) : get.call(this, key)
  }
  Storage.prototype.removeItem = function (key) {
    overflow.delete(key)
    remove.call(this, key)
  }
}
