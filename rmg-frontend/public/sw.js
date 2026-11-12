// Keeps the app itself available when the connection drops. Live data (/odoo/...) is never cached
// here, apart from dish photos: the store keeps its own last copy of the menu and floor.
// Bump this when a deployed bundle contains a fatal bug so installed/mobile clients discard the old shell.
const APP = 'gebeta-app-v3'
const PHOTOS = 'gebeta-photos-v1'
const LIMITS = { [APP]: 150, [PHOTOS]: 300 } // oldest entries go first, so old builds don't pile up

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (!(key in LIMITS)) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})

const trim = async (name) => {
  const cache = await caches.open(name)
  const keys = await cache.keys()
  for (const old of keys.slice(0, Math.max(0, keys.length - LIMITS[name]))) await cache.delete(old)
}

const keep = async (name, request, response) => {
  if (response.ok) {
    const cache = await caches.open(name)
    await cache.put(request, response.clone())
    trim(name)
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  // Pages: the newest when online, the last one otherwise (any address opens the same app).
  // Odoo's own pages behind /odoo/ are never kept: they aren't the app and may carry a session.
  if (request.mode === 'navigate') {
    if (url.pathname.startsWith('/odoo/')) return
    event.respondWith(
      fetch(request)
        .then((r) => ((r.headers.get('content-type') ?? '').includes('text/html') ? keep(APP, '/', r) : r))
        .catch(async () => (await caches.match('/')) ?? Response.error()),
    )
    return
  }

  // Built files have their content in their name, and photo addresses carry a version
  const name = url.pathname.startsWith('/assets/') ? APP : url.pathname.startsWith('/odoo/gebeta/menu/photo/') ? PHOTOS : null
  if (name) event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request).then((r) => keep(name, request, r))))
})
