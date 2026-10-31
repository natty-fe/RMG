// Keeps the app itself available when the connection drops. Live data (/odoo/...) is never cached
// here, apart from dish photos: the store keeps its own last copy of the menu and floor.
const CACHE = 'gebeta-v1'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})

const keep = async (request, response) => {
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone())
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  // Pages: the newest when online, the last one otherwise (any address opens the same app)
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((r) => keep('/', r)).catch(() => caches.match('/')))
    return
  }

  // Built files have their content in their name, and photo addresses carry a version
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/odoo/gebeta/menu/photo/')) {
    event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request).then((r) => keep(request, r))))
  }
})
