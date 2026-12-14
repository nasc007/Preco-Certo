import type { StoreRepository } from '../../application/ports/catalog-repositories'
import type { Store, StoreDraft, StoreFilters } from '../../domain/entities/catalog'
import { normalizeSearchText } from '../../domain/validation/catalog'
import { CatalogNotFoundError } from '../../domain/validation/catalog'
import { createUuidV4 } from '../../shared/utils/uuid'
import { database, type PriceCertoDatabase } from '../db/database'

function makeId(): string {
  return createUuidV4()
}

export class DexieStoreRepository implements StoreRepository {
  private readonly db: PriceCertoDatabase

  constructor(db: PriceCertoDatabase = database) {
    this.db = db
  }

  async list(filters: StoreFilters = {}): Promise<Store[]> {
    const status = filters.status ?? 'active'
    const normalizedSearch = normalizeSearchText(filters.search ?? '')
    const stores = await this.db.stores.toArray()
    return stores
      .filter((store) => {
        if (status === 'active' && store.isArchived) return false
        if (status === 'archived' && !store.isArchived) return false
        if (normalizedSearch) {
          const storeText = normalizeSearchText(`${store.name} ${store.locationLabel ?? ''}`)
          if (!storeText.includes(normalizedSearch)) return false
        }
        return true
      })
      .sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'))
  }

  async create(draft: StoreDraft): Promise<Store> {
    const now = new Date().toISOString()
    const store: Store = {
      id: makeId(),
      name: draft.name,
      ...(draft.locationLabel ? { locationLabel: draft.locationLabel } : {}),
      ...(draft.notes ? { notes: draft.notes } : {}),
      createdAt: now,
      updatedAt: now,
      isArchived: false,
    }
    await this.db.stores.add(store)
    return store
  }

  async update(id: string, draft: StoreDraft): Promise<Store> {
    const current = await this.db.stores.get(id)
    if (!current) throw new CatalogNotFoundError('Supermercado')
    const now = new Date().toISOString()
    await this.db.stores.update(id, {
      name: draft.name,
      locationLabel: draft.locationLabel,
      notes: draft.notes,
      updatedAt: now,
    })
    const updatedStore = await this.db.stores.get(id)
    if (!updatedStore) throw new CatalogNotFoundError('Supermercado')
    return updatedStore
  }

  async setArchived(id: string, archived: boolean): Promise<Store> {
    const current = await this.db.stores.get(id)
    if (!current) throw new CatalogNotFoundError('Supermercado')
    const now = new Date().toISOString()
    await this.db.stores.update(id, {
      isArchived: archived,
      archivedAt: archived ? now : undefined,
      updatedAt: now,
    })
    const updatedStore = await this.db.stores.get(id)
    if (!updatedStore) throw new CatalogNotFoundError('Supermercado')
    return updatedStore
  }
}
