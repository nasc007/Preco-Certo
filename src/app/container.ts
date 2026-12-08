import { CatalogService } from '../application/services/catalog-service'
import { DexieCategoryRepository } from '../infrastructure/repositories/dexie-category-repository'
import { DexieProductRepository } from '../infrastructure/repositories/dexie-product-repository'
import { DexieStoreRepository } from '../infrastructure/repositories/dexie-store-repository'

export const catalogService = new CatalogService(
  new DexieProductRepository(),
  new DexieCategoryRepository(),
  new DexieStoreRepository(),
)
