import type { Table } from 'dexie'
import type {
  Category,
  PackageUnit,
  Product,
  ProductPresentation,
} from '../../domain/entities/catalog'
import { normalizeSearchText, packageLabel } from '../../domain/validation/catalog'
import { createUuidV4 } from '../../shared/utils/uuid'
import type { AppMetaRecord } from './default-categories'

/**
 * Produtos mais comuns de supermercado, já cadastrados para quem está
 * começando não precisar digitar tudo do zero. Sem marca e SEM preço —
 * preço nunca é inventado; cada pessoa registra os preços que viu.
 *
 * Aplicado uma única vez por aparelho (seed v1, marca no appMeta):
 * usuário novo já encontra os itens; quem já usa recebe só os que
 * faltarem, sem duplicar (comparação sem acento/caixa, incluindo
 * arquivados). Depois disso são produtos comuns — editáveis e
 * arquiváveis, e um item excluído/arquivado não volta.
 */
export interface DefaultProduct {
  name: string
  categoryName: string
  packageQuantity: number
  packageUnit: PackageUnit
}

export const DEFAULT_PRODUCTS: DefaultProduct[] = [
  // Mercearia
  { name: 'Arroz', categoryName: 'Mercearia', packageQuantity: 5, packageUnit: 'kg' },
  { name: 'Feijão', categoryName: 'Mercearia', packageQuantity: 1, packageUnit: 'kg' },
  { name: 'Açúcar', categoryName: 'Mercearia', packageQuantity: 1, packageUnit: 'kg' },
  { name: 'Café', categoryName: 'Mercearia', packageQuantity: 500, packageUnit: 'g' },
  { name: 'Óleo de soja', categoryName: 'Mercearia', packageQuantity: 900, packageUnit: 'ml' },
  { name: 'Macarrão', categoryName: 'Mercearia', packageQuantity: 500, packageUnit: 'g' },
  { name: 'Farinha de trigo', categoryName: 'Mercearia', packageQuantity: 1, packageUnit: 'kg' },
  // Frios e laticínios
  { name: 'Leite', categoryName: 'Frios e laticínios', packageQuantity: 1, packageUnit: 'l' },
  { name: 'Queijo', categoryName: 'Frios e laticínios', packageQuantity: 400, packageUnit: 'g' },
  { name: 'Presunto', categoryName: 'Frios e laticínios', packageQuantity: 200, packageUnit: 'g' },
  { name: 'Manteiga', categoryName: 'Frios e laticínios', packageQuantity: 200, packageUnit: 'g' },
  { name: 'Ovos', categoryName: 'Frios e laticínios', packageQuantity: 12, packageUnit: 'unidade' },
  // Padaria
  { name: 'Pão francês', categoryName: 'Padaria', packageQuantity: 500, packageUnit: 'g' },
  { name: 'Pão de forma', categoryName: 'Padaria', packageQuantity: 500, packageUnit: 'g' },
  // Hortifrúti
  { name: 'Banana', categoryName: 'Hortifrúti', packageQuantity: 1, packageUnit: 'kg' },
  { name: 'Maçã', categoryName: 'Hortifrúti', packageQuantity: 1, packageUnit: 'kg' },
  { name: 'Tomate', categoryName: 'Hortifrúti', packageQuantity: 1, packageUnit: 'kg' },
  { name: 'Cebola', categoryName: 'Hortifrúti', packageQuantity: 1, packageUnit: 'kg' },
  { name: 'Batata', categoryName: 'Hortifrúti', packageQuantity: 1, packageUnit: 'kg' },
  // Açougue e peixaria
  { name: 'Frango', categoryName: 'Açougue e peixaria', packageQuantity: 1, packageUnit: 'kg' },
  { name: 'Carne moída', categoryName: 'Açougue e peixaria', packageQuantity: 1, packageUnit: 'kg' },
  // Bebidas
  { name: 'Refrigerante', categoryName: 'Bebidas', packageQuantity: 2, packageUnit: 'l' },
  { name: 'Água mineral', categoryName: 'Bebidas', packageQuantity: 1.5, packageUnit: 'l' },
  // Limpeza
  { name: 'Papel higiênico', categoryName: 'Limpeza', packageQuantity: 12, packageUnit: 'unidade' },
  { name: 'Detergente', categoryName: 'Limpeza', packageQuantity: 500, packageUnit: 'ml' },
  { name: 'Sabão em pó', categoryName: 'Limpeza', packageQuantity: 1, packageUnit: 'kg' },
  // Higiene e beleza
  { name: 'Shampoo', categoryName: 'Higiene e beleza', packageQuantity: 350, packageUnit: 'ml' },
  { name: 'Sabonete', categoryName: 'Higiene e beleza', packageQuantity: 90, packageUnit: 'g' },
]

export const DEFAULT_PRODUCTS_SEED_KEY = 'default-products-seed'
export const DEFAULT_PRODUCTS_SEED_VERSION = 1

export async function seedDefaultProducts(
  categories: Table<Category, string>,
  products: Table<Product, string>,
  presentations: Table<ProductPresentation, string>,
  appMeta: Table<AppMetaRecord, string>,
): Promise<number> {
  const marker = await appMeta.get(DEFAULT_PRODUCTS_SEED_KEY)
  if (marker && Number(marker.value) >= DEFAULT_PRODUCTS_SEED_VERSION) return 0

  const [existingCategories, existingProducts] = await Promise.all([
    categories.toArray(),
    products.toArray(),
  ])
  const categoryByName = new Map(
    existingCategories.map((category) => [normalizeSearchText(category.name), category]),
  )
  const existingNames = new Set(
    existingProducts.map((product) => normalizeSearchText(product.name)),
  )
  const now = new Date().toISOString()

  const newProducts: Product[] = []
  const newPresentations: ProductPresentation[] = []
  for (const item of DEFAULT_PRODUCTS) {
    if (existingNames.has(normalizeSearchText(item.name))) continue
    const category = categoryByName.get(normalizeSearchText(item.categoryName))
    const product: Product = {
      id: createUuidV4(),
      name: item.name,
      ...(category ? { categoryId: category.id } : {}),
      createdAt: now,
      updatedAt: now,
      isArchived: false,
    }
    newProducts.push(product)
    newPresentations.push({
      id: createUuidV4(),
      productId: product.id,
      label: packageLabel(item.packageQuantity, item.packageUnit),
      packageQuantity: item.packageQuantity,
      packageUnit: item.packageUnit,
      createdAt: now,
      updatedAt: now,
      isArchived: false,
    })
  }

  if (newProducts.length > 0) {
    await products.bulkAdd(newProducts)
    await presentations.bulkAdd(newPresentations)
  }
  await appMeta.put({
    key: DEFAULT_PRODUCTS_SEED_KEY,
    value: String(DEFAULT_PRODUCTS_SEED_VERSION),
    updatedAt: now,
  })
  return newProducts.length
}
