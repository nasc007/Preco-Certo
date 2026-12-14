import type { PriceObservation, PriceObservationDraft } from '../../domain/entities/catalog'

export interface PriceRepository {
  list(productId?: string): Promise<PriceObservation[]>
  create(draft: PriceObservationDraft): Promise<PriceObservation>
}
