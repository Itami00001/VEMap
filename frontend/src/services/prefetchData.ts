import {
  ARCHIVE_PAGE_SIZE, CLAIMS_GEOJSON_URL, FOREIGN_GEOJSON_URL, GEOJSON_URL, WORLD_GEOJSON_URL,
  cityMoodsPath, cityTablePath, mapPointsPath, newspaperUrl,
} from './api'
import type { NewspaperCatalog } from './api'
import type { CityDataRow, TimePeriod } from '../types'
import { historicalRangeForYear } from '../features/map/historical/historicalBorders'

import { cityCsvCacheKey, makeCityCsv, PUBLIC_DATA_CACHE } from './cityCsv'
import { formatPeriod } from '../features/map/TimeSlider'
const MAP_TTL = 60 * 60 * 1000
const PDF_TTL = 24 * MAP_TTL
const PDF_LIMIT = 12 * 1024 * 1024
const PDF_BUDGET = 60 * 1024 * 1024
const PDF_CHUNK = 256 * 1024

export interface PrefetchProgress {
  percent: number
  stage: 'map' | 'csv' | 'pdf'
  savedCsv: number
  totalCsv: number
  skipped: number
  savedPdfs: number
  warmedPdfs: number
}

async function download(cache: Cache, path: string, signal: AbortSignal, pdfLimit?: number) {
  const url = new URL(path, location.href)
  url.hash = ''
  if (url.origin !== location.origin) throw new Error('Возможна только подгрузка с VEMap')
  const hit = await cache.match(url.href)
  if (hit && Number(hit.headers.get('x-vemap-expires')) > Date.now()) {
    const bytes = Number(hit.headers.get('content-length')) || 0
    if (pdfLimit !== undefined && bytes > pdfLimit) throw new Error('PDF exceeds cache budget')
    return { response: hit, bytes }
  }

  const response = await fetch(url.href, { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]), priority: 'low' })
  if (response.status !== 200 || response.redirected || !response.body) throw new Error('Неполный ответ сервера')
  const headers = new Headers(response.headers)
  const type = headers.get('content-type') ?? ''
  if (pdfLimit === undefined ? !type.includes('json') && !type.includes('octet-stream') && !type.includes('javascript') : !type.includes('application/pdf')) {
    throw new Error('Неожиданный формат ответа')
  }
  headers.delete('content-encoding')
  const bytes = Number(headers.get('content-length')) || 0
  if (pdfLimit !== undefined && (!bytes || bytes > pdfLimit)) {
    await response.body.cancel()
    throw new Error('PDF exceeds cache budget or size is unknown')
  }
  if (pdfLimit === undefined) headers.delete('content-length')
  headers.set('x-vemap-expires', String(Date.now() + (pdfLimit === undefined ? MAP_TTL : PDF_TTL)))
  await cache.put(url.href, new Response(response.body, { headers }))
  signal.throwIfAborted()
  const cached = await cache.match(url.href)
  if (!cached) throw new Error('Не удалось сохранить данные')
  return { response: cached, bytes }
}

async function warmPdf(cache: Cache, path: string, signal: AbortSignal) {
  const url = new URL(path, location.href)
  if (url.origin !== location.origin) throw new Error('Возможна только подгрузка с VEMap')
  for (const [part, range] of [['head', `bytes=0-${PDF_CHUNK - 1}`], ['tail', `bytes=-${PDF_CHUNK}`]]) {
    const key = new URL(url)
    key.searchParams.set('vemap-pdf-part', part)
    const existing = await cache.match(key.href)
    if (existing && Number(existing.headers.get('x-vemap-expires')) > Date.now()) continue
    const response = await fetch(url.href, { headers: { Range: range },
      signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]), priority: 'low' })
    const contentRange = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') ?? '')
    if (response.status !== 206 || response.redirected || !response.body || !contentRange ||
      !response.headers.get('content-type')?.includes('application/pdf')) {
      await response.body?.cancel()
      throw new Error('PDF range unavailable')
    }
    const [, first, last, total] = contentRange.map(Number)
    const expected = Math.min(total, PDF_CHUNK)
    if (last - first + 1 !== expected || (part === 'head' ? first !== 0 : last + 1 !== total)) {
      await response.body.cancel()
      throw new Error('Unexpected PDF range')
    }
    const chunk = await response.blob()
    if (chunk.size !== expected) throw new Error('Truncated PDF range')
    await cache.put(key.href, new Response(chunk, { headers: {
      'content-type': 'application/pdf', 'content-range': contentRange[0],
      'x-vemap-expires': String(Date.now() + PDF_TTL),
    } }))
  }
}

export async function prefetchData(signal: AbortSignal, onProgress: (progress: PrefetchProgress) => void) {
  await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}prefetch-worker.js`)
  await navigator.serviceWorker.ready
  signal.throwIfAborted()
  const cache = await caches.open(PUBLIC_DATA_CACHE)
  const [periodsResult, catalogResult] = await Promise.all([
    download(cache, '/api/periods', signal),
    download(cache, '/api/newspaper-catalog', signal),
  ])
  const periods: TimePeriod[] = await periodsResult.response.json()
  const catalog: NewspaperCatalog = await catalogResult.response.json()
  const paths = new Set([WORLD_GEOJSON_URL, GEOJSON_URL, FOREIGN_GEOJSON_URL, CLAIMS_GEOJSON_URL,
    '/api/cities', '/api/regions', `${import.meta.env.BASE_URL}maplibre-gl-worker.mjs`,
    `${import.meta.env.BASE_URL}maplibre-gl-shared.mjs`])
  for (const { year, month } of [...periods].reverse()) {
    const boundaries = historicalRangeForYear(year, month)?.geojsonUrl
    if (boundaries) paths.add(boundaries)
    paths.add(mapPointsPath(year, month))
    paths.add(cityMoodsPath(year, month))
  }
  const pdfs = catalog.archive.filter((issue) => issue.available).slice(0, ARCHIVE_PAGE_SIZE)
    .map((issue) => newspaperUrl(issue.id, 1).split('#')[0])
  const requestedPdfs = new Set(pdfs.map((url) => new URL(url, location.href).href))
  for (const entry of await cache.keys()) {
    const url = new URL(entry.url)
    url.searchParams.delete('vemap-pdf-part')
    if (url.pathname.startsWith('/api/newspapers/') && !requestedPdfs.has(url.href)) {
      await cache.delete(entry)
    }
  }

  const total = 2 + paths.size + periods.length + pdfs.length
  let completed = 2
  let skipped = 0
  let savedPdfs = 0
  let warmedPdfs = 0
  let savedCsv = 0
  let stage: PrefetchProgress['stage'] = 'map'
  function report() {
    onProgress({ percent: Math.floor(completed / total * 100), stage, skipped, savedCsv,
      totalCsv: periods.length, savedPdfs, warmedPdfs })
  }
  report()

  const queue = paths.values()
  async function fetchMapData() {
    for (const path of queue) {
      signal.throwIfAborted()
      try {
        await download(cache, path, signal)
      } catch {
        signal.throwIfAborted()
        skipped++
      }
      completed++
      report()
    }
  }
  await Promise.all([fetchMapData(), fetchMapData()])

  stage = 'csv'
  report()
  const csvQueue = [...periods].reverse().values()
  async function fetchCsv() {
    for (const period of csvQueue) {
      signal.throwIfAborted()
      try {
        const { response } = await download(cache, cityTablePath(period.year, period.month), signal)
        const rows: CityDataRow[] = await response.json()
        rows.sort((a, b) => a.name_ru.localeCompare(b.name_ru, 'ru'))
        const key = formatPeriod(period)
        await cache.put(cityCsvCacheKey(key), new Response(makeCityCsv(rows, key), {
          headers: { 'x-vemap-expires': response.headers.get('x-vemap-expires') ?? '0' },
        }))
        savedCsv++
      } catch {
        signal.throwIfAborted()
        skipped++
      }
      completed++
      report()
    }
  }
  await Promise.all([fetchCsv(), fetchCsv()])

  stage = 'pdf'
  report()
  let remaining = PDF_BUDGET
  for (const path of pdfs) {
    signal.throwIfAborted()
    try {
      const result = await download(cache, path, signal, Math.min(PDF_LIMIT, remaining))
      remaining -= result.bytes
      savedPdfs++
    } catch {
      signal.throwIfAborted()
      try {
        await warmPdf(cache, path, signal)
        warmedPdfs++
      } catch {
        signal.throwIfAborted()
        skipped++
      }
    }
    completed++
    report()
  }
}
