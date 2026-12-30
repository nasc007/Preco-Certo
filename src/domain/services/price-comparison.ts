import type {
  ListComparison,
  PriceFreshness,
  PriceObservation,
  PriceComparison,
  PackageUnit,
  ShoppingListItem,
  Store,
} from '../entities/catalog'

type Dimension = 'mass' | 'volume' | 'count'

const unitMetadata: Record<PackageUnit, { dimension: Dimension; factor: number; label: string }> = {
  g: { dimension: 'mass', factor: 0.001, label: 'kg' },
  kg: { dimension: 'mass', factor: 1, label: 'kg' },
  ml: { dimension: 'volume', factor: 0.001, label: 'L' },
  l: { dimension: 'volume', factor: 1, label: 'L' },
  unidade: { dimension: 'count', factor: 1, label: 'unidade' },
}

export function getPriceFreshness(observedAt: string, now = new Date()): PriceFreshness {
  const observedDate = new Date(`${observedAt.slice(0, 10)}T00:00:00.000Z`)
  const currentDate = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`)
  const ageInDays = Math.max(0, Math.floor((currentDate.getTime() - observedDate.getTime()) / 86_400_000))
  if (ageInDays <= 7) return 'recent'
  if (ageInDays <= 30) return 'attention'
  return 'old'
}

export function getPriceAgeInDays(observedAt: string, now = new Date()): number {
  const observedDate = new Date(`${observedAt.slice(0, 10)}T00:00:00.000Z`)
  const currentDate = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`)
  return Math.max(0, Math.floor((currentDate.getTime() - observedDate.getTime()) / 86_400_000))
}

export function priceCentsPerBaseUnit(observation: PriceObservation): number {
  const unit = unitMetadata[observation.packageUnitSnapshot]
  return observation.priceCents / (observation.packageQuantitySnapshot * unit.factor)
}

function sameDimension(left: PackageUnit, right: PackageUnit): boolean {
  return unitMetadata[left].dimension === unitMetadata[right].dimension
}

function latestByDate(observations: PriceObservation[]): PriceObservation[] {
  return [...observations].sort((left, right) =>
    right.observedAt.localeCompare(left.observedAt) ||
    right.createdAt.localeCompare(left.createdAt),
  )
}

export function compareProductPrices(
  observations: PriceObservation[],
  targetUnit: PackageUnit,
): PriceComparison | undefined {
  const comparable = latestByDate(
    observations.filter((item) => sameDimension(item.packageUnitSnapshot, targetUnit)),
  )
  if (comparable.length === 0) return undefined

  const orderedByUnitPrice = [...comparable].sort(
    (left, right) => priceCentsPerBaseUnit(left) - priceCentsPerBaseUnit(right),
  )
  const stores = new Map<string, PriceObservation>()
  for (const observation of comparable) {
    if (!stores.has(observation.storeId)) stores.set(observation.storeId, observation)
  }

  return {
    unitLabel: unitMetadata[targetUnit].label,
    minimum: orderedByUnitPrice[0],
    minimumCentsPerBaseUnit: priceCentsPerBaseUnit(orderedByUnitPrice[0]),
    maximum: orderedByUnitPrice[orderedByUnitPrice.length - 1],
    maximumCentsPerBaseUnit: priceCentsPerBaseUnit(orderedByUnitPrice[orderedByUnitPrice.length - 1]),
    averageCentsPerBaseUnit:
      comparable.reduce((sum, item) => sum + priceCentsPerBaseUnit(item), 0) / comparable.length,
    latest: comparable[0],
    latestCentsPerBaseUnit: priceCentsPerBaseUnit(comparable[0]),
    cheapestStoreId: orderedByUnitPrice[0].storeId,
    history: [...comparable].reverse(),
    stores: [...stores.entries()].map(([storeId, latest]) => ({
      storeId,
      storeName: latest.storeNameSnapshot,
      latest,
      centsPerBaseUnit: priceCentsPerBaseUnit(latest),
    })),
  }
}

interface ComparableListLine {
  item: ShoppingListItem
  byStore: Map<string, { observation: PriceObservation; estimatedLineCents: number }>
}

function estimateLine(
  item: ShoppingListItem,
  observation: PriceObservation,
): number | undefined {
  // Item por pacote: quantidade planejada × tamanho da apresentação.
  // Item por kg/L/g/ml/unidade (comum em lista criada de compra da nota):
  // quantidade planejada na própria unidade, convertida para a base.
  const plannedUnit: PackageUnit | undefined =
    item.plannedUnit === 'pacote' ? item.presentationUnitSnapshot : item.plannedUnit
  if (!plannedUnit || !sameDimension(plannedUnit, observation.packageUnitSnapshot)) {
    return undefined
  }
  const perPlannedUnit =
    item.plannedUnit === 'pacote' ? item.presentationQuantitySnapshot : 1
  if (perPlannedUnit === undefined) return undefined
  const targetBaseQuantity =
    perPlannedUnit * unitMetadata[plannedUnit].factor * item.plannedQuantity
  return Math.round(priceCentsPerBaseUnit(observation) * targetBaseQuantity)
}

export function compareShoppingListPrices(
  items: ShoppingListItem[],
  observations: PriceObservation[],
  stores: Store[],
  splitStoreIds?: [string, string],
): ListComparison {
  const activeItems = items.filter((item) => !item.isArchived)
  const activeStoreIds = new Set(stores.filter((store) => !store.isArchived).map((store) => store.id))
  const byProduct = new Map<string, PriceObservation[]>()
  for (const observation of observations) {
    if (!activeStoreIds.has(observation.storeId)) continue
    const productPrices = byProduct.get(observation.productId) ?? []
    productPrices.push(observation)
    byProduct.set(observation.productId, productPrices)
  }

  const lines: ComparableListLine[] = activeItems.map((item) => {
    const observationsForProduct = item.productId ? byProduct.get(item.productId) ?? [] : []
    const latestPerStore = new Map<string, PriceObservation>()
    const plannedUnit: PackageUnit | undefined =
      item.plannedUnit === 'pacote' ? item.presentationUnitSnapshot : item.plannedUnit
    for (const observation of latestByDate(observationsForProduct)) {
      if (!plannedUnit ||
        !sameDimension(plannedUnit, observation.packageUnitSnapshot)) continue
      if (!latestPerStore.has(observation.storeId)) {
        latestPerStore.set(observation.storeId, observation)
      }
    }

    const byStore = new Map<string, { observation: PriceObservation; estimatedLineCents: number }>()
    for (const [storeId, observation] of latestPerStore) {
      const estimatedLineCents = estimateLine(item, observation)
      if (estimatedLineCents !== undefined) byStore.set(storeId, { observation, estimatedLineCents })
    }
    return { item, byStore }
  })

  const estimates: ListComparison['estimates'] = stores
    .filter((store) => !store.isArchived)
    .map((store) => {
      const prices = lines.flatMap(({ item, byStore }) => {
        const quote = byStore.get(store.id)
        if (!quote) return []
        return [{
          listItemId: item.id,
          itemDescription: item.description,
          estimatedLineCents: quote.estimatedLineCents,
          observation: quote.observation,
        }]
      })
      return {
        storeId: store.id,
        storeName: store.name,
        estimatedTotalCents: prices.reduce((sum, item) => sum + item.estimatedLineCents, 0),
        knownItemCount: prices.length,
        unknownItemCount: activeItems.length - prices.length,
        prices,
      }
    })

  const comparableLines = lines.filter(({ byStore }) => byStore.size >= 2)
  const potentialSavingsCents = comparableLines.reduce((total, { byStore }) => {
    const amounts = [...byStore.values()].map(({ estimatedLineCents }) => estimatedLineCents)
    return total + Math.max(...amounts) - Math.min(...amounts)
  }, 0)

  const completeEstimates = estimates
    .filter((estimate) => estimate.knownItemCount === activeItems.length && activeItems.length > 0)
    .sort((left, right) => left.estimatedTotalCents - right.estimatedTotalCents)
  const lowestComplete = completeEstimates[0]

  let split: ListComparison['split']
  if (splitStoreIds && splitStoreIds[0] !== splitStoreIds[1]) {
    const [firstStoreId, secondStoreId] = splitStoreIds
    const firstStore = stores.find((store) => store.id === firstStoreId && !store.isArchived)
    const secondStore = stores.find((store) => store.id === secondStoreId && !store.isArchived)
    if (firstStore && secondStore) {
      const assignments = lines.flatMap(({ item, byStore }) => {
        const firstQuote = byStore.get(firstStoreId)
        const secondQuote = byStore.get(secondStoreId)
        const quote =
          firstQuote && secondQuote
            ? firstQuote.estimatedLineCents <= secondQuote.estimatedLineCents
              ? { ...firstQuote, storeId: firstStoreId, storeName: firstStore.name }
              : { ...secondQuote, storeId: secondStoreId, storeName: secondStore.name }
            : firstQuote
              ? { ...firstQuote, storeId: firstStoreId, storeName: firstStore.name }
              : secondQuote
                ? { ...secondQuote, storeId: secondStoreId, storeName: secondStore.name }
                : undefined
        if (!quote) return []
        return [{
          listItemId: item.id,
          itemDescription: item.description,
          storeId: quote.storeId,
          storeName: quote.storeName,
          estimatedLineCents: quote.estimatedLineCents,
          observation: quote.observation,
        }]
      })
      split = {
        storeIds: [firstStoreId, secondStoreId],
        estimatedTotalCents: assignments.reduce((sum, item) => sum + item.estimatedLineCents, 0),
        knownItemCount: assignments.length,
        unknownItemCount: activeItems.length - assignments.length,
        assignments,
      }
    }
  }

  return {
    estimates,
    comparableItemCount: comparableLines.length,
    unknownItemCount: lines.filter(({ byStore }) => byStore.size === 0).length,
    potentialSavingsCents,
    ...(lowestComplete
      ? {
          lowestCompleteStoreId: lowestComplete.storeId,
          lowestCompleteStoreName: lowestComplete.storeName,
        }
      : {}),
    ...(split ? { split } : {}),
  }
}
