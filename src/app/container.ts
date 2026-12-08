import { CatalogService } from '../application/services/catalog-service'
import { DexieCategoryRepository } from '../infrastructure/repositories/dexie-category-repository'
import { DexieProductRepository } from '../infrastructure/repositories/dexie-product-repository'
import { DexieStoreRepository } from '../infrastructure/repositories/dexie-store-repository'
import { ShoppingListService } from '../application/services/shopping-list-service'
import { DexieShoppingListRepository } from '../infrastructure/repositories/dexie-shopping-list-repository'

export const catalogService = new CatalogService(
  new DexieProductRepository(),
  new DexieCategoryRepository(),
  new DexieStoreRepository(),
)

export const shoppingListService = new ShoppingListService(
  new DexieShoppingListRepository(),
)
