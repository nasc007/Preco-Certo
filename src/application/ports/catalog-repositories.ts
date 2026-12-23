import type {
  CatalogProduct,
  Category,
  CategoryDraft,
  Product,
  ProductDraft,
  ProductFilters,
  RecordStatus,
  Store,
  StoreDraft,
  StoreFilters,
} from '../../domain/entities/catalog'

export interface ProductRepository {
  list(filters?: ProductFilters): Promise<CatalogProduct[]>
  getById(id: string): Promise<CatalogProduct | undefined>
  create(draft: ProductDraft): Promise<CatalogProduct>
  update(id: string, draft: ProductDraft): Promise<CatalogProduct>
  setArchived(id: string, archived: boolean): Promise<Product>
}

export interface CategoryRepository {
  list(status?: RecordStatus): Promise<Category[]>
  getById(id: string): Promise<Category | undefined>
  create(draft: CategoryDraft): Promise<Category>
  update(id: string, draft: CategoryDraft): Promise<Category>
  setArchived(id: string, archived: boolean): Promise<Category>
  delete(id: string, moveProductsToCategoryId?: string): Promise<void>
}

export interface StoreRepository {
  list(filters?: StoreFilters): Promise<Store[]>
  create(draft: StoreDraft): Promise<Store>
  update(id: string, draft: StoreDraft): Promise<Store>
  setArchived(id: string, archived: boolean): Promise<Store>
}
