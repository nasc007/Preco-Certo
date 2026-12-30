export type PackageUnit = 'g' | 'kg' | 'ml' | 'l' | 'unidade'

export type RecordStatus = 'active' | 'archived' | 'all'

export interface ArchivableEntity {
  id: string
  createdAt: string
  updatedAt: string
  isArchived: boolean
  archivedAt?: string
}

export interface Category extends ArchivableEntity {
  name: string
}

export interface Product extends ArchivableEntity {
  name: string
  brand?: string
  categoryId?: string
}

export interface ProductPresentation extends ArchivableEntity {
  productId: string
  label: string
  packageQuantity: number
  packageUnit: PackageUnit
  barcode?: string
}

export interface Store extends ArchivableEntity {
  name: string
  locationLabel?: string
  notes?: string
}

export interface ProductPresentationDraft {
  id?: string
  packageQuantity: number
  packageUnit: PackageUnit
  barcode?: string
}

export interface ProductDraft {
  name: string
  brand?: string
  categoryId?: string
  presentations: ProductPresentationDraft[]
}

export interface CategoryDraft {
  name: string
}

export interface StoreDraft {
  name: string
  locationLabel?: string
  notes?: string
}

export interface ProductFilters {
  search?: string
  categoryId?: string
  status?: RecordStatus
}

export interface StoreFilters {
  search?: string
  status?: RecordStatus
}

export interface CatalogProduct extends Product {
  category?: Category
  presentations: ProductPresentation[]
}

export type PlannedUnit = PackageUnit | 'pacote'

export interface ShoppingList extends ArchivableEntity {
  name: string
  lastUsedAt?: string
  completedAt?: string
  /** Compra do histórico que originou esta lista, quando criada dela. */
  sourcePurchaseId?: string
}

export interface ListFromPurchaseResult {
  list: ShoppingList
  itemCount: number
  linkedItemCount: number
  standaloneItemCount: number
  /** true quando a lista já existia (toque repetido não duplica). */
  alreadyExisted: boolean
}

export interface ShoppingListItem extends ArchivableEntity {
  listId: string
  productId?: string
  presentationId?: string
  description: string
  brandSnapshot?: string
  presentationLabelSnapshot?: string
  presentationQuantitySnapshot?: number
  presentationUnitSnapshot?: PackageUnit
  plannedQuantity: number
  plannedUnit: PlannedUnit
  notes?: string
  checked: boolean
  sortOrder: number
}

export interface ShoppingListDraft {
  name: string
}

export interface ShoppingListItemDraft {
  productId?: string
  presentationId?: string
  description: string
  plannedQuantity: number
  plannedUnit: PlannedUnit
  presentationLabelSnapshot?: string
  presentationQuantitySnapshot?: number
  presentationUnitSnapshot?: PackageUnit
  brandSnapshot?: string
  notes?: string
}

export interface ShoppingListFilters {
  search?: string
  status?: RecordStatus
}

export interface PriceObservation {
  id: string
  productId: string
  presentationId: string
  storeId: string
  productNameSnapshot: string
  brandSnapshot?: string
  presentationLabelSnapshot: string
  packageQuantitySnapshot: number
  packageUnitSnapshot: PackageUnit
  storeNameSnapshot: string
  priceCents: number
  observedAt: string
  notes?: string
  createdAt: string
  updatedAt: string
}

export interface PriceObservationDraft {
  productId: string
  presentationId: string
  storeId: string
  priceCents: number
  observedAt: string
  notes?: string
}

export interface PriceComparisonFilters {
  productId: string
}

export interface PriceComparison {
  unitLabel: string
  minimum: PriceObservation
  minimumCentsPerBaseUnit: number
  maximum: PriceObservation
  maximumCentsPerBaseUnit: number
  averageCentsPerBaseUnit: number
  latest: PriceObservation
  latestCentsPerBaseUnit: number
  cheapestStoreId: string
  history: PriceObservation[]
  stores: Array<{
    storeId: string
    storeName: string
    latest: PriceObservation
    centsPerBaseUnit: number
  }>
}

export type PriceFreshness = 'recent' | 'attention' | 'old'

export interface ListStoreEstimate {
  storeId: string
  storeName: string
  estimatedTotalCents: number
  knownItemCount: number
  unknownItemCount: number
  prices: Array<{
    listItemId: string
    itemDescription: string
    estimatedLineCents: number
    observation: PriceObservation
  }>
}

export interface ListComparison {
  estimates: ListStoreEstimate[]
  comparableItemCount: number
  unknownItemCount: number
  potentialSavingsCents: number
  lowestCompleteStoreId?: string
  lowestCompleteStoreName?: string
  split?: {
    storeIds: [string, string]
    estimatedTotalCents: number
    knownItemCount: number
    unknownItemCount: number
    assignments: Array<{
      listItemId: string
      itemDescription: string
      storeId: string
      storeName: string
      estimatedLineCents: number
      observation: PriceObservation
    }>
  }
}

export interface Purchase {
  id: string
  storeId: string
  storeNameSnapshot: string
  sourceListId?: string
  sourceListNameSnapshot?: string
  purchasedAt: string
  totalCents: number
  /** Desconto total da nota (ex.: cupom fiscal); total = itens − desconto. */
  discountCents?: number
  paymentMethod?: string
  /** Chave de acesso da NFC-e lida do QR code da nota, quando houver. */
  nfceKey?: string
  notes?: string
  createdAt: string
  updatedAt: string
}

export interface PurchaseItem {
  id: string
  purchaseId: string
  productId?: string
  presentationId?: string
  sourceListItemId?: string
  description: string
  brandSnapshot?: string
  presentationLabelSnapshot?: string
  presentationQuantitySnapshot?: number
  presentationUnitSnapshot?: PackageUnit
  quantity: number
  unit: PlannedUnit
  unitPriceCents: number
  subtotalCents: number
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface PurchaseItemDraft {
  productId?: string
  presentationId?: string
  sourceListItemId?: string
  description: string
  brandSnapshot?: string
  presentationLabelSnapshot?: string
  presentationQuantitySnapshot?: number
  presentationUnitSnapshot?: PackageUnit
  quantity: number
  unit: PlannedUnit
  unitPriceCents: number
  recordPriceObservation?: boolean
}

export interface PurchaseDraft {
  storeId: string
  purchasedAt: string
  sourceListId?: string
  discountCents?: number
  paymentMethod?: string
  nfceKey?: string
  notes?: string
  items: PurchaseItemDraft[]
  remainingItems?: ShoppingListItemDraft[]
  transferRemainingToNewList?: boolean
  newListName?: string
}

export interface PurchaseWithItems {
  purchase: Purchase
  items: PurchaseItem[]
}

export interface PurchaseResult extends PurchaseWithItems {
  transferredList?: ShoppingList
  recordedPriceObservationCount: number
}

export interface ListImportResult {
  list: ShoppingList
  itemCount: number
  createdProductCount: number
  reusedProductCount: number
  createdPresentationCount: number
}
