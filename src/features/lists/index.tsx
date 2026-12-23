import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardList,
  CircleDollarSign,
  Pencil,
  Plus,
  Search,
  Share2,
  ShoppingBasket,
  Trash2,
  Upload,
} from 'lucide-react'
import { catalogService, priceService, shoppingListService } from '../../app/container'
import EmptyState from '../../components/EmptyState'
import InlineNotice from '../../components/InlineNotice'
import PageHeader from '../../components/PageHeader'
import type {
  CatalogProduct,
  Category,
  PriceObservationDraft,
  RecordStatus,
  ShoppingList,
  ShoppingListItem,
  ShoppingListItemDraft,
  ListImportResult,
  PurchaseResult,
  Store,
  ProductDraft,
} from '../../domain/entities/catalog'
import { normalizeSearchText } from '../../domain/validation/catalog'
import ItemForm from './ItemForm'
import ListForm from './ListForm'
import PriceForm from '../prices/PriceForm'
import PurchaseFlow from '../purchases/PurchaseFlow'
// Etapa 5: modais de compartilhar/importar (e os geradores de PDF/XLSX)
// carregam sob demanda, fora do bundle inicial.
const ShareListModal = lazy(() =>
  import('./ListTransfer').then((module) => ({ default: module.ShareListModal })),
)
const ImportListModal = lazy(() =>
  import('./ListTransfer').then((module) => ({ default: module.ImportListModal })),
)
import { formatMoney } from '../../shared/utils/format'

type Notice = { kind: 'success' | 'error'; text: string }

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

function quantityLabel(item: ShoppingListItem): string {
  const quantity = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(
    item.plannedQuantity,
  )
  if (item.plannedUnit === 'pacote') return `${quantity} pacote${item.plannedQuantity === 1 ? '' : 's'}`
  const unit = item.plannedUnit === 'l' ? 'L' : item.plannedUnit === 'unidade' ? 'un.' : item.plannedUnit
  return `${quantity} ${unit}`
}

function ListsPage() {
  const [lists, setLists] = useState<ShoppingList[]>([])
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [stores, setStores] = useState<Store[]>([])
  const [selectedListId, setSelectedListId] = useState('')
  const [selectedItems, setSelectedItems] = useState<ShoppingListItem[]>([])
  const [search, setSearch] = useState('')
  const [itemSearch, setItemSearch] = useState('')
  const [status, setStatus] = useState<RecordStatus>('active')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [showListForm, setShowListForm] = useState(false)
  const [listToEdit, setListToEdit] = useState<ShoppingList | null>(null)
  const [showItemForm, setShowItemForm] = useState(false)
  const [itemToEdit, setItemToEdit] = useState<ShoppingListItem | undefined>(undefined)
  const [itemToRecordPrice, setItemToRecordPrice] = useState<ShoppingListItem | undefined>(undefined)
  const [showPurchaseFlow, setShowPurchaseFlow] = useState(false)
  const [showShareList, setShowShareList] = useState(false)
  const [showImportList, setShowImportList] = useState(false)

  const reloadLists = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const [nextLists, nextProducts, nextCategories, nextStores] = await Promise.all([
        shoppingListService.list({ status: 'all' }),
        catalogService.listProducts({ status: 'all' }),
        catalogService.listCategories('all'),
        catalogService.listStores({ status: 'all' }),
      ])
      setLists(nextLists)
      setProducts(nextProducts)
      setCategories(nextCategories)
      setStores(nextStores)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Não foi possível carregar as listas.')
    } finally {
      setLoading(false)
    }
  }, [])

  const openList = useCallback(async (id: string) => {
    setNotice(null)
    try {
      await shoppingListService.markUsed(id)
      const opened = await shoppingListService.getById(id)
      if (!opened) return
      setSelectedListId(id)
      setSelectedItems(opened.items)
      setLists((current) =>
        current.map((list) =>
          list.id === id
            ? { ...list, lastUsedAt: new Date().toISOString() }
            : list,
        ),
      )
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Não foi possível abrir a lista.',
      })
    }
  }, [])

  useEffect(() => {
    void reloadLists()
  }, [reloadLists])

  const reloadSelectedItems = useCallback(async () => {
    if (!selectedListId) return
    const opened = await shoppingListService.getById(selectedListId)
    if (opened) setSelectedItems(opened.items)
  }, [selectedListId])

  const selectedList = lists.find((list) => list.id === selectedListId)

  const filteredLists = useMemo(() => {
    const query = normalizeSearchText(search)
    return lists.filter((list) => {
      if (status === 'active' && list.isArchived) return false
      if (status === 'archived' && !list.isArchived) return false
      return !query || normalizeSearchText(list.name).includes(query)
    })
  }, [lists, search, status])

  const filteredItems = useMemo(() => {
    const query = normalizeSearchText(itemSearch)
    return selectedItems.filter((item) =>
      !query ||
      normalizeSearchText(
        `${item.description} ${item.brandSnapshot ?? ''} ${item.presentationLabelSnapshot ?? ''}`,
      ).includes(query),
    )
  }, [selectedItems, itemSearch])

  const saveList = async (draft: { name: string }) => {
    if (listToEdit) {
      await shoppingListService.update(listToEdit.id, draft)
    } else {
      const created = await shoppingListService.create(draft)
      setSelectedListId(created.id)
      setSelectedItems([])
    }
    setShowListForm(false)
    setListToEdit(null)
    setNotice({ kind: 'success', text: listToEdit ? 'Lista atualizada.' : 'Lista criada.' })
    await reloadLists()
  }

  const saveItem = async (draft: ShoppingListItemDraft) => {
    if (!selectedListId) return
    if (itemToEdit) {
      await shoppingListService.updateItem(selectedListId, itemToEdit.id, draft)
    } else {
      await shoppingListService.addItem(selectedListId, draft)
    }
    setShowItemForm(false)
    setItemToEdit(undefined)
    setNotice({ kind: 'success', text: itemToEdit ? 'Item atualizado.' : 'Item adicionado.' })
    await reloadSelectedItems()
  }

  const recordPaidPrice = async (draft: PriceObservationDraft) => {
    await priceService.recordFromPurchase(draft)
    setItemToRecordPrice(undefined)
    setNotice({
      kind: 'success',
      text: 'Preço pago salvo como observação. Nenhuma compra ou despesa foi criada.',
    })
  }

  const handlePurchaseSaved = async (result: PurchaseResult) => {
    setShowPurchaseFlow(false)
    const extras = [
      result.transferredList
        ? `Pendências transferidas para “${result.transferredList.name}”.`
        : '',
      result.recordedPriceObservationCount > 0
        ? `${result.recordedPriceObservationCount} preço(s) salvo(s) como observação.`
        : '',
    ]
      .filter(Boolean)
      .join(' ')
    setNotice({
      kind: 'success',
      text: `Compra registrada: ${formatMoney(result.purchase.totalCents)} em ${result.purchase.storeNameSnapshot}. Veja no Histórico.${extras ? ` ${extras}` : ''}`,
    })
    await reloadLists()
    await reloadSelectedItems()
  }

  const handleListImported = async (result: ListImportResult) => {
    setShowImportList(false)
    const catalogNote =
      result.createdProductCount > 0 || result.reusedProductCount > 0
        ? ` Catálogo: ${result.createdProductCount} produto(s) novo(s), ${result.reusedProductCount} reutilizado(s).`
        : ''
    await reloadLists()
    await openList(result.list.id)
    // Depois de abrir: openList limpa o aviso anterior.
    setNotice({
      kind: 'success',
      text: `Lista “${result.list.name}” importada com ${result.itemCount} ${result.itemCount === 1 ? 'item' : 'itens'}.${catalogNote}`,
    })
  }

  const createProductForPrice = async (draft: ProductDraft) => {
    const product = await catalogService.createProduct(draft)
    await reloadLists()
    return product
  }

  const toggleArchive = async (list: ShoppingList) => {
    const archived = !list.isArchived
    if (!window.confirm(`Deseja ${archived ? 'arquivar' : 'reativar'} “${list.name}”?`)) return
    try {
      await shoppingListService.archive(list.id, archived)
      setNotice({
        kind: 'success',
        text: archived ? 'Lista arquivada.' : 'Lista reativada.',
      })
      if (archived && selectedListId === list.id) setSelectedListId('')
      await reloadLists()
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Não foi possível atualizar a lista.' })
    }
  }

  const toggleChecked = async (item: ShoppingListItem) => {
    if (!selectedListId) return
    await shoppingListService.setItemChecked(selectedListId, item.id, !item.checked)
    await reloadSelectedItems()
  }

  const removeItem = async (item: ShoppingListItem) => {
    if (!selectedListId) return
    if (!window.confirm(`Deseja remover “${item.description}” desta lista?`)) return
    await shoppingListService.removeItem(selectedListId, item.id)
    setNotice({ kind: 'success', text: 'Item removido.' })
    await reloadSelectedItems()
  }

  const moveItem = async (item: ShoppingListItem, direction: 'up' | 'down') => {
    if (!selectedListId) return
    await shoppingListService.moveItem(selectedListId, item.id, direction)
    await reloadSelectedItems()
  }

  const openNewList = () => {
    setListToEdit(null)
    setShowListForm(true)
  }

  const openEditList = (list: ShoppingList) => {
    setListToEdit(list)
    setShowListForm(true)
  }

  const openNewItem = () => {
    setItemToEdit(undefined)
    setShowItemForm(true)
  }

  const openEditItem = (item: ShoppingListItem) => {
    setItemToEdit(item)
    setShowItemForm(true)
  }

  if (selectedList) {
    return (
      <>
        <div className="feature-heading">
          <PageHeader
            eyebrow="LISTA DE COMPRAS"
            title={selectedList.name}
            description={`Criada em ${formatDate(selectedList.createdAt)} · atualizada em ${formatDate(selectedList.updatedAt)}`}
          />
          <div className="feature-heading-action flex gap-2">
            <button type="button" className="secondary-button" onClick={() => setSelectedListId('')}>
              Todas as listas
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={openNewItem}
              disabled={selectedList.isArchived}
            >
              <Plus size={17} aria-hidden="true" />
              Adicionar item
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setShowShareList(true)}
            >
              <Share2 size={17} aria-hidden="true" />
              Compartilhar
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={() => setShowPurchaseFlow(true)}
              disabled={selectedList.isArchived}
            >
              <ShoppingBasket size={17} aria-hidden="true" />
              Iniciar compra
            </button>
          </div>
        </div>

        {notice && <div className="mb-4"><InlineNotice kind={notice.kind}>{notice.text}</InlineNotice></div>}

        <div className="filter-toolbar mb-4">
          <label className="search-field">
            <Search size={17} aria-hidden="true" />
            <span className="sr-only">Pesquisar itens da lista</span>
            <input
              type="search"
              placeholder="Pesquisar itens da lista"
              value={itemSearch}
              onChange={(event) => setItemSearch(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="secondary-button"
            onClick={() => openEditList(selectedList)}
          >
            <Pencil size={15} aria-hidden="true" />
            Editar lista
          </button>
        </div>
        <p className="mb-3 text-xs leading-5 text-muted">
          No mercado, toque em “Iniciar compra”, marque o que pegou com o preço de cada item e finalize. A compra entra no histórico e no painel de gastos.
        </p>

        {selectedList.isArchived && (
          <div className="mb-4">
            <InlineNotice kind="error">Esta lista está arquivada. Reative-a para adicionar ou alterar itens.</InlineNotice>
          </div>
        )}

        {filteredItems.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title={itemSearch ? 'Nenhum item encontrado' : 'Esta lista está vazia'}
            description={
              itemSearch
                ? 'Tente escrever de outro jeito.'
                : 'Toque em Adicionar item e escolha entre os produtos prontos — ou escreva o item na hora, sem precisar cadastrar antes.'
            }
            action={
              itemSearch
                ? undefined
                : { label: 'Adicionar o primeiro item', onClick: openNewItem }
            }
          />
        ) : (
          <div className="shopping-list-items">
            {filteredItems.map((item, index) => (
              <article
                key={item.id}
                className={`shopping-list-item ${item.checked ? 'shopping-list-item-checked' : ''}`}
              >
                <button
                  type="button"
                  className="shopping-check"
                  aria-label={`${item.checked ? 'Desmarcar' : 'Marcar'} ${item.description}`}
                  onClick={() => void toggleChecked(item)}
                  disabled={selectedList.isArchived}
                >
                  {item.checked && <Check size={16} aria-hidden="true" />}
                </button>
                <div className="min-w-0 flex-1">
                  <h2>{item.description}</h2>
                  <p>
                    {item.presentationLabelSnapshot && (
                      <span>{item.presentationLabelSnapshot} · </span>
                    )}
                    {quantityLabel(item)}
                  </p>
                  {item.brandSnapshot && <span className="shopping-item-brand">{item.brandSnapshot}</span>}
                  {item.notes && <p className="shopping-item-notes">{item.notes}</p>}
                </div>
                <div className="shopping-item-actions">
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Mover ${item.description} para cima`}
                    onClick={() => void moveItem(item, 'up')}
                    disabled={index === 0 || selectedList.isArchived}
                  >
                    <ArrowUp size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Mover ${item.description} para baixo`}
                    onClick={() => void moveItem(item, 'down')}
                    disabled={index === filteredItems.length - 1 || selectedList.isArchived}
                  >
                    <ArrowDown size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Editar ${item.description}`}
                    onClick={() => openEditItem(item)}
                    disabled={selectedList.isArchived}
                  >
                    <Pencil size={16} aria-hidden="true" />
                  </button>
                  {item.productId && item.presentationId &&
                    !selectedList.isArchived &&
                    products.some((product) =>
                      product.id === item.productId &&
                      !product.isArchived &&
                      product.presentations.some((presentation) => presentation.id === item.presentationId),
                    ) && (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Registrar preço pago de ${item.description}`}
                      title="Registrar preço pago"
                      onClick={() => setItemToRecordPrice(item)}
                      disabled={selectedList.isArchived}
                    >
                      <CircleDollarSign size={16} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-button shopping-item-remove"
                    aria-label={`Remover ${item.description}`}
                    onClick={() => void removeItem(item)}
                    disabled={selectedList.isArchived}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        {showListForm && (
          <ListForm
            list={listToEdit ?? undefined}
            onClose={() => {
              setShowListForm(false)
              setListToEdit(null)
            }}
            onSave={saveList}
          />
        )}
        {showItemForm && (
          <ItemForm
            products={products}
            item={itemToEdit}
            onClose={() => {
              setShowItemForm(false)
              setItemToEdit(undefined)
            }}
            onSave={saveItem}
          />
        )}
        {itemToRecordPrice && (
          <PriceForm
            products={products}
            categories={categories}
            stores={stores}
            initialProductId={itemToRecordPrice.productId}
            initialPresentationId={itemToRecordPrice.presentationId}
            onClose={() => setItemToRecordPrice(undefined)}
            onCreateProduct={createProductForPrice}
            onSave={recordPaidPrice}
          />
        )}
        {showShareList && (
          <Suspense fallback={null}>
            <ShareListModal list={selectedList} onClose={() => setShowShareList(false)} />
          </Suspense>
        )}
        {showImportList && (
          <Suspense fallback={null}>
            <ImportListModal
              onClose={() => setShowImportList(false)}
              onImported={(result) => void handleListImported(result)}
            />
          </Suspense>
        )}
        {showPurchaseFlow && (
          <PurchaseFlow
            lists={lists}
            products={products}
            stores={stores}
            initialListId={selectedList.id}
            onClose={() => setShowPurchaseFlow(false)}
            onSaved={(result) => void handlePurchaseSaved(result)}
          />
        )}
      </>
    )
  }

  const latest = filteredLists.find((list) => !list.isArchived)

  return (
    <>
      <div className="feature-heading">
        <PageHeader
          title="Minhas listas"
          description="Planeje suas próximas compras e mantenha tudo o que precisa em um só lugar."
        />
        <div className="feature-heading-action flex flex-wrap gap-2">
          <button
            type="button"
            className="secondary-button"
            onClick={() => setShowImportList(true)}
          >
            <Upload size={17} aria-hidden="true" />
            Importar lista
          </button>
          <button type="button" className="primary-button" onClick={openNewList}>
            <Plus size={17} aria-hidden="true" />
            Nova lista
          </button>
        </div>
      </div>

      {notice && <div className="mb-4"><InlineNotice kind={notice.kind}>{notice.text}</InlineNotice></div>}

      {latest && (
        <button type="button" className="continue-list-card" onClick={() => void openList(latest.id)}>
          <span className="continue-list-icon"><ClipboardList size={20} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1 text-left">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.12em] text-muted">Última lista utilizada</span>
            <strong className="mt-1 block truncate text-sm text-ink">{latest.name}</strong>
          </span>
          <span className="text-xs font-bold text-leaf">Abrir</span>
        </button>
      )}

      {loadError && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <InlineNotice kind="error">{loadError}</InlineNotice>
          <button type="button" className="secondary-button" onClick={() => void reloadLists()}>
            Tentar novamente
          </button>
        </div>
      )}

      <div className="filter-toolbar mb-4">
        <label className="search-field">
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Pesquisar listas</span>
          <input
            type="search"
            placeholder="Pesquisar listas"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <select
          aria-label="Filtrar listas por situação"
          className="filter-control"
          value={status}
          onChange={(event) => setStatus(event.target.value as RecordStatus)}
        >
          <option value="active">Ativas</option>
          <option value="archived">Arquivadas</option>
          <option value="all">Todas</option>
        </select>
      </div>

      {loading ? (
        <div className="empty-state-card" role="status">Carregando listas...</div>
      ) : filteredLists.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={search ? 'Nenhuma lista encontrada' : 'Suas listas começam aqui'}
          description={
            search
              ? 'Tente outro nome ou altere o filtro de situação.'
              : 'Crie sua primeira lista com o que precisa comprar. Já deixamos produtos comuns prontos para você escolher.'
          }
          action={search ? undefined : { label: 'Criar minha primeira lista', onClick: openNewList }}
        />
      ) : (
        <div className="shopping-list-grid">
          {filteredLists.map((list) => (
            <article key={list.id} className="shopping-list-card">
              <button type="button" className="shopping-list-card-main" onClick={() => void openList(list.id)}>
                <span className="shopping-list-card-icon"><ClipboardList size={19} aria-hidden="true" /></span>
                <span className="min-w-0 flex-1 text-left">
                  <strong>{list.name}</strong>
                  {list.isArchived && <span className="shopping-list-status">Arquivada</span>}
                  <small>Criada em {formatDate(list.createdAt)} · atualizada em {formatDate(list.updatedAt)}</small>
                </span>
              </button>
              <div className="shopping-list-card-actions">
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Editar ${list.name}`}
                  onClick={() => openEditList(list)}
                >
                  <Pencil size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`${list.isArchived ? 'Reativar' : 'Arquivar'} ${list.name}`}
                  onClick={() => void toggleArchive(list)}
                >
                  {list.isArchived ? <ArchiveRestore size={16} aria-hidden="true" /> : <Archive size={16} aria-hidden="true" />}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {showListForm && (
        <ListForm
          list={listToEdit ?? undefined}
          onClose={() => {
            setShowListForm(false)
            setListToEdit(null)
          }}
          onSave={saveList}
        />
      )}
      {showImportList && (
        <Suspense fallback={null}>
          <ImportListModal
            onClose={() => setShowImportList(false)}
            onImported={(result) => void handleListImported(result)}
          />
        </Suspense>
      )}
    </>
  )
}

export default ListsPage
