import type { PriceRepository } from '../../application/ports/price-repository'
import type { PriceObservation, PriceObservationDraft } from '../../domain/entities/catalog'
import { CatalogNotFoundError } from '../../domain/validation/catalog'
import { createUuidV4 } from '../../shared/utils/uuid'
import { database, type PriceCertoDatabase } from '../db/database'

export class DexiePriceRepository implements PriceRepository {
  private readonly db: PriceCertoDatabase

  constructor(db: PriceCertoDatabase = database) {
    this.db = db
  }

  async list(productId?: string): Promise<PriceObservation[]> {
    const observations = productId
      ? await this.db.priceObservations.where('productId').equals(productId).toArray()
      : await this.db.priceObservations.toArray()
    return observations.sort((left, right) =>
      right.observedAt.localeCompare(left.observedAt) ||
      right.createdAt.localeCompare(left.createdAt),
    )
  }

  async create(draft: PriceObservationDraft): Promise<PriceObservation> {
    return this.db.transaction(
      'rw',
      this.db.priceObservations,
      this.db.products,
      this.db.productPresentations,
      this.db.stores,
      async () => {
        const [product, presentation, store] = await Promise.all([
          this.db.products.get(draft.productId),
          this.db.productPresentations.get(draft.presentationId),
          this.db.stores.get(draft.storeId),
        ])
        if (!product || product.isArchived) throw new CatalogNotFoundError('Produto')
        if (
          !presentation ||
          presentation.isArchived ||
          presentation.productId !== product.id
        ) {
          throw new CatalogNotFoundError('Apresentação')
        }
        if (!store || store.isArchived) throw new CatalogNotFoundError('Supermercado')

        const now = new Date().toISOString()
        const observation: PriceObservation = {
          id: createUuidV4(),
          productId: product.id,
          presentationId: presentation.id,
          storeId: store.id,
          productNameSnapshot: product.name,
          ...(product.brand ? { brandSnapshot: product.brand } : {}),
          presentationLabelSnapshot: presentation.label,
          packageQuantitySnapshot: presentation.packageQuantity,
          packageUnitSnapshot: presentation.packageUnit,
          storeNameSnapshot: store.name,
          priceCents: draft.priceCents,
          observedAt: draft.observedAt,
          ...(draft.notes ? { notes: draft.notes } : {}),
          createdAt: now,
          updatedAt: now,
        }
        await this.db.priceObservations.add(observation)
        return observation
      },
    )
  }
}
