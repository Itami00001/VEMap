import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import './styles/globals.css'
import './styles/atlas.css'
import { router } from './app/router'

window.addEventListener('vite:preloadError', (event) => {
  try {
    const key = 'vemap-last-asset-reload'
    const now = Date.now()
    if (now - Number(sessionStorage.getItem(key)) < 60_000) return
    sessionStorage.setItem(key, String(now))
    event.preventDefault()
    location.reload()
  } catch {
    // Let the router show its error when session storage is disabled.
  }
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
