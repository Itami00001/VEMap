const CACHE = 'vemap-public-data-v1'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

function isPublicData(path) {
  return path.startsWith('/data/geo/') || /^\/maplibre-gl-(worker|shared)\.mjs$/.test(path) ||
    /^\/api\/(periods|cities|cities\/moods|data\/cities|regions|newspaper-catalog|map\/\d{4}|newspapers\/[a-f0-9-]+(?:\/cover)?)$/.test(path)
}

function fresh(response) {
  return response && Number(response.headers.get('x-vemap-expires')) > Date.now()
}

function rangeResponse(body, start, end, size) {
  return new Response(body, { status: 206, headers: {
    'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${size}`,
    'Content-Length': String(end - start + 1), 'Content-Type': 'application/pdf',
  } })
}

async function serve(request, isPdf) {
  const cache = await caches.open(CACHE)
  const response = await cache.match(request.url)
  const range = request.headers.get('range')
  if (!range) return fresh(response) ? response : fetch(request)
  const match = isPdf && !request.headers.has('if-range') && /^bytes=(\d*)-(\d*)$/.exec(range)
  if (!match || (!match[1] && !match[2])) return fetch(request)

  if (fresh(response)) {
    const blob = await response.blob()
    const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]))
    const end = match[1] && match[2] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1
    if (start > end || start >= blob.size) return fetch(request)
    return rangeResponse(blob.slice(start, end + 1), start, end, blob.size)
  }

  for (const part of ['head', 'tail']) {
    const key = new URL(request.url)
    key.searchParams.set('vemap-pdf-part', part)
    const cached = await cache.match(key.href)
    if (!fresh(cached)) continue
    const span = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(cached.headers.get('content-range') ?? '')
    if (!span) continue
    const [, first, last, total] = span.map(Number)
    const start = match[1] ? Number(match[1]) : Math.max(0, total - Number(match[2]))
    const end = match[1] && match[2] ? Math.min(Number(match[2]), total - 1) : total - 1
    if (start >= first && end <= last && start <= end) {
      const blob = await cached.blob()
      return rangeResponse(blob.slice(start - first, end - first + 1), start, end, total)
    }
  }
  return fetch(request)
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
    request.cache === 'reload' || !isPublicData(url.pathname)) return
  event.respondWith(serve(request, /^\/api\/newspapers\/[a-f0-9-]+$/.test(url.pathname)).catch(() => fetch(request)))
})
