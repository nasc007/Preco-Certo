import type {
  ListComparison,
  PackageUnit,
  PriceComparison,
  PriceObservation,
  PriceObservationDraft,
  ShoppingListItem,
  Store,
} from '../../domain/entities/catalog'
import {
  compareProductPrices,
  compareShoppingListPrices,
} from '../../domain/services/price-comparison'
import { validatePriceObservationDraft } from '../../domain/validation/catalog'
import type { PriceRepository } from '../ports/price-repository'

export class PriceService {
  private readonly repository: PriceRepository

  constructor(repository: PriceRepository) {
    this.repository = repository
  }

  list(productId?: string): Promise<PriceObservation[]> {
    return this.repository.list(productId)
  }

  record(draft: PriceObservationDraft): Promise<PriceObservation> {
    return this.repository.create(validatePriceObservationDraft(draft))
  }

  recordFromPurchase(draft: PriceObservationDraft): Promise<PriceObservation> {
    return this.record(draft)
  }

  async compareProduct(
    productId: string,
    packageUnit: PackageUnit,
    activeStoreIds?: string[],
  ): Promise<PriceComparison | undefined> {
    const observations = await this.repository.list(productId)
    const activeStores = activeStoreIds ? new Set(activeStoreIds) : undefined
    return compareProductPrices(
      observations.filter((item) => !activeStores || activeStores.has(item.storeId)),
      packageUnit,
    )
  }

  async compareList(
    items: ShoppingListItem[],
    stores: Store[],
    splitStoreIds?: [string, string],
  ): Promise<ListComparison> {
    const observations = await this.repository.list()
    return compareShoppingListPrices(items, observations, stores, splitStoreIds)
  }
}
