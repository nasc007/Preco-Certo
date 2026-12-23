import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { ShoppingListService } from '../../application/services/shopping-list-service'
import { CatalogService } from '../../application/services/catalog-service'
import { DexieCategoryRepository } from '../repositories/dexie-category-repository'
import { DexieProductRepository } from '../repositories/dexie-product-repository'
import { DexieStoreRepository } from '../repositories/dexie-store-repository'
import { createUuidV4 } from '../../shared/utils/uuid'
import { DexieShoppingListRepository } from '../repositories/dexie-shopping-list-repository'
import { PriceCertoDatabase } from './database'

describe('shopping list persistence', () => {
  let database: PriceCertoDatabase
  let catalog: CatalogService
  let lists: ShoppingListService

  beforeEach(() => {
    database = new PriceCertoDatabase(`preco-certo-lists-test-${createUuidV4()}`)
    catalog = new CatalogService(
      new DexieProductRepository(database),
      new DexieCategoryRepository(database),
      new DexieStoreRepository(database),
    )
    lists = new ShoppingListService(new DexieShoppingListRepository(database))
  })

  afterEach(async () => {
    await database.delete()
  })

  it('creates, edits, searches, archives and reopens multiple lists', async () => {
    const weekly = await lists.create({ name: 'Compra da semana' })
    await lists.create({ name: 'Farmácia' })

    expect(await lists.list()).toHaveLength(2)
    expect((await lists.list({ search: 'semana' })).map(({ name }) => name)).toEqual([
      'Compra da semana',
    ])

    await lists.update(weekly.id, { name: 'Compra mensal' })
    await lists.archive(weekly.id, true)
    expect(await lists.list({ status: 'archived' })).toHaveLength(1)
    await lists.archive(weekly.id, false)

    await lists.markUsed(weekly.id)
    expect((await lists.list())[0]?.id).toBe(weekly.id)
  })

  it('adds catalog presentations and standalone items, updates and removes them', async () => {
    const product = await catalog.createProduct({
      name: 'Café Marca X',
      brand: 'Marca X',
      presentations: [
        { packageQuantity: 250, packageUnit: 'g' },
        { packageQuantity: 500, packageUnit: 'g' },
      ],
    })
    const list = await lists.create({ name: 'Lista de teste' })

    await lists.addItem(list.id, {
      productId: product.id,
      presentationId: product.presentations[1].id,
      description: 'Café Marca X — Marca X',
      brandSnapshot: 'Marca X',
      presentationLabelSnapshot: '500 g',
      presentationQuantitySnapshot: 500,
      presentationUnitSnapshot: 'g',
      plannedQuantity: 2,
      plannedUnit: 'pacote',
    })
    await lists.addItem(list.id, {
      description: 'Pão francês',
      plannedQuantity: 10,
      plannedUnit: 'unidade',
    })

    const opened = await lists.getById(list.id)
    expect(opened?.items).toHaveLength(2)
    expect(opened?.items[0].presentationLabelSnapshot).toBe('500 g')
    expect(opened?.items[1].description).toBe('Pão francês')

    const standalone = opened!.items[1]
    await lists.updateItem(list.id, standalone.id, {
      description: 'Pão francês fresco',
      plannedQuantity: 12,
      plannedUnit: 'unidade',
    })
    await lists.setItemChecked(list.id, standalone.id, true)
    expect((await lists.getById(list.id))?.items[1].checked).toBe(true)

    await lists.moveItem(list.id, standalone.id, 'up')
    const reordered = (await lists.getById(list.id))?.items
    expect(reordered?.[0].id).toBe(standalone.id)

    await lists.removeItem(list.id, standalone.id)
    expect((await lists.getById(list.id))?.items).toHaveLength(1)
  })

  it('validates item quantities and does not create catalog or purchase records', async () => {
    const list = await lists.create({ name: 'Lista válida' })

    await expect(
      Promise.resolve().then(() => lists.addItem(list.id, {
        description: 'Item',
        plannedQuantity: 0,
        plannedUnit: 'unidade',
      })),
    ).rejects.toThrow()

    await lists.addItem(list.id, {
      description: 'Item válido',
      plannedQuantity: 1,
      plannedUnit: 'unidade',
    })
    // Item avulso não cria produto: só os produtos comuns prontos existem.
    expect((await catalog.listProducts()).every((p) => p.brand === undefined)).toBe(true)
    expect(await database.purchases.count()).toBe(0)
    expect(await database.purchaseItems.count()).toBe(0)
  })

  it('keeps list data after closing and reopening IndexedDB', async () => {
    const list = await lists.create({ name: 'Persistente' })
    await lists.addItem(list.id, {
      description: 'Leite',
      plannedQuantity: 2,
      plannedUnit: 'l',
    })
    const databaseName = database.name
    database.close()

    const reopened = new PriceCertoDatabase(databaseName)
    try {
      const reopenedLists = new ShoppingListService(new DexieShoppingListRepository(reopened))
      const saved = await reopenedLists.getById(list.id)
      expect(saved?.list.name).toBe('Persistente')
      expect(saved?.items[0].description).toBe('Leite')
    } finally {
      await reopened.delete()
    }
  })

  it('preserves existing lists through migration to version 3', async () => {
    const databaseName = `preco-certo-list-migration-${createUuidV4()}`
    const legacy = new Dexie(databaseName)
    legacy.version(1).stores({
      products: 'id,name',
      productPresentations: 'id,productId',
      categories: 'id,name',
      stores: 'id,name',
    })
    legacy.version(2).stores({
      products: 'id,name,isArchived',
      productPresentations: 'id,productId,isArchived',
      categories: 'id,name,isArchived',
      stores: 'id,name,isArchived',
    })
    await legacy.open()
    await legacy.table('products').add({
      id: 'legacy-product',
      name: 'Produto legado',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      isArchived: false,
    })
    legacy.close()

    const upgraded = new PriceCertoDatabase(databaseName)
    try {
      await upgraded.open()
      expect(upgraded.verno).toBe(7)
      expect(await upgraded.products.get('legacy-product')).toMatchObject({
        id: 'legacy-product',
        isArchived: false,
      })
    } finally {
      await upgraded.delete()
    }
  })
})
