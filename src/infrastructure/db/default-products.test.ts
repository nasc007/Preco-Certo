import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CatalogService } from '../../application/services/catalog-service'
import { DexieCategoryRepository } from '../repositories/dexie-category-repository'
import { DexieProductRepository } from '../repositories/dexie-product-repository'
import { DexieStoreRepository } from '../repositories/dexie-store-repository'
import { createUuidV4 } from '../../shared/utils/uuid'
import { PriceCertoDatabase } from './database'
import { DEFAULT_PRODUCTS, seedDefaultProducts } from './default-products'

describe('produtos comuns já cadastrados', () => {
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

  it('banco novo já tem os produtos comuns, com categoria e tamanho, sem marca', async () => {
    const products = await service.listProducts({ status: 'all' })
    expect(products).toHaveLength(DEFAULT_PRODUCTS.length)
    expect(DEFAULT_PRODUCTS.length).toBeGreaterThanOrEqual(24)
    expect(DEFAULT_PRODUCTS.length).toBeLessThanOrEqual(30)

    const arroz = products.find((product) => product.name === 'Arroz')
    expect(arroz?.category?.name).toBe('Mercearia')
    expect(arroz?.brand).toBeUndefined()
    expect(arroz?.presentations.map((item) => item.label)).toEqual(['5 kg'])

    const leite = products.find((product) => product.name === 'Leite')
    expect(leite?.category?.name).toBe('Frios e laticínios')
    expect(leite?.presentations[0]?.label).toBe('1 L')

    // Nenhum preço é inventado: não há observações de preço.
    expect(await database.priceObservations.count()).toBe(0)
    // Todos têm categoria pronta e um tamanho de embalagem.
    for (const product of products) {
      expect(product.category, product.name).toBeDefined()
      expect(product.presentations, product.name).toHaveLength(1)
    }
  })

  it('aparelho que já usa recebe só os que faltarem, sem duplicar', async () => {
    // Simula aparelho anterior ao seed: apaga a marca e alguns itens,
    // mantendo um produto próprio com nome igual a um comum (sem acento).
    await database.appMeta.delete('default-products-seed')
    const all = await service.listProducts({ status: 'all' })
    const feijao = all.find((product) => product.name === 'Feijão')!
    await database.products.delete(feijao.id)
    await database.productPresentations.where('productId').equals(feijao.id).delete()
    const before = (await service.listProducts({ status: 'all' })).length

    const added = await seedDefaultProducts(
      database.categories,
      database.products,
      database.productPresentations,
      database.appMeta,
    )

    expect(added).toBe(1)
    const after = await service.listProducts({ status: 'all' })
    expect(after).toHaveLength(before + 1)
    expect(after.filter((product) => product.name === 'Arroz')).toHaveLength(1)
    expect(after.filter((product) => product.name === 'Feijão')).toHaveLength(1)
  })

  it('produto comum arquivado/excluído pela pessoa não volta', async () => {
    const arroz = (await service.listProducts()).find((product) => product.name === 'Arroz')!
    await service.archiveProduct(arroz.id, true)

    const added = await seedDefaultProducts(
      database.categories,
      database.products,
      database.productPresentations,
      database.appMeta,
    )

    expect(added).toBe(0)
    const active = await service.listProducts()
    expect(active.map((product) => product.name)).not.toContain('Arroz')
    expect(active).toHaveLength(DEFAULT_PRODUCTS.length - 1)
  })
})
