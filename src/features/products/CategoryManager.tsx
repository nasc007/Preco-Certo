import { useState } from 'react'
import { Archive, ArchiveRestore, Pencil, Plus, Search, Tag, Trash2 } from 'lucide-react'
import EmptyState from '../../components/EmptyState'
import InlineNotice from '../../components/InlineNotice'
import Modal from '../../components/Modal'
import { catalogService } from '../../app/container'
import type { CatalogProduct, Category, RecordStatus } from '../../domain/entities/catalog'
import { normalizeSearchText } from '../../domain/validation/catalog'
import CategoryForm from './CategoryForm'

export type CategoryNotice = { kind: 'success' | 'error'; text: string }

const statusLabels: RecordStatus[] = ['active', 'archived', 'all']

interface CategoryManagerProps {
  categories: Category[]
  products: CatalogProduct[]
  loading: boolean
  onReload: () => Promise<void>
  onNotice: (notice: CategoryNotice | null) => void
}

export default function CategoryManager({
  categories,
  products,
  loading,
  onReload,
  onNotice,
}: CategoryManagerProps) {
  const [status, setStatus] = useState<RecordStatus>('active')
  const [search, setSearch] = useState('')
  const [categoryToEdit, setCategoryToEdit] = useState<Category | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null)

  const filteredCategories = categories.filter((category) => {
    if (status === 'active' && category.isArchived) return false
    if (status === 'archived' && !category.isArchived) return false
    if (search && !normalizeSearchText(category.name).includes(normalizeSearchText(search))) return false
    return true
  })

  const saveCategory = async (draft: { name: string }) => {
    const editing = categoryToEdit !== null
    if (categoryToEdit) {
      await catalogService.updateCategory(categoryToEdit.id, draft)
    } else {
      await catalogService.createCategory(draft)
    }
    setShowForm(false)
    setCategoryToEdit(null)
    onNotice({ kind: 'success', text: editing ? 'Categoria atualizada.' : 'Categoria cadastrada.' })
    await onReload()
  }

  const toggleArchive = async (category: Category) => {
    const nextArchived = !category.isArchived
    const usageCount = products.filter((product) => product.categoryId === category.id).length
    const referenceNotice =
      usageCount > 0
        ? ` ${usageCount} ${usageCount === 1 ? 'produto continuará associado' : 'produtos continuarão associados'} a ela.`
        : ''
    const action = nextArchived ? 'arquivar' : 'reativar'

    if (!window.confirm(`Deseja ${action} a categoria “${category.name}”?${referenceNotice}`)) return

    try {
      await catalogService.archiveCategory(category.id, nextArchived)
      onNotice({
        kind: 'success',
        text: nextArchived
          ? 'Categoria arquivada; as associações com produtos foram preservadas.'
          : 'Categoria reativada.',
      })
      await onReload()
    } catch (error) {
      onNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Não foi possível atualizar a categoria.',
      })
    }
  }

  const deleteCategory = async (moveProductsToCategoryId?: string) => {
    if (!categoryToDelete) return
    const name = categoryToDelete.name
    await catalogService.deleteCategory(categoryToDelete.id, moveProductsToCategoryId)
    setCategoryToDelete(null)
    onNotice({ kind: 'success', text: `Categoria “${name}” excluída.` })
    await onReload()
  }

  return (
    <section aria-label="Categorias de produtos">
      <div className="filter-toolbar">
        <label className="search-field">
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Buscar categoria</span>
          <input
            type="search"
            placeholder="Buscar categoria"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <select
          aria-label="Filtrar categorias por situação"
          className="filter-control"
          value={status}
          onChange={(event) => setStatus(event.target.value as RecordStatus)}
        >
          {statusLabels.map((value) => (
            <option key={value} value={value}>
              {value === 'active' ? 'Ativas' : value === 'archived' ? 'Arquivadas' : 'Todas'}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="secondary-button"
          onClick={() => {
            setCategoryToEdit(null)
            setShowForm(true)
          }}
        >
          <Plus size={16} aria-hidden="true" />
          Nova categoria
        </button>
      </div>

      {loading ? (
        <p className="loading-message" role="status">Carregando categorias…</p>
      ) : filteredCategories.length === 0 ? (
        <EmptyState
          icon={Tag}
          title={categories.length === 0 ? 'Nenhuma categoria cadastrada' : 'Nenhuma categoria encontrada'}
          description={
            categories.length === 0
              ? 'Crie categorias para agrupar produtos do seu catálogo.'
              : 'Tente outra busca ou altere o filtro de situação.'
          }
        />
      ) : (
        <div className="category-list">
          {filteredCategories.map((category) => {
            const linkedProducts = products.filter((product) => product.categoryId === category.id).length
            const ArchiveIcon = category.isArchived ? ArchiveRestore : Archive

            return (
              <article
                className={`category-row ${category.isArchived ? 'catalog-card-archived' : ''}`}
                key={category.id}
              >
                <span className="catalog-card-icon catalog-card-icon-category">
                  <Tag size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-sm font-bold text-ink">{category.name}</h2>
                    {category.isArchived && <span className="status-pill status-pill-archived">Arquivada</span>}
                  </div>
                  <p className="mt-1 text-[11px] text-muted">
                    {linkedProducts} {linkedProducts === 1 ? 'produto associado' : 'produtos associados'}
                  </p>
                </div>
                <button
                  type="button"
                  className="icon-button icon-button-small"
                  aria-label={`Editar categoria ${category.name}`}
                  onClick={() => {
                    setCategoryToEdit(category)
                    setShowForm(true)
                  }}
                >
                  <Pencil size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button icon-button-small"
                  aria-label={`${category.isArchived ? 'Reativar' : 'Arquivar'} categoria ${category.name}`}
                  onClick={() => void toggleArchive(category)}
                >
                  <ArchiveIcon size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button icon-button-small"
                  aria-label={`Excluir categoria ${category.name}`}
                  title="Excluir categoria"
                  onClick={() => setCategoryToDelete(category)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </article>
            )
          })}
        </div>
      )}

      {categoryToDelete && (
        <DeleteCategoryModal
          category={categoryToDelete}
          productCount={products.filter((product) => product.categoryId === categoryToDelete.id).length}
          otherCategories={categories.filter(
            (category) => category.id !== categoryToDelete.id && !category.isArchived,
          )}
          onClose={() => setCategoryToDelete(null)}
          onDelete={deleteCategory}
        />
      )}

      {showForm && (
        <CategoryForm
          key={categoryToEdit?.id ?? 'new-category'}
          category={categoryToEdit ?? undefined}
          onClose={() => {
            setShowForm(false)
            setCategoryToEdit(null)
          }}
          onSave={saveCategory}
        />
      )}
    </section>
  )
}


interface DeleteCategoryModalProps {
  category: Category
  productCount: number
  otherCategories: Category[]
  onClose: () => void
  onDelete: (moveProductsToCategoryId?: string) => Promise<void>
}

function DeleteCategoryModal({
  category,
  productCount,
  otherCategories,
  onClose,
  onDelete,
}: DeleteCategoryModalProps) {
  const [destination, setDestination] = useState<'none' | 'move'>('none')
  const [targetId, setTargetId] = useState(otherCategories[0]?.id ?? '')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)

  const handleDelete = async () => {
    setError('')
    try {
      setDeleting(true)
      await onDelete(destination === 'move' && targetId ? targetId : undefined)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível excluir a categoria.')
      setDeleting(false)
    }
  }

  return (
    <Modal
      title={`Excluir categoria “${category.name}”?`}
      description={
        productCount === 0
          ? 'Esta categoria não tem produtos. A exclusão não pode ser desfeita.'
          : `${productCount} ${productCount === 1 ? 'produto está' : 'produtos estão'} nesta categoria. Nenhum produto será apagado — escolha o que fazer com ${productCount === 1 ? 'ele' : 'eles'}.`
      }
      onClose={onClose}
    >
      <div className="space-y-4">
        {error && <InlineNotice kind="error">{error}</InlineNotice>}
        {productCount > 0 && (
          <fieldset className="space-y-3">
            <legend className="sr-only">Destino dos produtos</legend>
            <label className="flex items-start gap-3 text-sm">
              <input
                type="radio"
                name="delete-category-destination"
                checked={destination === 'none'}
                onChange={() => setDestination('none')}
                className="mt-1"
              />
              <span>Deixar {productCount === 1 ? 'o produto' : 'os produtos'} sem categoria</span>
            </label>
            {otherCategories.length > 0 && (
              <>
                <label className="flex items-start gap-3 text-sm">
                  <input
                    type="radio"
                    name="delete-category-destination"
                    checked={destination === 'move'}
                    onChange={() => setDestination('move')}
                    className="mt-1"
                  />
                  <span>Mover para outra categoria</span>
                </label>
                {destination === 'move' && (
                  <select
                    aria-label="Categoria de destino"
                    className="field-control"
                    value={targetId}
                    onChange={(event) => setTargetId(event.target.value)}
                  >
                    {otherCategories.map((other) => (
                      <option key={other.id} value={other.id}>
                        {other.name}
                      </option>
                    ))}
                  </select>
                )}
              </>
            )}
          </fieldset>
        )}
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={deleting}>
            Cancelar
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={() => void handleDelete()}
            disabled={deleting || (destination === 'move' && !targetId)}
          >
            {deleting ? 'Excluindo…' : 'Excluir categoria'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
