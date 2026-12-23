import type {
  Category,
  CategoryDraft,
  CatalogProduct,
  Product,
  ProductDraft,
  ProductFilters,
  RecordStatus,
  Store,
  StoreDraft,
  StoreFilters,
} from '../../domain/entities/catalog'
import {
  validateCategoryDraft,
  validateProductDraft,
  validateStoreDraft,
} from '../../domain/validation/catalog'
import type {
  CategoryRepository,
  ProductRepository,
  StoreRepository,
} from '../ports/catalog-repositories'

export class CatalogService {
  private readonly products: ProductRepository
  private readonly categories: CategoryRepository
  private readonly stores: StoreRepository

  constructor(
    products: ProductRepository,
    categories: CategoryRepository,
    stores: StoreRepository,
  ) {
    this.products = products
    this.categories = categories
    this.stores = stores
  }

  listProducts(filters?: ProductFilters): Promise<CatalogProduct[]> {
    return this.products.list(filters)
  }

  getProduct(id: string): Promise<CatalogProduct | undefined> {
    return this.products.getById(id)
  }

  async createProduct(draft: ProductDraft): Promise<CatalogProduct> {
    return this.products.create(validateProductDraft(draft))
  }

  async updateProduct(id: string, draft: ProductDraft): Promise<CatalogProduct> {
    return this.products.update(id, validateProductDraft(draft))
  }

  archiveProduct(id: string, archived: boolean): Promise<Product> {
    return this.products.setArchived(id, archived)
  }

  listCategories(status: RecordStatus = 'active'): Promise<Category[]> {
    return this.categories.list(status)
  }

  async createCategory(draft: CategoryDraft): Promise<Category> {
    return this.categories.create(validateCategoryDraft(draft))
  }

  async updateCategory(id: string, draft: CategoryDraft): Promise<Category> {
    return this.categories.update(id, validateCategoryDraft(draft))
  }

  archiveCategory(id: string, archived: boolean): Promise<Category> {
    return this.categories.setArchived(id, archived)
  }

  deleteCategory(id: string, moveProductsToCategoryId?: string): Promise<void> {
    return this.categories.delete(id, moveProductsToCategoryId)
  }

  listStores(filters?: StoreFilters): Promise<Store[]> {
    return this.stores.list(filters)
  }

  async createStore(draft: StoreDraft): Promise<Store> {
    return this.stores.create(validateStoreDraft(draft))
  }

  async updateStore(id: string, draft: StoreDraft): Promise<Store> {
    return this.stores.update(id, validateStoreDraft(draft))
  }

  archiveStore(id: string, archived: boolean): Promise<Store> {
    return this.stores.setArchived(id, archived)
  }
}
