import type { CityDataRow } from '../types'

export const PUBLIC_DATA_CACHE = 'vemap-public-data-v1'
export const cityCsvCacheKey = (period: string) => new URL(`/cache/vemap-${period}.csv`, location.origin).href

function csvCell(value: string | number | null) {
  if (value == null) return ''
  if (typeof value === 'number') return String(value)
  const safe = /^[\s]*[=+@-]/.test(value) ? "'" + value : value
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function makeCityCsv(rows: CityDataRow[], period: string) {
  const columns = ['Город', 'Регион', 'Период', 'Индекс настроения', 'Объём выборки', 'Изменение']
  const values = rows.map((row) => [row.name_ru, row.region_name, period,
    row.mood_index, row.responses_count, row.change_from_prev])
  const csv = [columns, ...values].map((row) => row.map(csvCell).join(',')).join('\r\n')
  return new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })
}

export async function readCachedCityCsv(period: string) {
  if (!('caches' in window)) return null
  const response = await caches.match(cityCsvCacheKey(period), { cacheName: PUBLIC_DATA_CACHE })
  return response && Number(response.headers.get('x-vemap-expires')) > Date.now() ? response.blob() : null
}
