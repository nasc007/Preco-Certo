import { useState, type ReactNode } from 'react'
import AppShell from '../components/AppShell'
import type { PageId } from './navigation'
import DashboardPage from '../features/dashboard'
import ListsPage from '../features/lists'
import ProductsPage from '../features/products'
import StoresPage from '../features/stores'
import ComparatorPage from '../features/comparator'
import HistoryPage from '../features/history'
import ReportsPage from '../features/reports'
import SettingsPage from '../features/settings'

function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard')

  const navigate = (page: PageId) => {
    setActivePage(page)
    document.getElementById('main-content')?.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const pageContent = {
    dashboard: <DashboardPage onNavigate={navigate} />,
    lists: <ListsPage />,
    products: <ProductsPage />,
    stores: <StoresPage />,
    comparator: <ComparatorPage />,
    history: <HistoryPage />,
    reports: <ReportsPage />,
    settings: <SettingsPage />,
  } satisfies Record<PageId, ReactNode>

  return (
    <AppShell activePage={activePage} onNavigate={navigate}>
      {pageContent[activePage]}
    </AppShell>
  )
}

export default App
