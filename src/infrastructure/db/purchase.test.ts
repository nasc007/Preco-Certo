import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CatalogService } from '../../application/services/catalog-service'
import { PurchaseService } from '../../application/services/purchase-service'
import { ShoppingListService } from '../../application/services/shopping-list-service'
import { DexieCategoryRepository } from '../repositories/dexie-category-repository'
import { DexieProductRepository } from '../repositories/dexie-product-repository'
import { DexiePurchaseRepository } from '../repositories/dexie-purchase-repository'
import { DexieShoppingListRepository } from '../repositories/dexie-shopping-list-repository'
import { DexieStoreRepository } from '../repositories/dexie-store-repository'
import { createUuidV4 } from '../../shared/utils/uuid'
import { PriceCertoDatabase } from './database'

describe('purchase persistence (Etapa 3)', () => {
  let database: PriceCertoDatabase
  let catalog: CatalogService
  let lists: ShoppingListService
  let purchases: PurchaseService

  beforeEach(() => {
    database = new PriceCertoDatabase(`preco-certo-purchases-test-${createUuidV4()}`)
    catalog = new CatalogService(
      new DexieProductRepository(database),
      new DexieCategoryRepository(database),
      new DexieStoreRepository(database),
    )
    lists = new ShoppingListService(new DexieShoppingListRepository(database))
    purchases = new PurchaseService(new DexiePurchaseRepository(database))
  })

  afterEach(async () => {
    await database.delete()
  })

  async function seedCatalog() {
    const store = await catalog.createStore({ name: 'Mercado Central' })
    const product = await catalog.createProduct({
      name: 'Arroz',
      brand: 'Marca X',
      presentations: [{ packageQuantity: 5, packageUnit: 'kg' }],
    })
    return { store, product, presentation: product.presentations[0] }
  }

  it('finalizes a purchase from a list, transfers remaining items and records opted-in prices', async () => {
    const { store, product, presentation } = await seedCatalog()
    const list = await lists.create({ name: 'Compra da semana' })
    const rice = await lists.addItem(list.id, {
      productId: product.id,
      presentationId: presentation.id,
      description: 'Arroz — Marca X',
      brandSnapshot: 'Marca X',
      presentationLabelSnapshot: '5 kg',
      presentationQuantitySnapshot: 5,
      presentationUnitSnapshot: 'kg',
      plannedQuantity: 1,
      plannedUnit: 'pacote',
    })
    await lists.addItem(list.id, {
      description: 'Pão francês',
      plannedQuantity: 10,
      plannedUnit: 'unidade',
    })

    const result = await purchases.finalize({
      storeId: store.id,
      purchasedAt: new Date().toISOString(),
      sourceListId: list.id,
      items: [
        {
          productId: product.id,
          presentationId: presentation.id,
          sourceListItemId: rice.id,
          description: 'Arroz — Marca X',
          quantity: 2,
          unit: 'pacote',
          unitPriceCents: 2490,
          recordPriceObservation: true,
        },
        {
          description: 'Banana',
          quantity: 1.5,
          unit: 'kg',
          unitPriceCents: 799,
        },
      ],
      remainingItems: [
        { description: 'Pão francês', plannedQuantity: 10, plannedUnit: 'unidade' },
      ],
      transferRemainingToNewList: true,
      newListName: 'Pendências da semana',
    })

    // 2 × 2490 + round(1.5 × 799) = 4980 + 1199
    expect(result.purchase.totalCents).toBe(6179)
    expect(result.purchase.storeNameSnapshot).toBe('Mercado Central')
    expect(result.purchase.sourceListNameSnapshot).toBe('Compra da semana')
    expect(result.items).toHaveLength(2)
    expect(result.items[0].presentationLabelSnapshot).toBe('5 kg')
    expect(result.recordedPriceObservationCount).toBe(1)
    expect(await database.priceObservations.count()).toBe(1)

    // Lista de origem intacta; pendência virou uma nova lista.
    expect((await lists.getById(list.id))?.items).toHaveLength(2)
    expect(result.transferredList?.name).toBe('Pendências da semana')
    const transferred = await lists.getById(result.transferredList!.id)
    expect(transferred?.items.map(({ description }) => description)).toEqual(['Pão francês'])

    const saved = await purchases.getById(result.purchase.id)
    expect(saved?.purchase.totalCents).toBe(6179)
    expect(saved?.items.map(({ subtotalCents }) => subtotalCents)).toEqual([4980, 1199])
  })

  it('does not duplicate an identical price observation on a second purchase', async () => {
    const { store, product, presentation } = await seedCatalog()
    const draft = {
      storeId: store.id,
      purchasedAt: new Date().toISOString(),
      items: [
        {
          productId: product.id,
          presentationId: presentation.id,
          description: 'Arroz — Marca X',
          quantity: 1,
          unit: 'pacote' as const,
          unitPriceCents: 2490,
          recordPriceObservation: true,
        },
      ],
    }
    const first = await purchases.finalize(draft)
    const second = await purchases.finalize(draft)
    expect(first.recordedPriceObservationCount).toBe(1)
    expect(second.recordedPriceObservationCount).toBe(0)
    expect(await database.priceObservations.count()).toBe(1)
    // Observação não é despesa: só as duas compras contam.
    const summary = await purchases.dashboard()
    expect(summary.currentMonthTotalCents).toBe(4980)
  })

  it('supports standalone purchases and keeps price observations out of expenses', async () => {
    const { store } = await seedCatalog()
    await purchases.finalize({
      storeId: store.id,
      purchasedAt: new Date().toISOString(),
      notes: 'Compra avulsa',
      items: [{ description: 'Leite', quantity: 3, unit: 'unidade', unitPriceCents: 549 }],
    })
    const summary = await purchases.dashboard()
    expect(summary.currentMonthPurchaseCount).toBe(1)
    expect(summary.currentMonthTotalCents).toBe(1647)
    expect(summary.averageTicketCents).toBe(1647)
    expect(summary.topStore?.storeName).toBe('Mercado Central')
  })

  it('editing and deleting a purchase recalculates dashboard totals', async () => {
    const { store } = await seedCatalog()
    const otherStore = await catalog.createStore({ name: 'Mercado do Bairro' })
    const created = await purchases.finalize({
      storeId: store.id,
      purchasedAt: new Date().toISOString(),
      items: [{ description: 'Café', quantity: 1, unit: 'pacote', unitPriceCents: 1890 }],
    })
    expect((await purchases.dashboard()).currentMonthTotalCents).toBe(1890)

    const corrected = await purchases.update(created.purchase.id, {
      storeId: otherStore.id,
      purchasedAt: created.purchase.purchasedAt,
      items: [
        { description: 'Café', quantity: 2, unit: 'pacote', unitPriceCents: 1790 },
        { description: 'Açúcar', quantity: 1, unit: 'pacote', unitPriceCents: 499 },
      ],
    })
    expect(corrected.purchase.totalCents).toBe(4079)
    expect(corrected.purchase.storeNameSnapshot).toBe('Mercado do Bairro')
    expect(corrected.purchase.createdAt).toBe(created.purchase.createdAt)
    let summary = await purchases.dashboard()
    expect(summary.currentMonthTotalCents).toBe(4079)
    expect(summary.topStore?.storeName).toBe('Mercado do Bairro')
    expect((await purchases.list())[0].items).toHaveLength(2)

    await purchases.remove(created.purchase.id)
    summary = await purchases.dashboard()
    expect(summary.currentMonthTotalCents).toBe(0)
    expect(summary.totalPurchaseCount).toBe(0)
    expect(await purchases.getById(created.purchase.id)).toBeUndefined()
    await expect(purchases.remove(created.purchase.id)).rejects.toThrow()
  })

  it('validates purchases and leaves no partial records on failure', async () => {
    const { store } = await seedCatalog()
    await expect(
      Promise.resolve().then(() =>
        purchases.finalize({
          storeId: store.id,
          purchasedAt: new Date().toISOString(),
          items: [],
        }),
      ),
    ).rejects.toThrow()
    await expect(
      purchases.finalize({
        storeId: 'mercado-inexistente',
        purchasedAt: new Date().toISOString(),
        items: [{ description: 'Item', quantity: 1, unit: 'unidade', unitPriceCents: 100 }],
      }),
    ).rejects.toThrow()
    expect(await database.purchases.count()).toBe(0)
    expect(await database.purchaseItems.count()).toBe(0)
  })

  it('preserves existing data through migration to version 5', async () => {
    const databaseName = `preco-certo-purchase-migration-${createUuidV4()}`
    const legacy = new Dexie(databaseName)
    legacy.version(1).stores({
      products: 'id,name,brand,categoryId,createdAt,updatedAt',
      productPresentations: 'id,productId,barcode,createdAt,updatedAt',
      categories: 'id,name,createdAt,updatedAt',
      stores: 'id,name,locationLabel,createdAt,updatedAt',
    })
    legacy.version(2).stores({
      products: 'id,name,brand,categoryId,isArchived,createdAt,updatedAt',
      productPresentations: 'id,productId,barcode,isArchived,createdAt,updatedAt',
      categories: 'id,name,isArchived,createdAt,updatedAt',
      stores: 'id,name,locationLabel,isArchived,createdAt,updatedAt',
    })
    legacy.version(3).stores({
      shoppingLists: 'id,name,isArchived,lastUsedAt,createdAt,updatedAt',
      shoppingListItems: 'id,listId,productId,presentationId,checked,sortOrder,createdAt,updatedAt',
    })
    legacy.version(4).stores({
      priceObservations: 'id,productId,presentationId,storeId,observedAt,createdAt',
    })
    await legacy.open()
    await legacy.table('stores').add({
      id: 'legacy-store',
      name: 'Mercado Legado',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      isArchived: false,
    })
    await legacy.table('shoppingLists').add({
      id: 'legacy-list',
      name: 'Lista legada',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      isArchived: false,
    })
    legacy.close()

    const upgraded = new PriceCertoDatabase(databaseName)
    try {
      await upgraded.open()
      expect(upgraded.verno).toBe(5)
      expect((await upgraded.stores.get('legacy-store'))?.name).toBe('Mercado Legado')
      expect((await upgraded.shoppingLists.get('legacy-list'))?.name).toBe('Lista legada')
      expect(await upgraded.purchases.count()).toBe(0)
      expect(await upgraded.purchaseItems.count()).toBe(0)
    } finally {
      await upgraded.delete()
    }
  })
})
