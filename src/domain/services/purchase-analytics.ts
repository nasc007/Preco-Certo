import type { PurchaseWithItems } from '../entities/catalog'

export interface MonthlySpending {
  /** Chave AAAA-MM no fuso local. */
  monthKey: string
  label: string
  totalCents: number
  purchaseCount: number
}

export interface DashboardSummary {
  currentMonthTotalCents: number
  previousMonthTotalCents: number
  /** Variação percentual vs. mês anterior; undefined sem base de comparação. */
  variationPercent?: number
  currentMonthPurchaseCount: number
  averageTicketCents: number
  topStore?: { storeId: string; storeName: string; totalCents: number; purchaseCount: number }
  storeTotals: Array<{
    storeId: string
    storeName: string
    totalCents: number
    purchaseCount: number
  }>
  topProducts: Array<{ description: string; totalCents: number; purchaseCount: number }>
  monthlySeries: MonthlySpending[]
  recentPurchases: PurchaseWithItems[]
  totalPurchaseCount: number
}

function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function monthLabel(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { month: 'short' })
    .format(date)
    .replace('.', '')
}

/**
 * Indicadores financeiros derivados exclusivamente de compras finalizadas.
 * Preços observados e itens planejados nunca entram nestes cálculos.
 */
export function computeDashboardSummary(
  purchases: PurchaseWithItems[],
  now: Date = new Date(),
  monthsInSeries = 6,
): DashboardSummary {
  const sorted = [...purchases].sort((left, right) =>
    right.purchase.purchasedAt.localeCompare(left.purchase.purchasedAt),
  )
  const currentKey = monthKeyOf(now)
  const previousDate = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const previousKey = monthKeyOf(previousDate)

  let currentMonthTotalCents = 0
  let previousMonthTotalCents = 0
  let currentMonthPurchaseCount = 0
  const stores = new Map<string, { storeId: string; storeName: string; totalCents: number; purchaseCount: number }>()
  const products = new Map<string, { description: string; totalCents: number; purchaseIds: Set<string> }>()
  const monthly = new Map<string, MonthlySpending>()

  for (let offset = monthsInSeries - 1; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1)
    monthly.set(monthKeyOf(date), {
      monthKey: monthKeyOf(date),
      label: monthLabel(date),
      totalCents: 0,
      purchaseCount: 0,
    })
  }

  for (const { purchase, items } of sorted) {
    const key = monthKeyOf(new Date(purchase.purchasedAt))
    if (key === currentKey) {
      currentMonthTotalCents += purchase.totalCents
      currentMonthPurchaseCount += 1
    } else if (key === previousKey) {
      previousMonthTotalCents += purchase.totalCents
    }

    const month = monthly.get(key)
    if (month) {
      month.totalCents += purchase.totalCents
      month.purchaseCount += 1
    }

    const store = stores.get(purchase.storeId) ?? {
      storeId: purchase.storeId,
      storeName: purchase.storeNameSnapshot,
      totalCents: 0,
      purchaseCount: 0,
    }
    store.storeName = purchase.storeNameSnapshot
    store.totalCents += purchase.totalCents
    store.purchaseCount += 1
    stores.set(purchase.storeId, store)

    for (const item of items) {
      const productKey = item.productId ?? `avulso:${item.description.toLocaleLowerCase('pt-BR')}`
      const product = products.get(productKey) ?? {
        description: item.description,
        totalCents: 0,
        purchaseIds: new Set<string>(),
      }
      product.totalCents += item.subtotalCents
      product.purchaseIds.add(purchase.id)
      products.set(productKey, product)
    }
  }

  const storeTotals = [...stores.values()].sort((a, b) => b.totalCents - a.totalCents)
  const topProducts = [...products.values()]
    .map(({ description, totalCents, purchaseIds }) => ({
      description,
      totalCents,
      purchaseCount: purchaseIds.size,
    }))
    .sort((a, b) => b.totalCents - a.totalCents)
    .slice(0, 5)

  return {
    currentMonthTotalCents,
    previousMonthTotalCents,
    ...(previousMonthTotalCents > 0
      ? {
          variationPercent:
            ((currentMonthTotalCents - previousMonthTotalCents) / previousMonthTotalCents) * 100,
        }
      : {}),
    currentMonthPurchaseCount,
    averageTicketCents:
      currentMonthPurchaseCount > 0
        ? Math.round(currentMonthTotalCents / currentMonthPurchaseCount)
        : 0,
    ...(storeTotals[0] ? { topStore: storeTotals[0] } : {}),
    storeTotals,
    topProducts,
    monthlySeries: [...monthly.values()],
    recentPurchases: sorted.slice(0, 5),
    totalPurchaseCount: sorted.length,
  }
}
