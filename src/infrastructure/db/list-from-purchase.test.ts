import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CatalogService } from '../../application/services/catalog-service'
import { PriceService } from '../../application/services/price-service'
import { PurchaseService } from '../../application/services/purchase-service'
import { ShoppingListService } from '../../application/services/shopping-list-service'
import { DexieCategoryRepository } from '../repositories/dexie-category-repository'
import { DexiePriceRepository } from '../repositories/dexie-price-repository'
import { DexieProductRepository } from '../repositories/dexie-product-repository'
import { DexiePurchaseRepository } from '../repositories/dexie-purchase-repository'
import { DexieShoppingListRepository } from '../repositories/dexie-shopping-list-repository'
import { DexieStoreRepository } from '../repositories/dexie-store-repository'
import { createUuidV4 } from '../../shared/utils/uuid'
import { PriceCertoDatabase } from './database'

describe('lista a partir de compra e comparação com preço da nota', () => {
  let database: PriceCertoDatabase
  let catalog: CatalogService
  let lists: ShoppingListService
  let purchases: PurchaseService
  let prices: PriceService

  beforeEach(() => {
    database = new PriceCertoDatabase(`preco-certo-list-from-purchase-${createUuidV4()}`)
    catalog = new CatalogService(
      new DexieProductRepository(database),
      new DexieCategoryRepository(database),
      new DexieStoreRepository(database),
    )
    lists = new ShoppingListService(new DexieShoppingListRepository(database))
    const purchaseRepository = new DexiePurchaseRepository(database)
    purchases = new PurchaseService(purchaseRepository)
    prices = new PriceService(new DexiePriceRepository(database), purchaseRepository)
  })

  afterEach(async () => {
    await database.delete()
  })

  it('cria lista da compra importada, não duplica no toque repetido e compara', async () => {
    const store = await catalog.createStore({ name: 'Mercado da Nota' })
    const otherStore = await catalog.createStore({ name: 'Outro Mercado' })
    const product = await catalog.createProduct({
      name: 'Café',
      presentations: [{ packageQuantity: 500, packageUnit: 'g' }],
    })
    const presentation = product.presentations[0]

    // Compra como a importada da nota, SEM opt-in de observação:
    // mesmo assim o preço real pago tem que entrar na comparação.
    const purchase = await purchases.finalize({
      storeId: store.id,
      purchasedAt: '2026-12-20T15:00:00.000Z',
      notes: 'Lançada da nota fiscal.',
      items: [
        {
          productId: product.id,
          presentationId: presentation.id,
          description: 'Café 500 g',
          quantity: 2,
          unit: 'pacote',
          unitPriceCents: 1890,
        },
        { description: 'Item avulso da nota', quantity: 1, unit: 'unidade', unitPriceCents: 500 },
      ],
    })
    expect(await database.priceObservations.count()).toBe(0)

    const comparison = await prices.compareProduct(product.id, 'g', [store.id, otherStore.id])
    expect(comparison?.latest).toMatchObject({
      priceCents: 1890,
      storeNameSnapshot: 'Mercado da Nota',
      observedAt: '2026-12-20',
    })
    expect(await prices.purchasePriceSummary()).toMatchObject({
      linkedItemCount: 1,
      unlinkedItemCount: 1,
    })

    const created = await lists.createFromPurchase(
      purchase.purchase.id,
      'Compras de Janeiro de 2027',
    )
    expect(created).toMatchObject({
      itemCount: 2,
      linkedItemCount: 1,
      standaloneItemCount: 1,
      alreadyExisted: false,
    })
    expect(created.list.sourcePurchaseId).toBe(purchase.purchase.id)

    const again = await lists.createFromPurchase(
      purchase.purchase.id,
      'Compras de Janeiro de 2027',
    )
    expect(again.alreadyExisted).toBe(true)
    expect(again.list.id).toBe(created.list.id)
    expect(await database.shoppingLists.count()).toBe(1)

    const saved = await lists.getById(created.list.id)
    expect(saved?.items.map(({ description, plannedQuantity, plannedUnit }) => ({
      description,
      plannedQuantity,
      plannedUnit,
    }))).toEqual([
      { description: 'Café 500 g', plannedQuantity: 2, plannedUnit: 'pacote' },
      { description: 'Item avulso da nota', plannedQuantity: 1, plannedUnit: 'unidade' },
    ])
    expect(saved?.items[0].productId).toBe(product.id)
    expect(saved?.items[1].productId).toBeUndefined()

    const listComparison = await prices.compareList(saved!.items, [store, otherStore])
    const estimate = listComparison.estimates.find((entry) => entry.storeId === store.id)
    // 2 pacotes × 1890 pagos na nota; avulso sem preço inventado.
    expect(estimate).toMatchObject({
      estimatedTotalCents: 3780,
      knownItemCount: 1,
      unknownItemCount: 1,
    })
  })
})
