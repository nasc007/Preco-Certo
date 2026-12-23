import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  Layers3,
  Package,
  Plus,
  Search,
  Tag,
  Pencil,
} from 'lucide-react'
import EmptyState from '../../components/EmptyState'
import InlineNotice from '../../components/InlineNotice'
import PageHeader from '../../components/PageHeader'
import { catalogService } from '../../app/container'
import type {
  CatalogProduct,
  Category,
  ProductDraft,
  RecordStatus,
} from '../../domain/entities/catalog'
import { normalizeSearchText } from '../../domain/validation/catalog'
import ProductForm from './ProductForm'
import CategoryManager from './CategoryManager'

type ProductTab = 'products' | 'categories'
type Notice = { kind: 'success' | 'error'; text: string }

const statusLabels: RecordStatus[] = ['active', 'archived', 'all']

function ProductPage() {
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [tab, setTab] = useState<ProductTab>('products')
  const [status, setStatus] = useState<RecordStatus>('active')
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [productToEdit, setProductToEdit] = useState<CatalogProduct | null>(null)
  const [showProductForm, setShowProductForm] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)

  const reload = useCallback(async () => {
    setLoadError('')
    setLoading(true)
    try {
      const [nextProducts, nextCategories] = await Promise.all([
        catalogService.listProducts({ status: 'all' }),
        catalogService.listCategories('all'),
      ])
      setProducts(nextProducts)
      setCategories(nextCategories)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Não foi possível carregar o catálogo.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const filteredProducts = useMemo(() => {
    const query = normalizeSearchText(search)
    return products.filter((product) => {
      if (status === 'active' && product.isArchived) return false
      if (status === 'archived' && !product.isArchived) return false
      if (categoryFilter && product.categoryId !== categoryFilter) return false
      if (query && !normalizeSearchText(`${product.name} ${product.brand ?? ''}`).includes(query)) {
        return false
      }
      return true
    })
  }, [products, search, status, categoryFilter])

  const saveProduct = async (draft: ProductDraft) => {
    const editing = productToEdit !== null
    if (productToEdit) {
      await catalogService.updateProduct(productToEdit.id, draft)
    } else {
      await catalogService.createProduct(draft)
    }
    setShowProductForm(false)
    setProductToEdit(null)
    setNotice({ kind: 'success', text: editing ? 'Produto atualizado.' : 'Produto cadastrado.' })
    await reload()
  }

  const toggleProductArchive = async (product: CatalogProduct) => {
    const nextArchived = !product.isArchived
    const action = nextArchived ? 'arquivar' : 'reativar'
    if (!window.confirm(`Deseja ${action} “${product.name}”? As apresentações serão preservadas.`)) {
      return
    }
    try {
      await catalogService.archiveProduct(product.id, nextArchived)
      setNotice({
        kind: 'success',
        text: nextArchived ? 'Produto arquivado. Seus dados foram preservados.' : 'Produto reativado.',
      })
      await reload()
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Não foi possível atualizar o produto.',
      })
    }
  }

  const openNewProduct = () => {
    setProductToEdit(null)
    setShowProductForm(true)
  }

  const openEditProduct = (product: CatalogProduct) => {
    setProductToEdit(product)
    setShowProductForm(true)
  }

  return (
    <>
      <div className="feature-heading">
        <PageHeader
          title="Produtos"
          description="Os produtos que você costuma comprar, com o tamanho da embalagem de cada um."
        />
        {tab === 'products' && (
          <button type="button" className="primary-button feature-heading-action" onClick={openNewProduct}>
            <Plus size={17} aria-hidden="true" />
            Novo produto
          </button>
        )}
      </div>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="catalog-tabs" role="tablist" aria-label="Seções do catálogo">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'products'}
            className={`catalog-tab ${tab === 'products' ? 'catalog-tab-active' : ''}`}
            onClick={() => {
              setTab('products')
              setNotice(null)
            }}
          >
            <Package size={16} aria-hidden="true" />
            Produtos
            <span className="catalog-tab-count">{products.filter((item) => !item.isArchived).length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'categories'}
            className={`catalog-tab ${tab === 'categories' ? 'catalog-tab-active' : ''}`}
            onClick={() => {
              setTab('categories')
              setNotice(null)
            }}
          >
            <Tag size={16} aria-hidden="true" />
            Categorias
            <span className="catalog-tab-count">{categories.filter((item) => !item.isArchived).length}</span>
          </button>
        </div>
        {notice && <InlineNotice kind={notice.kind}>{notice.text}</InlineNotice>}
      </div>

      {loadError && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <InlineNotice kind="error">{loadError}</InlineNotice>
          <button type="button" className="secondary-button" onClick={() => void reload()}>
            Tentar novamente
          </button>
        </div>
      )}

      {tab === 'products' ? (
        <section aria-label="Catálogo de produtos">
          <div className="filter-toolbar">
            <label className="search-field">
              <Search size={17} aria-hidden="true" />
              <span className="sr-only">Buscar por nome ou marca</span>
              <input
                type="search"
                placeholder="Buscar por nome ou marca"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <select
              aria-label="Filtrar produtos por categoria"
              className="filter-control"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
            >
              <option value="">Todas as categorias</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}{category.isArchived ? ' (arquivada)' : ''}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtrar produtos por situação"
              className="filter-control"
              value={status}
              onChange={(event) => setStatus(event.target.value as RecordStatus)}
            >
              {statusLabels.map((value) => (
                <option key={value} value={value}>
                  {value === 'active' ? 'Ativos' : value === 'archived' ? 'Arquivados' : 'Todos'}
                </option>
              ))}
            </select>
          </div>

          {!loading && products.length > 0 && (
            <p className="mb-3 text-xs leading-5 text-muted">
              Já deixamos alguns produtos comuns prontos para você (arroz, leite, ovos…), sem
              preço. Você pode editar, arquivar ou cadastrar os seus quando quiser.
            </p>
          )}
          {loading ? (
            <p className="loading-message" role="status">Carregando produtos…</p>
          ) : filteredProducts.length === 0 ? (
            <EmptyState
              icon={search || categoryFilter || status !== 'active' ? Search : Package}
              title={
                products.length === 0
                  ? 'Seu catálogo está vazio'
                  : search || categoryFilter
                    ? 'Nenhum produto encontrado'
                    : status === 'archived'
                      ? 'Nenhum produto arquivado'
                      : 'Nenhum produto ativo'
              }
              description={
                products.length === 0
                  ? 'Cadastre um produto que você costuma comprar, com o tamanho da embalagem (ex.: arroz de 5 kg).'
                  : 'Ajuste os filtros ou a busca para ver outros produtos.'
              }
              action={
                products.length === 0
                  ? { label: 'Cadastrar produto', onClick: openNewProduct }
                  : undefined
              }
            />
          ) : (
            <div className="catalog-grid">
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onEdit={() => openEditProduct(product)}
                  onToggleArchive={() => void toggleProductArchive(product)}
                />
              ))}
            </div>
          )}
        </section>
      ) : (
        <CategoryManager
          categories={categories}
          products={products}
          loading={loading}
          onReload={reload}
          onNotice={setNotice}
        />
      )}

      {showProductForm && (
        <ProductForm
          key={productToEdit?.id ?? 'new'}
          product={productToEdit ?? undefined}
          categories={categories}
          onClose={() => {
            setShowProductForm(false)
            setProductToEdit(null)
          }}
          onSave={saveProduct}
        />
      )}
    </>
  )
}

interface ProductCardProps {
  product: CatalogProduct
  onEdit: () => void
  onToggleArchive: () => void
}

function ProductCard({ product, onEdit, onToggleArchive }: ProductCardProps) {
  const ArchiveIcon = product.isArchived ? ArchiveRestore : Archive
  const archiveLabel = product.isArchived ? 'Reativar' : 'Arquivar'

  return (
    <article className={`catalog-card ${product.isArchived ? 'catalog-card-archived' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="catalog-card-icon catalog-card-icon-product">
          <Package size={19} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-sm font-extrabold tracking-[-0.025em] text-ink">
              {product.name}
            </h2>
            {product.isArchived && <span className="status-pill status-pill-archived">Arquivado</span>}
          </div>
          <p className="mt-1 truncate text-xs text-muted">{product.brand || 'Marca não informada'}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {product.category && (
              <span className="category-chip">
                <Tag size={12} aria-hidden="true" />
                {product.category.name}{product.category.isArchived ? ' · arquivada' : ''}
              </span>
            )}
            {product.presentations.map((presentation) => (
              <span className="presentation-chip" key={presentation.id}>
                {presentation.label}
              </span>
            ))}
            {product.presentations.length === 0 && (
              <span className="text-[11px] text-muted">Sem tamanho de embalagem cadastrado</span>
            )}
          </div>
        </div>
      </div>
      <div className="catalog-card-footer">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
          <Layers3 size={14} aria-hidden="true" />
          {product.presentations.length}{' '}
          {product.presentations.length === 1 ? 'tamanho de embalagem' : 'tamanhos de embalagem'}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="text-action"
            aria-label={`Editar ${product.name}`}
            onClick={onEdit}
          >
            <Pencil size={14} aria-hidden="true" />
            Editar
          </button>
          <button
            type="button"
            className="icon-button icon-button-small"
            aria-label={`${archiveLabel} ${product.name}`}
            title={`${archiveLabel} produto`}
            onClick={onToggleArchive}
          >
            <ArchiveIcon size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  )
}

export default ProductPage
