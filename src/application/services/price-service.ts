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
import {
  mergePriceObservations,
  observationsFromPurchases,
  summarizePurchasePrices,
  type PurchasePriceSummary,
} from '../../domain/services/purchase-prices'
import { validatePriceObservationDraft } from '../../domain/validation/catalog'
import type { PriceRepository } from '../ports/price-repository'
import type { PurchaseRepository } from '../ports/purchase-repositories'

export class PriceService {
  private readonly repository: PriceRepository
  private readonly purchases?: PurchaseRepository

  constructor(repository: PriceRepository, purchases?: PurchaseRepository) {
    this.repository = repository
    this.purchases = purchases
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

  /**
   * Observações anotadas + preços reais pagos em compras (inclusive as
   * lançadas da nota, mesmo antigas ou sem o opt-in de observação).
   * Observação não é gasto; serve só para comparar.
   */
  private async allObservations(productId?: string): Promise<PriceObservation[]> {
    const recorded = await this.repository.list(productId)
    if (!this.purchases) return recorded
    const fromPurchases = observationsFromPurchases(await this.purchases.list())
      .filter((observation) => !productId || observation.productId === productId)
    return mergePriceObservations(recorded, fromPurchases)
  }

  /** Quantos itens de compra entram na comparação e quantos faltam vincular. */
  async purchasePriceSummary(): Promise<PurchasePriceSummary> {
    if (!this.purchases) {
      return { linkedItemCount: 0, unlinkedItemCount: 0, unlinkedDescriptions: [] }
    }
    return summarizePurchasePrices(await this.purchases.list())
  }

  async compareProduct(
    productId: string,
    packageUnit: PackageUnit,
    activeStoreIds?: string[],
  ): Promise<PriceComparison | undefined> {
    const observations = await this.allObservations(productId)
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
    const observations = await this.allObservations()
    return compareShoppingListPrices(items, observations, stores, splitStoreIds)
  }
}
