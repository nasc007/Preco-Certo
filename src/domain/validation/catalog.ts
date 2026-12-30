import type {
  CategoryDraft,
  PackageUnit,
  ProductDraft,
  ProductPresentationDraft,
  PriceObservationDraft,
  PurchaseDraft,
  ShoppingListDraft,
  ShoppingListItemDraft,
  StoreDraft,
} from '../entities/catalog'

export type FieldErrors = Record<string, string>

export class CatalogValidationError extends Error {
  readonly fieldErrors: FieldErrors

  constructor(fieldErrors: FieldErrors) {
    super('Revise os campos destacados.')
    this.name = 'CatalogValidationError'
    this.fieldErrors = fieldErrors
  }
}

export class CatalogNotFoundError extends Error {
  constructor(entityName: string) {
    super(`${entityName} não encontrado. Atualize a tela e tente novamente.`)
    this.name = 'CatalogNotFoundError'
  }
}

export class DuplicateCategoryError extends Error {
  constructor() {
    super('Já existe uma categoria ativa com esse nome.')
    this.name = 'DuplicateCategoryError'
  }
}

const packageUnits: PackageUnit[] = ['g', 'kg', 'ml', 'l', 'unidade']

export function isPackageUnit(value: string): value is PackageUnit {
  return packageUnits.some((unit) => unit === value)
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLocaleLowerCase('pt-BR')
}

function optionalText(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

export function packageLabel(quantity: number, unit: PackageUnit): string {
  const amount = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(quantity)
  const unitLabel = unit === 'l' ? 'L' : unit === 'unidade' ? 'un.' : unit
  return `${amount} ${unitLabel}`
}

export function validateProductDraft(draft: ProductDraft): ProductDraft {
  const fieldErrors: FieldErrors = {}
  const name = draft.name.trim()
  const brand = optionalText(draft.brand)

  if (!name) fieldErrors.name = 'Informe o nome do produto.'
  else if (name.length > 120) fieldErrors.name = 'Use no máximo 120 caracteres.'
  if (brand && brand.length > 80) fieldErrors.brand = 'Use no máximo 80 caracteres.'
  if (draft.presentations.length > 30) {
    fieldErrors.presentations = 'Adicione no máximo 30 apresentações por produto.'
  }

  const presentationErrors: FieldErrors = {}
  const barcodes = new Set<string>()
  const presentations: ProductPresentationDraft[] = draft.presentations.map((presentation, index) => {
    const key = `presentation-${index}`
    const { packageQuantity, packageUnit } = presentation
    const barcode = optionalText(presentation.barcode)

    if (!Number.isFinite(packageQuantity) || packageQuantity <= 0 || packageQuantity > 1_000_000_000) {
      presentationErrors[`${key}-quantity`] = 'Informe uma quantidade maior que zero.'
    }
    if (!packageUnits.includes(packageUnit)) {
      presentationErrors[`${key}-unit`] = 'Selecione uma unidade válida.'
    } else if (packageUnit === 'unidade' && !Number.isInteger(packageQuantity)) {
      presentationErrors[`${key}-quantity`] = 'A quantidade de unidades deve ser inteira.'
    }
    if (barcode && !/^\d{8,14}$/.test(barcode)) {
      presentationErrors[`${key}-barcode`] = 'Use de 8 a 14 números, sem espaços.'
    } else if (barcode && barcodes.has(barcode)) {
      presentationErrors[`${key}-barcode`] = 'Este código já foi informado neste produto.'
    }
    if (barcode) barcodes.add(barcode)

    return {
      ...(presentation.id ? { id: presentation.id } : {}),
      packageQuantity,
      packageUnit,
      ...(barcode ? { barcode } : {}),
    }
  })

  if (Object.keys(fieldErrors).length > 0 || Object.keys(presentationErrors).length > 0) {
    throw new CatalogValidationError({ ...fieldErrors, ...presentationErrors })
  }

  return {
    name,
    ...(brand ? { brand } : {}),
    ...(draft.categoryId ? { categoryId: draft.categoryId } : {}),
    presentations,
  }
}

export function validateCategoryDraft(draft: CategoryDraft): CategoryDraft {
  const name = draft.name.trim()
  if (!name) throw new CatalogValidationError({ name: 'Informe o nome da categoria.' })
  if (name.length > 80) {
    throw new CatalogValidationError({ name: 'Use no máximo 80 caracteres.' })
  }
  return { name }
}

export function validateStoreDraft(draft: StoreDraft): StoreDraft {
  const fieldErrors: FieldErrors = {}
  const name = draft.name.trim()
  const locationLabel = optionalText(draft.locationLabel)
  const notes = optionalText(draft.notes)

  if (!name) fieldErrors.name = 'Informe o nome do supermercado.'
  else if (name.length > 100) fieldErrors.name = 'Use no máximo 100 caracteres.'
  if (locationLabel && locationLabel.length > 100) {
    fieldErrors.locationLabel = 'Use no máximo 100 caracteres.'
  }
  if (notes && notes.length > 500) fieldErrors.notes = 'Use no máximo 500 caracteres.'

  if (Object.keys(fieldErrors).length > 0) throw new CatalogValidationError(fieldErrors)

  return {
    name,
    ...(locationLabel ? { locationLabel } : {}),
    ...(notes ? { notes } : {}),
  }
}

export function getPresentationLabel(quantity: number, unit: PackageUnit): string {
  return packageLabel(quantity, unit)
}

export class ShoppingListValidationError extends Error {
  readonly fieldErrors: FieldErrors

  constructor(fieldErrors: FieldErrors) {
    super('Revise os campos destacados.')
    this.name = 'ShoppingListValidationError'
    this.fieldErrors = fieldErrors
  }
}

export class ShoppingListNotFoundError extends Error {
  constructor(entityName = 'Lista') {
    super(`${entityName} não encontrada. Atualize a tela e tente novamente.`)
    this.name = 'ShoppingListNotFoundError'
  }
}

export function validateShoppingListDraft(draft: ShoppingListDraft): ShoppingListDraft {
  const name = draft.name.trim()
  if (!name) throw new ShoppingListValidationError({ name: 'Informe o nome da lista.' })
  if (name.length > 100) {
    throw new ShoppingListValidationError({ name: 'Use no máximo 100 caracteres.' })
  }
  return { name }
}

export function validateShoppingListItemDraft(draft: ShoppingListItemDraft): ShoppingListItemDraft {
  const fieldErrors: FieldErrors = {}
  const description = draft.description.trim()

  if (!description) fieldErrors.description = 'Informe o nome do item.'
  else if (description.length > 160) {
    fieldErrors.description = 'Use no máximo 160 caracteres.'
  }

  if (!Number.isFinite(draft.plannedQuantity) || draft.plannedQuantity <= 0 || draft.plannedQuantity > 1_000_000) {
    fieldErrors.plannedQuantity = 'Informe uma quantidade maior que zero.'
  }

  const validUnit = draft.plannedUnit === 'pacote' || packageUnits.includes(draft.plannedUnit)
  if (!validUnit) fieldErrors.plannedUnit = 'Selecione uma unidade válida.'
  if (draft.plannedUnit !== 'pacote' && draft.plannedUnit === 'unidade' && !Number.isInteger(draft.plannedQuantity)) {
    fieldErrors.plannedQuantity = 'A quantidade de unidades deve ser inteira.'
  }

  if (draft.productId && !draft.presentationId) {
    fieldErrors.presentation = 'Selecione uma apresentação.'
  }

  const notes = optionalText(draft.notes)
  if (notes && notes.length > 500) fieldErrors.notes = 'Use no máximo 500 caracteres.'

  if (Object.keys(fieldErrors).length > 0) {
    throw new ShoppingListValidationError(fieldErrors)
  }

  return {
    ...draft,
    description,
    ...(notes ? { notes } : { notes: undefined }),
  }
}

export function parsePriceInputToCents(value: string): number | undefined {
  let normalized = value.trim().replace(/^\s*R\$\s*/i, '').replace(/\s/g, '')
  if (!normalized) return undefined

  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.')
  } else if (normalized.includes(',')) {
    normalized = normalized.replace(',', '.')
  }

  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return undefined
  const amount = Number(normalized)
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) return undefined
  return Math.round(amount * 100)
}

export function validatePriceObservationDraft(
  draft: PriceObservationDraft,
): PriceObservationDraft {
  const fieldErrors: FieldErrors = {}
  const observedAt = draft.observedAt.trim()
  const notes = optionalText(draft.notes)

  if (!draft.productId) fieldErrors.productId = 'Selecione um produto.'
  if (!draft.presentationId) fieldErrors.presentationId = 'Selecione uma apresentação.'
  if (!draft.storeId) fieldErrors.storeId = 'Selecione um supermercado.'
  if (!Number.isSafeInteger(draft.priceCents) || draft.priceCents <= 0) {
    fieldErrors.priceCents = 'Informe um preço maior que zero, com até duas casas decimais.'
  }
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(observedAt) ||
    Number.isNaN(Date.parse(`${observedAt}T00:00:00.000Z`)) ||
    new Date(`${observedAt}T00:00:00.000Z`).toISOString().slice(0, 10) !== observedAt
  ) {
    fieldErrors.observedAt = 'Informe uma data válida.'
  } else if (observedAt > new Date().toISOString().slice(0, 10)) {
    fieldErrors.observedAt = 'A data do preço não pode estar no futuro.'
  }
  if (notes && notes.length > 500) fieldErrors.notes = 'Use no máximo 500 caracteres.'
  if (Object.keys(fieldErrors).length > 0) {
    throw new CatalogValidationError(fieldErrors)
  }

  return {
    ...draft,
    observedAt,
    ...(notes ? { notes } : {}),
  }
}

export class PurchaseValidationError extends Error {
  readonly fieldErrors: FieldErrors
  constructor(fieldErrors: FieldErrors) {
    super('Revise os campos destacados.')
    this.name = 'PurchaseValidationError'
    this.fieldErrors = fieldErrors
  }
}

export class PurchaseNotFoundError extends Error {
  constructor(entityName = 'Compra') {
    super(`${entityName} não encontrada. Atualize a tela e tente novamente.`)
    this.name = 'PurchaseNotFoundError'
  }
}

export function validatePurchaseDraft(draft: PurchaseDraft): PurchaseDraft {
  const fieldErrors: FieldErrors = {}
  const notes = optionalText(draft.notes)
  const newListName = optionalText(draft.newListName)

  if (!draft.storeId) fieldErrors.storeId = 'Selecione o supermercado.'
  const purchasedAt = draft.purchasedAt?.trim() ?? ''
  if (!purchasedAt || Number.isNaN(Date.parse(purchasedAt))) {
    fieldErrors.purchasedAt = 'Informe a data e a hora da compra.'
  } else if (Date.parse(purchasedAt) > Date.now() + 60_000) {
    fieldErrors.purchasedAt = 'A data da compra não pode estar no futuro.'
  }
  if (notes && notes.length > 500) fieldErrors.notes = 'Use no máximo 500 caracteres.'
  if (
    draft.discountCents !== undefined &&
    (!Number.isSafeInteger(draft.discountCents) || draft.discountCents < 0)
  ) {
    fieldErrors.discount = 'Informe um desconto válido.'
  }
  if (draft.nfceKey !== undefined && !/^\d{44}$/.test(draft.nfceKey)) {
    fieldErrors.nfceKey = 'A chave da NFC-e deve ter 44 números.'
  }
  if (!draft.items || draft.items.length === 0) {
    fieldErrors.items = 'Marque ao menos um item como comprado.'
  }
  if (draft.transferRemainingToNewList && (!draft.remainingItems || draft.remainingItems.length === 0)) {
    fieldErrors.remainingItems = 'Não há itens pendentes para transferir.'
  }
  if (newListName && newListName.length > 100) {
    fieldErrors.newListName = 'Use no máximo 100 caracteres.'
  }

  const items = (draft.items ?? []).map((item, index) => {
    const key = `item-${index}`
    const description = item.description?.trim() ?? ''
    if (!description) fieldErrors[`${key}-description`] = 'Informe o nome do item.'
    else if (description.length > 160) fieldErrors[`${key}-description`] = 'Use no máximo 160 caracteres.'
    if (!Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > 1_000_000) {
      fieldErrors[`${key}-quantity`] = 'Informe uma quantidade maior que zero.'
    }
    const validUnit = item.unit === 'pacote' || packageUnits.includes(item.unit)
    if (!validUnit) fieldErrors[`${key}-unit`] = 'Selecione uma unidade válida.'
    if (item.unit === 'unidade' && !Number.isInteger(item.quantity)) {
      fieldErrors[`${key}-quantity`] = 'A quantidade de unidades deve ser inteira.'
    }
    if (!Number.isSafeInteger(item.unitPriceCents) || item.unitPriceCents <= 0) {
      fieldErrors[`${key}-price`] = 'Informe o preço pago, maior que zero.'
    }
    if (item.productId && !item.presentationId) {
      fieldErrors[`${key}-presentation`] = 'Selecione uma apresentação.'
    }
    return { ...item, description }
  })

  let remainingItems = draft.remainingItems
  if (remainingItems && remainingItems.length > 0) {
    try {
      remainingItems = remainingItems.map((item) => validateShoppingListItemDraft(item))
    } catch (error) {
      if (error instanceof ShoppingListValidationError) {
        Object.assign(fieldErrors, error.fieldErrors)
      } else throw error
    }
  }

  if (Object.keys(fieldErrors).length > 0) throw new PurchaseValidationError(fieldErrors)

  return {
    ...draft,
    purchasedAt: new Date(purchasedAt).toISOString(),
    ...(notes ? { notes } : { notes: undefined }),
    items,
    ...(remainingItems ? { remainingItems } : {}),
    ...(newListName ? { newListName } : {}),
  }
}
