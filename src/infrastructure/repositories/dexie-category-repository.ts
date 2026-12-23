import type { CategoryRepository } from '../../application/ports/catalog-repositories'
import type { Category, CategoryDraft, RecordStatus } from '../../domain/entities/catalog'
import { normalizeSearchText } from '../../domain/validation/catalog'
import { CatalogNotFoundError, DuplicateCategoryError } from '../../domain/validation/catalog'
import { createUuidV4 } from '../../shared/utils/uuid'
import { database, type PriceCertoDatabase } from '../db/database'

function makeId(): string {
  return createUuidV4()
}

export class DexieCategoryRepository implements CategoryRepository {
  private readonly db: PriceCertoDatabase

  constructor(db: PriceCertoDatabase = database) {
    this.db = db
  }

  async list(status: RecordStatus = 'active'): Promise<Category[]> {
    const categories = await this.db.categories.toArray()
    return categories
      .filter((category) => {
        if (status === 'active') return !category.isArchived
        if (status === 'archived') return category.isArchived
        return true
      })
      .sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'))
  }

  getById(id: string): Promise<Category | undefined> {
    return this.db.categories.get(id)
  }

  async create(draft: CategoryDraft): Promise<Category> {
    const now = new Date().toISOString()
    const category: Category = {
      id: makeId(),
      name: draft.name,
      createdAt: now,
      updatedAt: now,
      isArchived: false,
    }

    await this.db.transaction('rw', this.db.categories, async () => {
      await this.assertNameAvailable(draft.name)
      await this.db.categories.add(category)
    })
    return category
  }

  async update(id: string, draft: CategoryDraft): Promise<Category> {
    const now = new Date().toISOString()
    await this.db.transaction('rw', this.db.categories, async () => {
      const current = await this.db.categories.get(id)
      if (!current) throw new CatalogNotFoundError('Categoria')
      await this.assertNameAvailable(draft.name, id)
      await this.db.categories.update(id, { name: draft.name, updatedAt: now })
    })
    const updatedCategory = await this.db.categories.get(id)
    if (!updatedCategory) throw new CatalogNotFoundError('Categoria')
    return updatedCategory
  }

  async setArchived(id: string, archived: boolean): Promise<Category> {
    const current = await this.db.categories.get(id)
    if (!current) throw new CatalogNotFoundError('Categoria')
    const now = new Date().toISOString()
    await this.db.categories.update(id, {
      isArchived: archived,
      archivedAt: archived ? now : undefined,
      updatedAt: now,
    })
    const updatedCategory = await this.db.categories.get(id)
    if (!updatedCategory) throw new CatalogNotFoundError('Categoria')
    return updatedCategory
  }

  async delete(id: string, moveProductsToCategoryId?: string): Promise<void> {
    await this.db.transaction('rw', this.db.categories, this.db.products, async () => {
      const current = await this.db.categories.get(id)
      if (!current) throw new CatalogNotFoundError('Categoria')
      if (moveProductsToCategoryId) {
        if (moveProductsToCategoryId === id) {
          throw new Error('Escolha outra categoria para mover os produtos.')
        }
        const target = await this.db.categories.get(moveProductsToCategoryId)
        if (!target) throw new CatalogNotFoundError('Categoria de destino')
      }
      const now = new Date().toISOString()
      const linked = await this.db.products.where('categoryId').equals(id).toArray()
      for (const product of linked) {
        await this.db.products.update(product.id, {
          categoryId: moveProductsToCategoryId,
          updatedAt: now,
        })
      }
      await this.db.categories.delete(id)
    })
  }

  private async assertNameAvailable(name: string, exceptId?: string): Promise<void> {
    const normalizedName = normalizeSearchText(name)
    const duplicates = await this.db.categories.toArray()
    if (
      duplicates.some(
        (category) =>
          category.id !== exceptId &&
          !category.isArchived &&
          normalizeSearchText(category.name) === normalizedName,
      )
    ) {
      throw new DuplicateCategoryError()
    }
  }
}
