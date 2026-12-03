import { createBrowserRouter, createHashRouter, Navigate, useLocation } from 'react-router-dom'
import { lazy } from 'react'
import Layout from './Layout'
import Landing from '../pages/Landing'

const MapPage = lazy(() => import('../pages/MapPage'))
const ArchivePage = lazy(() => import('../pages/ArchivePage'))
const ArchiveLayout = lazy(() => import('../pages/ArchivePage').then(({ ArchiveLayout }) => ({ default: ArchiveLayout })))
const AboutPage = lazy(() => import('../pages/AboutPage'))
const ComparePage = lazy(() => import('../pages/ComparePage'))
const DataPage = lazy(() => import('../pages/DataPage'))
const WikiPage = lazy(() => import('../pages/WikiPage'))
const WikiArticlePage = lazy(() => import('../pages/WikiArticlePage'))
const AdminDashboard = lazy(() => import('../pages/admin/AdminDashboard'))
const AdminLogin = lazy(() => import('../pages/admin/AdminLogin'))

function LegacyDataPage() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/archive/data', search }} replace />
}

// Old links keep their hash routing. The public archive also has crawlable URLs.
const createRouter = window.location.pathname === '/' || window.location.hash.startsWith('#/')
  ? createHashRouter
  : createBrowserRouter

export const router = createRouter([
  { path: '/', element: <Layout />, children: [
    { index: true, element: <Landing /> },
    { path: 'map', element: <MapPage /> },
    { path: 'archive', element: <ArchiveLayout />, children: [
      { index: true, element: <ArchivePage /> },
      { path: '1900', element: <ArchivePage presetYear="1900" /> },
      { path: 'data', element: <DataPage /> },
    ] },
    { path: 'data', element: <LegacyDataPage /> },
    { path: 'compare', element: <ComparePage /> },
    { path: 'wiki', element: <WikiPage /> },
    { path: 'wiki/:id', element: <WikiArticlePage /> },
    { path: 'forecast', element: <Navigate to="/wiki" replace /> },
    { path: 'about', element: <AboutPage /> },
    { path: 'admin/login', element: <AdminLogin /> },
    { path: 'admin', element: <AdminDashboard /> },
  ] },
])
