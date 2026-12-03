import { useEffect, useRef, useState } from 'react'

import type { PrefetchProgress } from '../services/prefetchData'

const stages = {
  map: 'Сохраняем карту и каталог',
  csv: 'Сохраняем CSV по периодам',
  pdf: 'Подготавливаем PDF первого блока',
}

export default function DataPrefetch() {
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
      await prefetchData(controller.signal, setProgress)
      if (!controller.signal.aborted) setStatus('done')
    } catch {
      if (!controller.signal.aborted) setStatus('error')
    } finally {
      if (task.current === controller) task.current = null
    }
  }

  if (!('serviceWorker' in navigator) || !('caches' in window)) return null

  const percent = progress?.percent ?? 0
  return <div className="atlas-prefetch">
    {status === 'idle' ? <button className="btn atlas-prefetch-button" type="button" onClick={start}>
      Подгрузить некоторые данные
    </button> : <section className="atlas-prefetch-status" aria-label="Подгрузка данных">
      <div className="atlas-prefetch-ring" role="progressbar" aria-label="Прогресс подгрузки"
        aria-valuenow={percent} style={{ background: `conic-gradient(var(--accent) ${percent}%, var(--border) 0)` }}>
        <strong>{percent}%</strong>
      </div>
      <div className="atlas-prefetch-copy">
        <strong role="status">{status === 'running' ? stages[progress?.stage ?? 'map']
          : status === 'error' ? 'Подгрузка прервалась'
          : progress?.skipped ? 'Подгрузка завершена с пропусками' : 'Данные подгружены'}</strong>
        <p>{status === 'error' ? 'Можно повторить. Загруженные данные останутся в кеше.'
          : <>CSV {progress?.savedCsv ?? 0}{progress?.totalCsv ? ` из ${progress.totalCsv}` : ''} · PDF целиком {progress?.savedPdfs ?? 0}
            {' · '}PDF частично {progress?.warmedPdfs ?? 0}
            {progress?.skipped ? ` · Пропущено ${progress.skipped}` : ''}</>}</p>
      </div>
      {status === 'error' && <button className="btn atlas-prefetch-button" type="button" onClick={start}>Повторить</button>}
      <button className="nav-icon" type="button" aria-label={status === 'running' ? 'Остановить подгрузку' : 'Закрыть индикатор'}
        onClick={() => { task.current?.abort(); task.current = null; setStatus('idle') }}>×</button>
    </section>}
  </div>
}
