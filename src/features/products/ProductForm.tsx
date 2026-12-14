import { useState, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import FormField from '../../components/FormField'
import InlineNotice from '../../components/InlineNotice'
import Modal from '../../components/Modal'
import type {
  Category,
  CatalogProduct,
  PackageUnit,
  ProductDraft,
  ProductPresentationDraft,
} from '../../domain/entities/catalog'
import { CatalogValidationError, isPackageUnit } from '../../domain/validation/catalog'
import { createUuidV4 } from '../../shared/utils/uuid'

interface PresentationRow {
  key: string
  id?: string
  packageQuantity: string
  packageUnit: PackageUnit | ''
  barcode: string
}

interface ProductFormProps {
  product?: CatalogProduct
  categories: Category[]
  onClose: () => void
  onSave: (draft: ProductDraft) => Promise<void>
}

function createEmptyPresentation(): PresentationRow {
  return {
    key: createUuidV4(),
    packageQuantity: '',
    packageUnit: '',
    barcode: '',
  }
}

function ProductForm({ product, categories, onClose, onSave }: ProductFormProps) {
  const [name, setName] = useState(product?.name ?? '')
  const [brand, setBrand] = useState(product?.brand ?? '')
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? '')
  const [presentations, setPresentations] = useState<PresentationRow[]>(
    product?.presentations.length
      ? product.presentations.map((presentation) => ({
          key: presentation.id,
          id: presentation.id,
          packageQuantity: String(presentation.packageQuantity),
          packageUnit: presentation.packageUnit,
          barcode: presentation.barcode ?? '',
        }))
      : [createEmptyPresentation()],
  )
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const updatePresentation = (key: string, patch: Partial<PresentationRow>) => {
    setPresentations((current) =>
      current.map((presentation) =>
        presentation.key === key ? { ...presentation, ...patch } : presentation,
      ),
    )
    setFieldErrors((current) => {
      const next = { ...current }
      delete next[`${key}-quantity`]
      delete next[`${key}-unit`]
      delete next[`${key}-barcode`]
      return next
    })
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFieldErrors({})
    setFormError('')

    const nextErrors: Record<string, string> = {}
    const presentationDrafts: ProductPresentationDraft[] = []
    const seenBarcodes = new Set<string>()

    presentations.forEach((presentation) => {
      const hasData =
        presentation.packageQuantity.trim() !== '' ||
        presentation.packageUnit !== '' ||
        presentation.barcode.trim() !== ''
      if (!hasData) return

      const quantity = Number(presentation.packageQuantity.trim().replace(',', '.'))
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000_000) {
        nextErrors[`${presentation.key}-quantity`] = 'Informe um tamanho maior que zero.'
      }
      if (!isPackageUnit(presentation.packageUnit)) {
        nextErrors[`${presentation.key}-unit`] = 'Selecione uma unidade.'
      } else if (presentation.packageUnit === 'unidade' && !Number.isInteger(quantity)) {
        nextErrors[`${presentation.key}-quantity`] = 'A quantidade de unidades deve ser inteira.'
      }
      const barcode = presentation.barcode.trim()
      if (barcode && !/^\d{8,14}$/.test(barcode)) {
        nextErrors[`${presentation.key}-barcode`] = 'Use de 8 a 14 números, sem espaços.'
      } else if (barcode && seenBarcodes.has(barcode)) {
        nextErrors[`${presentation.key}-barcode`] = 'Este código já foi informado neste produto.'
      }
      if (barcode) seenBarcodes.add(barcode)

      if (
        Number.isFinite(quantity) &&
        quantity > 0 &&
        isPackageUnit(presentation.packageUnit) &&
        (!barcode || /^\d{8,14}$/.test(barcode))
      ) {
        presentationDrafts.push({
          ...(presentation.id ? { id: presentation.id } : {}),
          packageQuantity: quantity,
          packageUnit: presentation.packageUnit,
          ...(barcode ? { barcode } : {}),
        })
      }
    })

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors)
      return
    }

    const draft: ProductDraft = {
      name,
      brand,
      categoryId: categoryId || undefined,
      presentations: presentationDrafts,
    }

    try {
      setSaving(true)
      await onSave(draft)
    } catch (error) {
      if (error instanceof CatalogValidationError) {
        setFieldErrors((current) => ({ ...current, ...error.fieldErrors }))
      } else {
        setFormError(error instanceof Error ? error.message : 'Não foi possível salvar o produto.')
      }
    } finally {
      setSaving(false)
    }
  }

  const availableCategories = categories.filter(
    (category) => !category.isArchived || category.id === product?.categoryId,
  )

  return (
    <Modal
      title={product ? 'Editar produto' : 'Novo produto'}
      description="Cadastre o produto comercial e, se desejar, suas diferentes apresentações."
      onClose={onClose}
      width="large"
    >
      <form className="space-y-5" onSubmit={handleSubmit} noValidate>
        {formError && <InlineNotice kind="error">{formError}</InlineNotice>}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Nome do produto" htmlFor="product-name" error={fieldErrors.name}>
            <input
              id="product-name"
              className="field-control"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              autoFocus
              required
              placeholder="Ex.: Café Marca X"
            />
          </FormField>
          <FormField label="Marca (opcional)" htmlFor="product-brand" error={fieldErrors.brand}>
            <input
              id="product-brand"
              className="field-control"
              value={brand}
              onChange={(event) => setBrand(event.target.value)}
              maxLength={80}
              placeholder="Informe a marca"
            />
          </FormField>
        </div>

        <FormField label="Categoria" htmlFor="product-category">
          <select
            id="product-category"
            className="field-control"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            <option value="">Sem categoria</option>
            {availableCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}{category.isArchived ? ' (arquivada)' : ''}
              </option>
            ))}
          </select>
        </FormField>

        <section className="presentation-section" aria-labelledby="presentations-heading">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h3 id="presentations-heading" className="text-sm font-extrabold text-ink">
                Apresentações
              </h3>
              <p className="mt-1 text-[11px] leading-5 text-muted">
                Informe tamanho e unidade. Cada tamanho será salvo separadamente.
              </p>
            </div>
            <button
              type="button"
              className="secondary-button shrink-0"
              disabled={presentations.length >= 30}
              onClick={() => setPresentations((current) => [...current, createEmptyPresentation()])}
            >
              <Plus size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Adicionar</span>
              <span className="sm:hidden">Nova</span>
            </button>
          </div>

          <div className="space-y-3">
            {presentations.map((presentation, index) => (
              <fieldset key={presentation.key} className="presentation-row">
                <legend className="sr-only">Apresentação {index + 1}</legend>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:gap-3">
                  <FormField
                    label={`Tamanho ${index + 1}`}
                    htmlFor={`${presentation.key}-quantity`}
                    error={fieldErrors[`${presentation.key}-quantity`]}
                  >
                    <input
                      id={`${presentation.key}-quantity`}
                      className="field-control"
                      type="text"
                      inputMode="decimal"
                      value={presentation.packageQuantity}
                      onChange={(event) =>
                        updatePresentation(presentation.key, { packageQuantity: event.target.value })
                      }
                      placeholder="250"
                      aria-label={`Tamanho da apresentação ${index + 1}`}
                    />
                  </FormField>
                  <FormField
                    label="Unidade"
                    htmlFor={`${presentation.key}-unit`}
                    error={fieldErrors[`${presentation.key}-unit`]}
                  >
                    <select
                      id={`${presentation.key}-unit`}
                      className="field-control"
                      value={presentation.packageUnit}
                      onChange={(event) =>
                        updatePresentation(presentation.key, {
                          packageUnit: isPackageUnit(event.target.value) ? event.target.value : '',
                        })
                      }
                      aria-label={`Unidade da apresentação ${index + 1}`}
                    >
                      <option value="">Unidade</option>
                      <option value="g">g</option>
                      <option value="kg">kg</option>
                      <option value="ml">ml</option>
                      <option value="l">L</option>
                      <option value="unidade">unidade</option>
                    </select>
                  </FormField>
                  <div className="col-span-2 sm:col-span-1">
                    <FormField
                      label="Código de barras (opcional)"
                      htmlFor={`${presentation.key}-barcode`}
                      error={fieldErrors[`${presentation.key}-barcode`]}
                    >
                      <input
                        id={`${presentation.key}-barcode`}
                        className="field-control"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]{8,14}"
                        maxLength={14}
                        value={presentation.barcode}
                        onChange={(event) =>
                          updatePresentation(presentation.key, { barcode: event.target.value })
                        }
                        placeholder="8 a 14 dígitos"
                        aria-label={`Código de barras da apresentação ${index + 1}`}
                      />
                    </FormField>
                  </div>
                  <button
                    type="button"
                    className="icon-button self-end"
                    aria-label={`Remover apresentação ${index + 1}`}
                    title="Remover apresentação"
                    onClick={() =>
                      setPresentations((current) =>
                        current.filter((item) => item.key !== presentation.key),
                      )
                    }
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              </fieldset>
            ))}
          </div>

          <p className="mt-3 text-[11px] leading-5 text-muted">
            Apresentações removidas de um produto existente são arquivadas, preservando futuras referências.
          </p>
        </section>

        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? 'Salvando…' : product ? 'Salvar alterações' : 'Salvar produto'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default ProductForm
