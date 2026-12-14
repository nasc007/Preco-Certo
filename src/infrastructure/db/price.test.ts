import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { CatalogService } from '../../application/services/catalog-service'
import { PriceService } from '../../application/services/price-service'
import { DexieCategoryRepository } from '../repositories/dexie-category-repository'
import { DexiePriceRepository } from '../repositories/dexie-price-repository'
import { DexieProductRepository } from '../repositories/dexie-product-repository'
import { DexieStoreRepository } from '../repositories/dexie-store-repository'
import { PriceCertoDatabase } from './database'
import { createUuidV4 } from '../../shared/utils/uuid'

describe('local price observations', () => {
  let database: PriceCertoDatabase
  let catalog: CatalogService
  let prices: PriceService

  beforeEach(() => {
    database = new PriceCertoDatabase(`preco-certo-price-test-${createUuidV4()}`)
    catalog = new CatalogService(
      new DexieProductRepository(database),
      new DexieCategoryRepository(database),
      new DexieStoreRepository(database),
    )
    prices = new PriceService(new DexiePriceRepository(database))
  })

  afterEach(async () => {
    await database.delete()
  })

  it('records a price with product, presentation, store and value snapshots', async () => {
    const product = await catalog.createProduct({
      name: 'Café',
      brand: 'Marca A',
      presentations: [{ packageQuantity: 500, packageUnit: 'g' }],
    })
    const store = await catalog.createStore({ name: 'Mercado Local' })
    const observation = await prices.record({
      productId: product.id,
      presentationId: product.presentations[0].id,
      storeId: store.id,
      priceCents: 1599,
      observedAt: new Date().toISOString().slice(0, 10),
      notes: 'Oferta',
    })

    expect(observation).toMatchObject({
      productNameSnapshot: 'Café',
      brandSnapshot: 'Marca A',
      presentationLabelSnapshot: '500 g',
      packageQuantitySnapshot: 500,
      packageUnitSnapshot: 'g',
      storeNameSnapshot: 'Mercado Local',
      priceCents: 1599,
      notes: 'Oferta',
    })
    expect(await prices.list(product.id)).toEqual([observation])
    expect(database.tables.map(({ name }) => name)).not.toContain('purchases')
  })

  it('does not allow a presentation from another product or an archived store', async () => {
    const first = await catalog.createProduct({
      name: 'Produto A',
      presentations: [{ packageQuantity: 1, packageUnit: 'unidade' }],
    })
    const second = await catalog.createProduct({
      name: 'Produto B',
      presentations: [{ packageQuantity: 1, packageUnit: 'unidade' }],
    })
    const store = await catalog.createStore({ name: 'Mercado' })

    await expect(prices.record({
      productId: first.id,
      presentationId: second.presentations[0].id,
      storeId: store.id,
      priceCents: 100,
      observedAt: new Date().toISOString().slice(0, 10),
    })).rejects.toThrow('Apresentação não encontrado')

    await catalog.archiveStore(store.id, true)
    await expect(prices.record({
      productId: first.id,
      presentationId: first.presentations[0].id,
      storeId: store.id,
      priceCents: 100,
      observedAt: new Date().toISOString().slice(0, 10),
    })).rejects.toThrow('Supermercado não encontrado')
  })

  it('adds price observations in version 4 without removing version 3 lists', async () => {
    const name = `preco-certo-v3-migration-${createUuidV4()}`
    const legacy = new Dexie(name)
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
      products: 'id,name,brand,categoryId,isArchived,createdAt,updatedAt',
      productPresentations: 'id,productId,barcode,isArchived,createdAt,updatedAt',
      categories: 'id,name,isArchived,createdAt,updatedAt',
      stores: 'id,name,locationLabel,isArchived,createdAt,updatedAt',
      shoppingLists: 'id,name,isArchived,lastUsedAt,createdAt,updatedAt',
      shoppingListItems: 'id,listId,productId,presentationId,checked,sortOrder,createdAt,updatedAt',
    })
    await legacy.open()
    await legacy.table('products').add({
      id: 'legacy-product',
      name: 'Arroz',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      isArchived: false,
    })
    await legacy.table('productPresentations').add({
      id: 'legacy-presentation',
      productId: 'legacy-product',
      label: '1 kg',
      packageQuantity: 1,
      packageUnit: 'kg',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      isArchived: false,
    })
    await legacy.table('stores').add({
      id: 'legacy-store',
      name: 'Mercado',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      isArchived: false,
    })
    const list = {
      id: 'existing-list',
      name: 'Lista existente',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      isArchived: false,
    }
    await legacy.table('shoppingLists').add(list)
    legacy.close()

    const upgraded = new PriceCertoDatabase(name)
    try {
      await upgraded.open()
      expect(upgraded.verno).toBe(4)
      expect(await upgraded.shoppingLists.get(list.id)).toMatchObject({ name: list.name })
      const service = new PriceService(new DexiePriceRepository(upgraded))
      await service.record({
        productId: 'legacy-product',
        presentationId: 'legacy-presentation',
        storeId: 'legacy-store',
        priceCents: 500,
        observedAt: new Date().toISOString().slice(0, 10),
      })
      expect(await upgraded.priceObservations.count()).toBe(1)
    } finally {
      await upgraded.delete()
    }
  })
})
