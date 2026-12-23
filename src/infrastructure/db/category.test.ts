import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CatalogService } from '../../application/services/catalog-service'
import { DuplicateCategoryError } from '../../domain/validation/catalog'
import { DexieCategoryRepository } from '../repositories/dexie-category-repository'
import { DexieProductRepository } from '../repositories/dexie-product-repository'
import { DexieStoreRepository } from '../repositories/dexie-store-repository'
import { createUuidV4 } from '../../shared/utils/uuid'
import { PriceCertoDatabase } from './database'
import {
  DEFAULT_CATEGORIES_SEED_KEY,
  DEFAULT_CATEGORY_NAMES,
  seedDefaultCategories,
} from './default-categories'

describe('category management', () => {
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

  it('creates, renames and rejects duplicate names ignoring case and accents', async () => {
    const category = await service.createCategory({ name: 'Teste A' })
    await expect(service.createCategory({ name: 'teste a' })).rejects.toBeInstanceOf(
      DuplicateCategoryError,
    )
    await expect(service.createCategory({ name: 'Téste A' })).rejects.toBeInstanceOf(
      DuplicateCategoryError,
    )

    const renamed = await service.updateCategory(category.id, { name: 'Teste B' })
    expect(renamed.name).toBe('Teste B')
    expect((await service.listCategories()).map((item) => item.name)).toContain('Teste B')
  })

  it('deletes an empty category', async () => {
    const category = await service.createCategory({ name: 'Teste C' })
    await service.deleteCategory(category.id)
    expect((await service.listCategories('all')).map((item) => item.name)).not.toContain('Teste C')
  })

  it('deleting with products can move them to another category', async () => {
    const origin = await service.createCategory({ name: 'Teste D' })
    const target = await service.createCategory({ name: 'Teste E' })
    const product = await service.createProduct({
      name: 'Água',
      categoryId: origin.id,
      presentations: [{ packageQuantity: 500, packageUnit: 'ml' }],
    })

    await service.deleteCategory(origin.id, target.id)

    expect((await service.listCategories()).map((item) => item.name)).not.toContain('Teste D')
    const moved = (await service.listProducts({ status: 'all' })).find(
      (item) => item.id === product.id,
    )
    expect(moved?.categoryId).toBe(target.id)
    expect(moved?.category?.name).toBe('Teste E')
  })

  it('deleting with products can leave them without category, never deleting products', async () => {
    const category = await service.createCategory({ name: 'Teste F' })
    await service.createProduct({
      name: 'Maçã',
      categoryId: category.id,
      presentations: [{ packageQuantity: 1, packageUnit: 'kg' }],
    })

    await service.deleteCategory(category.id)

    const products = await service.listProducts({ status: 'all' })
    const kept = products.find((item) => item.name === 'Maçã' && item.categoryId === undefined)
    expect(kept).toBeDefined()
    expect(kept?.category).toBeUndefined()
  })

  it('rejects moving products to the category being deleted or to a missing one', async () => {
    const category = await service.createCategory({ name: 'Teste G' })
    await expect(service.deleteCategory(category.id, category.id)).rejects.toThrow()
    await expect(service.deleteCategory(category.id, 'inexistente')).rejects.toThrow()
    expect((await service.listCategories()).map((item) => item.name)).toContain('Teste G')
  })

  it('new database already has the ready-made supermarket categories', async () => {
    const names = (await service.listCategories()).map((item) => item.name)
    expect(names).toEqual(expect.arrayContaining([...DEFAULT_CATEGORY_NAMES]))
    expect(names).toHaveLength(DEFAULT_CATEGORY_NAMES.length)
  })

  it('existing database receives only the missing defaults, once', async () => {
    await database.appMeta.delete(DEFAULT_CATEGORIES_SEED_KEY)
    const bebidas = (await service.listCategories()).find((item) => item.name === 'Bebidas')
    const pet = (await service.listCategories()).find((item) => item.name === 'Pet')
    await service.deleteCategory(pet!.id)
    const before = (await service.listCategories()).length

    const added = await seedDefaultCategories(database.categories, database.appMeta)

    expect(added).toBe(1)
    const after = await service.listCategories()
    expect(after).toHaveLength(before + 1)
    expect(after.filter((item) => item.name === 'Bebidas')).toHaveLength(1)
    expect(after.find((item) => item.name === 'Bebidas')?.id).toBe(bebidas?.id)
  })

  it('a default category deleted on purpose does not come back', async () => {
    const pet = (await service.listCategories()).find((item) => item.name === 'Pet')
    await service.deleteCategory(pet!.id)

    const added = await seedDefaultCategories(database.categories, database.appMeta)

    expect(added).toBe(0)
    expect((await service.listCategories()).map((item) => item.name)).not.toContain('Pet')
  })
})
