import type { Table } from 'dexie'
import type { Category } from '../../domain/entities/catalog'
import { normalizeSearchText } from '../../domain/validation/catalog'
import { createUuidV4 } from '../../shared/utils/uuid'

/**
 * Categorias prontas de supermercado, aplicadas uma única vez por
 * aparelho (seed v1): usuário novo já encontra a lista; quem já usa
 * recebe só as que faltarem. Depois disso são categorias comuns —
 * editáveis e excluíveis pelo menu Categorias, e uma categoria padrão
 * excluída de propósito não volta.
 */
export const DEFAULT_CATEGORY_NAMES = [
  'Hortifrúti',
  'Açougue e peixaria',
  'Frios e laticínios',
  'Padaria',
  'Mercearia',
  'Bebidas',
  'Congelados',
  'Limpeza',
  'Higiene e beleza',
  'Pet',
  'Bebê',
  'Utilidades',
] as const

export const DEFAULT_CATEGORIES_SEED_KEY = 'default-categories-seed'
export const DEFAULT_CATEGORIES_SEED_VERSION = 1

export interface AppMetaRecord {
  key: string
  value: string
  updatedAt: string
}

export async function seedDefaultCategories(
  categories: Table<Category, string>,
  appMeta: Table<AppMetaRecord, string>,
): Promise<number> {
  const marker = await appMeta.get(DEFAULT_CATEGORIES_SEED_KEY)
  if (marker && Number(marker.value) >= DEFAULT_CATEGORIES_SEED_VERSION) return 0

  const existing = await categories.toArray()
  const existingNames = new Set(existing.map((category) => normalizeSearchText(category.name)))
  const now = new Date().toISOString()
  const missing = DEFAULT_CATEGORY_NAMES.filter(
    (name) => !existingNames.has(normalizeSearchText(name)),
  ).map<Category>((name) => ({
    id: createUuidV4(),
    name,
    createdAt: now,
    updatedAt: now,
    isArchived: false,
  }))

  if (missing.length > 0) await categories.bulkAdd(missing)
  await appMeta.put({
    key: DEFAULT_CATEGORIES_SEED_KEY,
    value: String(DEFAULT_CATEGORIES_SEED_VERSION),
    updatedAt: now,
  })
  return missing.length
}
