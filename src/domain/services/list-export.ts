import type {
  PackageUnit,
  PlannedUnit,
  PriceObservation,
  ShoppingList,
  ShoppingListItem,
} from '../entities/catalog'
import { getPresentationLabel, normalizeSearchText } from '../validation/catalog'
import { priceCentsPerBaseUnit } from './price-comparison'

/**
 * Etapa 5 — compartilhamento, PDF e Excel.
 *
 * Este módulo é puro (sem React, IndexedDB ou APIs do navegador): monta os
 * dados exportáveis de uma lista a partir dos itens planejados e dos preços
 * observados, gera o texto simples, as linhas da planilha e o arquivo
 * `.mercado` (serialização, validação e deduplicação). A geração dos
 * arquivos PDF/XLSX e o compartilhamento ficam na infraestrutura.
 *
 * Regras:
 * - Preço estimado vem somente de preço observado conhecido (o mais recente
 *   do produto/apresentação). Sem observação comparável, o item fica sem
 *   preço — nunca inventamos valor.
 * - O total estimado soma apenas itens com preço e sempre acompanha a
 *   cobertura (quantos itens têm preço).
 * - O `.mercado` carrega só o necessário para reconstruir a lista: nada de
 *   compras, gastos, histórico ou IDs do dispositivo de origem.
 */

export interface ListExportItem {
  description: string
  /** Nome do produto sem o sufixo de marca, quando dá para separar. */
  productName: string
  brand?: string
  presentationLabel?: string
  presentationQuantity?: number
  presentationUnit?: PackageUnit
  quantity: number
  unit: PlannedUnit
  checked: boolean
  notes?: string
  /** Preço estimado por unidade planejada (pacote, kg, L...), em centavos. */
  estimatedUnitPriceCents?: number
  estimatedSubtotalCents?: number
  /** De onde veio a estimativa: mercado e data do preço observado. */
  estimateSource?: { storeName: string; observedAt: string }
}

export interface ListExportData {
  listName: string
  exportedAt: string
  items: ListExportItem[]
  estimatedTotalCents: number
  pricedItemCount: number
  totalItemCount: number
}

const unitFactors: Record<PackageUnit, { dimension: string; factor: number }> = {
  g: { dimension: 'mass', factor: 0.001 },
  kg: { dimension: 'mass', factor: 1 },
  ml: { dimension: 'volume', factor: 0.001 },
  l: { dimension: 'volume', factor: 1 },
  unidade: { dimension: 'count', factor: 1 },
}

export function plannedUnitLabel(unit: PlannedUnit): string {
  if (unit === 'pacote') return 'pacote(s)'
  if (unit === 'l') return 'L'
  return unit
}

function productNameOf(item: ShoppingListItem): string {
  const brand = item.brandSnapshot?.trim()
  if (brand && item.description.endsWith(` — ${brand}`)) {
    return item.description.slice(0, -` — ${brand}`.length).trim() || item.description
  }
  return item.description
}

function latestFirst(observations: PriceObservation[]): PriceObservation[] {
  return [...observations].sort(
    (left, right) =>
      right.observedAt.localeCompare(left.observedAt) ||
      right.createdAt.localeCompare(left.createdAt),
  )
}

/**
 * Estima o preço de um item da lista a partir dos preços observados do
 * produto. Prefere a observação mais recente da mesma apresentação; sem ela,
 * usa a mais recente de apresentação da mesma dimensão, normalizando pelo
 * conteúdo (ex.: preço do pacote de 1 kg estima o de 500 g pela metade).
 */
export function estimateListItemPrice(
  item: ShoppingListItem,
  observations: PriceObservation[],
): Pick<ListExportItem, 'estimatedUnitPriceCents' | 'estimatedSubtotalCents' | 'estimateSource'> {
  if (!item.productId) return {}
  const forProduct = latestFirst(observations.filter((obs) => obs.productId === item.productId))
  if (forProduct.length === 0) return {}

  const presentationDimension = item.presentationUnitSnapshot
    ? unitFactors[item.presentationUnitSnapshot].dimension
    : undefined
  const plannedDimension =
    item.plannedUnit === 'pacote' ? presentationDimension : unitFactors[item.plannedUnit].dimension

  const observation =
    forProduct.find((obs) => item.presentationId && obs.presentationId === item.presentationId) ??
    forProduct.find(
      (obs) => plannedDimension && unitFactors[obs.packageUnitSnapshot].dimension === plannedDimension,
    )
  if (!observation) return {}

  const centsPerBase = priceCentsPerBaseUnit(observation)
  let subtotal: number | undefined
  if (item.plannedUnit === 'pacote') {
    if (
      item.presentationQuantitySnapshot !== undefined &&
      item.presentationUnitSnapshot &&
      unitFactors[item.presentationUnitSnapshot].dimension ===
        unitFactors[observation.packageUnitSnapshot].dimension
    ) {
      const basePerPackage =
        item.presentationQuantitySnapshot * unitFactors[item.presentationUnitSnapshot].factor
      subtotal = centsPerBase * basePerPackage * item.plannedQuantity
    } else if (item.presentationId && observation.presentationId === item.presentationId) {
      subtotal = observation.priceCents * item.plannedQuantity
    }
  } else if (
    unitFactors[item.plannedUnit].dimension === unitFactors[observation.packageUnitSnapshot].dimension
  ) {
    subtotal = centsPerBase * unitFactors[item.plannedUnit].factor * item.plannedQuantity
  }
  if (subtotal === undefined || !Number.isFinite(subtotal) || subtotal <= 0) return {}

  const estimatedSubtotalCents = Math.round(subtotal)
  return {
    estimatedUnitPriceCents: Math.round(estimatedSubtotalCents / item.plannedQuantity),
    estimatedSubtotalCents,
    estimateSource: { storeName: observation.storeNameSnapshot, observedAt: observation.observedAt },
  }
}

export function buildListExportData(
  list: ShoppingList,
  items: ShoppingListItem[],
  observations: PriceObservation[],
  exportedAt = new Date().toISOString(),
): ListExportData {
  const exportItems: ListExportItem[] = items
    .filter((item) => !item.isArchived)
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((item) => ({
      description: item.description,
      productName: productNameOf(item),
      ...(item.brandSnapshot ? { brand: item.brandSnapshot } : {}),
      ...(item.presentationLabelSnapshot
        ? { presentationLabel: item.presentationLabelSnapshot }
        : {}),
      ...(item.presentationQuantitySnapshot !== undefined
        ? { presentationQuantity: item.presentationQuantitySnapshot }
        : {}),
      ...(item.presentationUnitSnapshot
        ? { presentationUnit: item.presentationUnitSnapshot }
        : {}),
      quantity: item.plannedQuantity,
      unit: item.plannedUnit,
      checked: item.checked,
      ...(item.notes ? { notes: item.notes } : {}),
      ...estimateListItemPrice(item, observations),
    }))

  const priced = exportItems.filter((item) => item.estimatedSubtotalCents !== undefined)
  return {
    listName: list.name,
    exportedAt,
    items: exportItems,
    estimatedTotalCents: priced.reduce((sum, item) => sum + (item.estimatedSubtotalCents ?? 0), 0),
    pricedItemCount: priced.length,
    totalItemCount: exportItems.length,
  }
}

function formatMoney(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
}

function formatQuantity(quantity: number): string {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(quantity)
}

export function formatExportDate(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso))
}

/** Texto simples da lista, pronto para colar no WhatsApp. */
export function buildListText(data: ListExportData): string {
  const lines: string[] = [`🛒 ${data.listName} — ${formatExportDate(data.exportedAt)}`, '']
  for (const item of data.items) {
    const mark = item.checked ? '✅' : '⬜'
    const presentation = item.presentationLabel ? ` (${item.presentationLabel})` : ''
    const price =
      item.estimatedSubtotalCents !== undefined
        ? ` — ${formatMoney(item.estimatedSubtotalCents)}`
        : ''
    lines.push(
      `${mark} ${formatQuantity(item.quantity)} ${plannedUnitLabel(item.unit)} · ${item.description}${presentation}${price}`,
    )
    if (item.notes) lines.push(`   Obs.: ${item.notes}`)
  }
  lines.push('')
  if (data.pricedItemCount > 0) {
    lines.push(
      `Total estimado: ${formatMoney(data.estimatedTotalCents)} (${data.pricedItemCount} de ${data.totalItemCount} itens com preço conhecido)`,
    )
  } else {
    lines.push('Sem preços conhecidos para estimar o total.')
  }
  lines.push('Gerado pelo Preço Certo')
  return lines.join('\n')
}

export interface SpreadsheetRow {
  produto: string
  marca: string
  quantidade: number
  unidade: string
  /** Preço estimado por unidade planejada, em reais (número, não texto). */
  preco?: number
  subtotal?: number
  status: 'Comprado' | 'Pendente'
}

export const SPREADSHEET_HEADERS = [
  'Produto',
  'Marca',
  'Quantidade',
  'Unidade',
  'Preço',
  'Subtotal',
  'Status',
] as const

export function buildSpreadsheetRows(data: ListExportData): SpreadsheetRow[] {
  return data.items.map((item) => ({
    produto: item.presentationLabel
      ? `${item.productName} (${item.presentationLabel})`
      : item.productName,
    marca: item.brand ?? '',
    quantidade: item.quantity,
    unidade: plannedUnitLabel(item.unit),
    ...(item.estimatedUnitPriceCents !== undefined
      ? { preco: item.estimatedUnitPriceCents / 100 }
      : {}),
    ...(item.estimatedSubtotalCents !== undefined
      ? { subtotal: item.estimatedSubtotalCents / 100 }
      : {}),
    status: item.checked ? 'Comprado' : 'Pendente',
  }))
}

/* ------------------------------------------------------------------ */
/* Arquivo .mercado                                                    */
/* ------------------------------------------------------------------ */

export const MERCADO_FORMAT = 'preco-certo.mercado'
export const MERCADO_VERSION = 1
export const MERCADO_MAX_ITEMS = 500
export const MERCADO_MAX_BYTES = 1_000_000

export interface MercadoItem {
  description: string
  brand?: string
  presentationLabel?: string
  presentationQuantity?: number
  presentationUnit?: PackageUnit
  quantity: number
  unit: PlannedUnit
  checked?: boolean
  notes?: string
  /** Preço estimado por unidade planejada, em centavos. Só referência:
   *  na importação ele NÃO vira observação de preço nem despesa. */
  estimatedUnitPriceCents?: number
}

export interface MercadoFile {
  format: typeof MERCADO_FORMAT
  version: number
  exportedAt: string
  app: string
  list: { name: string }
  items: MercadoItem[]
}

export function buildMercadoFile(data: ListExportData): MercadoFile {
  return {
    format: MERCADO_FORMAT,
    version: MERCADO_VERSION,
    exportedAt: data.exportedAt,
    app: 'Preço Certo',
    list: { name: data.listName },
    items: data.items.map((item) => ({
      description: item.description,
      ...(item.brand ? { brand: item.brand } : {}),
      ...(item.presentationLabel ? { presentationLabel: item.presentationLabel } : {}),
      ...(item.presentationQuantity !== undefined
        ? { presentationQuantity: item.presentationQuantity }
        : {}),
      ...(item.presentationUnit ? { presentationUnit: item.presentationUnit } : {}),
      quantity: item.quantity,
      unit: item.unit,
      ...(item.checked ? { checked: true } : {}),
      ...(item.notes ? { notes: item.notes } : {}),
      ...(item.estimatedUnitPriceCents !== undefined
        ? { estimatedUnitPriceCents: item.estimatedUnitPriceCents }
        : {}),
    })),
  }
}

export function serializeMercadoFile(data: ListExportData): string {
  return `${JSON.stringify(buildMercadoFile(data), null, 2)}\n`
}

export class MercadoImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MercadoImportError'
  }
}

const packageUnits: PackageUnit[] = ['g', 'kg', 'ml', 'l', 'unidade']
const plannedUnits: PlannedUnit[] = [...packageUnits, 'pacote']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readText(
  record: Record<string, unknown>,
  key: string,
  maxLength: number,
  context: string,
): string | undefined {
  const value = record[key]
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string') {
    throw new MercadoImportError(`${context}: o campo "${key}" deveria ser texto.`)
  }
  const trimmed = value.trim()
  if (!trimmed) return undefined
  if (trimmed.length > maxLength) {
    throw new MercadoImportError(`${context}: o campo "${key}" é longo demais (máx. ${maxLength}).`)
  }
  return trimmed
}

function parseMercadoItem(value: unknown, index: number): MercadoItem {
  const context = `Item ${index + 1}`
  if (!isRecord(value)) throw new MercadoImportError(`${context}: formato inválido.`)
  const description = readText(value, 'description', 160, context)
  if (!description) throw new MercadoImportError(`${context}: falta a descrição do item.`)

  const quantity = value.quantity
  if (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) {
    throw new MercadoImportError(`${context} (${description}): quantidade inválida.`)
  }
  const unit = value.unit
  if (typeof unit !== 'string' || !plannedUnits.includes(unit as PlannedUnit)) {
    throw new MercadoImportError(`${context} (${description}): unidade inválida.`)
  }
  if (unit === 'unidade' && !Number.isInteger(quantity)) {
    throw new MercadoImportError(`${context} (${description}): quantidade de unidades deve ser inteira.`)
  }

  const brand = readText(value, 'brand', 80, context)
  const notes = readText(value, 'notes', 500, context)

  let presentationQuantity: number | undefined
  let presentationUnit: PackageUnit | undefined
  let presentationLabel = readText(value, 'presentationLabel', 60, context)
  if (value.presentationQuantity !== undefined || value.presentationUnit !== undefined) {
    const pq = value.presentationQuantity
    const pu = value.presentationUnit
    if (typeof pq !== 'number' || !Number.isFinite(pq) || pq <= 0 || pq > 1_000_000_000) {
      throw new MercadoImportError(`${context} (${description}): tamanho da apresentação inválido.`)
    }
    if (typeof pu !== 'string' || !packageUnits.includes(pu as PackageUnit)) {
      throw new MercadoImportError(`${context} (${description}): unidade da apresentação inválida.`)
    }
    if (pu === 'unidade' && !Number.isInteger(pq)) {
      throw new MercadoImportError(`${context} (${description}): apresentação em unidades deve ser inteira.`)
    }
    presentationQuantity = pq
    presentationUnit = pu as PackageUnit
    presentationLabel = presentationLabel ?? getPresentationLabel(pq, presentationUnit)
  }

  let estimatedUnitPriceCents: number | undefined
  if (value.estimatedUnitPriceCents !== undefined) {
    const price = value.estimatedUnitPriceCents
    if (typeof price !== 'number' || !Number.isSafeInteger(price) || price <= 0) {
      throw new MercadoImportError(`${context} (${description}): preço estimado inválido.`)
    }
    estimatedUnitPriceCents = price
  }

  return {
    description,
    ...(brand ? { brand } : {}),
    ...(presentationLabel ? { presentationLabel } : {}),
    ...(presentationQuantity !== undefined ? { presentationQuantity } : {}),
    ...(presentationUnit ? { presentationUnit } : {}),
    quantity,
    unit: unit as PlannedUnit,
    ...(value.checked === true ? { checked: true } : {}),
    ...(notes ? { notes } : {}),
    ...(estimatedUnitPriceCents !== undefined ? { estimatedUnitPriceCents } : {}),
  }
}

export interface ParsedMercadoFile {
  listName: string
  exportedAt?: string
  items: MercadoItem[]
  /** Quantos itens repetidos foram juntados na deduplicação. */
  mergedDuplicates: number
}

function mercadoItemKey(item: MercadoItem): string {
  return [
    normalizeSearchText(item.description),
    normalizeSearchText(item.brand ?? ''),
    item.presentationQuantity ?? '',
    item.presentationUnit ?? '',
    item.unit,
    normalizeSearchText(item.notes ?? ''),
  ].join('|')
}

/** Junta itens idênticos do arquivo somando as quantidades. */
export function dedupeMercadoItems(items: MercadoItem[]): {
  items: MercadoItem[]
  mergedDuplicates: number
} {
  const byKey = new Map<string, MercadoItem>()
  let mergedDuplicates = 0
  for (const item of items) {
    const key = mercadoItemKey(item)
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, { ...item })
      continue
    }
    mergedDuplicates += 1
    existing.quantity += item.quantity
    existing.checked = Boolean(existing.checked && item.checked) || undefined
    if (existing.estimatedUnitPriceCents === undefined) {
      existing.estimatedUnitPriceCents = item.estimatedUnitPriceCents
    }
  }
  return { items: [...byKey.values()], mergedDuplicates }
}

export function parseMercadoFile(text: string): ParsedMercadoFile {
  if (new TextEncoder().encode(text).length > MERCADO_MAX_BYTES) {
    throw new MercadoImportError('Arquivo grande demais para ser uma lista .mercado (máx. 1 MB).')
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new MercadoImportError(
      'Este arquivo não é uma lista .mercado válida (não consegui ler o conteúdo). Confira se selecionou o arquivo certo.',
    )
  }
  if (!isRecord(raw) || raw.format !== MERCADO_FORMAT) {
    throw new MercadoImportError(
      'Este arquivo não é uma lista .mercado do Preço Certo. Exporte a lista pelo botão Compartilhar e tente de novo.',
    )
  }
  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1) {
    throw new MercadoImportError('Arquivo .mercado com versão inválida.')
  }
  if (raw.version > MERCADO_VERSION) {
    throw new MercadoImportError(
      'Esta lista foi exportada por uma versão mais nova do Preço Certo. Atualize o aplicativo para importar.',
    )
  }
  if (!isRecord(raw.list)) throw new MercadoImportError('Arquivo .mercado sem os dados da lista.')
  const listName = readText(raw.list, 'name', 100, 'Lista')
  if (!listName) throw new MercadoImportError('Arquivo .mercado sem nome da lista.')
  if (!Array.isArray(raw.items)) throw new MercadoImportError('Arquivo .mercado sem itens.')
  if (raw.items.length === 0) throw new MercadoImportError('Esta lista está vazia, nada para importar.')
  if (raw.items.length > MERCADO_MAX_ITEMS) {
    throw new MercadoImportError(`Lista com itens demais para importar (máx. ${MERCADO_MAX_ITEMS}).`)
  }

  const parsed = raw.items.map((item, index) => parseMercadoItem(item, index))
  const { items, mergedDuplicates } = dedupeMercadoItems(parsed)
  return {
    listName,
    ...(typeof raw.exportedAt === 'string' ? { exportedAt: raw.exportedAt } : {}),
    items,
    mergedDuplicates,
  }
}

/**
 * Nome para a lista importada sem sobrescrever nenhuma existente:
 * "Compra da semana" → "Compra da semana (importada)" → "... (importada 2)".
 */
export function uniqueImportedListName(desiredName: string, existingNames: string[]): string {
  const taken = new Set(existingNames.map((name) => normalizeSearchText(name)))
  if (!taken.has(normalizeSearchText(desiredName))) return desiredName
  const base = `${desiredName} (importada)`
  if (!taken.has(normalizeSearchText(base))) return base
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${desiredName} (importada ${suffix})`
    if (!taken.has(normalizeSearchText(candidate))) return candidate
  }
}

/** Nome de produto a partir da descrição/marca do item importado. */
export function mercadoProductName(item: MercadoItem): string {
  const brand = item.brand?.trim()
  if (brand && item.description.endsWith(` — ${brand}`)) {
    return item.description.slice(0, -` — ${brand}`.length).trim() || item.description
  }
  return item.description
}
