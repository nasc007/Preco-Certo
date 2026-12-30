import type { ShoppingListRepository } from '../../application/ports/list-repositories'
import type {
  ListFromPurchaseResult,
  ListImportResult,
  Product,
  ProductPresentation,
  ShoppingList,
  ShoppingListDraft,
  ShoppingListFilters,
  ShoppingListItem,
  ShoppingListItemDraft,
} from '../../domain/entities/catalog'
import {
  mercadoProductName,
  uniqueImportedListName,
  type ParsedMercadoFile,
} from '../../domain/services/list-export'
import { listItemDraftsFromPurchase } from '../../domain/services/purchase-prices'
import {
  getPresentationLabel,
  normalizeSearchText,
  PurchaseNotFoundError,
  ShoppingListNotFoundError,
} from '../../domain/validation/catalog'
import { createUuidV4 } from '../../shared/utils/uuid'
import { database, type PriceCertoDatabase } from '../db/database'

function makeId(): string {
  return createUuidV4()
}

export class DexieShoppingListRepository implements ShoppingListRepository {
  private readonly db: PriceCertoDatabase

  constructor(db: PriceCertoDatabase = database) {
    this.db = db
  }

  async list(filters: ShoppingListFilters = {}): Promise<ShoppingList[]> {
    const status = filters.status ?? 'active'
    const search = normalizeSearchText(filters.search ?? '')
    const lists = await this.db.shoppingLists.toArray()

    return lists
      .filter((list) => {
        if (status === 'active' && list.isArchived) return false
        if (status === 'archived' && !list.isArchived) return false
        return !search || normalizeSearchText(list.name).includes(search)
      })
      .sort((left, right) => {
        const leftDate = left.lastUsedAt ?? left.updatedAt
        const rightDate = right.lastUsedAt ?? right.updatedAt
        return rightDate.localeCompare(leftDate)
      })
  }

  async getById(id: string): Promise<{ list: ShoppingList; items: ShoppingListItem[] } | undefined> {
    const list = await this.db.shoppingLists.get(id)
    if (!list) return undefined
    const items = await this.db.shoppingListItems
      .where('listId')
      .equals(id)
      .toArray()
    return {
      list,
      items: items
        .filter((item) => !item.isArchived)
        .sort((left, right) => left.sortOrder - right.sortOrder),
    }
  }

  async create(draft: ShoppingListDraft): Promise<ShoppingList> {
    const now = new Date().toISOString()
    const list: ShoppingList = {
      id: makeId(),
      name: draft.name,
      createdAt: now,
      updatedAt: now,
      lastUsedAt: now,
      isArchived: false,
    }
    await this.db.shoppingLists.add(list)
    return list
  }

  async update(id: string, draft: ShoppingListDraft): Promise<ShoppingList> {
    const current = await this.db.shoppingLists.get(id)
    if (!current) throw new ShoppingListNotFoundError()
    const now = new Date().toISOString()
    await this.db.shoppingLists.update(id, {
      name: draft.name,
      updatedAt: now,
      lastUsedAt: now,
    })
    const updated = await this.db.shoppingLists.get(id)
    if (!updated) throw new ShoppingListNotFoundError()
    return updated
  }

  async setArchived(id: string, archived: boolean): Promise<ShoppingList> {
    const current = await this.db.shoppingLists.get(id)
    if (!current) throw new ShoppingListNotFoundError()
    const now = new Date().toISOString()
    await this.db.shoppingLists.update(id, {
      isArchived: archived,
      archivedAt: archived ? now : undefined,
      completedAt: archived ? now : undefined,
      updatedAt: now,
    })
    const updated = await this.db.shoppingLists.get(id)
    if (!updated) throw new ShoppingListNotFoundError()
    return updated
  }

  async markUsed(id: string): Promise<ShoppingList> {
    const current = await this.db.shoppingLists.get(id)
    if (!current) throw new ShoppingListNotFoundError()
    const now = new Date().toISOString()
    await this.db.shoppingLists.update(id, { lastUsedAt: now, updatedAt: current.updatedAt })
    const updated = await this.db.shoppingLists.get(id)
    if (!updated) throw new ShoppingListNotFoundError()
    return updated
  }

  async addItem(listId: string, draft: ShoppingListItemDraft): Promise<ShoppingListItem> {
    return this.db.transaction(
      'rw',
      this.db.shoppingLists,
      this.db.shoppingListItems,
      this.db.products,
      this.db.productPresentations,
      async () => {
        const list = await this.db.shoppingLists.get(listId)
        if (!list) throw new ShoppingListNotFoundError()

        if (draft.productId) {
          const product = await this.db.products.get(draft.productId)
          if (!product) throw new ShoppingListNotFoundError('Produto')
          if (draft.presentationId) {
            const presentation = await this.db.productPresentations.get(draft.presentationId)
            if (!presentation || presentation.productId !== draft.productId) {
              throw new ShoppingListNotFoundError('Apresentação')
            }
          }
        }

        const items = await this.db.shoppingListItems.where('listId').equals(listId).toArray()
        const maxOrder = items.reduce((max, item) => Math.max(max, item.sortOrder), -1)
        const now = new Date().toISOString()
        const item: ShoppingListItem = {
          id: makeId(),
          listId,
          ...(draft.productId ? { productId: draft.productId } : {}),
          ...(draft.presentationId ? { presentationId: draft.presentationId } : {}),
          description: draft.description,
          ...(draft.brandSnapshot ? { brandSnapshot: draft.brandSnapshot } : {}),
          ...(draft.presentationLabelSnapshot ? { presentationLabelSnapshot: draft.presentationLabelSnapshot } : {}),
          ...(draft.presentationQuantitySnapshot !== undefined
            ? { presentationQuantitySnapshot: draft.presentationQuantitySnapshot }
            : {}),
          ...(draft.presentationUnitSnapshot ? { presentationUnitSnapshot: draft.presentationUnitSnapshot } : {}),
          plannedQuantity: draft.plannedQuantity,
          plannedUnit: draft.plannedUnit,
          ...(draft.notes ? { notes: draft.notes } : {}),
          checked: false,
          sortOrder: maxOrder + 1,
          createdAt: now,
          updatedAt: now,
          isArchived: false,
        }
        await this.db.shoppingListItems.add(item)
        await this.db.shoppingLists.update(listId, { updatedAt: now })
        return item
      },
    )
  }

  async updateItem(
    listId: string,
    itemId: string,
    draft: ShoppingListItemDraft,
  ): Promise<ShoppingListItem> {
    return this.db.transaction(
      'rw',
      this.db.shoppingLists,
      this.db.shoppingListItems,
      this.db.products,
      this.db.productPresentations,
      async () => {
        const item = await this.db.shoppingListItems.get(itemId)
        if (!item || item.listId !== listId) throw new ShoppingListNotFoundError('Item da lista')
        if (draft.productId) {
          const product = await this.db.products.get(draft.productId)
          if (!product) throw new ShoppingListNotFoundError('Produto')
          if (draft.presentationId) {
            const presentation = await this.db.productPresentations.get(draft.presentationId)
            if (!presentation || presentation.productId !== draft.productId) {
              throw new ShoppingListNotFoundError('Apresentação')
            }
          }
        }
        const now = new Date().toISOString()
        await this.db.shoppingListItems.update(itemId, {
          productId: draft.productId,
          presentationId: draft.presentationId,
          description: draft.description,
          brandSnapshot: draft.brandSnapshot,
          presentationLabelSnapshot: draft.presentationLabelSnapshot,
          presentationQuantitySnapshot: draft.presentationQuantitySnapshot,
          presentationUnitSnapshot: draft.presentationUnitSnapshot,
          plannedQuantity: draft.plannedQuantity,
          plannedUnit: draft.plannedUnit,
          notes: draft.notes,
          updatedAt: now,
        })
        await this.db.shoppingLists.update(listId, { updatedAt: now })
        const updated = await this.db.shoppingListItems.get(itemId)
        if (!updated) throw new ShoppingListNotFoundError('Item da lista')
        return updated
      },
    )
  }

  async setItemChecked(listId: string, itemId: string, checked: boolean): Promise<ShoppingListItem> {
    const item = await this.db.shoppingListItems.get(itemId)
    if (!item || item.listId !== listId) throw new ShoppingListNotFoundError('Item da lista')
    const now = new Date().toISOString()
    await this.db.transaction('rw', this.db.shoppingListItems, this.db.shoppingLists, async () => {
      await this.db.shoppingListItems.update(itemId, { checked, updatedAt: now })
      await this.db.shoppingLists.update(listId, { updatedAt: now })
    })
    const updated = await this.db.shoppingListItems.get(itemId)
    if (!updated) throw new ShoppingListNotFoundError('Item da lista')
    return updated
  }

  async removeItem(listId: string, itemId: string): Promise<void> {
    const item = await this.db.shoppingListItems.get(itemId)
    if (!item || item.listId !== listId) throw new ShoppingListNotFoundError('Item da lista')
    const now = new Date().toISOString()
    await this.db.transaction('rw', this.db.shoppingListItems, this.db.shoppingLists, async () => {
      await this.db.shoppingListItems.update(itemId, {
        isArchived: true,
        archivedAt: now,
        updatedAt: now,
      })
      await this.db.shoppingLists.update(listId, { updatedAt: now })
    })
  }

  async moveItem(listId: string, itemId: string, direction: 'up' | 'down'): Promise<void> {
    await this.db.transaction('rw', this.db.shoppingListItems, this.db.shoppingLists, async () => {
      const items = await this.db.shoppingListItems
        .where('listId')
        .equals(listId)
        .toArray()
      const active = items
        .filter((item) => !item.isArchived)
        .sort((left, right) => left.sortOrder - right.sortOrder)
      const index = active.findIndex((item) => item.id === itemId)
      if (index < 0) throw new ShoppingListNotFoundError('Item da lista')
      const targetIndex = direction === 'up' ? index - 1 : index + 1
      if (targetIndex < 0 || targetIndex >= active.length) return
      const current = active[index]
      const target = active[targetIndex]
      await this.db.shoppingListItems.update(current.id, { sortOrder: target.sortOrder })
      await this.db.shoppingListItems.update(target.id, { sortOrder: current.sortOrder })
      await this.db.shoppingLists.update(listId, { updatedAt: new Date().toISOString() })
    })
  }

  async createFromPurchase(
    purchaseId: string,
    name: string,
  ): Promise<ListFromPurchaseResult> {
    return this.db.transaction(
      'rw',
      [
        this.db.shoppingLists,
        this.db.shoppingListItems,
        this.db.products,
        this.db.productPresentations,
        this.db.purchases,
        this.db.purchaseItems,
      ],
      async () => {
        const purchase = await this.db.purchases.get(purchaseId)
        if (!purchase) throw new PurchaseNotFoundError()
        const purchaseItems = (
          await this.db.purchaseItems.where('purchaseId').equals(purchaseId).toArray()
        ).sort((left, right) => left.sortOrder - right.sortOrder)
        if (purchaseItems.length === 0) {
          throw new PurchaseNotFoundError('Itens da compra')
        }

        // Toque repetido (ou repetir com o mesmo nome) não duplica a lista.
        const existing = (await this.db.shoppingLists.toArray()).find(
          (list) =>
            !list.isArchived &&
            list.sourcePurchaseId === purchaseId &&
            normalizeSearchText(list.name) === normalizeSearchText(name),
        )
        const drafts = listItemDraftsFromPurchase({ purchase, items: purchaseItems })
        if (existing) {
          const existingItems = await this.db.shoppingListItems
            .where('listId')
            .equals(existing.id)
            .toArray()
          const active = existingItems.filter((item) => !item.isArchived)
          return {
            list: existing,
            itemCount: active.length,
            linkedItemCount: active.filter((item) => item.productId).length,
            standaloneItemCount: active.filter((item) => !item.productId).length,
            alreadyExisted: true,
          }
        }

        const now = new Date().toISOString()
        const list: ShoppingList = {
          id: makeId(),
          name,
          sourcePurchaseId: purchaseId,
          createdAt: now,
          updatedAt: now,
          lastUsedAt: now,
          isArchived: false,
        }
        await this.db.shoppingLists.add(list)

        const items: ShoppingListItem[] = []
        for (const [index, draft] of drafts.entries()) {
          // Produto/apresentação que sumiu da base vira item avulso,
          // mantendo descrição e apresentação anotadas da compra.
          let productId = draft.productId
          let presentationId = draft.presentationId
          if (productId) {
            const product = await this.db.products.get(productId)
            const presentation = presentationId
              ? await this.db.productPresentations.get(presentationId)
              : undefined
            if (!product || !presentation || presentation.productId !== product.id) {
              productId = undefined
              presentationId = undefined
            }
          }
          items.push({
            id: makeId(),
            listId: list.id,
            ...(productId ? { productId } : {}),
            ...(presentationId ? { presentationId } : {}),
            description: draft.description,
            ...(draft.brandSnapshot ? { brandSnapshot: draft.brandSnapshot } : {}),
            ...(draft.presentationLabelSnapshot
              ? { presentationLabelSnapshot: draft.presentationLabelSnapshot }
              : {}),
            ...(draft.presentationQuantitySnapshot !== undefined
              ? { presentationQuantitySnapshot: draft.presentationQuantitySnapshot }
              : {}),
            ...(draft.presentationUnitSnapshot
              ? { presentationUnitSnapshot: draft.presentationUnitSnapshot }
              : {}),
            plannedQuantity: draft.plannedQuantity,
            plannedUnit: draft.plannedUnit,
            checked: false,
            sortOrder: index,
            createdAt: now,
            updatedAt: now,
            isArchived: false,
          })
        }
        await this.db.shoppingListItems.bulkAdd(items)
        return {
          list,
          itemCount: items.length,
          linkedItemCount: items.filter((item) => item.productId).length,
          standaloneItemCount: items.filter((item) => !item.productId).length,
          alreadyExisted: false,
        }
      },
    )
  }

  async importMercadoList(parsed: ParsedMercadoFile): Promise<ListImportResult> {
    return this.db.transaction(
      'rw',
      this.db.shoppingLists,
      this.db.shoppingListItems,
      this.db.products,
      this.db.productPresentations,
      async () => {
        const now = new Date().toISOString()
        const [existingLists, existingProducts, existingPresentations] = await Promise.all([
          this.db.shoppingLists.toArray(),
          this.db.products.toArray(),
          this.db.productPresentations.toArray(),
        ])

        const list: ShoppingList = {
          id: makeId(),
          name: uniqueImportedListName(
            parsed.listName,
            existingLists.map((entry) => entry.name),
          ),
          createdAt: now,
          updatedAt: now,
          lastUsedAt: now,
          isArchived: false,
        }
        await this.db.shoppingLists.add(list)

        const productsByKey = new Map<string, Product>()
        for (const product of existingProducts) {
          const key = `${normalizeSearchText(product.name)}|${normalizeSearchText(product.brand ?? '')}`
          if (!productsByKey.has(key)) productsByKey.set(key, product)
        }
        const presentationsByKey = new Map<string, ProductPresentation>()
        for (const presentation of existingPresentations) {
          const key = `${presentation.productId}|${presentation.packageQuantity}|${presentation.packageUnit}`
          if (!presentationsByKey.has(key)) presentationsByKey.set(key, presentation)
        }

        let createdProductCount = 0
        let reusedProductCount = 0
        let createdPresentationCount = 0
        const countedReusedProducts = new Set<string>()
        const items: ShoppingListItem[] = []

        for (const [index, mercadoItem] of parsed.items.entries()) {
          let productId: string | undefined
          let presentationId: string | undefined

          // Só vira item de catálogo quando o arquivo traz a apresentação;
          // sem ela, é item avulso (não polui o catálogo).
          if (mercadoItem.presentationQuantity !== undefined && mercadoItem.presentationUnit) {
            const productName = mercadoProductName(mercadoItem)
            const productKey = `${normalizeSearchText(productName)}|${normalizeSearchText(mercadoItem.brand ?? '')}`
            let product = productsByKey.get(productKey)
            if (!product) {
              product = {
                id: makeId(),
                name: productName,
                ...(mercadoItem.brand ? { brand: mercadoItem.brand } : {}),
                createdAt: now,
                updatedAt: now,
                isArchived: false,
              }
              await this.db.products.add(product)
              productsByKey.set(productKey, product)
              createdProductCount += 1
            } else {
              if (product.isArchived) {
                await this.db.products.update(product.id, {
                  isArchived: false,
                  archivedAt: undefined,
                  updatedAt: now,
                })
                product = { ...product, isArchived: false }
                productsByKey.set(productKey, product)
              }
              if (!countedReusedProducts.has(product.id)) {
                countedReusedProducts.add(product.id)
                reusedProductCount += 1
              }
            }
            productId = product.id

            const presentationKey = `${product.id}|${mercadoItem.presentationQuantity}|${mercadoItem.presentationUnit}`
            let presentation = presentationsByKey.get(presentationKey)
            if (!presentation) {
              presentation = {
                id: makeId(),
                productId: product.id,
                label: getPresentationLabel(
                  mercadoItem.presentationQuantity,
                  mercadoItem.presentationUnit,
                ),
                packageQuantity: mercadoItem.presentationQuantity,
                packageUnit: mercadoItem.presentationUnit,
                createdAt: now,
                updatedAt: now,
                isArchived: false,
              }
              await this.db.productPresentations.add(presentation)
              presentationsByKey.set(presentationKey, presentation)
              createdPresentationCount += 1
            } else if (presentation.isArchived) {
              await this.db.productPresentations.update(presentation.id, {
                isArchived: false,
                archivedAt: undefined,
                updatedAt: now,
              })
              presentation = { ...presentation, isArchived: false }
              presentationsByKey.set(presentationKey, presentation)
            }
            presentationId = presentation.id
          }

          items.push({
            id: makeId(),
            listId: list.id,
            ...(productId ? { productId } : {}),
            ...(presentationId ? { presentationId } : {}),
            description: mercadoItem.description,
            ...(mercadoItem.brand ? { brandSnapshot: mercadoItem.brand } : {}),
            ...(mercadoItem.presentationLabel
              ? { presentationLabelSnapshot: mercadoItem.presentationLabel }
              : {}),
            ...(mercadoItem.presentationQuantity !== undefined
              ? { presentationQuantitySnapshot: mercadoItem.presentationQuantity }
              : {}),
            ...(mercadoItem.presentationUnit
              ? { presentationUnitSnapshot: mercadoItem.presentationUnit }
              : {}),
            plannedQuantity: mercadoItem.quantity,
            plannedUnit: mercadoItem.unit,
            ...(mercadoItem.notes ? { notes: mercadoItem.notes } : {}),
            checked: mercadoItem.checked === true,
            sortOrder: index,
            createdAt: now,
            updatedAt: now,
            isArchived: false,
          })
        }

        await this.db.shoppingListItems.bulkAdd(items)
        return {
          list,
          itemCount: items.length,
          createdProductCount,
          reusedProductCount,
          createdPresentationCount,
        }
      },
    )
  }
}
