import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  BACKUP_TABLES,
  BackupService,
  parseBackup,
  summarizeBackup,
  type BackupFile,
} from '../../application/services/backup-service'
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

describe('backup completo e restauração (Etapa 6)', () => {
  let database: PriceCertoDatabase
  let backup: BackupService

  beforeEach(() => {
    database = new PriceCertoDatabase(`preco-certo-backup-test-${createUuidV4()}`)
    backup = new BackupService(database)
  })

  afterEach(async () => {
    await database.delete()
  })

  async function seed() {
    const catalog = new CatalogService(
      new DexieProductRepository(database),
      new DexieCategoryRepository(database),
      new DexieStoreRepository(database),
    )
    const lists = new ShoppingListService(new DexieShoppingListRepository(database))
    const purchases = new PurchaseService(new DexiePurchaseRepository(database))
    const category = await catalog.createCategory({ name: 'Categoria do backup' })
    const store = await catalog.createStore({ name: 'Mercado Central' })
    const product = await catalog.createProduct({
      name: 'Arroz',
      brand: 'Marca X',
      categoryId: category.id,
      presentations: [{ packageQuantity: 5, packageUnit: 'kg' }],
    })
    const presentation = product.presentations[0]
    const list = await lists.create({ name: 'Compra da semana' })
    await lists.addItem(list.id, {
      productId: product.id,
      presentationId: presentation.id,
      description: 'Arroz — Marca X',
      plannedQuantity: 1,
      plannedUnit: 'pacote',
      notes: 'o de sempre',
    })
    await purchases.finalize({
      storeId: store.id,
      purchasedAt: new Date().toISOString(),
      sourceListId: list.id,
      items: [
        {
          productId: product.id,
          presentationId: presentation.id,
          description: 'Arroz — Marca X',
          quantity: 1,
          unit: 'pacote',
          unitPriceCents: 2490,
          recordPriceObservation: true,
        },
      ],
    })
    return { store, product, list }
  }

  async function snapshotAll() {
    const snapshot: Record<string, unknown[]> = {}
    for (const table of BACKUP_TABLES) {
      snapshot[table] = await database[table].toArray()
    }
    return snapshot
  }

  it('exporta todas as tabelas e restaura dados equivalentes após apagar tudo', async () => {
    const { product, list } = await seed()
    const before = await snapshotAll()

    const exported = await backup.exportBackup(new Date('2026-12-22T20:00:00.000Z'))
    expect(exported.format).toBe('preco-certo.backup')
    expect(exported.version).toBe(1)
    expect(exported.schemaVersion).toBe(5)
    expect(exported.exportedAt).toBe('2026-12-22T20:00:00.000Z')
    const summary = summarizeBackup(exported)
    // 1 produto criado no teste + os produtos comuns prontos.
    expect(summary.counts.products).toBeGreaterThan(1)
    expect(summary.counts.purchases).toBe(1)
    expect(summary.counts.priceObservations).toBe(1)

    // Simula trocar de aparelho: apaga tudo e restaura do arquivo (JSON).
    for (const table of BACKUP_TABLES) await database[table].clear()
    expect(await database.products.count()).toBe(0)

    const fromFile = parseBackup(JSON.parse(JSON.stringify(exported)))
    const restored = await backup.restoreBackup(fromFile)
    expect(restored.totalRecords).toBe(summary.totalRecords)

    const after = await snapshotAll()
    for (const table of BACKUP_TABLES) {
      const sortById = (rows: unknown[]) =>
        [...(rows as Array<{ id: string }>)].sort((a, b) => a.id.localeCompare(b.id))
      expect(sortById(after[table])).toEqual(sortById(before[table]))
    }
    // IDs preservados: relacionamentos continuam apontando para o mesmo.
    expect((await database.products.get(product.id))?.name).toBe('Arroz')
    expect((await database.shoppingLists.get(list.id))?.name).toBe('Compra da semana')
  })

  it('restaurar substitui os dados atuais em vez de misturar', async () => {
    await seed()
    const exported = await backup.exportBackup()
    const catalog = new CatalogService(
      new DexieProductRepository(database),
      new DexieCategoryRepository(database),
      new DexieStoreRepository(database),
    )
    await catalog.createStore({ name: 'Mercado Novo' })
    expect(await database.stores.count()).toBe(2)

    await backup.restoreBackup(parseBackup(JSON.parse(JSON.stringify(exported))))
    const stores = await database.stores.toArray()
    expect(stores.map((store) => store.name)).toEqual(['Mercado Central'])
  })

  it('rejeita arquivo que não é backup, versão futura e vínculo quebrado', async () => {
    await seed()
    const exported = await backup.exportBackup()

    expect(() => parseBackup(null)).toThrow(/não é um backup/)
    expect(() => parseBackup({ format: 'preco-certo.mercado', version: 1 })).toThrow(/\.mercado/)
    expect(() => parseBackup({ ...exported, version: 99 })).toThrow(/versão mais nova/)
    expect(() => parseBackup({ ...exported, data: { products: [] } })).toThrow(/incompleto/)

    const broken = JSON.parse(JSON.stringify(exported)) as BackupFile
    broken.data.shoppingListItems[0].listId = 'lista-que-nao-existe'
    expect(() => parseBackup(broken)).toThrow(/vínculo quebrado/)

    const duplicated = JSON.parse(JSON.stringify(exported)) as BackupFile
    duplicated.data.stores.push({ ...duplicated.data.stores[0] })
    expect(() => parseBackup(duplicated)).toThrow(/repetido/)
  })

  it('apaga todos os dados locais sem trazer categorias e produtos prontos de volta', async () => {
    await seed()
    expect(await database.products.count()).toBeGreaterThan(1)
    expect(await database.purchases.count()).toBe(1)

    await backup.eraseAllData()

    for (const table of BACKUP_TABLES) {
      expect(await database[table].count()).toBe(0)
    }
    expect(await database.appMeta.count()).toBe(2)

    const name = database.name
    database.close()
    const reopened = new PriceCertoDatabase(name)
    try {
      expect(await reopened.categories.count()).toBe(0)
      expect(await reopened.products.count()).toBe(0)
      expect(await reopened.purchases.count()).toBe(0)
    } finally {
      await reopened.delete()
    }
  })

  it('falha durante a restauração mantém os dados atuais intactos', async () => {
    const { product } = await seed()
    const exported = await backup.exportBackup()
    const before = await snapshotAll()

    // Registro com valor não clonável passa na validação estrutural, mas
    // quebra na gravação — a transação precisa desfazer o clear() inicial.
    const poisoned = JSON.parse(JSON.stringify(exported)) as BackupFile
    poisoned.data.purchaseItems[0].uncloneable = () => 'não clona'
    await expect(backup.restoreBackup(poisoned)).rejects.toThrow()

    const after = await snapshotAll()
    for (const table of BACKUP_TABLES) {
      expect(after[table]).toHaveLength(before[table].length)
    }
    expect((await database.products.get(product.id))?.name).toBe('Arroz')
    expect(await database.purchases.count()).toBe(1)
  })
})
