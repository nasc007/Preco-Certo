import type {
  PurchaseDraft,
  PurchaseResult,
  PurchaseWithItems,
} from '../../domain/entities/catalog'
import {
  computeDashboardSummary,
  type DashboardSummary,
} from '../../domain/services/purchase-analytics'
import { validatePurchaseDraft } from '../../domain/validation/catalog'
import type { PurchaseRepository } from '../ports/purchase-repositories'

export class PurchaseService {
  private readonly repository: PurchaseRepository

  constructor(repository: PurchaseRepository) {
    this.repository = repository
  }

  list(): Promise<PurchaseWithItems[]> {
    return this.repository.list()
  }

  getById(id: string): Promise<PurchaseWithItems | undefined> {
    return this.repository.getById(id)
  }

  /** Finaliza uma compra (a partir de uma lista ou avulsa). */
  finalize(draft: PurchaseDraft): Promise<PurchaseResult> {
    return this.repository.create(validatePurchaseDraft(draft))
  }

  update(id: string, draft: PurchaseDraft): Promise<PurchaseResult> {
    return this.repository.update(id, validatePurchaseDraft(draft))
  }

  remove(id: string): Promise<void> {
    return this.repository.remove(id)
  }

  async dashboard(now: Date = new Date()): Promise<DashboardSummary> {
    return computeDashboardSummary(await this.repository.list(), now)
  }
}
