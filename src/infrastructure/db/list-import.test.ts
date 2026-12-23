import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CatalogService } from '../../application/services/catalog-service'
import { ListTransferService } from '../../application/services/list-transfer-service'
import { ShoppingListService } from '../../application/services/shopping-list-service'
import {
  buildListExportData,
  parseMercadoFile,
  serializeMercadoFile,
} from '../../domain/services/list-export'
import { createUuidV4 } from '../../shared/utils/uuid'
import { DexieCategoryRepository } from '../repositories/dexie-category-repository'
import { DexiePriceRepository } from '../repositories/dexie-price-repository'
import { DexieProductRepository } from '../repositories/dexie-product-repository'
import { DexieShoppingListRepository } from '../repositories/dexie-shopping-list-repository'
import { DexieStoreRepository } from '../repositories/dexie-store-repository'
import { PriceCertoDatabase } from './database'

describe('list import .mercado (Etapa 5)', () => {
  let database: PriceCertoDatabase
  let catalog: CatalogService
  let lists: ShoppingListService
  let transfer: ListTransferService

  beforeEach(() => {
    database = new PriceCertoDatabase(`preco-certo-import-test-${createUuidV4()}`)
    catalog = new CatalogService(
      new DexieProductRepository(database),
      new DexieCategoryRepository(database),
      new DexieStoreRepository(database),
    )
    lists = new ShoppingListService(new DexieShoppingListRepository(database))
    transfer = new ListTransferService(
      new DexieShoppingListRepository(database),
      new DexiePriceRepository(database),
    )
  })

  afterEach(async () => {
    await database.delete()
  })

  it('imports reusing catalog products and never overwriting an existing list', async () => {
    const product = await catalog.createProduct({
      name: 'Água',
      brand: 'Imperial',
      presentations: [{ packageQuantity: 500, packageUnit: 'ml' }],
    })
    const existing = await lists.create({ name: 'Teste 2' })
    await lists.addItem(existing.id, {
      description: 'Item que já existia',
      plannedQuantity: 1,
      plannedUnit: 'unidade',
    })

    const parsed = parseMercadoFile(
      JSON.stringify({
        format: 'preco-certo.mercado',
        version: 1,
        list: { name: 'Teste 2' },
        items: [
          {
            description: 'Água — Imperial',
            brand: 'Imperial',
            presentationLabel: '500 ml',
            presentationQuantity: 500,
            presentationUnit: 'ml',
            quantity: 2,
            unit: 'pacote',
            notes: 'a da garrafa azul',
            estimatedUnitPriceCents: 350,
          },
          {
            description: 'Água — Imperial',
            brand: 'Imperial',
            presentationQuantity: 1,
            presentationUnit: 'l',
            quantity: 1,
            unit: 'pacote',
          },
          { description: 'Pão francês', quantity: 10, unit: 'unidade', checked: true },
        ],
      }),
    )
    const result = await transfer.importMercado(parsed)

    // Lista nova com nome ajustado; a existente fica intacta.
    expect(result.list.name).toBe('Teste 2 (importada)')
    expect(result.list.id).not.toBe(existing.id)
    const untouched = await lists.getById(existing.id)
    expect(untouched?.items).toHaveLength(1)

    // Produto existente reutilizado; apresentação de 1 L criada; avulso sem catálogo.
    expect(result.createdProductCount).toBe(0)
    expect(result.reusedProductCount).toBe(1)
    expect(result.createdPresentationCount).toBe(1)
    expect(result.itemCount).toBe(3)

    const imported = await lists.getById(result.list.id)
    expect(imported?.items[0]).toMatchObject({
      productId: product.id,
      presentationId: product.presentations[0].id,
      plannedQuantity: 2,
      notes: 'a da garrafa azul',
    })
    expect(imported?.items[2]).toMatchObject({ description: 'Pão francês', checked: true })
    expect(imported?.items[2].productId).toBeUndefined()

    const products = await catalog.listProducts({ status: 'all' })
    const reused = products.find((item) => item.id === product.id)
    expect(reused?.presentations).toHaveLength(2)
  })

  it('creates missing catalog products and round-trips an exported list', async () => {
    const product = await catalog.createProduct({
      name: 'Café',
      brand: 'Marca X',
      presentations: [{ packageQuantity: 500, packageUnit: 'g' }],
    })
    const list = await lists.create({ name: 'Compra da semana' })
    await lists.addItem(list.id, {
      productId: product.id,
      presentationId: product.presentations[0].id,
      description: 'Café — Marca X',
      brandSnapshot: 'Marca X',
      presentationLabelSnapshot: '500 g',
      presentationQuantitySnapshot: 500,
      presentationUnitSnapshot: 'g',
      plannedQuantity: 3,
      plannedUnit: 'pacote',
      notes: 'o forte',
    })
    await lists.addItem(list.id, {
      description: 'Banana',
      plannedQuantity: 6,
      plannedUnit: 'unidade',
    })

    const opened = await lists.getById(list.id)
    const serialized = serializeMercadoFile(
      buildListExportData(opened!.list, opened!.items, []),
    )

    // Simula outro aparelho: banco limpo, importa o arquivo exportado.
    const otherDatabase = new PriceCertoDatabase(`preco-certo-import-test-${createUuidV4()}`)
    try {
      const otherTransfer = new ListTransferService(
        new DexieShoppingListRepository(otherDatabase),
        new DexiePriceRepository(otherDatabase),
      )
      const otherLists = new ShoppingListService(new DexieShoppingListRepository(otherDatabase))
      const otherCatalog = new CatalogService(
        new DexieProductRepository(otherDatabase),
        new DexieCategoryRepository(otherDatabase),
        new DexieStoreRepository(otherDatabase),
      )

      const result = await otherTransfer.importMercado(parseMercadoFile(serialized))
      expect(result.list.name).toBe('Compra da semana')
      expect(result.createdProductCount).toBe(1)
      expect(result.createdPresentationCount).toBe(1)

      const imported = await otherLists.getById(result.list.id)
      expect(imported?.items).toHaveLength(2)
      expect(imported?.items[0]).toMatchObject({
        description: 'Café — Marca X',
        plannedQuantity: 3,
        plannedUnit: 'pacote',
        notes: 'o forte',
      })
      expect(imported?.items[0].productId).toBeDefined()
      expect(imported?.items[1]).toMatchObject({ description: 'Banana', plannedQuantity: 6 })

      const products = await otherCatalog.listProducts({ status: 'all' })
      expect(products.find((item) => item.brand === 'Marca X')).toMatchObject({
        name: 'Café',
        brand: 'Marca X',
      })
    } finally {
      await otherDatabase.delete()
    }
  })
})
