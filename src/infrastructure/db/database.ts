import Dexie, { type Table } from 'dexie'
import {
  DEFAULT_CATEGORIES_SEED_KEY,
  DEFAULT_CATEGORIES_SEED_VERSION,
  seedDefaultCategories,
  type AppMetaRecord,
} from './default-categories'
import {
  DEFAULT_PRODUCTS_SEED_KEY,
  DEFAULT_PRODUCTS_SEED_VERSION,
  seedDefaultProducts,
} from './default-products'
import type {
  Category,
  Product,
  ProductPresentation,
  PriceObservation,
  Purchase,
  PurchaseItem,
  ShoppingList,
  ShoppingListItem,
  Store,
} from '../../domain/entities/catalog'

export const DATABASE_NAME = 'preco-certo'

export class PriceCertoDatabase extends Dexie {
  products!: Table<Product, string>
  productPresentations!: Table<ProductPresentation, string>
  categories!: Table<Category, string>
  stores!: Table<Store, string>
  shoppingLists!: Table<ShoppingList, string>
  shoppingListItems!: Table<ShoppingListItem, string>
  priceObservations!: Table<PriceObservation, string>
  purchases!: Table<Purchase, string>
  purchaseItems!: Table<PurchaseItem, string>
  appMeta!: Table<AppMetaRecord, string>

  constructor(name = DATABASE_NAME) {
    super(name)

    this.version(1).stores({
      products: 'id,name,brand,categoryId,createdAt,updatedAt',
      productPresentations: 'id,productId,barcode,createdAt,updatedAt',
      categories: 'id,name,createdAt,updatedAt',
      stores: 'id,name,locationLabel,createdAt,updatedAt',
    })

    this.version(2)
      .stores({
        products: 'id,name,brand,categoryId,isArchived,createdAt,updatedAt',
        productPresentations: 'id,productId,barcode,isArchived,createdAt,updatedAt',
        categories: 'id,name,isArchived,createdAt,updatedAt',
        stores: 'id,name,locationLabel,isArchived,createdAt,updatedAt',
      })

    this.version(3).stores({
      shoppingLists: 'id,name,isArchived,lastUsedAt,createdAt,updatedAt',
      shoppingListItems: 'id,listId,productId,presentationId,checked,sortOrder,createdAt,updatedAt',
    })
      .upgrade(async (transaction) => {
        const tableNames = ['products', 'productPresentations', 'categories', 'stores']
        await Promise.all(
          tableNames.map((tableName) =>
            transaction.table(tableName).toCollection().modify((record: Record<string, unknown>) => {
              if (typeof record.isArchived !== 'boolean') record.isArchived = false
            }),
          ),
        )
      })

    this.version(4).stores({
      priceObservations: 'id,productId,presentationId,storeId,observedAt,createdAt',
    })

    // Etapa 3: compras realizadas e itens comprados, separados de listas
    // (planejamento) e de preços observados (nunca são despesa).
    this.version(5).stores({
      purchases: 'id,storeId,sourceListId,purchasedAt,createdAt,updatedAt',
      purchaseItems: 'id,purchaseId,productId,presentationId,createdAt',
    })

    // Categorias prontas (seed v1, uma única vez por aparelho): quem já
    // usa recebe só as que faltarem; excluídas depois não voltam.
    this.version(6)
      .stores({
        appMeta: 'key',
      })
      .upgrade(async (transaction) => {
        await seedDefaultCategories(
          transaction.table('categories'),
          transaction.table('appMeta'),
        )
      })

    // Produtos mais comuns já cadastrados (seed v1, uma única vez por
    // aparelho, sem marca e sem preço): quem já usa recebe só os que
    // faltarem; excluídos/arquivados depois não voltam.
    this.version(7).stores({}).upgrade(async (transaction) => {
      await seedDefaultCategories(
        transaction.table('categories'),
        transaction.table('appMeta'),
      )
      await seedDefaultProducts(
        transaction.table('categories'),
        transaction.table('products'),
        transaction.table('productPresentations'),
        transaction.table('appMeta'),
      )
    })

    // Banco novo: categorias e produtos comuns já vêm na primeira abertura.
    this.on('populate', (transaction) => {
      void (async () => {
        await seedDefaultCategories(
          transaction.table('categories'),
          transaction.table('appMeta'),
        )
        await seedDefaultProducts(
          transaction.table('categories'),
          transaction.table('products'),
          transaction.table('productPresentations'),
          transaction.table('appMeta'),
        )
      })()
    })
  }

  /**
   * Apaga todos os registros locais em uma única transação.
   *
   * As marcas de seed são recriadas para que categorias e produtos prontos
   * não voltem sozinhos depois da exclusão: o aplicativo fica vazio, como a
   * pessoa pediu. Arquivos de backup/exportação fora do banco não são
   * afetados.
   */
  async eraseAllData(now = new Date()): Promise<void> {
    const tables = [
      this.products,
      this.productPresentations,
      this.categories,
      this.stores,
      this.shoppingLists,
      this.shoppingListItems,
      this.priceObservations,
      this.purchases,
      this.purchaseItems,
      this.appMeta,
    ]
    const updatedAt = now.toISOString()

    await this.transaction('rw', tables, async () => {
      for (const table of tables) {
        await table.clear()
      }
      await this.appMeta.bulkPut([
        {
          key: DEFAULT_CATEGORIES_SEED_KEY,
          value: String(DEFAULT_CATEGORIES_SEED_VERSION),
          updatedAt,
        },
        {
          key: DEFAULT_PRODUCTS_SEED_KEY,
          value: String(DEFAULT_PRODUCTS_SEED_VERSION),
          updatedAt,
        },
      ])
    })
  }
}

export const database = new PriceCertoDatabase()
