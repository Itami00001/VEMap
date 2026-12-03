import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import DataPrefetch from '../features/DataPrefetch'
import { api } from '../services/api'
import type { NewspaperCatalog } from '../services/api'

const NewspaperChat = lazy(() => import('../features/map/NewspaperChat'))

interface ChatSelection {
  cityId: string
  filename: string
}

export interface LayoutContext {
  chatOpen: boolean
  setChatOpen: (open: boolean) => void
  setChatSource: (source: ChatSelection | null) => void
}

export default function Layout() {
  const [dark, setDark] = useState(false)
  const [chatOpen, updateChatOpen] = useState(false)
  const [chatStarted, setChatStarted] = useState(false)
  const [chatSource, setChatSource] = useState<ChatSelection | null>(null)
  const [catalog, setCatalog] = useState<NewspaperCatalog | null>(null)
  const [catalogError, setCatalogError] = useState(false)
  const chatOpener = useRef<HTMLElement | null>(null)
  const onMap = useLocation().pathname === '/map'

  useEffect(() => {
    if (!chatOpen) return
    const controller = new AbortController()
    api.getNewspapers(controller.signal).then((data) => {
      if (!controller.signal.aborted) setCatalog(data)
    }).catch(() => {
      if (!controller.signal.aborted) setCatalogError(true)
    })
    return () => controller.abort()
  }, [chatOpen])

  function setChatOpen(open: boolean) {
    if (open && !chatOpen) {
      chatOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setCatalogError(false)
      setChatStarted(true)
    }
    updateChatOpen(open)
  }

  function closeChat() {
    updateChatOpen(false)
    const opener = chatOpener.current
    requestAnimationFrame(() => {
      if (opener?.isConnected && opener.getClientRects().length) opener.focus()
      else document.getElementById('atlas-chat-toggle')?.focus()
    })
  }

  return (
    <div className={`app-shell atlas-app${dark ? ' atlas-dark' : ''}${onMap ? ' atlas-map-route' : ''}`}>
      <header className="site-header">
        <NavLink to="/" className="brand" aria-label="VEMap — главная">
          VE<span>Map</span>
        </NavLink>
        <nav className="main-nav">
          <NavLink to="/map">Карта</NavLink>
          <NavLink to="/compare">Сравнение</NavLink>
          <NavLink to="/archive">Архив</NavLink>
          <NavLink to="/wiki">Вики</NavLink>
          <NavLink to="/about">О проекте</NavLink>
        </nav>
        <div className="nav-actions">
          <DataPrefetch />
          <button type="button" className="nav-icon" aria-label="Тёмная тема" title="Сменить тему"
            aria-pressed={dark} onClick={() => setDark(!dark)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {dark
                ? <path d="M20.8 15.4A9 9 0 0 1 8.6 3.2 9 9 0 1 0 20.8 15.4Z" />
                : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4" /></>}
            </svg>
          </button>
          {!onMap && <button id="atlas-chat-toggle" type="button" className="nav-icon nav-icon-chat"
            aria-label="Чат с ИИ" title="Чат с ИИ" aria-expanded={chatOpen}
            aria-controls="newspaper-chat" onClick={() => setChatOpen(!chatOpen)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 17H4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-6l-5 4Z" />
              <path d="M8 10.5h.01m3.99 0h.01m3.99 0h.01" strokeWidth="2.5" />
            </svg>
          </button>}
        </div>
      </header>
      <main className="site-main">
        <Suspense fallback={<p className="page" role="status">Загружаем раздел…</p>}>
          <Outlet context={{ chatOpen, setChatOpen, setChatSource } satisfies LayoutContext} />
        </Suspense>
      </main>
      {!onMap && <footer className="site-footer">
        <span>VEMap · Историческая пресса на карте</span>
      </footer>}
      {chatStarted && <Suspense fallback={chatOpen && <p role="status" className="atlas-prefetch-notice">Открываем чат…</p>}>
        <NewspaperChat open={chatOpen} selection={chatSource} onSelect={setChatSource}
          catalog={catalog} catalogError={catalogError} onClose={closeChat} />
      </Suspense>}
    </div>
  )
}
