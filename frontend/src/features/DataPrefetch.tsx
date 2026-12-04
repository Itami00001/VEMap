import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { PrefetchProgress } from '../services/prefetchData'

const stages = {
  cover: 'Сохраняем обложки первого блока',
  map: 'Сохраняем данные карты',
  csv: 'Сохраняем CSV по периодам',
  pdf: 'Подготавливаем PDF первого блока',
}

export default function DataPrefetch() {
  const [search] = useSearchParams()
  const [includePdfs, setIncludePdfs] = useState(false)
  const [progress, setProgress] = useState<PrefetchProgress | null>(null)
  const [status, setStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle')
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])

  async function start() {
    if (task.current) return
    const controller = new AbortController()
    task.current = controller
    setProgress(null)
    setStatus('running')
    try {
      const { prefetchData } = await import('../services/prefetchData')
      await prefetchData(controller.signal, { includePdfs, periodKey: search.get('period') }, setProgress)
      if (!controller.signal.aborted) setStatus('done')
    } catch {
      if (!controller.signal.aborted) setStatus('error')
    } finally {
      if (task.current === controller) task.current = null
    }
  }

  function close() {
    task.current?.abort()
    task.current = null
    setStatus('idle')
  }

  if (!('serviceWorker' in navigator) || !('caches' in window)) return null

  const percent = progress?.percent ?? 0
  return <section className="atlas-prefetch" aria-label="Подгрузка данных">
    <div className="atlas-prefetch-inner">
      {status === 'idle' ? <>
        <label className="atlas-prefetch-option">
          <input type="checkbox" checked={includePdfs} onChange={(event) => setIncludePdfs(event.target.checked)} />
          Подготовить PDF первого блока
        </label>
        <button className="btn atlas-prefetch-button" type="button" onClick={start}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Подгрузить данные
        </button>
      </> : <div className="atlas-prefetch-status">
        <div className="atlas-prefetch-ring" role="progressbar" aria-label="Прогресс подгрузки"
          aria-valuenow={percent} style={{ background: `conic-gradient(var(--accent) ${percent}%, var(--border) 0)` }}>
          <strong>{percent}%</strong>
        </div>
        <div className="atlas-prefetch-copy">
          <strong role="status">{status === 'running' ? progress ? stages[progress.stage] : 'Подключаем кеш'
            : status === 'error' ? 'Подгрузка прервалась'
            : progress?.skipped ? 'Подгрузка завершена с пропусками' : 'Данные подгружены'}</strong>
          <p>{status === 'error' ? 'Сохранённые данные можно использовать при повторе.'
            : <>Карта · Обложки {progress?.savedCovers ?? 0}/{progress?.totalCovers ?? 0}
              {' · '}CSV {progress?.savedCsv ?? 0}/{progress?.totalCsv ?? 0}
              {includePdfs && ` · PDF целиком ${progress?.savedPdfs ?? 0}, частично ${progress?.warmedPdfs ?? 0}`}
              {progress?.skipped ? ` · Пропущено ${progress.skipped}` : ''}</>}</p>
        </div>
        {status === 'error' && <button className="btn atlas-prefetch-button" type="button" onClick={start}>Повторить</button>}
        <button className="nav-icon" type="button" aria-label={status === 'running' ? 'Остановить подгрузку' : 'Закрыть индикатор'}
          onClick={close}>×</button>
      </div>}
    </div>
  </section>
}
