import { describe, expect, it } from 'vitest'
import type { Purchase, PurchaseItem, PurchaseWithItems } from '../entities/catalog'
import { computeDashboardSummary } from './purchase-analytics'

function purchase(
  id: string,
  storeId: string,
  storeName: string,
  purchasedAt: string,
  items: Array<{ description: string; subtotalCents: number; productId?: string }>,
): PurchaseWithItems {
  const totalCents = items.reduce((sum, item) => sum + item.subtotalCents, 0)
  const record: Purchase = {
    id,
    storeId,
    storeNameSnapshot: storeName,
    purchasedAt,
    totalCents,
    createdAt: purchasedAt,
    updatedAt: purchasedAt,
  }
  const purchaseItems: PurchaseItem[] = items.map((item, index) => ({
    id: `${id}-item-${index}`,
    purchaseId: id,
    ...(item.productId ? { productId: item.productId } : {}),
    description: item.description,
    quantity: 1,
    unit: 'unidade',
    unitPriceCents: item.subtotalCents,
    subtotalCents: item.subtotalCents,
    sortOrder: index,
    createdAt: purchasedAt,
    updatedAt: purchasedAt,
  }))
  return { purchase: record, items: purchaseItems }
}

describe('dashboard summary', () => {
  const now = new Date(2026, 11, 22, 12, 0, 0) // 22/12/2026 local

  it('returns honest empty indicators without purchases', () => {
    const summary = computeDashboardSummary([], now)
    expect(summary.currentMonthTotalCents).toBe(0)
    expect(summary.previousMonthTotalCents).toBe(0)
    expect(summary.variationPercent).toBeUndefined()
    expect(summary.currentMonthPurchaseCount).toBe(0)
    expect(summary.averageTicketCents).toBe(0)
    expect(summary.topStore).toBeUndefined()
    expect(summary.topProducts).toEqual([])
    expect(summary.monthlySeries).toHaveLength(6)
    expect(summary.monthlySeries.every((month) => month.totalCents === 0)).toBe(true)
  })

  it('computes month totals, variation, ticket, stores, products and series', () => {
    const summary = computeDashboardSummary(
      [
        purchase('p1', 'store-a', 'Mercado A', new Date(2026, 11, 5, 10).toISOString(), [
          { description: 'Arroz', subtotalCents: 2000, productId: 'arroz' },
          { description: 'Feijão', subtotalCents: 1000, productId: 'feijao' },
        ]),
        purchase('p2', 'store-b', 'Mercado B', new Date(2026, 11, 20, 10).toISOString(), [
          { description: 'Arroz', subtotalCents: 3000, productId: 'arroz' },
        ]),
        purchase('p3', 'store-a', 'Mercado A', new Date(2026, 10, 15, 10).toISOString(), [
          { description: 'Café', subtotalCents: 4000, productId: 'cafe' },
        ]),
        purchase('p4', 'store-a', 'Mercado A', new Date(2026, 7, 15, 10).toISOString(), [
          { description: 'Açúcar', subtotalCents: 500 },
        ]),
      ],
      now,
    )

    expect(summary.currentMonthTotalCents).toBe(6000)
    expect(summary.previousMonthTotalCents).toBe(4000)
    expect(summary.variationPercent).toBeCloseTo(50)
    expect(summary.currentMonthPurchaseCount).toBe(2)
    expect(summary.averageTicketCents).toBe(3000)
    expect(summary.topStore).toMatchObject({ storeId: 'store-a', totalCents: 7500 })
    expect(summary.storeTotals.map(({ storeId }) => storeId)).toEqual(['store-a', 'store-b'])
    expect(summary.topProducts[0]).toMatchObject({
      description: 'Arroz',
      totalCents: 5000,
      purchaseCount: 2,
    })
    expect(summary.monthlySeries.map(({ totalCents }) => totalCents)).toEqual([
      0, 500, 0, 0, 4000, 6000,
    ])
    expect(summary.recentPurchases.map(({ purchase: entry }) => entry.id)).toEqual([
      'p2',
      'p1',
      'p3',
      'p4',
    ])
  })
})
