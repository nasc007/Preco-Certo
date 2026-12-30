import type { PurchaseRepository } from '../../application/ports/purchase-repositories'
import type {
  PriceObservation,
  Purchase,
  PurchaseDraft,
  PurchaseItem,
  PurchaseItemDraft,
  PurchaseResult,
  PurchaseWithItems,
  ShoppingList,
  ShoppingListItem,
} from '../../domain/entities/catalog'
import { CatalogNotFoundError, PurchaseNotFoundError } from '../../domain/validation/catalog'
import { createUuidV4 } from '../../shared/utils/uuid'
import { database, type PriceCertoDatabase } from '../db/database'

function subtotalCents(item: PurchaseItemDraft): number {
  return Math.round(item.quantity * item.unitPriceCents)
}

export class DexiePurchaseRepository implements PurchaseRepository {
  private readonly db: PriceCertoDatabase

  constructor(db: PriceCertoDatabase = database) {
    this.db = db
  }

  async list(): Promise<PurchaseWithItems[]> {
    const [purchases, items] = await Promise.all([
      this.db.purchases.toArray(),
      this.db.purchaseItems.toArray(),
    ])
    const itemsByPurchase = new Map<string, PurchaseItem[]>()
    for (const item of items) {
      const group = itemsByPurchase.get(item.purchaseId) ?? []
      group.push(item)
      itemsByPurchase.set(item.purchaseId, group)
    }
    return purchases
      .sort((left, right) => right.purchasedAt.localeCompare(left.purchasedAt))
      .map((purchase) => ({
        purchase,
        items: (itemsByPurchase.get(purchase.id) ?? []).sort(
          (left, right) => left.sortOrder - right.sortOrder,
        ),
      }))
  }

  async getById(id: string): Promise<PurchaseWithItems | undefined> {
    const purchase = await this.db.purchases.get(id)
    if (!purchase) return undefined
    const items = await this.db.purchaseItems.where('purchaseId').equals(id).toArray()
    return { purchase, items: items.sort((left, right) => left.sortOrder - right.sortOrder) }
  }

  async create(draft: PurchaseDraft): Promise<PurchaseResult> {
    return this.save(undefined, draft)
  }

  async update(id: string, draft: PurchaseDraft): Promise<PurchaseResult> {
    return this.save(id, draft)
  }

  async remove(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.purchases, this.db.purchaseItems, async () => {
      const purchase = await this.db.purchases.get(id)
      if (!purchase) throw new PurchaseNotFoundError()
      await this.db.purchaseItems.where('purchaseId').equals(id).delete()
      await this.db.purchases.delete(id)
    })
  }

  private async save(existingId: string | undefined, draft: PurchaseDraft): Promise<PurchaseResult> {
    return this.db.transaction(
      'rw',
      [
        this.db.purchases,
        this.db.purchaseItems,
        this.db.stores,
        this.db.products,
        this.db.productPresentations,
        this.db.priceObservations,
        this.db.shoppingLists,
        this.db.shoppingListItems,
      ],
      async () => {
        const now = new Date().toISOString()
        const existing = existingId ? await this.db.purchases.get(existingId) : undefined
        if (existingId && !existing) throw new PurchaseNotFoundError()

        const store = await this.db.stores.get(draft.storeId)
        if (!store) throw new CatalogNotFoundError('Supermercado')

        let sourceList: ShoppingList | undefined
        if (draft.sourceListId) {
          sourceList = await this.db.shoppingLists.get(draft.sourceListId)
          if (!sourceList) throw new PurchaseNotFoundError('Lista de origem')
        }

        const purchaseId = existing?.id ?? createUuidV4()
        const items: PurchaseItem[] = []
        let recordedPriceObservationCount = 0

        for (const [index, itemDraft] of draft.items.entries()) {
          let brandSnapshot = itemDraft.brandSnapshot
          let presentationLabelSnapshot = itemDraft.presentationLabelSnapshot
          let presentationQuantitySnapshot = itemDraft.presentationQuantitySnapshot
          let presentationUnitSnapshot = itemDraft.presentationUnitSnapshot

          if (itemDraft.productId) {
            const product = await this.db.products.get(itemDraft.productId)
            if (!product) throw new CatalogNotFoundError('Produto')
            const presentation = itemDraft.presentationId
              ? await this.db.productPresentations.get(itemDraft.presentationId)
              : undefined
            if (!presentation || presentation.productId !== product.id) {
              throw new CatalogNotFoundError('Apresentação')
            }
            brandSnapshot = brandSnapshot ?? product.brand
            presentationLabelSnapshot = presentationLabelSnapshot ?? presentation.label
            presentationQuantitySnapshot =
              presentationQuantitySnapshot ?? presentation.packageQuantity
            presentationUnitSnapshot = presentationUnitSnapshot ?? presentation.packageUnit

            // Opt-in: aproveitar o preço pago como observação de preço.
            // Observação não é despesa e não é duplicada se já existir uma
            // idêntica (produto/apresentação/mercado/preço/data).
            if (itemDraft.recordPriceObservation) {
              const observedAt = draft.purchasedAt.slice(0, 10)
              const duplicates = await this.db.priceObservations
                .where('presentationId')
                .equals(presentation.id)
                .toArray()
              const alreadyRecorded = duplicates.some(
                (observation) =>
                  observation.storeId === store.id &&
                  observation.priceCents === itemDraft.unitPriceCents &&
                  observation.observedAt === observedAt,
              )
              if (!alreadyRecorded) {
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
                  priceCents: itemDraft.unitPriceCents,
                  observedAt,
                  createdAt: now,
                  updatedAt: now,
                }
                await this.db.priceObservations.add(observation)
                recordedPriceObservationCount += 1
              }
            }
          }

          items.push({
            id: createUuidV4(),
            purchaseId,
            ...(itemDraft.productId ? { productId: itemDraft.productId } : {}),
            ...(itemDraft.presentationId ? { presentationId: itemDraft.presentationId } : {}),
            ...(itemDraft.sourceListItemId
              ? { sourceListItemId: itemDraft.sourceListItemId }
              : {}),
            description: itemDraft.description,
            ...(brandSnapshot ? { brandSnapshot } : {}),
            ...(presentationLabelSnapshot ? { presentationLabelSnapshot } : {}),
            ...(presentationQuantitySnapshot !== undefined
              ? { presentationQuantitySnapshot }
              : {}),
            ...(presentationUnitSnapshot ? { presentationUnitSnapshot } : {}),
            quantity: itemDraft.quantity,
            unit: itemDraft.unit,
            unitPriceCents: itemDraft.unitPriceCents,
            subtotalCents: subtotalCents(itemDraft),
            sortOrder: index,
            createdAt: now,
            updatedAt: now,
          })
        }

        const purchase: Purchase = {
          id: purchaseId,
          storeId: store.id,
          storeNameSnapshot: store.name,
          ...(sourceList
            ? { sourceListId: sourceList.id, sourceListNameSnapshot: sourceList.name }
            : {}),
          purchasedAt: draft.purchasedAt,
          totalCents: Math.max(
            0,
            items.reduce((sum, item) => sum + item.subtotalCents, 0) -
              (draft.discountCents ?? 0),
          ),
          ...(draft.discountCents ? { discountCents: draft.discountCents } : {}),
          ...(draft.paymentMethod ? { paymentMethod: draft.paymentMethod } : {}),
          ...(draft.nfceKey ? { nfceKey: draft.nfceKey } : {}),
          ...(draft.notes ? { notes: draft.notes } : {}),
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        }

        if (existing) {
          await this.db.purchaseItems.where('purchaseId').equals(purchaseId).delete()
          await this.db.purchases.put(purchase)
        } else {
          await this.db.purchases.add(purchase)
        }
        await this.db.purchaseItems.bulkAdd(items)

        // Transferência opcional dos itens que ficaram faltando para uma
        // nova lista. A lista de origem não é alterada.
        let transferredList: ShoppingList | undefined
        if (
          !existing &&
          draft.transferRemainingToNewList &&
          draft.remainingItems &&
          draft.remainingItems.length > 0
        ) {
          transferredList = {
            id: createUuidV4(),
            name:
              draft.newListName?.trim() ||
              (sourceList ? `Pendências de ${sourceList.name}` : 'Pendências da compra'),
            createdAt: now,
            updatedAt: now,
            lastUsedAt: now,
            isArchived: false,
          }
          await this.db.shoppingLists.add(transferredList)
          const transferredItems: ShoppingListItem[] = draft.remainingItems.map(
            (itemDraft, index) => ({
              id: createUuidV4(),
              listId: transferredList!.id,
              ...(itemDraft.productId ? { productId: itemDraft.productId } : {}),
              ...(itemDraft.presentationId ? { presentationId: itemDraft.presentationId } : {}),
              description: itemDraft.description,
              ...(itemDraft.brandSnapshot ? { brandSnapshot: itemDraft.brandSnapshot } : {}),
              ...(itemDraft.presentationLabelSnapshot
                ? { presentationLabelSnapshot: itemDraft.presentationLabelSnapshot }
                : {}),
              ...(itemDraft.presentationQuantitySnapshot !== undefined
                ? { presentationQuantitySnapshot: itemDraft.presentationQuantitySnapshot }
                : {}),
              ...(itemDraft.presentationUnitSnapshot
                ? { presentationUnitSnapshot: itemDraft.presentationUnitSnapshot }
                : {}),
              plannedQuantity: itemDraft.plannedQuantity,
              plannedUnit: itemDraft.plannedUnit,
              checked: false,
              sortOrder: index,
              createdAt: now,
              updatedAt: now,
              isArchived: false,
            }),
          )
          await this.db.shoppingListItems.bulkAdd(transferredItems)
        }

        return {
          purchase,
          items,
          ...(transferredList ? { transferredList } : {}),
          recordedPriceObservationCount,
        }
      },
    )
  }
}
