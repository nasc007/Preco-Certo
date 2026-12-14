import { useMemo, useState, type FormEvent } from 'react'
import FormField from '../../components/FormField'
import InlineNotice from '../../components/InlineNotice'
import Modal from '../../components/Modal'
import type {
  CatalogProduct,
  Category,
  PackageUnit,
  PriceObservationDraft,
  ProductDraft,
  Store,
} from '../../domain/entities/catalog'
import { parsePriceInputToCents } from '../../domain/validation/catalog'

interface PriceFormProps {
  products: CatalogProduct[]
  categories: Category[]
  stores: Store[]
  initialProductId?: string
  initialPresentationId?: string
  onClose: () => void
  onCreateProduct: (draft: ProductDraft) => Promise<CatalogProduct>
  onSave: (draft: PriceObservationDraft) => Promise<void>
}

function localDate(): string {
  const date = new Date()
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10)
}

function PriceForm({
  products,
  categories,
  stores,
  initialProductId,
  initialPresentationId,
  onClose,
  onCreateProduct,
  onSave,
}: PriceFormProps) {
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [productId, setProductId] = useState(initialProductId ?? '')
  const [presentationId, setPresentationId] = useState(initialPresentationId ?? '')
  const [storeId, setStoreId] = useState('')
  const [price, setPrice] = useState('')
  const [observedAt, setObservedAt] = useState(localDate)
  const [notes, setNotes] = useState('')
  const [search, setSearch] = useState('')
  const [newName, setNewName] = useState('')
  const [newBrand, setNewBrand] = useState('')
  const [newCategoryId, setNewCategoryId] = useState('')
  const [newQuantity, setNewQuantity] = useState('')
  const [newUnit, setNewUnit] = useState<PackageUnit | ''>('')
  const [notice, setNotice] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [saving, setSaving] = useState(false)

  const matchingProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('pt-BR')
    return products
      .filter((product) => !product.isArchived)
      .filter((product) =>
        !query || `${product.name} ${product.brand ?? ''}`.toLocaleLowerCase('pt-BR').includes(query),
      )
  }, [products, search])

  const selectedProduct = products.find((product) => product.id === productId)
  const selectedPresentation = selectedProduct?.presentations.find(
    (presentation) => presentation.id === presentationId,
  )

  const saveNewProduct = async () => {
    setErrorMessage('')
    if (!newName.trim() || !newQuantity || !newUnit) {
      setErrorMessage('Informe nome, tamanho e unidade da apresentação.')
      return
    }
    const quantity = Number(newQuantity.trim().replace(',', '.'))
    if (!Number.isFinite(quantity) || quantity <= 0 ||
      (newUnit === 'unidade' && !Number.isInteger(quantity))) {
      setErrorMessage('Informe um tamanho válido para a apresentação.')
      return
    }
    try {
      setSaving(true)
      const created = await onCreateProduct({
        name: newName,
        brand: newBrand,
        categoryId: newCategoryId || undefined,
        presentations: [{ packageQuantity: quantity, packageUnit: newUnit }],
      })
      setProductId(created.id)
      setPresentationId(created.presentations[0]?.id ?? '')
      setMode('existing')
      setNotice('Produto cadastrado. Agora informe o preço e o supermercado.')
      setNewName('')
      setNewBrand('')
      setNewCategoryId('')
      setNewQuantity('')
      setNewUnit('')
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Não foi possível cadastrar o produto.')
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage('')
    setNotice('')
    const priceCents = parsePriceInputToCents(price)
    if (!selectedProduct || !selectedPresentation || !storeId || !priceCents || !observedAt) {
      setErrorMessage('Selecione produto, apresentação e supermercado; informe preço e data válidos.')
      return
    }
    try {
      setSaving(true)
      await onSave({
        productId,
        presentationId,
        storeId,
        priceCents,
        observedAt,
        notes,
      })
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Não foi possível registrar o preço.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title="Registrar preço"
      description="Um preço observado não é uma compra nem uma despesa."
      onClose={onClose}
      width="large"
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {errorMessage && <InlineNotice kind="error">{errorMessage}</InlineNotice>}
        {notice && <InlineNotice kind="success">{notice}</InlineNotice>}
        {!stores.some((store) => !store.isArchived) && (
          <InlineNotice kind="error">
            Cadastre um supermercado antes de registrar preços.
          </InlineNotice>
        )}

        <div className="item-type-tabs" role="tablist" aria-label="Cadastro do produto">
          <button type="button" role="tab" aria-selected={mode === 'existing'}
            className={mode === 'existing' ? 'item-type-tab-active' : ''}
            onClick={() => setMode('existing')}>
            Produto existente
          </button>
          <button type="button" role="tab" aria-selected={mode === 'new'}
            className={mode === 'new' ? 'item-type-tab-active' : ''}
            onClick={() => setMode('new')}>
            Cadastrar produto novo
          </button>
        </div>

        {mode === 'new' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Nome do produto" htmlFor="price-new-product-name">
              <input id="price-new-product-name" className="field-control" value={newName}
                onChange={(event) => setNewName(event.target.value)} maxLength={120}
                placeholder="Ex.: Café Marca X" />
            </FormField>
            <FormField label="Marca (opcional)" htmlFor="price-new-product-brand">
              <input id="price-new-product-brand" className="field-control" value={newBrand}
                onChange={(event) => setNewBrand(event.target.value)} maxLength={80} />
            </FormField>
            <FormField label="Categoria (opcional)" htmlFor="price-new-product-category">
              <select id="price-new-product-category" className="field-control" value={newCategoryId}
                onChange={(event) => setNewCategoryId(event.target.value)}>
                <option value="">Sem categoria</option>
                {categories.filter((category) => !category.isArchived).map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </select>
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Tamanho" htmlFor="price-new-product-size">
                <input id="price-new-product-size" className="field-control" value={newQuantity}
                  onChange={(event) => setNewQuantity(event.target.value)} inputMode="decimal"
                  placeholder="500" />
              </FormField>
              <FormField label="Unidade" htmlFor="price-new-product-unit">
                <select id="price-new-product-unit" className="field-control" value={newUnit}
                  onChange={(event) => setNewUnit(event.target.value as PackageUnit | '')}>
                  <option value="">Selecione</option>
                  <option value="g">g</option><option value="kg">kg</option>
                  <option value="ml">ml</option><option value="l">L</option>
                  <option value="unidade">unidade</option>
                </select>
              </FormField>
            </div>
            <button type="button" className="secondary-button sm:col-span-2"
              onClick={() => void saveNewProduct()} disabled={saving}>
              {saving ? 'Salvando produto...' : 'Cadastrar produto e apresentação'}
            </button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="search-field sm:col-span-2">
              <span className="sr-only">Pesquisar produto</span>
              <input type="search" placeholder="Pesquisar produto" value={search}
                onChange={(event) => setSearch(event.target.value)} />
            </label>
            <FormField label="Produto" htmlFor="price-product">
              <select id="price-product" className="field-control" value={productId}
                onChange={(event) => {
                  setProductId(event.target.value)
                  setPresentationId('')
                }}>
                <option value="">Selecione um produto</option>
                {matchingProducts.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}{product.brand ? ` — ${product.brand}` : ''}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Apresentação / embalagem" htmlFor="price-presentation">
              <select id="price-presentation" className="field-control" value={presentationId}
                onChange={(event) => setPresentationId(event.target.value)} disabled={!selectedProduct}>
                <option value="">Selecione uma apresentação</option>
                {selectedProduct?.presentations.map((presentation) => (
                  <option key={presentation.id} value={presentation.id}>{presentation.label}</option>
                ))}
              </select>
            </FormField>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Supermercado" htmlFor="price-store">
            <select id="price-store" className="field-control" value={storeId}
              onChange={(event) => setStoreId(event.target.value)}>
              <option value="">Selecione um supermercado</option>
              {stores.filter((store) => !store.isArchived).map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}{store.locationLabel ? ` — ${store.locationLabel}` : ''}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Preço (R$)" htmlFor="price-amount">
            <input id="price-amount" className="field-control" value={price}
              onChange={(event) => setPrice(event.target.value)} inputMode="decimal"
              placeholder="Ex.: 12,50" />
          </FormField>
          <FormField label="Data do preço" htmlFor="price-date">
            <input id="price-date" className="field-control" type="date" value={observedAt}
              onChange={(event) => setObservedAt(event.target.value)} />
          </FormField>
          <FormField label="Observação (opcional)" htmlFor="price-notes">
            <input id="price-notes" className="field-control" value={notes}
              onChange={(event) => setNotes(event.target.value)} maxLength={500}
              placeholder="Ex.: promoção, clube de vantagens" />
          </FormField>
          {selectedPresentation && (
            <p className="text-xs leading-5 text-muted sm:col-span-2">
              A embalagem será salva como {selectedPresentation.label}. Esse registro não entra nos gastos.
            </p>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={saving || mode === 'new' || !stores.some((store) => !store.isArchived)}
          >
            {saving ? 'Registrando...' : 'Salvar preço'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default PriceForm
