import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarClock, History, Plus, Scale, ShoppingBasket, TrendingDown } from 'lucide-react'
import { catalogService, priceService, shoppingListService } from '../../app/container'
import EmptyState from '../../components/EmptyState'
import InlineNotice from '../../components/InlineNotice'
import PageHeader from '../../components/PageHeader'
import Tip from '../../components/Tip'
import type {
  CatalogProduct,
  Category,
  ListComparison,
  PriceComparison,
  PriceObservation,
  PriceObservationDraft,
  ShoppingList,
  ShoppingListItem,
  Store,
} from '../../domain/entities/catalog'
import {
  getPriceAgeInDays,
  getPriceFreshness,
  priceCentsPerBaseUnit,
} from '../../domain/services/price-comparison'
import type { PurchasePriceSummary } from '../../domain/services/purchase-prices'
import PriceForm from '../prices/PriceForm'

type ViewTab = 'product' | 'list'
type Notice = { kind: 'success' | 'error'; text: string }

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

function formatMoney(cents: number): string {
  return currency.format(cents / 100)
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${value.slice(0, 10)}T12:00:00`))
}

function freshnessLabel(observation: PriceObservation): string {
  const freshness = getPriceFreshness(observation.observedAt)
  const age = getPriceAgeInDays(observation.observedAt)
  if (freshness === 'recent') return `Recente · há ${age} dia${age === 1 ? '' : 's'}`
  if (freshness === 'attention') return `Atenção · há ${age} dias`
  return `Antigo · há ${age} dias`
}

function freshnessClass(observation: PriceObservation): string {
  return `price-freshness price-freshness-${getPriceFreshness(observation.observedAt)}`
}

function ComparatorPage() {
  const [tab, setTab] = useState<ViewTab>('product')
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [stores, setStores] = useState<Store[]>([])
  const [lists, setLists] = useState<ShoppingList[]>([])
  const [selectedProductId, setSelectedProductId] = useState('')
  const [selectedPresentationId, setSelectedPresentationId] = useState('')
  const [productComparison, setProductComparison] = useState<PriceComparison>()
  const [productLoading, setProductLoading] = useState(false)
  const [selectedListId, setSelectedListId] = useState('')
  const [selectedItems, setSelectedItems] = useState<ShoppingListItem[]>([])
  const [listComparison, setListComparison] = useState<ListComparison>()
  const [splitFirstStoreId, setSplitFirstStoreId] = useState('')
  const [splitSecondStoreId, setSplitSecondStoreId] = useState('')
  const [listLoading, setListLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [showPriceForm, setShowPriceForm] = useState(false)
  const [purchaseSummary, setPurchaseSummary] = useState<PurchasePriceSummary | null>(null)

  const reload = useCallback(async () => {
    setErrorMessage('')
    setLoading(true)
    try {
      const [nextProducts, nextCategories, nextStores, nextLists, nextSummary] =
        await Promise.all([
          catalogService.listProducts({ status: 'all' }),
          catalogService.listCategories('all'),
          catalogService.listStores({ status: 'all' }),
          shoppingListService.list({ status: 'active' }),
          priceService.purchasePriceSummary(),
        ])
      setPurchaseSummary(nextSummary)
      setProducts(nextProducts)
      setCategories(nextCategories)
      setStores(nextStores)
      setLists(nextLists)
      if (!splitFirstStoreId && nextStores[0]) setSplitFirstStoreId(nextStores[0].id)
      if (!splitSecondStoreId && nextStores[1]) setSplitSecondStoreId(nextStores[1].id)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Não foi possível carregar os dados do comparador.')
    } finally {
      setLoading(false)
    }
  }, [splitFirstStoreId, splitSecondStoreId])

  useEffect(() => {
    void reload()
  }, [reload])

  const selectedProduct = products.find((product) => product.id === selectedProductId)
  const selectedPresentation = selectedProduct?.presentations.find(
    (presentation) => presentation.id === selectedPresentationId,
  )
  const activeStores = useMemo(() => stores.filter((store) => !store.isArchived), [stores])

  useEffect(() => {
    let active = true
    async function loadComparison() {
      if (!selectedProductId || !selectedPresentation) {
        setProductComparison(undefined)
        return
      }
      setProductLoading(true)
      try {
        const result = await priceService.compareProduct(
          selectedProductId,
          selectedPresentation.packageUnit,
          activeStores.map((store) => store.id),
        )
        if (active) setProductComparison(result)
      } catch (error) {
        if (active) {
          setNotice({
            kind: 'error',
            text: error instanceof Error ? error.message : 'Não foi possível comparar os preços.',
          })
        }
      } finally {
        if (active) setProductLoading(false)
      }
    }
    void loadComparison()
    return () => {
      active = false
    }
  }, [selectedProductId, selectedPresentationId, activeStores])

  useEffect(() => {
    let active = true
    async function loadSelectedList() {
      if (!selectedListId) {
        setSelectedItems([])
        setListComparison(undefined)
        return
      }
      setListLoading(true)
      try {
        const result = await shoppingListService.getById(selectedListId)
        if (active) setSelectedItems(result?.items ?? [])
      } catch (error) {
        if (active) setNotice({
          kind: 'error',
          text: error instanceof Error ? error.message : 'Não foi possível abrir a lista.',
        })
      } finally {
        if (active) setListLoading(false)
      }
    }
    void loadSelectedList()
    return () => {
      active = false
    }
  }, [selectedListId])

  useEffect(() => {
    let active = true
    async function compareList() {
      if (!selectedListId || selectedItems.length === 0) {
        setListComparison(undefined)
        return
      }
      try {
        setListLoading(true)
        const result = await priceService.compareList(
          selectedItems,
          stores,
          splitFirstStoreId && splitSecondStoreId
            ? [splitFirstStoreId, splitSecondStoreId]
            : undefined,
        )
        if (active) setListComparison(result)
      } catch (error) {
        if (active) setNotice({
          kind: 'error',
          text: error instanceof Error ? error.message : 'Não foi possível comparar a lista.',
        })
      } finally {
        if (active) setListLoading(false)
      }
    }
    void compareList()
    return () => {
      active = false
    }
  }, [selectedListId, selectedItems, stores, splitFirstStoreId, splitSecondStoreId])

  const activeProducts = useMemo(() => products.filter((product) => !product.isArchived), [products])
  const matchingPresentationCount = selectedProduct?.presentations.length ?? 0

  const recordPrice = async (draft: PriceObservationDraft) => {
    await priceService.record(draft)
    setShowPriceForm(false)
    setNotice({ kind: 'success', text: 'Preço registrado. Ele não foi contabilizado como despesa.' })
    await reload()
  }

  const createProduct = async (draft: Parameters<typeof catalogService.createProduct>[0]) => {
    const product = await catalogService.createProduct(draft)
    setNotice({ kind: 'success', text: 'Produto cadastrado no catálogo.' })
    await reload()
    return product
  }

  const availableProducts = activeProducts.filter((product) => product.presentations.length > 0)
  const hasIncompleteBasket = Boolean(
    listComparison?.estimates.some((estimate) => estimate.unknownItemCount > 0),
  )
  const cheapestCompleteEstimate = listComparison?.lowestCompleteStoreId
    ? listComparison.estimates.find((estimate) => estimate.storeId === listComparison.lowestCompleteStoreId)
    : undefined
  const listItemsWithoutAnyPrice = selectedItems.filter((item) =>
    !listComparison?.estimates.some((estimate) =>
      estimate.prices.some((price) => price.listItemId === item.id),
    ),
  )
  const hasOldListPrice = Boolean(
    listComparison?.estimates.some((estimate) =>
      estimate.prices.some((price) => getPriceFreshness(price.observation.observedAt) === 'old'),
    ),
  )

  return (
    <>
      <div className="feature-heading">
        <PageHeader
          title="Comparador de preços"
          description="Anote o preço de um produto em mercados diferentes e veja onde ele sai mais barato."
        />
        <button type="button" className="primary-button feature-heading-action"
          onClick={() => setShowPriceForm(true)}>
          <Plus size={17} aria-hidden="true" />
          Registrar preço
        </button>
      </div>

      <div className="mb-4">
        <Tip id="preco-anotado-nao-e-gasto">
          Anotar um preço aqui <strong>não é gasto</strong> — é só uma anotação para comparar
          depois. Gasto só entra quando você finaliza uma compra.
        </Tip>
      </div>
      <div className="mb-4">
        <Tip id="compras-da-nota-na-comparacao">
          Compras lançadas da nota entram na comparação com o{' '}
          <strong>preço real pago</strong>, naquele mercado e data. Para repetir uma
          compra no mês seguinte, abra ela no Histórico e toque em{' '}
          <strong>“Criar lista desta compra”</strong> — a lista nova já pode ser
          comparada aqui.
        </Tip>
      </div>
      {purchaseSummary && purchaseSummary.unlinkedItemCount > 0 && (
        <div className="mb-4">
          <InlineNotice kind="info">
            {purchaseSummary.unlinkedItemCount} item(ns) de compras registradas ainda
            não entram na comparação porque não têm produto cadastrado na sua base
            {purchaseSummary.unlinkedDescriptions.length > 0
              ? ` (ex.: ${purchaseSummary.unlinkedDescriptions.join(', ')})`
              : ''}
            . Cadastre o produto na base e lance a próxima nota ligando o item a ele
            para o preço real pago passar a comparar.
          </InlineNotice>
        </div>
      )}
      {notice && <div className="mb-4"><InlineNotice kind={notice.kind}>{notice.text}</InlineNotice></div>}
      {errorMessage && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <InlineNotice kind="error">{errorMessage}</InlineNotice>
          <button type="button" className="secondary-button" onClick={() => void reload()}>
            Tentar novamente
          </button>
        </div>
      )}

      <div className="comparator-tabs" role="tablist" aria-label="Tipo de comparação">
        <button type="button" role="tab" aria-selected={tab === 'product'}
          className={tab === 'product' ? 'comparator-tab-active' : ''}
          onClick={() => setTab('product')}>
          <Scale size={16} aria-hidden="true" />
          Comparar produto
        </button>
        <button type="button" role="tab" aria-selected={tab === 'list'}
          className={tab === 'list' ? 'comparator-tab-active' : ''}
          onClick={() => setTab('list')}>
          <ShoppingBasket size={16} aria-hidden="true" />
          Comparar lista
        </button>
      </div>

      {loading ? (
        <div className="empty-state-card" role="status">Carregando dados de preços...</div>
      ) : tab === 'product' ? (
        <section className="space-y-4" aria-label="Comparação por produto">
          <div className="comparator-selector-grid">
            <label className="comparator-select-field">
              <span>Produto</span>
              <select value={selectedProductId} onChange={(event) => {
                setSelectedProductId(event.target.value)
                setSelectedPresentationId('')
              }}>
                <option value="">Selecione um produto</option>
                {availableProducts.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}{product.brand ? ` — ${product.brand}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="comparator-select-field">
              <span>Tamanho da embalagem</span>
              <select value={selectedPresentationId} onChange={(event) => setSelectedPresentationId(event.target.value)}
                disabled={!selectedProduct}>
                <option value="">Selecione o tamanho</option>
                {selectedProduct?.presentations.map((presentation) => (
                  <option key={presentation.id} value={presentation.id}>{presentation.label}</option>
                ))}
              </select>
            </label>
          </div>

          {!selectedProductId ? (
            <EmptyState icon={Scale} title="Escolha um produto para comparar"
              description="Escolha um produto acima. A comparação usa só os preços que você anotou — nada é inventado." />
          ) : !matchingPresentationCount ? (
            <EmptyState icon={Scale} title="Produto sem tamanho de embalagem"
              description="Edite o produto em Produtos e informe o tamanho da embalagem (ex.: 500 g, 1 L) para poder anotar e comparar preços." />
          ) : productLoading ? (
            <div className="empty-state-card" role="status">Calculando comparação...</div>
          ) : !productComparison ? (
            <EmptyState icon={Scale} title="Ainda não há preços para comparar"
              description="Anote o preço deste produto em pelo menos um mercado. Com preços de dois mercados, você vê onde sai mais barato."
              action={{ label: 'Anotar um preço', onClick: () => setShowPriceForm(true) }} />
          ) : (
            <>
              <div className="price-summary-grid">
                <article className="price-summary-card">
                  <span>Menor preço equivalente</span>
                  <strong>{formatMoney(productComparison.minimumCentsPerBaseUnit)}/{productComparison.unitLabel}</strong>
                  <small>{productComparison.minimum.storeNameSnapshot} · {formatDate(productComparison.minimum.observedAt)}</small>
                  <small className={freshnessClass(productComparison.minimum)}>{freshnessLabel(productComparison.minimum)}</small>
                </article>
                <article className="price-summary-card">
                  <span>Maior preço equivalente</span>
                  <strong>{formatMoney(productComparison.maximumCentsPerBaseUnit)}/{productComparison.unitLabel}</strong>
                  <small>{productComparison.maximum.storeNameSnapshot} · {formatDate(productComparison.maximum.observedAt)}</small>
                  <small className={freshnessClass(productComparison.maximum)}>{freshnessLabel(productComparison.maximum)}</small>
                </article>
                <article className="price-summary-card">
                  <span>Preço médio equivalente</span>
                  <strong>{formatMoney(productComparison.averageCentsPerBaseUnit)}/{productComparison.unitLabel}</strong>
                  <small>Baseado em {productComparison.history.length} registro(s) compatíveis</small>
                </article>
                <article className="price-summary-card">
                  <span>Último preço registrado</span>
                  <strong>{formatMoney(productComparison.latest.priceCents)}</strong>
                  <small>{productComparison.latest.presentationLabelSnapshot}</small>
                  <small>{productComparison.latest.storeNameSnapshot} · {formatDate(productComparison.latest.observedAt)} · {freshnessLabel(productComparison.latest)}</small>
                </article>
              </div>

              <section className="comparator-section">
                <h2>Último registro em cada supermercado</h2>
                <p>Valores equivalentes usam kg, litro ou unidade. Preços antigos permanecem identificados como antigos.</p>
                <div className="price-market-list">
                  {productComparison.stores.map((entry) => (
                    <article key={entry.storeId} className="price-market-card">
                      <div className="min-w-0">
                        <strong>{entry.storeName}</strong>
                        <p>{formatMoney(entry.latest.priceCents)} · {entry.latest.presentationLabelSnapshot}</p>
                        <small>{formatDate(entry.latest.observedAt)} · equivalente {formatMoney(entry.centsPerBaseUnit)}/{productComparison.unitLabel}</small>
                      </div>
                      <span className={freshnessClass(entry.latest)}>{freshnessLabel(entry.latest)}</span>
                    </article>
                  ))}
                </div>
              </section>

              <section className="comparator-section">
                <h2><History size={17} aria-hidden="true" /> Histórico de variação</h2>
                <div className="price-history-list">
                  {productComparison.history.map((observation) => (
                    <article key={observation.id} className="price-history-row">
                      <div className="min-w-0">
                        <strong>{observation.storeNameSnapshot}</strong>
                        <small>{formatDate(observation.observedAt)} · {observation.presentationLabelSnapshot}</small>
                        <small>
                          Equivalente: {formatMoney(priceCentsPerBaseUnit(observation))}/{productComparison.unitLabel}
                        </small>
                        {observation.notes && <small>{observation.notes}</small>}
                      </div>
                      <div className="text-right">
                        <strong>{formatMoney(observation.priceCents)}</strong>
                        <small className={freshnessClass(observation)}>{freshnessLabel(observation)}</small>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            </>
          )}
        </section>
      ) : (
        <section className="space-y-4" aria-label="Comparação de lista">
          <div className="comparator-selector-grid">
            <label className="comparator-select-field">
              <span>Lista de compras</span>
              <select value={selectedListId} onChange={(event) => setSelectedListId(event.target.value)}>
                <option value="">Selecione uma lista</option>
                {lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
              </select>
            </label>
          </div>

          {!selectedListId ? (
            <EmptyState icon={ShoppingBasket} title="Escolha uma lista para comparar"
              description="Escolha uma lista acima para estimar quanto ela custaria em cada mercado, usando os preços que você anotou." />
          ) : listLoading ? (
            <div className="empty-state-card" role="status">Calculando estimativas...</div>
          ) : selectedItems.length === 0 ? (
            <EmptyState icon={ShoppingBasket} title="Esta lista não tem itens"
              description="Adicione itens à lista antes de comparar os supermercados." />
          ) : !listComparison ? (
            <EmptyState icon={ShoppingBasket} title="Ainda não há preços anotados para esta lista"
              description="Anote preços dos produtos da lista em algum mercado e volte aqui para comparar."
              action={{ label: 'Anotar um preço', onClick: () => setShowPriceForm(true) }} />
          ) : (
            <>
              <div className="list-comparison-notice">
                <CalendarClock size={17} aria-hidden="true" />
                <span>
                  Estimativas baseadas somente nos últimos preços registrados por mercado e produto.
                  {hasIncompleteBasket ? ' Subtotais parciais não representam o total definitivo da lista.' : ''}
                  {hasOldListPrice ? ' Alguns registros têm mais de 30 dias e não são ofertas atuais.' : ''}
                </span>
              </div>

              {cheapestCompleteEstimate ? (
                <div className="lowest-store-callout">
                  <TrendingDown size={20} aria-hidden="true" />
                  <span>
                    Menor custo estimado com cobertura completa: <strong>{cheapestCompleteEstimate.storeName}</strong>
                    {' '}· {formatMoney(cheapestCompleteEstimate.estimatedTotalCents)}
                  </span>
                </div>
              ) : (
                <InlineNotice kind="error">
                  Não há mercado com preço conhecido para todos os itens; nenhum total é apresentado como definitivo.
                </InlineNotice>
              )}

              {listComparison.potentialSavingsCents > 0 && (
                <div className="lowest-store-callout">
                  <TrendingDown size={20} aria-hidden="true" />
                  <span>
                    Economia potencial de até <strong>{formatMoney(listComparison.potentialSavingsCents)}</strong>
                    {' '}somente nos {listComparison.comparableItemCount} item(ns) com preços em mais de um mercado.
                  </span>
                </div>
              )}

              <div className="list-estimate-grid">
                {listComparison.estimates.map((estimate) => (
                  <article key={estimate.storeId} className="list-estimate-card">
                    <header>
                      <h2>{estimate.storeName}</h2>
                      <strong>{formatMoney(estimate.estimatedTotalCents)}</strong>
                      <span>{estimate.unknownItemCount ? 'Subtotal parcial' : 'Estimativa'}</span>
                      <small>{estimate.knownItemCount} de {selectedItems.length} itens com preço</small>
                    </header>
                    {estimate.prices.map((price) => (
                      <div className="estimate-price-line" key={price.listItemId}>
                        <span>{price.itemDescription}</span>
                        <small>{formatDate(price.observation.observedAt)} · {freshnessLabel(price.observation)}</small>
                      </div>
                    ))}
                    {estimate.unknownItemCount > 0 && (
                      <p className="estimate-missing">
                        {estimate.unknownItemCount} item(ns) sem preço comparável neste mercado
                      </p>
                    )}
                  </article>
                ))}
              </div>

              {listItemsWithoutAnyPrice.length > 0 && (
                <section className="comparator-section">
                  <h2>Itens sem preço conhecido</h2>
                  <p>Não há preços compatíveis para estes itens em nenhum supermercado ativo. Item avulso, sem produto da base, só compara depois de cadastrar o produto.</p>
                  <ul className="unpriced-items">
                    {listItemsWithoutAnyPrice.map((item) => (
                      <li key={item.id}>
                        {item.description}
                        {!item.productId ? ' — sem produto da base (cadastre para comparar)' : ''}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {activeStores.length >= 2 && (
                <section className="comparator-section">
                  <h2>Simular divisão entre dois supermercados</h2>
                  <p>Para cada item, a simulação escolhe o menor preço compatível entre os dois mercados selecionados.</p>
                  <div className="comparator-selector-grid">
                    <label className="comparator-select-field">
                      <span>Primeiro supermercado</span>
                      <select value={splitFirstStoreId} onChange={(event) => setSplitFirstStoreId(event.target.value)}>
                        <option value="">Selecione</option>
                        {activeStores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
                      </select>
                    </label>
                    <label className="comparator-select-field">
                      <span>Segundo supermercado</span>
                      <select value={splitSecondStoreId} onChange={(event) => setSplitSecondStoreId(event.target.value)}>
                        <option value="">Selecione</option>
                        {activeStores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
                      </select>
                    </label>
                  </div>
                  {listComparison.split && (
                    <div className="split-estimate-card">
                      <header>
                        <span>Estimativa da divisão {listComparison.split.unknownItemCount ? '(parcial)' : ''}</span>
                        <strong>{formatMoney(listComparison.split.estimatedTotalCents)}</strong>
                        <small>{listComparison.split.knownItemCount} de {selectedItems.length} itens com preço</small>
                      </header>
                      {listComparison.split.assignments.map((assignment) => (
                        <div className="estimate-price-line" key={assignment.listItemId}>
                          <span>{assignment.itemDescription} <small>→ {assignment.storeName}</small></span>
                          <small>{formatMoney(assignment.estimatedLineCents)} · {formatDate(assignment.observation.observedAt)} · {freshnessLabel(assignment.observation)}</small>
                        </div>
                      ))}
                      {listComparison.split.unknownItemCount > 0 && (
                        <p className="estimate-missing">
                          {listComparison.split.unknownItemCount} item(ns) sem preço nos dois mercados
                        </p>
                      )}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </section>
      )}

      {showPriceForm && (
        <PriceForm
          products={products}
          categories={categories}
          stores={stores}
          initialProductId={selectedProductId || undefined}
          initialPresentationId={selectedPresentationId || undefined}
          onClose={() => setShowPriceForm(false)}
          onCreateProduct={createProduct}
          onSave={recordPrice}
        />
      )}
    </>
  )
}

export default ComparatorPage
