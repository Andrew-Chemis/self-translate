// Caches the app shell only. API calls, other origins and non-GET requests always go to the network.
// The build stamps __BUILD_ID__ with a hash of the built files, so each build owns its own cache.
const CACHE = 'self-translate-shell-__BUILD_ID__'
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/pcm-worklet.js', '/boot.js']

// The page that registered this worker loaded its scripts before the worker could see them, so the
// built assets named in the HTML are cached here; without them an offline reload has no app code.
// A host with a page fallback answers a missing script with HTML; keeping that would break the app offline.
const usable = (response) =>
  response.ok && !(response.headers.get('content-type') ?? '').includes('text/html')

async function precache() {
  const cache = await caches.open(CACHE)
  await cache.addAll(SHELL)
  const html = await (await cache.match('/')).text()
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
  await Promise.all(
    assets.map(async (path) => {
      const response = await fetch(path)
      if (!usable(response)) throw new Error(`${path} is missing`)
      await cache.put(path, response)
    }),
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache())
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

// ignoreVary: a host that sends `Vary: Origin` would otherwise miss entries cached by the worker's own fetch.
self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/', { ignoreVary: true })))
    return
  }

  // Hashed build assets never change under their name, so the cache answers first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request, { ignoreVary: true }).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (usable(response)) {
              const copy = response.clone()
              caches.open(CACHE).then((cache) => cache.put(request, copy))
            }
            return response
          }),
      ),
    )
    return
  }

  // Everything else keeps its name across builds, so the network answers first and the cache is the offline fallback.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy))
        }
        return response
      })
      .catch(() => caches.match(request, { ignoreVary: true }).then((hit) => hit || Response.error())),
  )
})
