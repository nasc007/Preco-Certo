import { useEffect, useState } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  ChartColumn,
  ClipboardList,
  Package,
  ReceiptText,
  CircleHelp,
  Scale,
  ShoppingBasket,
  Sparkles,
  Store,
  Ticket,
} from 'lucide-react'
import { catalogService, priceService, purchaseService, shoppingListService } from '../../app/container'
import GettingStartedChecklist from '../guide/GettingStartedChecklist'
import GettingStartedGuide from '../guide/GettingStartedGuide'
import InlineNotice from '../../components/InlineNotice'
import PageHeader from '../../components/PageHeader'
import type { PageId } from '../../app/navigation'
import type { DashboardSummary } from '../../domain/services/purchase-analytics'
import { formatDateTime, formatMoney } from '../../shared/utils/format'

interface DashboardPageProps {
  onNavigate: (page: PageId) => void
}

const shortcuts: { title: string; description: string; page: PageId; icon: typeof ClipboardList }[] = [
  {
    title: 'Organize uma lista',
    description: 'Planeje o que você quer encontrar na próxima compra e finalize no mercado.',
    page: 'lists',
    icon: ClipboardList,
  },
  {
    title: 'Registre uma compra',
    description: 'Veja o histórico, corrija lançamentos e acompanhe os gastos reais.',
    page: 'history',
    icon: ReceiptText,
  },
  {
    title: 'Compare mercados',
    description: 'Anote preços em mercados diferentes e veja onde sai mais barato.',
    page: 'comparator',
    icon: Scale,
  },
]

function DashboardPage({ onNavigate }: DashboardPageProps) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [activeListCount, setActiveListCount] = useState(0)
  const [storeCount, setStoreCount] = useState(0)
  const [showGuide, setShowGuide] = useState(false)
  const [priceCount, setPriceCount] = useState(0)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let cancelled = false
    Promise.all([
      purchaseService.dashboard(),
      shoppingListService.list({ status: 'active' }),
      priceService.list(),
      catalogService.listStores({ status: 'active' }),
    ])
      .then(([nextSummary, lists, prices, stores]) => {
        if (cancelled) return
        setSummary(nextSummary)
        setActiveListCount(lists.length)
        setPriceCount(prices.length)
        setStoreCount(stores.length)
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : 'Não foi possível carregar o painel.',
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const hasPurchases = (summary?.totalPurchaseCount ?? 0) > 0
  const maxMonthly = Math.max(...(summary?.monthlySeries.map((month) => month.totalCents) ?? [0]), 1)
  const variation = summary?.variationPercent

  const summaryCards = [
    {
      label: 'Gastos neste mês',
      icon: ChartColumn,
      value: summary ? formatMoney(summary.currentMonthTotalCents) : '...',
      detail: summary
        ? variation === undefined
          ? summary.previousMonthTotalCents === 0
            ? 'Sem gastos no mês anterior para comparar'
            : ''
          : `${variation >= 0 ? '+' : ''}${variation.toFixed(1).replace('.', ',')}% vs. mês anterior (${formatMoney(summary.previousMonthTotalCents)})`
        : '',
    },
    {
      label: 'Compras neste mês',
      icon: ShoppingBasket,
      value: summary ? String(summary.currentMonthPurchaseCount) : '...',
      detail: summary ? `${summary.totalPurchaseCount} no histórico` : '',
    },
    {
      label: 'Ticket médio do mês',
      icon: Ticket,
      value:
        summary && summary.currentMonthPurchaseCount > 0
          ? formatMoney(summary.averageTicketCents)
          : '—',
      detail: 'Por compra finalizada no mês',
    },
    {
      label: 'Mercado onde mais gastou',
      icon: Store,
      value: summary?.topStore?.storeName ?? '—',
      detail: summary?.topStore
        ? `${formatMoney(summary.topStore.totalCents)} em ${summary.topStore.purchaseCount} compra(s)`
        : 'Registre uma compra para descobrir',
    },
  ]

  return (
    <>
      <PageHeader
        title="Seu painel de compras"
        description="Quanto você gastou, suas listas e os preços que anotou — tudo salvo neste aparelho."
      />

      {loadError && (
        <div className="mb-4">
          <InlineNotice kind="error">{loadError}</InlineNotice>
        </div>
      )}

      <section className="dashboard-hero relative overflow-hidden rounded-[28px] bg-leaf px-5 py-7 text-white sm:px-8 sm:py-7 lg:px-10 lg:py-10">
        <div className="hero-glow hero-glow-one" aria-hidden="true" />
        <div className="hero-glow hero-glow-two" aria-hidden="true" />
        <div className="relative z-10 max-w-[620px]">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#e2f1bd]">
            <Sparkles size={13} aria-hidden="true" />
            Mais clareza a cada compra
          </span>
          <h2 className="mt-5 max-w-lg text-[26px] font-extrabold leading-[1.13] tracking-[-0.045em] sm:text-[34px]">
            {hasPurchases
              ? `Você gastou ${formatMoney(summary!.currentMonthTotalCents)} neste mês.`
              : 'Boas escolhas começam com um bom planejamento.'}
          </h2>
          <p className="mt-3 max-w-md text-sm leading-6 text-white/75">
            {hasPurchases
              ? `${activeListCount} lista(s) em andamento e ${priceCount} preço(s) anotado(s) para comparar.`
              : 'Finalize sua primeira compra a partir de uma lista para ver aqui os gastos reais do mês.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate(hasPurchases ? 'history' : 'lists')}
            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-lime px-4 py-2.5 text-sm font-extrabold text-[#1c2a23] transition hover:bg-[#e2f887] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {hasPurchases ? 'Ver histórico de compras' : 'Ver minhas listas'}
            <ArrowUpRight size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="ml-2 mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <CircleHelp size={16} aria-hidden="true" />
            Como começar
          </button>
        </div>
        <div className="hero-illustration" aria-hidden="true">
          <div className="hero-illustration-ring" />
          <div className="hero-basket">
            <ShoppingBasket size={78} strokeWidth={1.2} />
            <span className="hero-produce hero-produce-one" />
            <span className="hero-produce hero-produce-two" />
            <span className="hero-produce hero-produce-three" />
          </div>
          <span className="hero-spark hero-spark-one">✦</span>
          <span className="hero-spark hero-spark-two">✳</span>
        </div>
      </section>

      {summary && (
        <div className="mt-6">
          <GettingStartedChecklist
            data={{
              storeCount,
              listCount: activeListCount,
              purchaseCount: summary.totalPurchaseCount,
            }}
            onNavigate={onNavigate}
          />
        </div>
      )}

      <section className="mt-6" aria-labelledby="overview-title">
        <div className="mb-3 flex items-end justify-between gap-4">
          <div>
            <p className="section-kicker">VISÃO GERAL</p>
            <h2 id="overview-title" className="mt-1 text-lg font-extrabold tracking-[-0.035em] text-ink">
              Seus números, de relance
            </h2>
          </div>
          <span className="hidden text-xs font-medium text-muted sm:block">
            {hasPurchases ? 'Somente compras finalizadas' : 'Aguardando seus registros'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {summaryCards.map(({ label, icon: Icon, value, detail }, index) => (
            <article key={label} className="summary-card">
              <span className={`summary-icon summary-icon-${index + 1}`}>
                <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
              </span>
              <p className="mt-4 text-[11px] font-semibold leading-4 text-muted sm:text-xs">{label}</p>
              <p className="mt-1 truncate text-lg font-extrabold tracking-[-0.04em] text-ink" title={value}>
                {value}
              </p>
              {detail && (
                <p className="mt-1 flex items-center gap-1 text-[11px] leading-4 text-muted">
                  {index === 0 && variation !== undefined &&
                    (variation >= 0 ? (
                      <ArrowUpRight size={12} aria-hidden="true" />
                    ) : (
                      <ArrowDownRight size={12} aria-hidden="true" />
                    ))}
                  {detail}
                </p>
              )}
            </article>
          ))}
        </div>
      </section>

      {summary && (
        <section className="mt-6 grid gap-3 lg:grid-cols-2" aria-label="Detalhes financeiros">
          <article className="dashboard-panel">
            <h3>Evolução mensal</h3>
            <p className="dashboard-panel-subtitle">Gastos por mês (últimos 6 meses)</p>
            {hasPurchases ? (
              <div
                className="monthly-chart"
                role="img"
                aria-label={summary.monthlySeries
                  .map((month) => `${month.label}: ${formatMoney(month.totalCents)}`)
                  .join('; ')}
              >
                {summary.monthlySeries.map((month) => (
                  <div key={month.monthKey} className="monthly-chart-column">
                    <span className="monthly-chart-value">
                      {month.totalCents > 0 ? formatMoney(month.totalCents) : ''}
                    </span>
                    <div className="monthly-chart-track">
                      <div
                        className="monthly-chart-bar"
                        style={{ height: `${Math.max((month.totalCents / maxMonthly) * 100, month.totalCents > 0 ? 4 : 0)}%` }}
                      />
                    </div>
                    <span className="monthly-chart-label">{month.label}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="dashboard-empty">Nenhuma compra finalizada ainda. O gráfico aparece com seus gastos reais.</p>
            )}
          </article>

          <article className="dashboard-panel">
            <h3>Produtos que mais consumiram dinheiro</h3>
            <p className="dashboard-panel-subtitle">Somando todas as compras finalizadas</p>
            {summary.topProducts.length > 0 ? (
              <ul className="dashboard-rank-list">
                {summary.topProducts.map((product) => (
                  <li key={product.description}>
                    <span className="min-w-0 flex-1">
                      <strong>{product.description}</strong>
                      <small>
                        em {product.purchaseCount} {product.purchaseCount === 1 ? 'compra' : 'compras'}
                      </small>
                    </span>
                    <strong>{formatMoney(product.totalCents)}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="dashboard-empty">Sem compras registradas, nenhum produto para ranquear.</p>
            )}
          </article>

          <article className="dashboard-panel">
            <h3>Gastos por supermercado</h3>
            <p className="dashboard-panel-subtitle">Total histórico por estabelecimento</p>
            {summary.storeTotals.length > 0 ? (
              <ul className="dashboard-rank-list">
                {summary.storeTotals.map((store) => (
                  <li key={store.storeId}>
                    <span className="min-w-0 flex-1">
                      <strong>{store.storeName}</strong>
                      <small>
                        {store.purchaseCount} {store.purchaseCount === 1 ? 'compra' : 'compras'}
                      </small>
                    </span>
                    <strong>{formatMoney(store.totalCents)}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="dashboard-empty">Nenhum gasto por mercado ainda.</p>
            )}
          </article>

          <article className="dashboard-panel">
            <h3>Últimas compras</h3>
            <p className="dashboard-panel-subtitle">As mais recentes do seu histórico</p>
            {summary.recentPurchases.length > 0 ? (
              <ul className="dashboard-rank-list">
                {summary.recentPurchases.map(({ purchase, items }) => (
                  <li key={purchase.id}>
                    <button
                      type="button"
                      className="dashboard-recent-button"
                      onClick={() => onNavigate('history')}
                    >
                      <span className="min-w-0 flex-1 text-left">
                        <strong>{purchase.storeNameSnapshot}</strong>
                        <small>
                          {formatDateTime(purchase.purchasedAt)} · {items.length}{' '}
                          {items.length === 1 ? 'item' : 'itens'}
                        </small>
                      </span>
                      <strong>{formatMoney(purchase.totalCents)}</strong>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="dashboard-empty">
                Nenhuma compra ainda. <Package size={13} aria-hidden="true" /> Finalize uma lista no
                mercado para começar.
              </p>
            )}
          </article>
        </section>
      )}

      <section className="mt-9" aria-labelledby="shortcuts-title">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <p className="section-kicker">COMECE POR AQUI</p>
            <h2 id="shortcuts-title" className="mt-1 text-lg font-extrabold tracking-[-0.035em] text-ink">
              Explore seu espaço
            </h2>
          </div>
          <span className="hidden items-center gap-1 text-xs font-semibold text-muted sm:inline-flex">
            Escolha uma área <ArrowUpRight size={14} aria-hidden="true" />
          </span>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {shortcuts.map(({ title, description, page, icon: Icon }) => (
            <button
              key={page}
              type="button"
              onClick={() => onNavigate(page)}
              className="shortcut-card group text-left"
            >
              <span className="shortcut-icon">
                <Icon size={20} strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span className="mt-5 flex items-center justify-between gap-2">
                <span className="font-extrabold tracking-[-0.025em] text-ink">{title}</span>
                <ArrowUpRight size={16} className="text-muted transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-leaf" aria-hidden="true" />
              </span>
              <span className="mt-2 block text-xs leading-5 text-muted">{description}</span>
            </button>
          ))}
        </div>
      </section>
      {showGuide && (
        <GettingStartedGuide onClose={() => setShowGuide(false)} onNavigate={onNavigate} />
      )}
    </>
  )
}

export default DashboardPage
