const CACHE = 'vemap-public-data-v1'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

function isPublicData(path) {
  return path.startsWith('/data/geo/') || /^\/maplibre-gl-(worker|shared)\.mjs$/.test(path) ||
    /^\/api\/(periods|cities|cities\/moods|regions|newspaper-catalog|map\/\d{4}|newspapers\/[a-f0-9-]+)$/.test(path)
}

async function serve(request, isPdf) {
  const cache = await caches.open(CACHE)
  const response = await cache.match(request.url)
  if (!response || Number(response.headers.get('x-vemap-expires')) <= Date.now()) return fetch(request)
  const range = request.headers.get('range')
  if (!range) return response
  const match = isPdf && !request.headers.has('if-range') && /^bytes=(\d+)-(\d*)$/.exec(range)
  if (!match) return fetch(request)

  const blob = await response.blob()
  const start = Number(match[1])
  const end = match[2] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1
  if (start > end || start >= blob.size) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${blob.size}` } })
  }
  return new Response(blob.slice(start, end + 1), { status: 206, headers: {
    'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${blob.size}`,
    'Content-Length': String(end - start + 1), 'Content-Type': 'application/pdf',
  } })
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
    request.cache === 'reload' || !isPublicData(url.pathname)) return
  event.respondWith(serve(request, url.pathname.startsWith('/api/newspapers/')).catch(() => fetch(request)))
})
