import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarClock, ChevronDown, ChevronUp, ClipboardList, History, Plus, ReceiptText, Scale, ShoppingBasket, TrendingDown } from 'lucide-react'
import { catalogService, priceService, purchaseService, shoppingListService } from '../../app/container'
import EmptyState from '../../components/EmptyState'
import InlineNotice from '../../components/InlineNotice'
import Modal from '../../components/Modal'
import OptionPicker from '../../components/OptionPicker'
import PageHeader from '../../components/PageHeader'
import Tip from '../../components/Tip'
import type {
  CatalogProduct,
  Category,
  ListComparison,
  PriceComparison,
  PriceObservation,
  PriceObservationDraft,
  PurchaseWithItems,
  ShoppingList,
  ShoppingListItem,
  Store,
} from '../../domain/entities/catalog'
import {
  getPriceAgeInDays,
  getPriceFreshness,
  priceCentsPerBaseUnit,
} from '../../domain/services/price-comparison'
import {
  basketItemsFromPurchase,
  suggestedListNameFromPurchase,
  type PurchasePriceSummary,
} from '../../domain/services/purchase-prices'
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

function purchaseOptionSubtitle(entry: PurchaseWithItems): string {
  const date = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(entry.purchase.purchasedAt))
  const itemCount = entry.items.length
  return `${date} · ${itemCount} ${itemCount === 1 ? 'item' : 'itens'} · ${formatMoney(entry.purchase.totalCents)}`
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
  const [purchases, setPurchases] = useState<PurchaseWithItems[]>([])
  const [selectedProductId, setSelectedProductId] = useState('')
  const [selectedPresentationId, setSelectedPresentationId] = useState('')
  const [productComparison, setProductComparison] = useState<PriceComparison>()
  const [productLoading, setProductLoading] = useState(false)
  // Cesta selecionada: "lista:<id>" ou "compra:<id>" (compra lançada da
  // nota/histórico comparada direto, sem virar lista de verdade).
  const [selectedBasketId, setSelectedBasketId] = useState('')
  const [creatingListFor, setCreatingListFor] = useState<PurchaseWithItems | null>(null)
  const [newListName, setNewListName] = useState('')
  const [savingList, setSavingList] = useState(false)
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
  // Detalhe item a item começa recolhido: o cartão mostra só total e cobertura.
  const [expandedEstimateIds, setExpandedEstimateIds] = useState<Set<string>>(new Set())
  const [showUnpricedItems, setShowUnpricedItems] = useState(false)
  const [showSplitItems, setShowSplitItems] = useState(false)

  const reload = useCallback(async () => {
    setErrorMessage('')
    setLoading(true)
    try {
      const [nextProducts, nextCategories, nextStores, nextLists, nextPurchases, nextSummary] =
        await Promise.all([
          catalogService.listProducts({ status: 'all' }),
          catalogService.listCategories('all'),
          catalogService.listStores({ status: 'all' }),
          shoppingListService.list({ status: 'active' }),
          purchaseService.list(),
          priceService.purchasePriceSummary(),
        ])
      setPurchaseSummary(nextSummary)
      setProducts(nextProducts)
      setCategories(nextCategories)
      setStores(nextStores)
      setLists(nextLists)
      setPurchases(nextPurchases)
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
  const selectedPurchase = selectedBasketId.startsWith('compra:')
    ? purchases.find((entry) => entry.purchase.id === selectedBasketId.slice('compra:'.length))
    : undefined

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
    async function loadSelectedBasket() {
      setExpandedEstimateIds(new Set())
      setShowUnpricedItems(false)
      setShowSplitItems(false)
      if (!selectedBasketId) {
        setSelectedItems([])
        setListComparison(undefined)
        return
      }
      if (selectedBasketId.startsWith('compra:')) {
        // Cesta virtual da compra: só leitura, nenhuma lista é criada.
        const entry = purchases.find(
          (candidate) => candidate.purchase.id === selectedBasketId.slice('compra:'.length),
        )
        setSelectedItems(entry ? basketItemsFromPurchase(entry) : [])
        return
      }
      setListLoading(true)
      try {
        const result = await shoppingListService.getById(selectedBasketId.slice('lista:'.length))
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
    void loadSelectedBasket()
    return () => {
      active = false
    }
  }, [selectedBasketId, purchases])

  useEffect(() => {
    let active = true
    async function compareList() {
      if (!selectedBasketId || selectedItems.length === 0) {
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
  }, [selectedBasketId, selectedItems, stores, splitFirstStoreId, splitSecondStoreId])

  // A divisão só simula entre mercados com preço para esta cesta: se o par
  // escolhido inclui mercado sem cobertura, troca pelos dois de maior cobertura.
  useEffect(() => {
    if (!listComparison) return
    const covered = listComparison.estimates
      .filter((estimate) => estimate.knownItemCount > 0)
      .sort((left, right) => right.knownItemCount - left.knownItemCount)
    if (covered.length < 2) return
    const coveredIds = new Set(covered.map((estimate) => estimate.storeId))
    if (
      splitFirstStoreId && splitSecondStoreId &&
      splitFirstStoreId !== splitSecondStoreId &&
      coveredIds.has(splitFirstStoreId) && coveredIds.has(splitSecondStoreId)
    ) return
    setSplitFirstStoreId(covered[0].storeId)
    setSplitSecondStoreId(covered[1].storeId)
  }, [listComparison, splitFirstStoreId, splitSecondStoreId])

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

  const openCreateList = (entry: PurchaseWithItems) => {
    setCreatingListFor(entry)
    setNewListName(suggestedListNameFromPurchase(entry))
  }

  const confirmCreateList = async () => {
    if (!creatingListFor || savingList) return
    if (!newListName.trim()) {
      setNotice({ kind: 'error', text: 'Informe o nome da nova lista.' })
      return
    }
    setSavingList(true)
    try {
      const result = await shoppingListService.createFromPurchase(
        creatingListFor.purchase.id,
        newListName,
      )
      setCreatingListFor(null)
      setNotice({
        kind: 'success',
        text: result.alreadyExisted
          ? `A lista “${result.list.name}” já existia com ${result.itemCount} item(ns) desta compra — nada foi duplicado.`
          : `Lista “${result.list.name}” criada com ${result.itemCount} item(ns) desta compra. Ela está em Minhas listas e já pode ser selecionada aqui.`,
      })
      await reload()
      setSelectedBasketId(`lista:${result.list.id}`)
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Não foi possível criar a lista desta compra.',
      })
    } finally {
      setSavingList(false)
    }
  }

  const availableProducts = activeProducts.filter((product) => product.presentations.length > 0)
  // Subtotal parcial só existe em mercado exibido com algum preço e itens
  // faltando; mercado sem cobertura nenhuma não gera esse aviso.
  const hasIncompleteBasket = Boolean(
    listComparison?.estimates.some(
      (estimate) => estimate.knownItemCount > 0 && estimate.unknownItemCount > 0,
    ),
  )
  const cheapestCompleteEstimate = listComparison?.lowestCompleteStoreId
    ? listComparison.estimates.find((estimate) => estimate.storeId === listComparison.lowestCompleteStoreId)
    : undefined
  // Só mercados com algum preço para a cesta viram cartão; os demais viram
  // uma linha resumo, sem "R$ 0,00" em destaque.
  const comparableEstimates = (listComparison?.estimates ?? [])
    .filter((estimate) => estimate.knownItemCount > 0)
    .sort((left, right) =>
      right.knownItemCount - left.knownItemCount ||
      left.estimatedTotalCents - right.estimatedTotalCents)
  const storesWithoutCoverage = (listComparison?.estimates ?? [])
    .filter((estimate) => estimate.knownItemCount === 0)
  const completeEstimates = comparableEstimates.filter(
    (estimate) => estimate.unknownItemCount === 0,
  )
  // Selo de menor custo só faz sentido havendo outro mercado completo para
  // comparar; com um só, ele é apenas o único com cobertura completa.
  const lowestCostStoreId = completeEstimates.length >= 2
    ? cheapestCompleteEstimate?.storeId
    : undefined
  const canSimulateSplit = comparableEstimates.length >= 2
  const toggleEstimate = (storeId: string) =>
    setExpandedEstimateIds((current) => {
      const next = new Set(current)
      if (next.has(storeId)) next.delete(storeId)
      else next.add(storeId)
      return next
    })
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

      {!(tab === 'list' && selectedBasketId) && (<>
      <div className="mb-4">
        <Tip id="preco-anotado-nao-e-gasto">
          Anotar um preço aqui <strong>não é gasto</strong> — é só uma anotação para comparar
          depois. Gasto só entra quando você finaliza uma compra.
        </Tip>
      </div>
      <div className="mb-4">
        <Tip id="compras-da-nota-na-comparacao">
          Compras lançadas da nota entram na comparação com o{' '}
          <strong>preço real pago</strong>, naquele mercado e data. Em{' '}
          <strong>Comparar lista</strong>, você pode selecionar direto uma compra
          lançada para comparar a cesta dela — e, para repetir no mês seguinte,
          criar uma lista dela no Histórico ou pelo atalho daqui.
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
      </>)}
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
            <div className="comparator-select-field">
              <span>Produto</span>
              <OptionPicker
                label="Produto"
                value={selectedProductId}
                placeholder="Selecione um produto"
                clearLabel="Limpar seleção"
                groups={[{
                  label: 'Produtos',
                  options: availableProducts.map((product) => ({
                    value: product.id,
                    title: product.name,
                    subtitle: product.brand || product.category?.name,
                  })),
                }]}
                onChange={(value) => {
                  setSelectedProductId(value)
                  setSelectedPresentationId('')
                }}
              />
            </div>
            <div className="comparator-select-field">
              <span>Tamanho da embalagem</span>
              <OptionPicker
                label="Tamanho da embalagem"
                value={selectedPresentationId}
                placeholder="Selecione o tamanho"
                clearLabel="Limpar seleção"
                disabled={!selectedProduct}
                groups={[{
                  label: 'Tamanhos',
                  options: (selectedProduct?.presentations ?? []).map((presentation) => ({
                    value: presentation.id,
                    title: presentation.label,
                  })),
                }]}
                onChange={setSelectedPresentationId}
              />
            </div>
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
            <div className="comparator-select-field">
              <span>Lista de compras ou compra lançada</span>
              <OptionPicker
                label="Lista de compras ou compra lançada"
                value={selectedBasketId}
                placeholder="Selecione uma lista ou compra"
                clearLabel="Limpar seleção"
                groups={[
                  {
                    label: 'Minhas listas de compras',
                    options: lists.map((list) => ({
                      value: `lista:${list.id}`,
                      title: list.name,
                      subtitle: 'Lista de compras',
                    })),
                  },
                  {
                    label: 'Compras lançadas (da nota e do histórico)',
                    options: purchases.map((entry) => ({
                      value: `compra:${entry.purchase.id}`,
                      title: entry.purchase.storeNameSnapshot,
                      subtitle: purchaseOptionSubtitle(entry),
                    })),
                  },
                ]}
                onChange={setSelectedBasketId}
              />
            </div>
          </div>

          {lists.length === 0 && purchases.length === 0 ? (
            <EmptyState icon={ShoppingBasket} title="Nada para comparar ainda"
              description="Crie uma lista de compras ou lance uma compra da nota no Histórico — ela aparece aqui para comparar a cesta nos mercados, sem precisar digitar de novo." />
          ) : !selectedBasketId ? (
            <EmptyState icon={ShoppingBasket} title="Escolha uma lista ou compra para comparar"
              description="Escolha uma lista sua ou uma compra já lançada (da nota ou do histórico) para estimar quanto essa cesta custaria em cada mercado, usando os preços conhecidos e o preço real pago." />
          ) : listLoading ? (
            <div className="empty-state-card" role="status">Calculando estimativas...</div>
          ) : selectedItems.length === 0 ? (
            <EmptyState icon={ShoppingBasket} title={selectedPurchase ? 'Esta compra não tem itens' : 'Esta lista não tem itens'}
              description={selectedPurchase ? 'Esta compra registrada não tem itens para comparar.' : 'Adicione itens à lista antes de comparar os supermercados.'} />
          ) : !listComparison ? (
            <EmptyState icon={ShoppingBasket} title="Ainda não há preços anotados para esta cesta"
              description="Anote preços dos produtos em algum mercado e volte aqui para comparar."
              action={{ label: 'Anotar um preço', onClick: () => setShowPriceForm(true) }} />
          ) : (
            <>
              {selectedPurchase && (
                <div className="list-comparison-notice">
                  <ReceiptText size={17} aria-hidden="true" />
                  <span>
                    Comparando a cesta da compra de {formatDate(selectedPurchase.purchase.purchasedAt)}{' '}
                    em <strong>{selectedPurchase.purchase.storeNameSnapshot}</strong> (total pago{' '}
                    {formatMoney(selectedPurchase.purchase.totalCents)}), sem criar lista.
                  </span>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => openCreateList(selectedPurchase)}
                  >
                    <ClipboardList size={15} aria-hidden="true" />
                    Criar lista desta compra
                  </button>
                </div>
              )}

              {(hasIncompleteBasket || hasOldListPrice) && (
                <p className="comparison-summary-line">
                  <CalendarClock size={14} aria-hidden="true" /> Preços mais recentes por
                  mercado{hasIncompleteBasket ? '; subtotal parcial não é o total da cesta' : ''}
                  {hasOldListPrice ? '; alguns registros têm mais de 30 dias' : ''}.
                </p>
              )}

              {lowestCostStoreId && cheapestCompleteEstimate ? (
                <div className="lowest-store-callout">
                  <TrendingDown size={20} aria-hidden="true" />
                  <span>
                    Menor custo com cobertura completa: <strong>{cheapestCompleteEstimate.storeName}</strong>
                    {' '}· {formatMoney(cheapestCompleteEstimate.estimatedTotalCents)}
                  </span>
                </div>
              ) : completeEstimates.length === 1 ? (
                <p className="comparison-summary-line">
                  Só um mercado tem preço para a cesta inteira:{' '}
                  <strong>{completeEstimates[0].storeName}</strong>. Ainda não há outro
                  completo para comparar.
                </p>
              ) : comparableEstimates.length > 0 ? (
                <p className="comparison-summary-line">
                  Nenhum mercado tem preço para a cesta inteira; os valores abaixo são
                  subtotais parciais, não o total definitivo.
                </p>
              ) : null}

              {listComparison.potentialSavingsCents > 0 && (
                <div className="lowest-store-callout">
                  <TrendingDown size={20} aria-hidden="true" />
                  <span>
                    Economia potencial de até <strong>{formatMoney(listComparison.potentialSavingsCents)}</strong>
                    {' '}somente nos {listComparison.comparableItemCount} item(ns) com preços em mais de um mercado.
                  </span>
                </div>
              )}

              {comparableEstimates.length > 0 && (
                <div className="list-estimate-grid">
                  {comparableEstimates.map((estimate) => {
                    const expanded = expandedEstimateIds.has(estimate.storeId)
                    return (
                      <article key={estimate.storeId} className="list-estimate-card">
                        <header>
                          <h2>
                            {estimate.storeName}
                            {estimate.storeId === lowestCostStoreId && (
                              <span className="estimate-badge">Menor custo</span>
                            )}
                          </h2>
                          <strong>{formatMoney(estimate.estimatedTotalCents)}</strong>
                          <span>{estimate.unknownItemCount ? 'Subtotal parcial' : 'Estimativa da cesta'}</span>
                          <small>{estimate.knownItemCount} de {selectedItems.length} itens com preço</small>
                          <button
                            type="button"
                            className="estimate-toggle"
                            aria-expanded={expanded}
                            onClick={() => toggleEstimate(estimate.storeId)}
                          >
                            {expanded ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
                            {expanded ? 'Ocultar itens' : `Ver itens (${estimate.knownItemCount})`}
                          </button>
                        </header>
                        {expanded && (
                          <>
                            {estimate.prices.map((price) => (
                              <div className="estimate-price-line" key={price.listItemId}>
                                <span>{price.itemDescription}</span>
                                <small>
                                  {formatMoney(price.estimatedLineCents)} · {formatDate(price.observation.observedAt)} · {freshnessLabel(price.observation)}
                                </small>
                              </div>
                            ))}
                            {estimate.unknownItemCount > 0 && (
                              <p className="estimate-missing">
                                {estimate.unknownItemCount} item(ns) sem preço comparável neste mercado
                              </p>
                            )}
                          </>
                        )}
                      </article>
                    )
                  })}
                </div>
              )}

              {storesWithoutCoverage.length > 0 && (
                <p className="comparison-summary-line">
                  {comparableEstimates.length > 0
                    ? `Outro${storesWithoutCoverage.length === 1 ? '' : 's'} ${storesWithoutCoverage.length} mercado${storesWithoutCoverage.length === 1 ? '' : 's'} ainda sem preços para comparar esta cesta`
                    : `Nenhum dos ${storesWithoutCoverage.length} mercado${storesWithoutCoverage.length === 1 ? '' : 's'} tem preços para comparar esta cesta`}
                  {' '}— registre preços ou importe uma nota deles.
                </p>
              )}

              {listItemsWithoutAnyPrice.length > 0 && (
                <section className="comparator-section comparator-section-compact">
                  <div className="comparator-section-heading">
                    <h2>Itens sem preço conhecido ({listItemsWithoutAnyPrice.length})</h2>
                    <button
                      type="button"
                      className="estimate-toggle"
                      aria-expanded={showUnpricedItems}
                      onClick={() => setShowUnpricedItems((current) => !current)}
                    >
                      {showUnpricedItems ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
                      {showUnpricedItems ? 'Ocultar itens' : 'Ver itens'}
                    </button>
                  </div>
                  {showUnpricedItems && (
                    <>
                      <p>Não há preços compatíveis para estes itens em nenhum supermercado ativo. Item avulso, sem produto da base, só compara depois de cadastrar o produto.</p>
                      <ul className="unpriced-items">
                        {listItemsWithoutAnyPrice.map((item) => (
                          <li key={item.id}>
                            {item.description}
                            {!item.productId ? ' — sem produto da base (cadastre para comparar)' : ''}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </section>
              )}

              {canSimulateSplit ? (
                <section className="comparator-section">
                  <h2>Simular divisão entre dois supermercados</h2>
                  <p>Para cada item, a simulação escolhe o menor preço compatível entre os dois mercados selecionados.</p>
                  <div className="comparator-selector-grid">
                    <div className="comparator-select-field">
                      <span>Primeiro supermercado</span>
                      <OptionPicker
                        label="Primeiro supermercado"
                        value={splitFirstStoreId}
                        placeholder="Selecione"
                        groups={[{
                          label: 'Mercados com preços para esta cesta',
                          options: comparableEstimates.map((estimate) => ({
                            value: estimate.storeId,
                            title: estimate.storeName,
                            subtitle: `${estimate.knownItemCount} de ${selectedItems.length} itens com preço`,
                          })),
                        }]}
                        onChange={setSplitFirstStoreId}
                      />
                    </div>
                    <div className="comparator-select-field">
                      <span>Segundo supermercado</span>
                      <OptionPicker
                        label="Segundo supermercado"
                        value={splitSecondStoreId}
                        placeholder="Selecione"
                        groups={[{
                          label: 'Mercados com preços para esta cesta',
                          options: comparableEstimates.map((estimate) => ({
                            value: estimate.storeId,
                            title: estimate.storeName,
                            subtitle: `${estimate.knownItemCount} de ${selectedItems.length} itens com preço`,
                          })),
                        }]}
                        onChange={setSplitSecondStoreId}
                      />
                    </div>
                  </div>
                  {listComparison.split && (
                    <div className="split-estimate-card">
                      <header>
                        <span>Estimativa da divisão {listComparison.split.unknownItemCount ? '(parcial)' : ''}</span>
                        <strong>{formatMoney(listComparison.split.estimatedTotalCents)}</strong>
                        <small>{listComparison.split.knownItemCount} de {selectedItems.length} itens com preço</small>
                        <button
                          type="button"
                          className="estimate-toggle"
                          aria-expanded={showSplitItems}
                          onClick={() => setShowSplitItems((current) => !current)}
                        >
                          {showSplitItems ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
                          {showSplitItems ? 'Ocultar itens' : `Ver itens (${listComparison.split.knownItemCount})`}
                        </button>
                      </header>
                      {showSplitItems && (
                        <>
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
                        </>
                      )}
                    </div>
                  )}
                </section>
              ) : activeStores.length >= 2 ? (
                <p className="comparison-summary-line">
                  Para simular a divisão da cesta entre dois mercados, falta preço
                  desta cesta em outro mercado.
                </p>
              ) : null}
            </>
          )}
        </section>
      )}

      {creatingListFor && (
        <Modal
          title="Criar lista desta compra"
          description={`Nova lista editável com os ${creatingListFor.items.length} item(ns) e quantidades da compra em ${creatingListFor.purchase.storeNameSnapshot} (${formatDate(creatingListFor.purchase.purchasedAt)}), para repetir no mês seguinte. Nenhum preço é inventado: a estimativa usa só preços reais já conhecidos.`}
          onClose={() => {
            if (!savingList) setCreatingListFor(null)
          }}
        >
          <label className="form-field">
            <span className="field-label">Nome da nova lista</span>
            <input
              className="field-control"
              value={newListName}
              maxLength={100}
              onChange={(event) => setNewListName(event.target.value)}
              aria-label="Nome da nova lista"
            />
          </label>
          <p className="purchase-detail-note">
            {creatingListFor.items.filter((item) => item.productId).length} item(ns)
            ligado(s) à sua base de produtos e{' '}
            {creatingListFor.items.filter((item) => !item.productId).length} avulso(s).
            Item avulso entra na lista, mas só compara preço depois de cadastrar o
            produto na base.
          </p>
          <div className="modal-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={savingList}
              onClick={() => setCreatingListFor(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={savingList || !newListName.trim()}
              onClick={() => void confirmCreateList()}
            >
              {savingList ? 'Criando lista...' : 'Criar lista'}
            </button>
          </div>
        </Modal>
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
