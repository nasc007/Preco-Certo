import { describe, expect, it } from 'vitest'
import type {
  PackageUnit,
  PriceObservation,
  ShoppingListItem,
  Store,
} from '../entities/catalog'
import {
  compareProductPrices,
  compareShoppingListPrices,
  getPriceFreshness,
} from './price-comparison'

function price(
  id: string,
  storeId: string,
  quantity: number,
  unit: PackageUnit,
  cents: number,
  observedAt = '2026-12-10',
  productId = 'coffee',
): PriceObservation {
  return {
    id,
    productId,
    presentationId: `${id}-presentation`,
    storeId,
    productNameSnapshot: 'Café',
    presentationLabelSnapshot: `${quantity} ${unit}`,
    packageQuantitySnapshot: quantity,
    packageUnitSnapshot: unit,
    storeNameSnapshot: storeId,
    priceCents: cents,
    observedAt,
    createdAt: `${observedAt}T12:00:00.000Z`,
    updatedAt: `${observedAt}T12:00:00.000Z`,
  }
}

function store(id: string): Store {
  return {
    id,
    name: id,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    isArchived: false,
  }
}

function listItem(
  id: string,
  productId: string | undefined,
  quantity = 1,
  packageQuantity = 500,
  packageUnit: PackageUnit = 'g',
): ShoppingListItem {
  return {
    id,
    listId: 'list',
    ...(productId ? { productId } : {}),
    description: id,
    ...(productId ? {
      presentationId: `${productId}-presentation`,
      presentationLabelSnapshot: `${packageQuantity} ${packageUnit}`,
      presentationQuantitySnapshot: packageQuantity,
      presentationUnitSnapshot: packageUnit,
    } : {}),
    plannedQuantity: quantity,
    plannedUnit: productId ? 'pacote' : 'unidade',
    checked: false,
    sortOrder: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    isArchived: false,
  }
}

describe('price comparison', () => {
  it('normalizes different package sizes and excludes incompatible dimensions', () => {
    const result = compareProductPrices(
      [
        price('small', 'Store A', 500, 'g', 300, '2026-12-09'),
        price('large', 'Store B', 1, 'kg', 500, '2026-12-10'),
        price('liquid', 'Store C', 1, 'l', 250),
      ],
      'g',
    )

    expect(result).toMatchObject({
      unitLabel: 'kg',
      minimum: { id: 'large' },
      minimumCentsPerBaseUnit: 500,
      maximum: { id: 'small' },
      maximumCentsPerBaseUnit: 600,
      averageCentsPerBaseUnit: 550,
      history: [{ id: 'small' }, { id: 'large' }],
    })
    expect(result?.stores).toHaveLength(2)
  })

  it('marks price freshness at the 7 and 30 day thresholds', () => {
    const now = new Date('2026-12-31T12:00:00.000Z')
    expect(getPriceFreshness('2026-12-24', now)).toBe('recent')
    expect(getPriceFreshness('2026-12-01', now)).toBe('attention')
    expect(getPriceFreshness('2026-11-30', now)).toBe('old')
  })

  it('estimates partial store subtotals and split shopping only from known comparable prices', () => {
    const items = [listItem('coffee-line', 'coffee', 2), listItem('bread', undefined)]
    const observations = [
      price('store-a-coffee', 'A', 500, 'g', 300),
      price('store-b-coffee', 'B', 1, 'kg', 500),
    ]
    const result = compareShoppingListPrices(
      items,
      observations,
      [store('A'), store('B'), store('C')],
      ['A', 'B'],
    )

    expect(result.estimates.map(({ storeId, estimatedTotalCents, knownItemCount, unknownItemCount }) => ({
      storeId,
      estimatedTotalCents,
      knownItemCount,
      unknownItemCount,
    }))).toEqual([
      { storeId: 'A', estimatedTotalCents: 600, knownItemCount: 1, unknownItemCount: 1 },
      { storeId: 'B', estimatedTotalCents: 500, knownItemCount: 1, unknownItemCount: 1 },
      { storeId: 'C', estimatedTotalCents: 0, knownItemCount: 0, unknownItemCount: 2 },
    ])
    expect(result).toMatchObject({
      comparableItemCount: 1,
      unknownItemCount: 1,
      potentialSavingsCents: 100,
      split: {
        estimatedTotalCents: 500,
        knownItemCount: 1,
        unknownItemCount: 1,
        assignments: [{ storeId: 'B' }],
      },
    })
    expect(result.lowestCompleteStoreId).toBeUndefined()
  })

  it('only names a cheapest store when one store has prices for every list item', () => {
    const item = listItem('coffee-line', 'coffee', 1)
    const result = compareShoppingListPrices(
      [item],
      [
        price('a-price', 'A', 500, 'g', 300),
        price('b-price', 'B', 1, 'kg', 500),
      ],
      [store('A'), store('B')],
    )
    expect(result.lowestCompleteStoreId).toBe('B')
    expect(result.lowestCompleteStoreName).toBe('B')
  })
})
