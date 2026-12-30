import { CatalogService } from '../application/services/catalog-service'
import { DexieCategoryRepository } from '../infrastructure/repositories/dexie-category-repository'
import { DexieProductRepository } from '../infrastructure/repositories/dexie-product-repository'
import { DexieStoreRepository } from '../infrastructure/repositories/dexie-store-repository'
import { ShoppingListService } from '../application/services/shopping-list-service'
import { DexieShoppingListRepository } from '../infrastructure/repositories/dexie-shopping-list-repository'
import { DexiePriceRepository } from '../infrastructure/repositories/dexie-price-repository'
import { PriceService } from '../application/services/price-service'
import { DexiePurchaseRepository } from '../infrastructure/repositories/dexie-purchase-repository'
import { PurchaseService } from '../application/services/purchase-service'
import { ListTransferService } from '../application/services/list-transfer-service'
import { BackupService } from '../application/services/backup-service'
import { database } from '../infrastructure/db/database'

export const catalogService = new CatalogService(
  new DexieProductRepository(),
  new DexieCategoryRepository(),
  new DexieStoreRepository(),
)

export const shoppingListService = new ShoppingListService(
  new DexieShoppingListRepository(),
)

const purchaseRepository = new DexiePurchaseRepository()

export const priceService = new PriceService(new DexiePriceRepository(), purchaseRepository)

export const purchaseService = new PurchaseService(purchaseRepository)

export const listTransferService = new ListTransferService(
  new DexieShoppingListRepository(),
  new DexiePriceRepository(),
)

export const backupService = new BackupService(database)
