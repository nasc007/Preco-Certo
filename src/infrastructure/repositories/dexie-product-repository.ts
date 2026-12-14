import type { ProductRepository } from '../../application/ports/catalog-repositories'
import type {
  CatalogProduct,
  Category,
  Product,
  ProductDraft,
  ProductFilters,
  ProductPresentation,
} from '../../domain/entities/catalog'
import { getPresentationLabel, normalizeSearchText } from '../../domain/validation/catalog'
import { CatalogNotFoundError } from '../../domain/validation/catalog'
import { createUuidV4 } from '../../shared/utils/uuid'
import { database, type PriceCertoDatabase } from '../db/database'

function makeId(): string {
  return createUuidV4()
}

function sortByName<T extends { name: string }>(items: T[]): T[] {
  return items.sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'))
}

export class DexieProductRepository implements ProductRepository {
  private readonly db: PriceCertoDatabase

  constructor(db: PriceCertoDatabase = database) {
    this.db = db
  }

  async list(filters: ProductFilters = {}): Promise<CatalogProduct[]> {
    const status = filters.status ?? 'active'
    const [products, presentations, categories] = await Promise.all([
      this.db.products.toArray(),
      this.db.productPresentations.toArray(),
      this.db.categories.toArray(),
    ])
    const categoryById = new Map<string, Category>(categories.map((category) => [category.id, category]))
    const normalizedSearch = normalizeSearchText(filters.search ?? '')

    return sortByName(
      products
        .filter((product) => {
          if (status === 'active' && product.isArchived) return false
          if (status === 'archived' && !product.isArchived) return false
          if (filters.categoryId && product.categoryId !== filters.categoryId) return false
          if (normalizedSearch) {
            const productText = normalizeSearchText(`${product.name} ${product.brand ?? ''}`)
            if (!productText.includes(normalizedSearch)) return false
          }
          return true
        })
        .map((product) => ({
          ...product,
          ...(product.categoryId && categoryById.has(product.categoryId)
            ? { category: categoryById.get(product.categoryId) }
            : {}),
          presentations: presentations
            .filter((presentation) => presentation.productId === product.id && !presentation.isArchived)
            .sort((left, right) => left.packageQuantity - right.packageQuantity),
        })),
    )
  }

  async getById(id: string): Promise<CatalogProduct | undefined> {
    const product = await this.db.products.get(id)
    if (!product) return undefined

    const [presentations, category] = await Promise.all([
      this.db.productPresentations.where('productId').equals(id).toArray(),
      product.categoryId ? this.db.categories.get(product.categoryId) : undefined,
    ])

    return {
      ...product,
      ...(category ? { category } : {}),
      presentations: presentations
        .filter((presentation) => !presentation.isArchived)
        .sort((left, right) => left.packageQuantity - right.packageQuantity),
    }
  }

  async create(draft: ProductDraft): Promise<CatalogProduct> {
    const now = new Date().toISOString()
    const product: Product = {
      id: makeId(),
      name: draft.name,
      ...(draft.brand ? { brand: draft.brand } : {}),
      ...(draft.categoryId ? { categoryId: draft.categoryId } : {}),
      createdAt: now,
      updatedAt: now,
      isArchived: false,
    }

    await this.db.transaction('rw', this.db.products, this.db.productPresentations, this.db.categories, async () => {
      if (draft.categoryId && !(await this.db.categories.get(draft.categoryId))) {
        throw new CatalogNotFoundError('Categoria')
      }
      await this.db.products.add(product)
      await this.db.productPresentations.bulkAdd(
        draft.presentations.map((presentation) => this.toPresentation(product.id, presentation, now)),
      )
    })

    const savedProduct = await this.getById(product.id)
    if (!savedProduct) throw new CatalogNotFoundError('Produto')
    return savedProduct
  }

  async update(id: string, draft: ProductDraft): Promise<CatalogProduct> {
    const now = new Date().toISOString()
    await this.db.transaction('rw', this.db.products, this.db.productPresentations, this.db.categories, async () => {
      const current = await this.db.products.get(id)
      if (!current) throw new CatalogNotFoundError('Produto')
      if (draft.categoryId && !(await this.db.categories.get(draft.categoryId))) {
        throw new CatalogNotFoundError('Categoria')
      }

      const existingPresentations = await this.db.productPresentations.where('productId').equals(id).toArray()
      const existingIds = new Set(existingPresentations.map((presentation) => presentation.id))
      const submittedIds = new Set(
        draft.presentations.flatMap((presentation) => (presentation.id ? [presentation.id] : [])),
      )

      for (const presentationId of submittedIds) {
        if (!existingIds.has(presentationId)) throw new CatalogNotFoundError('Apresentação')
      }

      await this.db.products.update(id, {
        name: draft.name,
        brand: draft.brand,
        categoryId: draft.categoryId,
        updatedAt: now,
      })

      for (const presentationDraft of draft.presentations) {
        if (presentationDraft.id) {
          const currentPresentation = existingPresentations.find(
            (presentation) => presentation.id === presentationDraft.id,
          )
          if (!currentPresentation) throw new CatalogNotFoundError('Apresentação')
          await this.db.productPresentations.update(presentationDraft.id, {
            ...this.presentationFields(presentationDraft),
            isArchived: false,
            archivedAt: undefined,
            updatedAt: now,
          })
        } else {
          await this.db.productPresentations.add(this.toPresentation(id, presentationDraft, now))
        }
      }

      const omittedActivePresentations = existingPresentations.filter(
        (presentation) => !presentation.isArchived && !submittedIds.has(presentation.id),
      )
      await Promise.all(
        omittedActivePresentations.map((presentation) =>
          this.db.productPresentations.update(presentation.id, {
            isArchived: true,
            archivedAt: now,
            updatedAt: now,
          }),
        ),
      )
    })

    const savedProduct = await this.getById(id)
    if (!savedProduct) throw new CatalogNotFoundError('Produto')
    return savedProduct
  }

  async setArchived(id: string, archived: boolean): Promise<Product> {
    const current = await this.db.products.get(id)
    if (!current) throw new CatalogNotFoundError('Produto')
    const now = new Date().toISOString()
    await this.db.products.update(id, {
      isArchived: archived,
      archivedAt: archived ? now : undefined,
      updatedAt: now,
    })
    const updatedProduct = await this.db.products.get(id)
    if (!updatedProduct) throw new CatalogNotFoundError('Produto')
    return updatedProduct
  }

  private toPresentation(
    productId: string,
    draft: ProductDraft['presentations'][number],
    now: string,
  ): ProductPresentation {
    return {
      id: draft.id ?? makeId(),
      productId,
      label: getPresentationLabel(draft.packageQuantity, draft.packageUnit),
      packageQuantity: draft.packageQuantity,
      packageUnit: draft.packageUnit,
      ...(draft.barcode ? { barcode: draft.barcode } : {}),
      createdAt: now,
      updatedAt: now,
      isArchived: false,
    }
  }

  private presentationFields(draft: ProductDraft['presentations'][number]) {
    return {
      label: getPresentationLabel(draft.packageQuantity, draft.packageUnit),
      packageQuantity: draft.packageQuantity,
      packageUnit: draft.packageUnit,
      barcode: draft.barcode,
    }
  }
}
