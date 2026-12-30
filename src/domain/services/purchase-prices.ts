import type {
  PackageUnit,
  PriceObservation,
  PurchaseWithItems,
  ShoppingListItem,
  ShoppingListItemDraft,
} from '../entities/catalog'

/**
 * Preços reais pagos em compras (inclusive as lançadas da nota) viram
 * observações de preço para a comparação. É só leitura: nada é gravado de
 * novo e observação nunca conta como gasto — o gasto é a compra em si.
 * Item sem produto/apresentação da base não entra (não há como comparar
 * com segurança) e é contado à parte para a tela explicar o que falta.
 */
export function observationsFromPurchases(
  purchases: PurchaseWithItems[],
): PriceObservation[] {
  const observations: PriceObservation[] = []
  for (const { purchase, items } of purchases) {
    for (const item of items) {
      if (!item.productId || !item.presentationId || item.unitPriceCents <= 0) continue
      // Preço por pacote: vale para a apresentação inteira.
      // Preço por kg/L/unidade: vale para 1 dessa unidade.
      const perPackage = item.unit === 'pacote'
      if (
        perPackage &&
        (item.presentationQuantitySnapshot === undefined ||
          item.presentationUnitSnapshot === undefined)
      ) {
        continue
      }
      const packageQuantitySnapshot = perPackage
        ? item.presentationQuantitySnapshot!
        : 1
      const packageUnitSnapshot: PackageUnit = perPackage
        ? item.presentationUnitSnapshot!
        : (item.unit as PackageUnit)
      observations.push({
        id: `compra-${item.id}`,
        productId: item.productId,
        presentationId: item.presentationId,
        storeId: purchase.storeId,
        productNameSnapshot: item.description,
        ...(item.brandSnapshot ? { brandSnapshot: item.brandSnapshot } : {}),
        presentationLabelSnapshot: perPackage
          ? item.presentationLabelSnapshot ??
            `${packageQuantitySnapshot} ${packageUnitSnapshot}`
          : `1 ${packageUnitSnapshot}`,
        packageQuantitySnapshot,
        packageUnitSnapshot,
        storeNameSnapshot: purchase.storeNameSnapshot,
        priceCents: item.unitPriceCents,
        observedAt: purchase.purchasedAt.slice(0, 10),
        notes: 'Preço real pago em compra registrada (nota/histórico).',
        createdAt: purchase.createdAt,
        updatedAt: purchase.updatedAt,
      })
    }
  }
  return observations
}

function observationKey(observation: PriceObservation): string {
  return [
    observation.productId,
    observation.presentationId,
    observation.storeId,
    observation.priceCents,
    observation.observedAt,
    observation.packageQuantitySnapshot,
    observation.packageUnitSnapshot,
  ].join('|')
}

/** Junta observações anotadas e preços pagos sem duplicar o mesmo registro. */
export function mergePriceObservations(
  recorded: PriceObservation[],
  fromPurchases: PriceObservation[],
): PriceObservation[] {
  const seen = new Set(recorded.map(observationKey))
  return [
    ...recorded,
    ...fromPurchases.filter((observation) => !seen.has(observationKey(observation))),
  ]
}

export interface PurchasePriceSummary {
  /** Itens de compra com produto da base: entram na comparação. */
  linkedItemCount: number
  /** Itens de compra sem produto da base: ficam fora até cadastrar/vincular. */
  unlinkedItemCount: number
  unlinkedDescriptions: string[]
}

export function summarizePurchasePrices(
  purchases: PurchaseWithItems[],
): PurchasePriceSummary {
  let linkedItemCount = 0
  const unlinkedDescriptions: string[] = []
  for (const { items } of purchases) {
    for (const item of items) {
      if (item.productId && item.presentationId) linkedItemCount += 1
      else unlinkedDescriptions.push(item.description)
    }
  }
  return {
    linkedItemCount,
    unlinkedItemCount: unlinkedDescriptions.length,
    unlinkedDescriptions: [...new Set(unlinkedDescriptions)].slice(0, 5),
  }
}

const monthNames = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

/** Nome sugerido: compras do mês seguinte ao da compra de origem. */
export function suggestedListNameFromPurchase(entry: PurchaseWithItems): string {
  const purchased = new Date(entry.purchase.purchasedAt)
  const next = new Date(purchased.getFullYear(), purchased.getMonth() + 1, 1)
  const month = monthNames[next.getMonth()]
  const capitalized = month.charAt(0).toUpperCase() + month.slice(1)
  const date = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(purchased)
  const base = `Compras de ${capitalized} de ${next.getFullYear()}`
  const suffix = ` — baseada em ${date} · ${entry.purchase.storeNameSnapshot}`
  return (base + suffix).slice(0, 100).trim()
}

/**
 * Itens da nova lista a partir da compra: mesmas quantidades, produto
 * ligado quando existe na base e item avulso quando não. Nenhum preço é
 * copiado/inventado — estimativa só vem de observação conhecida.
 */
export function listItemDraftsFromPurchase(
  entry: PurchaseWithItems,
): ShoppingListItemDraft[] {
  return [...entry.items]
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((item) => ({
      ...(item.productId && item.presentationId
        ? { productId: item.productId, presentationId: item.presentationId }
        : {}),
      description: item.description,
      plannedQuantity:
        item.unit === 'unidade' ? Math.max(1, Math.round(item.quantity)) : item.quantity,
      plannedUnit: item.unit,
      ...(item.brandSnapshot ? { brandSnapshot: item.brandSnapshot } : {}),
      ...(item.presentationLabelSnapshot
        ? { presentationLabelSnapshot: item.presentationLabelSnapshot }
        : {}),
      ...(item.presentationQuantitySnapshot !== undefined
        ? { presentationQuantitySnapshot: item.presentationQuantitySnapshot }
        : {}),
      ...(item.presentationUnitSnapshot
        ? { presentationUnitSnapshot: item.presentationUnitSnapshot }
        : {}),
    }))
}

/**
 * Cesta virtual de uma compra registrada (da nota ou do histórico) para o
 * comparador: mesmos itens e quantidades, sem criar lista de verdade nem
 * duplicar dado algum — é só leitura para estimar quanto essa mesma cesta
 * custaria em cada mercado. Item sem produto da base continua na cesta e
 * aparece como fora da comparação, sem preço inventado.
 */
export function basketItemsFromPurchase(
  entry: PurchaseWithItems,
): ShoppingListItem[] {
  const sortedItems = [...entry.items].sort(
    (left, right) => left.sortOrder - right.sortOrder,
  )
  return listItemDraftsFromPurchase(entry).map((draft, index) => ({
    id: `cesta-compra-${sortedItems[index]?.id ?? index}`,
    listId: `compra:${entry.purchase.id}`,
    ...draft,
    checked: false,
    sortOrder: index,
    createdAt: entry.purchase.createdAt,
    updatedAt: entry.purchase.updatedAt,
    isArchived: false,
  }))
}
