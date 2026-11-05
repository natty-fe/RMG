// Fetches the code for the page a guest is likely to open next, once the browser is idle.
// Skipped when the phone asks to save data or the connection is very slow.
export function prefetch(...loaders) {
  const net = navigator.connection
  if (net?.saveData || /2g/.test(net?.effectiveType ?? '')) return undefined
  const run = () => loaders.forEach((load) => load().catch(() => null))
  if ('requestIdleCallback' in window) {
    const id = requestIdleCallback(run, { timeout: 4000 })
    return () => cancelIdleCallback(id)
  }
  const id = setTimeout(run, 2000)
  return () => clearTimeout(id)
}
