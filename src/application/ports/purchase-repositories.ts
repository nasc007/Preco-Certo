import type {
  PurchaseDraft,
  PurchaseResult,
  PurchaseWithItems,
} from '../../domain/entities/catalog'

export interface PurchaseRepository {
  list(): Promise<PurchaseWithItems[]>
  getById(id: string): Promise<PurchaseWithItems | undefined>
  /** Finaliza a compra em transação (compra + itens + transferências/opt-ins). */
  create(draft: PurchaseDraft): Promise<PurchaseResult>
  update(id: string, draft: PurchaseDraft): Promise<PurchaseResult>
  remove(id: string): Promise<void>
}
