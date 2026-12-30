import { describe, expect, it } from 'vitest'
import type { PurchaseWithItems, Store } from '../entities/catalog'
import { compareShoppingListPrices } from './price-comparison'
import {
  basketItemsFromPurchase,
  listItemDraftsFromPurchase,
  mergePriceObservations,
  observationsFromPurchases,
  suggestedListNameFromPurchase,
  summarizePurchasePrices,
} from './purchase-prices'

const importedPurchase: PurchaseWithItems = {
  purchase: {
    id: 'compra-nota',
    storeId: 'mercado-a',
    storeNameSnapshot: 'Mercado A',
    purchasedAt: '2026-12-20T15:00:00.000Z',
    totalCents: 5000,
    nfceKey: 'chave-ficticia',
    notes: 'Lançada da nota fiscal.',
    createdAt: '2026-12-20T15:05:00.000Z',
    updatedAt: '2026-12-20T15:05:00.000Z',
  },
  items: [
    {
      id: 'item-arroz',
      purchaseId: 'compra-nota',
      productId: 'arroz',
      presentationId: 'arroz-5kg',
      description: 'Arroz 5 kg',
      presentationLabelSnapshot: '5 kg',
      presentationQuantitySnapshot: 5,
      presentationUnitSnapshot: 'kg',
      quantity: 1,
      unit: 'pacote',
      unitPriceCents: 2490,
      subtotalCents: 2490,
      sortOrder: 0,
      createdAt: '2026-12-20T15:05:00.000Z',
      updatedAt: '2026-12-20T15:05:00.000Z',
    },
    {
      id: 'item-banana',
      purchaseId: 'compra-nota',
      productId: 'banana',
      presentationId: 'banana-1kg',
      description: 'Banana',
      presentationLabelSnapshot: '1 kg',
      presentationQuantitySnapshot: 1,
      presentationUnitSnapshot: 'kg',
      quantity: 2,
      unit: 'kg',
      unitPriceCents: 799,
      subtotalCents: 1598,
      sortOrder: 1,
      createdAt: '2026-12-20T15:05:00.000Z',
      updatedAt: '2026-12-20T15:05:00.000Z',
    },
    {
      id: 'item-avulso',
      purchaseId: 'compra-nota',
      description: 'Item só da nota',
      quantity: 1,
      unit: 'unidade',
      unitPriceCents: 912,
      subtotalCents: 912,
      sortOrder: 2,
      createdAt: '2026-12-20T15:05:00.000Z',
      updatedAt: '2026-12-20T15:05:00.000Z',
    },
  ],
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

describe('preços pagos em compras na comparação', () => {
  it('compra importada da nota vira observação com preço, mercado e data reais', () => {
    const observations = observationsFromPurchases([importedPurchase])
    expect(observations).toHaveLength(2)
    expect(observations[0]).toMatchObject({
      productId: 'arroz',
      storeId: 'mercado-a',
      storeNameSnapshot: 'Mercado A',
      priceCents: 2490,
      observedAt: '2026-12-20',
      packageQuantitySnapshot: 5,
      packageUnitSnapshot: 'kg',
    })
    // Item por kg: preço pago é por 1 kg.
    expect(observations[1]).toMatchObject({
      productId: 'banana',
      priceCents: 799,
      packageQuantitySnapshot: 1,
      packageUnitSnapshot: 'kg',
    })
    expect(summarizePurchasePrices([importedPurchase])).toEqual({
      linkedItemCount: 2,
      unlinkedItemCount: 1,
      unlinkedDescriptions: ['Item só da nota'],
    })
  })

  it('não duplica observação já gravada do mesmo preço pago', () => {
    const fromPurchase = observationsFromPurchases([importedPurchase])
    const recorded = [{ ...fromPurchase[0], id: 'observacao-gravada' }]
    expect(mergePriceObservations(recorded, fromPurchase)).toHaveLength(2)
  })

  it('lista criada da compra compara pacote e kg com o preço real pago', () => {
    const drafts = listItemDraftsFromPurchase(importedPurchase)
    const items = drafts.map((draft, index) => ({
      id: `linha-${index}`,
      listId: 'lista-nova',
      ...draft,
      checked: false,
      sortOrder: index,
      createdAt: '2026-12-30T12:00:00.000Z',
      updatedAt: '2026-12-30T12:00:00.000Z',
      isArchived: false,
    }))
    const result = compareShoppingListPrices(
      items,
      observationsFromPurchases([importedPurchase]),
      [store('mercado-a'), store('mercado-b')],
    )
    const estimateA = result.estimates.find((estimate) => estimate.storeId === 'mercado-a')
    // Arroz 2490 + banana 2 kg × 799 = 4088; item avulso sem preço inventado.
    expect(estimateA).toMatchObject({
      estimatedTotalCents: 4088,
      knownItemCount: 2,
      unknownItemCount: 1,
    })
  })

  it('rascunho da lista mantém quantidades, ligados e avulsos, sem preço', () => {
    const drafts = listItemDraftsFromPurchase(importedPurchase)
    expect(drafts).toHaveLength(3)
    expect(drafts[0]).toMatchObject({
      productId: 'arroz',
      presentationId: 'arroz-5kg',
      plannedQuantity: 1,
      plannedUnit: 'pacote',
    })
    expect(drafts[1]).toMatchObject({ plannedQuantity: 2, plannedUnit: 'kg' })
    expect(drafts[2].productId).toBeUndefined()
    expect(drafts.every((draft) => !('unitPriceCents' in draft))).toBe(true)
  })

  it('cesta virtual da compra importada estima com preço pago e cobertura, sem lista', () => {
    const basket = basketItemsFromPurchase(importedPurchase)
    expect(basket).toHaveLength(3)
    expect(basket.every((item) => item.listId === 'compra:compra-nota')).toBe(true)
    expect(basket[1]).toMatchObject({ plannedQuantity: 2, plannedUnit: 'kg' })
    expect(basket[2].productId).toBeUndefined()
    const result = compareShoppingListPrices(
      basket,
      observationsFromPurchases([importedPurchase]),
      [store('mercado-a'), store('mercado-b')],
    )
    const estimateA = result.estimates.find((estimate) => estimate.storeId === 'mercado-a')
    expect(estimateA).toMatchObject({
      estimatedTotalCents: 4088,
      knownItemCount: 2,
      unknownItemCount: 1,
    })
  })

  it('nome sugerido aponta para o mês seguinte ao da compra', () => {
    expect(suggestedListNameFromPurchase(importedPurchase)).toContain(
      'Compras de Janeiro de 2027',
    )
    expect(suggestedListNameFromPurchase(importedPurchase)).toContain('Mercado A')
  })
})
