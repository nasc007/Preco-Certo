import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CatalogService } from '../../application/services/catalog-service'
import { DuplicateCategoryError } from '../../domain/validation/catalog'
import { DexieCategoryRepository } from '../repositories/dexie-category-repository'
import { DexieProductRepository } from '../repositories/dexie-product-repository'
import { DexieStoreRepository } from '../repositories/dexie-store-repository'
import { createUuidV4 } from '../../shared/utils/uuid'
import { PriceCertoDatabase } from './database'
import { DEFAULT_PRODUCTS } from './default-products'

describe('local catalog database', () => {
  let database: PriceCertoDatabase
  let service: CatalogService

  beforeEach(() => {
    database = new PriceCertoDatabase(`preco-certo-test-${createUuidV4()}`)
    service = new CatalogService(
      new DexieProductRepository(database),
      new DexieCategoryRepository(database),
      new DexieStoreRepository(database),
    )
  })

  afterEach(async () => {
    await database.delete()
  })

  it('creates, edits and archives products without merging their presentations', async () => {
    const product = await service.createProduct({
      name: 'Café Marca X',
      brand: 'Marca X',
      presentations: [
        { packageQuantity: 250, packageUnit: 'g' },
        { packageQuantity: 500, packageUnit: 'g' },
      ],
    })

    expect(product.presentations.map(({ label }) => label)).toEqual(['250 g', '500 g'])

    const updated = await service.updateProduct(product.id, {
      name: 'Café Marca X Tradicional',
      brand: 'Marca X',
      presentations: [
        ...product.presentations.map(({ id, packageQuantity, packageUnit }) => ({
          id,
          packageQuantity,
          packageUnit,
        })),
        { packageQuantity: 1, packageUnit: 'kg' },
      ],
    })
    expect(updated.presentations).toHaveLength(3)

    await service.archiveProduct(product.id, true)
    // Os produtos comuns prontos continuam ativos; só o criado foi arquivado.
    expect(await service.listProducts({ status: 'active' })).toHaveLength(DEFAULT_PRODUCTS.length)
    expect(await service.listProducts({ status: 'archived' })).toHaveLength(1)
  })

  it('edits and archives categories without removing product references', async () => {
    const category = await service.createCategory({ name: 'Grãos e cereais' })
    const product = await service.createProduct({
      name: 'Arroz',
      categoryId: category.id,
      presentations: [],
    })
    const updatedCategory = await service.updateCategory(category.id, { name: 'Grãos' })
    expect(updatedCategory.name).toBe('Grãos')
    await service.archiveCategory(category.id, true)

    const savedProduct = await service.getProduct(product.id)
    expect(savedProduct?.categoryId).toBe(category.id)
    expect(savedProduct?.category?.isArchived).toBe(true)
    expect((await service.listCategories('active')).map((item) => item.name)).not.toContain('Grãos')
    expect(await service.listCategories('archived')).toHaveLength(1)
  })

  it('prevents duplicate active category names but permits reuse after archiving', async () => {
    const category = await service.createCategory({ name: 'Grãos e cereais' })
    await expect(service.createCategory({ name: '  GRÃOS E CEREAIS  ' })).rejects.toBeInstanceOf(
      DuplicateCategoryError,
    )

    await service.archiveCategory(category.id, true)
    const replacement = await service.createCategory({ name: 'Grãos e cereais' })
    expect(replacement.id).not.toBe(category.id)
  })

  it('searches products by name or brand and filters by category', async () => {
    const category = await service.createCategory({ name: 'Laticínios' })
    await service.createProduct({
      name: 'Queijo Minas',
      brand: 'Fazenda Boa',
      categoryId: category.id,
      presentations: [],
    })
    await service.createProduct({
      name: 'Café',
      brand: 'Marca X',
      presentations: [],
    })

    expect((await service.listProducts({ search: 'queijo minas' })).map(({ name }) => name)).toEqual([
      'Queijo Minas',
    ])
    expect((await service.listProducts({ search: 'MARCA X' })).map(({ name }) => name)).toEqual([
      'Café',
    ])
    expect((await service.listProducts({ categoryId: category.id })).map(({ name }) => name)).toEqual([
      'Queijo Minas',
    ])
  })

  it('creates, edits, searches, archives and restores supermarkets', async () => {
    const store = await service.createStore({
      name: 'Mercado Central',
      locationLabel: 'Centro',
      notes: 'Entrada pela rua principal',
    })
    await service.updateStore(store.id, {
      name: 'Mercado Central',
      locationLabel: 'Bairro Novo',
      notes: 'Estacionamento nos fundos',
    })

    expect((await service.listStores({ search: 'bairro novo' }))[0]).toMatchObject({
      id: store.id,
      locationLabel: 'Bairro Novo',
      notes: 'Estacionamento nos fundos',
    })

    await service.archiveStore(store.id, true)
    expect(await service.listStores({ status: 'active' })).toHaveLength(0)
    expect(await service.listStores({ status: 'archived' })).toHaveLength(1)
    await service.archiveStore(store.id, false)
    expect(await service.listStores({ status: 'active' })).toHaveLength(1)
  })

  it('keeps catalog data available after closing and reopening IndexedDB', async () => {
    await service.createStore({ name: 'Mercado Local' })
    const databaseName = database.name
    database.close()

    const reopened = new PriceCertoDatabase(databaseName)
    try {
      const stores = new DexieStoreRepository(reopened)
      expect((await stores.list())[0]?.name).toBe('Mercado Local')
    } finally {
      await reopened.delete()
    }
  })

  it('migrates version 1 records with an active archival state', async () => {
    const databaseName = `preco-certo-migration-${createUuidV4()}`
    const legacy = new Dexie(databaseName)
    legacy.version(1).stores({
      products: 'id,name,brand,categoryId,createdAt,updatedAt',
      productPresentations: 'id,productId,barcode,createdAt,updatedAt',
      categories: 'id,name,createdAt,updatedAt',
      stores: 'id,name,locationLabel,createdAt,updatedAt',
    })

    await legacy.open()
    await legacy.table('products').add({
      id: 'legacy-product',
      name: 'Produto legado',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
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
