import { useEffect, useRef, useState } from 'react'

type Progress = { percent: number; skipped: number; savedPdfs: number; warmedPdfs: number }

export default function DataPrefetch() {
  const [progress, setProgress] = useState<Progress | null>(null)
  const [status, setStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle')
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])

  async function start() {
    if (task.current) return
    const controller = new AbortController()
    task.current = controller
    setProgress({ percent: 0, skipped: 0, savedPdfs: 0, warmedPdfs: 0 })
    setStatus('running')
    try {
      const { prefetchData } = await import('../services/prefetchData')
      await prefetchData(controller.signal, setProgress)
      setStatus('done')
    } catch {
      if (!controller.signal.aborted) setStatus('error')
    } finally {
      if (task.current === controller) task.current = null
    }
  }

  if (!('serviceWorker' in navigator) || !('caches' in window)) return null

  return <div className="atlas-prefetch">
    <button className="btn atlas-prefetch-button" type="button" disabled={status === 'running'} onClick={start}>
      Подгрузить некоторые данные
    </button>
    {status !== 'idle' && <section className="atlas-prefetch-notice" aria-label="Подгрузка данных">
      <div className="atlas-prefetch-ring" role="progressbar" aria-label="Прогресс подгрузки"
        aria-valuenow={progress?.percent ?? 0} style={{ background: `conic-gradient(var(--accent) ${progress?.percent ?? 0}%, var(--border) 0)` }}>
        <strong>{progress?.percent ?? 0}%</strong>
      </div>
      <div aria-live="polite">
        <strong>{status === 'running' ? 'Готовим архив и карту' : status === 'error' ? 'Подгрузка прервалась' : 'Подгрузка завершена'}</strong>
        <p>{status === 'running' ? 'Сначала данные карты, затем PDF первого блока.'
          : status === 'error' ? 'Можно повторить. Сохранённые данные останутся в кеше.'
          : `PDF в кеше: ${progress?.savedPdfs ?? 0}. Подготовлено к открытию: ${progress?.warmedPdfs ?? 0}.${progress?.skipped ? ` Пропущено ресурсов: ${progress.skipped}.` : ''}`}</p>
      </div>
      <button className="nav-icon" type="button" aria-label={status === 'running' ? 'Остановить подгрузку' : 'Закрыть индикатор'}
        onClick={() => { task.current?.abort(); task.current = null; setStatus('idle') }}>×</button>
    </section>}
  </div>
}
