import { useMemo, useState, type FormEvent } from 'react'
import { Search } from 'lucide-react'
import FormField from '../../components/FormField'
import InlineNotice from '../../components/InlineNotice'
import Modal from '../../components/Modal'
import Tip from '../../components/Tip'
import type {
  CatalogProduct,
  PackageUnit,
  ShoppingListItem,
  ShoppingListItemDraft,
} from '../../domain/entities/catalog'
import {
  isPackageUnit,
  normalizeSearchText,
  ShoppingListValidationError,
} from '../../domain/validation/catalog'

interface ItemFormProps {
  products: CatalogProduct[]
  item?: ShoppingListItem
  onClose: () => void
  onSave: (draft: ShoppingListItemDraft) => Promise<void>
}

function ItemForm({ products, item, onClose, onSave }: ItemFormProps) {
  // Com produtos já cadastrados (incl. os comuns prontos), começa pela
  // escolha do produto; item avulso continua a um toque.
  const [mode, setMode] = useState<'catalog' | 'standalone'>(
    item?.productId || (!item && products.some((product) => !product.isArchived))
      ? 'catalog'
      : 'standalone',
  )
  const [search, setSearch] = useState('')
  const [selectedProductId, setSelectedProductId] = useState(item?.productId ?? '')
  const [selectedPresentationId, setSelectedPresentationId] = useState(item?.presentationId ?? '')
  const [description, setDescription] = useState(
    item && !item.productId ? item.description : '',
  )
  const [quantity, setQuantity] = useState(
    item ? String(item.plannedQuantity) : '1',
  )
  const [standaloneUnit, setStandaloneUnit] = useState<PackageUnit>(
    item?.plannedUnit && item.plannedUnit !== 'pacote' ? item.plannedUnit : 'unidade',
  )
  const [notes, setNotes] = useState(item?.notes ?? '')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const activeProducts = useMemo(() => {
    const query = normalizeSearchText(search)
    return products
      .filter((product) => !product.isArchived)
      .filter((product) =>
        !query ||
        normalizeSearchText(`${product.name} ${product.brand ?? ''}`).includes(query),
      )
  }, [products, search])

  const selectedProduct = products.find((product) => product.id === selectedProductId)
  const presentations = selectedProduct?.presentations ?? []
  const preservedPresentationAvailable =
    item?.productId === selectedProductId &&
    item.presentationId &&
    item.presentationLabelSnapshot &&
    !presentations.some((presentation) => presentation.id === item.presentationId)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFieldErrors({})
    setFormError('')

    const numericQuantity = Number(quantity.trim().replace(',', '.'))
    const nextErrors: Record<string, string> = {}

    if (!Number.isFinite(numericQuantity) || numericQuantity <= 0 || numericQuantity > 1_000_000) {
      nextErrors.plannedQuantity = 'Informe uma quantidade maior que zero.'
    }

    let draft: ShoppingListItemDraft
    if (mode === 'catalog') {
      if (!selectedProduct) nextErrors.product = 'Selecione um produto.'
      const presentation = presentations.find((entry) => entry.id === selectedPresentationId)
      const preservedPresentation =
        preservedPresentationAvailable && selectedPresentationId === item?.presentationId
          ? item
          : undefined
      if (!presentation && !preservedPresentation) nextErrors.presentation = 'Selecione o tamanho da embalagem.'
      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors(nextErrors)
        return
      }
      draft = {
        productId: selectedProduct!.id,
        presentationId: presentation?.id ?? preservedPresentation!.presentationId,
        description: `${selectedProduct!.name}${selectedProduct!.brand ? ` — ${selectedProduct!.brand}` : ''}`,
        brandSnapshot: selectedProduct!.brand,
        presentationLabelSnapshot: presentation?.label ?? preservedPresentation!.presentationLabelSnapshot,
        presentationQuantitySnapshot:
          presentation?.packageQuantity ?? preservedPresentation!.presentationQuantitySnapshot,
        presentationUnitSnapshot:
          presentation?.packageUnit ?? preservedPresentation!.presentationUnitSnapshot,
        plannedQuantity: numericQuantity,
        plannedUnit: 'pacote',
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      }
    } else {
      const standaloneDescription = description.trim()
      if (!standaloneDescription) nextErrors.description = 'Informe o nome do item.'
      if (!isPackageUnit(standaloneUnit)) nextErrors.plannedUnit = 'Selecione uma unidade válida.'
      if (standaloneUnit === 'unidade' && !Number.isInteger(numericQuantity)) {
        nextErrors.plannedQuantity = 'A quantidade de unidades deve ser inteira.'
      }
      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors(nextErrors)
        return
      }
      draft = {
        description: standaloneDescription,
        plannedQuantity: numericQuantity,
        plannedUnit: standaloneUnit,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      }
    }

    try {
      setSaving(true)
      await onSave(draft)
    } catch (error) {
      if (error instanceof ShoppingListValidationError) {
        setFieldErrors(error.fieldErrors)
      } else {
        setFormError(error instanceof Error ? error.message : 'Não foi possível salvar o item.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={item ? 'Editar item' : 'Adicionar item'}
      description="Escolha um produto já cadastrado ou escreva o item na hora."
      onClose={onClose}
      width="large"
    >
      <form className="space-y-5" onSubmit={handleSubmit} noValidate>
        {formError && <InlineNotice kind="error">{formError}</InlineNotice>}

        <Tip id="item-avulso">
          Não achou o produto na lista? Toque em <strong>Item avulso</strong> e escreva o nome
          dele — não precisa cadastrar antes.
        </Tip>

        <div className="item-type-tabs" role="tablist" aria-label="Tipo de item">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'catalog'}
            className={mode === 'catalog' ? 'item-type-tab-active' : ''}
            onClick={() => {
              setMode('catalog')
              setFieldErrors({})
            }}
          >
            Produto cadastrado
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'standalone'}
            className={mode === 'standalone' ? 'item-type-tab-active' : ''}
            onClick={() => {
              setMode('standalone')
              setFieldErrors({})
            }}
          >
            Item avulso
          </button>
        </div>

        {mode === 'catalog' ? (
          <div className="space-y-4">
            <label className="search-field">
              <Search size={17} aria-hidden="true" />
              <span className="sr-only">Pesquisar produto</span>
              <input
                type="search"
                placeholder="Pesquisar produto"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>

            <FormField label="Produto" htmlFor="shopping-list-product" error={fieldErrors.product}>
              <select
                id="shopping-list-product"
                className="field-control"
                value={selectedProductId}
                onChange={(event) => {
                  setSelectedProductId(event.target.value)
                  setSelectedPresentationId('')
                }}
              >
                <option value="">Selecione um produto</option>
                {activeProducts.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}{product.brand ? ` — ${product.brand}` : ''}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label="Tamanho da embalagem"
              htmlFor="shopping-list-presentation"
              error={fieldErrors.presentation}
            >
              <select
                id="shopping-list-presentation"
                className="field-control"
                value={selectedPresentationId}
                onChange={(event) => setSelectedPresentationId(event.target.value)}
                disabled={!selectedProductId}
              >
                <option value="">Selecione o tamanho</option>
                {presentations.map((presentation) => (
                  <option key={presentation.id} value={presentation.id}>
                    {presentation.label}
                  </option>
                ))}
                {preservedPresentationAvailable && (
                  <option value={item.presentationId!}>
                    {item.presentationLabelSnapshot} (arquivada)
                  </option>
                )}
              </select>
            </FormField>

            {selectedProduct && selectedPresentationId && (
              <div className="selected-item-summary">
                <strong>{selectedProduct.name}</strong>
                {selectedProduct.brand && <span>{selectedProduct.brand}</span>}
                <span>
                  {presentations.find((presentation) => presentation.id === selectedPresentationId)?.label ??
                    (selectedPresentationId === item?.presentationId
                      ? item.presentationLabelSnapshot
                      : '')}
                </span>
              </div>
            )}

            <FormField
              label="Quantidade planejada"
              htmlFor="shopping-list-quantity"
              error={fieldErrors.plannedQuantity}
            >
              <input
                id="shopping-list-quantity"
                className="field-control"
                type="text"
                inputMode="decimal"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder="2"
              />
            </FormField>
            <p className="text-xs leading-5 text-muted">
              Quantos pacotes desse tamanho você quer comprar.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_140px]">
            <FormField label="Descrição do item" htmlFor="standalone-description" error={fieldErrors.description}>
              <input
                id="standalone-description"
                className="field-control"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={160}
                placeholder="Ex.: Pão francês"
              />
            </FormField>
            <FormField
              label="Quantidade"
              htmlFor="shopping-list-quantity"
              error={fieldErrors.plannedQuantity}
            >
              <input
                id="shopping-list-quantity"
                className="field-control"
                type="text"
                inputMode="decimal"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </FormField>
            <FormField
              label="Unidade"
              htmlFor="standalone-unit"
              error={fieldErrors.plannedUnit}
            >
              <select
                id="standalone-unit"
                className="field-control"
                value={standaloneUnit}
                onChange={(event) =>
                  setStandaloneUnit(isPackageUnit(event.target.value) ? event.target.value : 'unidade')
                }
              >
                <option value="unidade">unidade</option>
                <option value="g">g</option>
                <option value="kg">kg</option>
                <option value="ml">ml</option>
                <option value="l">L</option>
              </select>
            </FormField>
          </div>
        )}

        <FormField label="Observação (opcional)" htmlFor="shopping-list-item-notes" error={fieldErrors.notes}>
          <input
            id="shopping-list-item-notes"
            className="field-control"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={500}
            placeholder="Ex.: o da garrafa azul, se tiver"
          />
        </FormField>

        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? 'Salvando...' : item ? 'Salvar alterações' : 'Adicionar item'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default ItemForm
