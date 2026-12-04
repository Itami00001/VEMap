import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useMatch, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ARCHIVE_PAGE_SIZE, api, newspaperUrl } from '../services/api'
import type { NewspaperCatalog } from '../services/api'
import type { NewspaperSource } from '../types'
import type { LayoutContext } from '../app/Layout'
import { useOutletContext } from 'react-router-dom'

import NewspaperCover from '../features/NewspaperCover'

const NewspaperReader = lazy(() => import('../features/map/NewspaperReader'))

const highlights1900 = [
  { id: 'f08bb289-c5b6-5a9b-a23c-343512ad1a00', page: 1,
    title: '«Петербургский листок», выпуск от 24 января, стр. 1' },
  { id: 'dc93bb34-e05b-57cd-9fa6-3826b4d2abb6', page: 2,
    title: '«Приамурские ведомости», приложение к № 321, стр. 2',
    description: 'Известия о театре и торговле в Петербурге.' },
  { id: '7fd366ec-913e-56df-a9c6-5d107359d15e', page: 4,
    title: '«Приамурские ведомости», приложение к № 360 от 16 ноября, стр. 4',
    description: 'Телеграмма из Бухареста.' },
]

export function ArchiveLayout() {
  const context = useOutletContext<LayoutContext>()
  const [search] = useSearchParams()
  const routeYear = useMatch('/archive/:year')?.params.year
  const year = routeYear ?? search.get('year') ?? ''
  const archiveYear = /^(?:18|19|20)\d{2}$/.test(year) ? year : ''
  const year1900 = archiveYear === '1900'
  return <div className="page atlas-page">
    <div className="atlas-page-heading">
      <h1>{year1900 ? 'Газеты 1900 года' : archiveYear ? `Газеты за ${archiveYear} год` : 'Архив исторических газет'}</h1>
      <p>{year1900
        ? 'Оцифрованные газеты 1900 года в PDF, включая «Петербургский листок» и «Приамурские ведомости». Найдите нужный выпуск по названию или городу.'
        : 'Читайте оцифрованные исторические газеты в PDF. Выберите город, год или название выпуска.'}</p>
    </div>
    <nav className="atlas-tabs" aria-label="Разделы архива">
      <NavLink end to="/archive">Все выпуски</NavLink>
      <NavLink end to="/archive/1900">Газеты 1900 года</NavLink>
      <NavLink to="/archive/data">Данные</NavLink>
    </nav>
    {year1900 && <section className="atlas-about-steps" aria-label="Выпуски из коллекции">
      {highlights1900.map(({ id, title, page, description }) => <article key={id}>
        <div>
          <a href={newspaperUrl(id, page)} target="_blank" rel="noreferrer">{title}</a>
          {description && <p>{description}</p>}
        </div>
      </article>)}
    </section>}
    <Outlet context={context} />
  </div>
}

function publicationYear(issue: NewspaperSource) {
  const date = /(?<!\d)((?:18|19|20)\d{2})(?:\d{4})?(?!\d)/
  return issue.source_pdf.match(/^((?:18|19|20)\d{2})[-_\d]/)?.[1]
    ?? issue.title.match(date)?.[1] ?? issue.source_pdf.match(date)?.[1] ?? ''
}

function ArchiveReader({ issue, onClose, onChat }: {
  issue: NewspaperSource; onClose: () => void; onChat: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [])

  return <dialog ref={dialog} className="atlas-archive-reader" aria-labelledby="archive-reader-title"
    onCancel={(event) => { event.preventDefault(); onClose() }}>
    <header>
      <h2 id="archive-reader-title">{issue.title}</h2>
      <button className="btn" type="button" onClick={onClose}>Закрыть</button>
    </header>
    <button className="btn primary" type="button" onClick={onChat}>Спросить об этом выпуске</button>
    <Suspense fallback={<p role="status">Загружаем просмотрщик…</p>}>
      <NewspaperReader url={newspaperUrl(issue.id, issue.source_page)} initialPage={issue.source_page} />
    </Suspense>
  </dialog>
}

export default function ArchivePage() {
  const [catalog, setCatalog] = useState<NewspaperCatalog | null>(null)
  const [error, setError] = useState(false)
  const [search, setSearch] = useSearchParams()
  const routeYear = useParams().year
  const navigate = useNavigate()
  const year = routeYear ?? search.get('year') ?? ''
  const query = search.get('q') ?? ''
  const city = search.get('city') ?? ''

  function changeFilter(name: string, value: string) {
    const next = new URLSearchParams(search)
    next.delete('page')
    next.delete('issue')
    if (value) next.set(name, value)
    else next.delete(name)
    setSearch(next, { replace: name === 'q' })
  }

  function changeYear(value: string) {
    const next = new URLSearchParams(search)
    next.delete('page')
    next.delete('issue')
    next.delete('year')
    navigate({ pathname: value ? `/archive/${value}` : '/archive', search: next.toString() })
  }

  function setPage(value: number) {
    const next = new URLSearchParams(search)
    if (value > 0) next.set('page', String(value + 1))
    else next.delete('page')
    setSearch(next)
  }

  function openIssue(issueId: string | null, replace = false) {
    const next = new URLSearchParams(search)
    if (issueId) next.set('issue', issueId)
    else next.delete('issue')
    setSearch(next, { replace })
  }
  const { setChatSource, setChatOpen } = useOutletContext<LayoutContext>()

  useEffect(() => {
    const controller = new AbortController()
    api.getNewspapers(controller.signal).then((data) => {
      if (!controller.signal.aborted) setCatalog(data)
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [])

  const available = catalog?.archive.filter((item) => item.available) ?? []
  const years = [...new Set([...available.map(publicationYear), year].filter(Boolean))].sort()
  const selectedCity = catalog?.cities.find((item) => item.city_id === city)
  const input = query.trim().toLocaleLowerCase('ru')
  const filtered = (selectedCity?.sources ?? available).filter((item) => item.available &&
    (!year || publicationYear(item) === year) && (item.title + ' ' + item.source_pdf).toLocaleLowerCase('ru').includes(input))
  const issueId = search.get('issue')
  const issue = available.find((item) => item.id === issueId || item.source_pdf === issueId)
  const pageCount = Math.ceil(filtered.length / ARCHIVE_PAGE_SIZE)
  const requestedPage = Number(search.get('page')) || 1
  const page = Math.max(0, Math.min(Math.floor(requestedPage) - 1, pageCount - 1))
  const visible = filtered.slice(page * ARCHIVE_PAGE_SIZE, (page + 1) * ARCHIVE_PAGE_SIZE)

  return <>
    <div className="atlas-archive-filters">
      <input type="search" aria-label="Поиск по выпускам" placeholder="Поиск по названию выпуска"
        value={query} onChange={(event) => changeFilter('q', event.target.value)} />
      <select aria-label="Город" value={city} onChange={(event) => changeFilter('city', event.target.value)}>
        <option value="">Все города</option>
        {catalog?.cities.filter((item) => item.sources.some((source) => source.available))
          .map((item) => <option key={item.city_id} value={item.city_id}>{item.name_ru}</option>)}
      </select>
      <select aria-label="Год" value={year} onChange={(event) => changeYear(event.target.value)}>
        <option value="">Все годы</option>
        {years.map((item) => <option key={item}>{item}</option>)}
      </select>
    </div>
    {error && <p className="alert error" role="alert">Не удалось загрузить архив газет.</p>}
    {!catalog && !error && <p role="status">Загрузка архива…</p>}
    {catalog && !filtered.length && <p>{year && !query && !city
      ? `В архиве пока нет выпусков за ${year} год.` : 'По этим фильтрам выпуски не найдены.'}</p>}
    {catalog && issueId && !issue && <p className="alert error" role="alert">Выпуск не найден в архиве.</p>}
    <div className="atlas-issue-grid">
      {visible.map((item) => <article key={item.id} className="atlas-issue">
        <NewspaperCover id={item.id} />
        <div>
          <h2>{item.title}</h2>
          {publicationYear(item) && <p>{publicationYear(item)}</p>}
          <button type="button" className="btn primary" onClick={() => openIssue(item.id)}>Открыть выпуск</button>
        </div>
      </article>)}
    </div>
    {pageCount > 1 && <nav className="atlas-pagination" aria-label="Страницы архива">
      <button className="btn" type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Назад</button>
      <span aria-live="polite">{page + 1} / {pageCount}</span>
      <button className="btn" type="button" disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)}>Далее</button>
    </nav>}
    {issue && <ArchiveReader key={issue.id} issue={issue} onClose={() => openIssue(null, true)}
      onChat={() => {
        openIssue(null, true)
        setChatSource({ cityId: 'archive', filename: issue.id })
        setChatOpen(true)
      }} />}
  </>
}
