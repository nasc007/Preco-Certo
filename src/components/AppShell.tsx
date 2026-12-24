import { useState, type ReactNode } from 'react'
import { ChevronRight, Ellipsis, ShoppingBasket, X } from 'lucide-react'
import Brand from './Brand'
import { mobileNavigationItems, navigationItems, type PageId } from '../app/navigation'

interface AppShellProps {
  activePage: PageId
  onNavigate: (page: PageId) => void
  children: ReactNode
}

function AppShell({ activePage, onNavigate, children }: AppShellProps) {
  const [moreOpen, setMoreOpen] = useState(false)
  const currentPage = navigationItems.find((item) => item.id === activePage)

  const selectPage = (page: PageId) => {
    onNavigate(page)
    setMoreOpen(false)
  }

  return (
    <div className="app-shell bg-canvas text-ink">
      <a className="skip-link" href="#main-content">
        Pular para o conteúdo
      </a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[268px] flex-col border-r border-line bg-white px-5 pb-5 pt-7 lg:flex">
        <div className="px-2">
          <Brand />
        </div>

        <div className="mt-10 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-muted">
          Menu principal
        </div>
        <nav className="mt-3 flex flex-1 flex-col gap-1" aria-label="Navegação principal">
          {navigationItems.map((item) => {
            const Icon = item.icon
            const selected = activePage === item.id

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectPage(item.id)}
                aria-current={selected ? 'page' : undefined}
                className={`nav-item ${selected ? 'nav-item-active' : ''}`}
              >
                <Icon size={19} strokeWidth={selected ? 2.2 : 1.8} aria-hidden="true" />
                <span>{item.label}</span>
                {selected && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-lime" />}
              </button>
            )
          })}
        </nav>

        <div className="rounded-2xl bg-[var(--pc-f3f6ed)] p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-ink">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-leaf">
              <ShoppingBasket size={17} aria-hidden="true" />
            </span>
            Sem conta, sem complicação
          </div>
          <p className="mt-2 text-[11px] leading-5 text-muted">
            O projeto está sendo preparado para funcionar com dados no seu dispositivo.
          </p>
        </div>
        <p className="px-2 pt-4 text-[10px] font-medium text-muted">Preço Certo · versão inicial</p>
      </aside>

      <div className="app-main-column lg:pl-[268px]">
        <header className="sticky top-0 z-20 shrink-0 border-b border-line/80 bg-canvas/90 px-4 py-3 backdrop-blur-xl sm:px-7 lg:px-10 lg:py-4">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between">
            <div className="flex items-center gap-3 lg:hidden">
              <Brand compact />
              <span className="text-sm font-extrabold tracking-[-0.03em] text-ink">preço<span className="text-leaf">certo</span></span>
            </div>
            <div className="hidden text-sm font-medium text-muted lg:block">
              {currentPage?.label ?? 'Dashboard'}
            </div>
            <div className="ml-auto flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-[11px] font-semibold text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-leaf" />
              Sem conta
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="app-main mx-auto w-full max-w-[1440px] px-4 pb-8 pt-7 sm:px-7 sm:pt-9 lg:px-10 lg:pb-12 lg:pt-10"
        >
          {children}
          <footer className="mt-10 border-t border-line pt-5 text-center text-[11px] text-muted lg:text-left">
            Preço Certo <span aria-hidden="true">·</span> uma forma mais clara de planejar suas compras
          </footer>
        </main>
      </div>

      <nav className="mobile-bottom-nav" aria-label="Navegação móvel">
        {mobileNavigationItems.map((item) => {
          const Icon = item.icon
          const selected = activePage === item.id

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectPage(item.id)}
              aria-current={selected ? 'page' : undefined}
              className={`mobile-nav-item ${selected ? 'mobile-nav-item-active' : ''}`}
            >
              <Icon size={20} strokeWidth={selected ? 2.2 : 1.8} aria-hidden="true" />
              <span>{item.id === 'dashboard' ? 'Início' : item.id === 'comparator' ? 'Comparar' : item.label === 'Histórico de compras' ? 'Histórico' : 'Listas'}</span>
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          aria-label="Abrir mais opções de navegação"
          className={`mobile-nav-item ${moreOpen ? 'mobile-nav-item-active' : ''}`}
        >
          <Ellipsis size={21} aria-hidden="true" />
          <span>Mais</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-50 flex items-end lg:hidden" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-ink/35 backdrop-blur-[2px]"
            aria-label="Fechar menu"
            onClick={() => setMoreOpen(false)}
          />
          <section
            className="relative w-full rounded-t-[28px] bg-white px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-5 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="more-menu-title"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.17em] text-leaf">Navegação</p>
                <h2 id="more-menu-title" className="mt-1 text-lg font-extrabold tracking-[-0.03em]">
                  Mais opções
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Fechar menu"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-canvas text-ink"
              >
                <X size={19} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {navigationItems
                .filter(({ id }) => !mobileNavigationItems.some((mobileItem) => mobileItem.id === id))
                .map((item) => {
                  const Icon = item.icon
                  const selected = activePage === item.id

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectPage(item.id)}
                      aria-current={selected ? 'page' : undefined}
                      className={`flex min-h-[58px] items-center gap-3 rounded-2xl border px-3 text-left text-xs font-bold ${
                        selected ? 'border-leaf/20 bg-leaf/5 text-leaf' : 'border-line bg-white text-ink'
                      }`}
                    >
                      <Icon size={18} aria-hidden="true" />
                      <span className="flex-1">{item.label}</span>
                      <ChevronRight size={15} className="text-muted" aria-hidden="true" />
                    </button>
                  )
                })}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

export default AppShell
