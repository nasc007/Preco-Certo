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
}

export interface ShoppingListFilters {
  search?: string
  status?: RecordStatus
}
