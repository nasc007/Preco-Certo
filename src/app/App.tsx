import { useEffect, useState, type ReactNode } from 'react'
import AppShell from '../components/AppShell'
import WelcomeInstall from '../components/WelcomeInstall'
import type { PageId } from './navigation'
import DashboardPage from '../features/dashboard'
import ListsPage from '../features/lists'
import ProductsPage from '../features/products'
import CategoriesPage from '../features/categories'
import StoresPage from '../features/stores'
import ComparatorPage from '../features/comparator'
import HistoryPage from '../features/history'
import ReportsPage from '../features/reports'
import SettingsPage from '../features/settings'
import { registerServiceWorker, type ApplyUpdate } from '../pwa/register'

function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard')
  const [applyUpdate, setApplyUpdate] = useState<ApplyUpdate | null>(null)

  useEffect(() => {
    registerServiceWorker((apply) => setApplyUpdate(() => apply))
  }, [])

  const navigate = (page: PageId) => {
    setActivePage(page)
    document.getElementById('main-content')?.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const pageContent = {
    dashboard: <DashboardPage onNavigate={navigate} />,
    lists: <ListsPage />,
    products: <ProductsPage />,
    categories: <CategoriesPage />,
    stores: <StoresPage />,
    comparator: <ComparatorPage />,
    history: <HistoryPage />,
    reports: <ReportsPage />,
    settings: <SettingsPage onNavigate={navigate} />,
  } satisfies Record<PageId, ReactNode>

  return (
    <AppShell activePage={activePage} onNavigate={navigate}>
      {pageContent[activePage]}
      <WelcomeInstall />
      {applyUpdate && (
        <div className="update-banner" role="status">
          <span>Nova versão do Preço Certo disponível.</span>
          <button type="button" className="primary-button" onClick={() => applyUpdate()}>
            Atualizar
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => setApplyUpdate(null)}
          >
            Depois
          </button>
        </div>
      )}
    </AppShell>
  )
}

export default App
