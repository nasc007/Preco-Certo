import type { CatalogProduct, PackageUnit, PlannedUnit, Store } from '../entities/catalog'
import { normalizeSearchText } from '../validation/catalog'

/**
 * Leitura de texto de cupom fiscal (NFC-e) vindo de OCR feito no aparelho.
 *
 * O OCR de foto de cupom térmico erra: troca letras, junta linhas e perde
 * valores. Por isso este parser é tolerante e o resultado NUNCA é salvo
 * direto — ele alimenta uma prévia editável que a pessoa confirma.
 * Nada aqui conhece dados reais: os testes usam cupom fictício.
 */

export interface ReceiptItemDraft {
  /** Descrição como lida (editável na prévia). */
  description: string
  /** Código de barras / código interno do item, quando lido. */
  code?: string
  quantity: number
  unit: PlannedUnit
  unitPriceCents: number
  totalCents: number
  /** Tamanho da embalagem citado na descrição (ex.: "1,6kg", "500g"). */
  packageQuantity?: number
  packageUnit?: PackageUnit
  /** true quando quantidade × preço não fecha com o total lido. */
  needsReview: boolean
}

export interface ParsedReceipt {
  storeName?: string
  /** ISO local (sem fuso) no formato de input datetime-local. */
  purchasedAt?: string
  items: ReceiptItemDraft[]
  discountCents: number
  /** Total impresso na nota, quando lido. */
  totalCents?: number
  paymentMethod?: string
  /** Chave de acesso da NFC-e (44 dígitos), quando lida do QR/texto. */
  nfceKey?: string
}

const MONEY_RE = /-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+[.,]\d{2}/g

function moneyToCents(token: string): number {
  const negative = token.trim().startsWith('-')
  const cleaned = token.replace(/-/g, '').trim()
  let value: number
  if (cleaned.includes(',')) {
    value = Number(cleaned.replace(/\./g, '').replace(',', '.'))
  } else {
    value = Number(cleaned)
  }
  const cents = Math.round(value * 100)
  return negative ? -cents : cents
}

function moneyTokens(line: string): number[] {
  return [...line.matchAll(MONEY_RE)].map((match) => moneyToCents(match[0]))
}

function parseDecimal(token: string): number {
  return Number(token.replace(/\./g, '').replace(',', '.'))
}

/** Extrai e valida (dígito verificador) a chave de acesso de 44 dígitos. */
export function extractNfceKey(text: string): string | undefined {
  const candidates = [
    ...text.matchAll(/\d{44}/g),
    ...text.matchAll(/(?:\d{4}[ ]?){10}\d{4}/g),
  ]
  for (const match of candidates) {
    const key = match[0].replace(/\D/g, '')
    if (key.length !== 44) continue
    // Dígito verificador módulo 11 da chave da NF-e/NFC-e.
    let sum = 0
    let weight = 2
    for (let index = 42; index >= 0; index -= 1) {
      sum += Number(key[index]) * weight
      weight = weight === 9 ? 2 : weight + 1
    }
    const rest = sum % 11
    const expected = rest === 0 || rest === 1 ? 0 : 11 - rest
    if (expected === Number(key[43])) return key
  }
  return undefined
}

function extractStoreName(lines: string[]): string | undefined {
  const headerEnd = lines.findIndex((line) =>
    /documento auxiliar|nota fiscal de consumidor/i.test(line),
  )
  const header = (headerEnd >= 0 ? lines.slice(0, headerEnd) : lines.slice(0, 6))
    .map((line) => line.trim())
    .filter((line) => line.length >= 3)
    .filter((line) => !/cnpj|cpf|fone|telefone/i.test(line))
    .filter((line) => !/^(rua|av\.?|avenida|rod\.?|estrada|travessa)\b/i.test(line))
    .filter((line) => /[a-zà-ÿ]{3}/i.test(line))
    // Linha de item ou de cabeçalho de itens nunca é o nome do mercado:
    // quando o OCR perde o topo da nota, é melhor não sugerir nome
    // nenhum do que sugerir um item como supermercado.
    .filter((line) => !/^\d{1,3}\s+[\dA-Za-z]{4,14}\s/.test(line))
    .filter((line) => !/\b(descricao|codigo|qtde|total)\b/.test(normalizeSearchText(line)))
  if (header.length === 0) return undefined
  const marketLine =
    header.find((line) =>
      /mercado|hiper|super|atacad|varej|mercearia|emporio|empório/i.test(line),
    ) ?? header.reduce((best, line) => (line.length > best.length ? line : best), header[0])
  return marketLine
    .replace(/\s+/g, ' ')
    .replace(/\bS\/?A\b.*$/i, '')
    .replace(/\bLTDA\b.*$/i, '')
    .replace(/\s*-\s*[A-ZÀ-Ÿ ]+$/, '')
    .trim()
}

function extractDateTime(text: string): string | undefined {
  const match = text.match(
    /(\d{2})\/(\d{2})\/(\d{2,4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/,
  )
  if (!match) return undefined
  const [, day, month, rawYear, hour = '12', minute = '00'] = match
  const year = rawYear.length === 2 ? `20${rawYear}` : rawYear
  const dayNumber = Number(day)
  const monthNumber = Number(month)
  if (dayNumber < 1 || dayNumber > 31 || monthNumber < 1 || monthNumber > 12) return undefined
  return `${year}-${month}-${day}T${hour}:${minute}`
}

function extractTotal(lines: string[]): number | undefined {
  for (const line of lines) {
    if (/valor a pagar|valor total|total a pagar/i.test(line)) {
      const values = moneyTokens(line).filter((value) => value > 0)
      if (values.length > 0) return values[values.length - 1]
    }
  }
  // "Valor a Pagar R$" e o valor na linha seguinte (colunas do cupom).
  for (let index = 0; index < lines.length - 1; index += 1) {
    if (/valor a pagar/i.test(lines[index])) {
      const values = moneyTokens(lines[index + 1]).filter((value) => value > 0)
      if (values.length > 0) return values[values.length - 1]
    }
  }
  return undefined
}

function extractPaymentMethod(text: string): string | undefined {
  const normalized = normalizeSearchText(text)
  if (/cartao (de )?credito/.test(normalized)) return 'Cartão de crédito'
  if (/cartao (de )?debito/.test(normalized)) return 'Cartão de débito'
  if (/\bpix\b/.test(normalized)) return 'Pix'
  if (/dinheiro/.test(normalized)) return 'Dinheiro'
  if (/vale|ticket|alimentacao/.test(normalized)) return 'Vale'
  return undefined
}

const QTY_RE =
  /(\d+(?:[.,]\d{1,3})?)\s*(KG|K6|UN|UH|UND|LT|L|ML|G)\b/i

function unitFromToken(token: string): PlannedUnit {
  const upper = token.toUpperCase()
  if (upper === 'KG' || upper === 'K6') return 'kg'
  if (upper === 'LT' || upper === 'L') return 'l'
  if (upper === 'ML') return 'ml'
  if (upper === 'G') return 'g'
  return 'unidade'
}

function packageFromDescription(description: string): {
  packageQuantity?: number
  packageUnit?: PackageUnit
} {
  const match = description.match(/(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b/i)
  if (!match) return {}
  const quantity = parseDecimal(match[1])
  const unit = match[2].toLowerCase() as PackageUnit
  if (!Number.isFinite(quantity) || quantity <= 0) return {}
  // "200G" no nome é embalagem; quantidade pesada vem na linha de QTDE.
  return { packageQuantity: quantity, packageUnit: unit }
}

function cleanDescription(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/\s+(kg|k6|ka|un|und|uh)$/i, '')
    .replace(/^[^a-zà-ÿ0-9]+/i, '')
    .trim()
}

interface RawItem {
  description: string
  code?: string
  quantity?: number
  unit?: PlannedUnit
  unitPriceCents?: number
  totalCents?: number
  /** Só um valor lido na linha (o outro se perdeu no OCR). */
  singleValue?: boolean
}

function applyQtyLine(item: RawItem, line: string): boolean {
  const qtyMatch = line.match(QTY_RE)
  // Remove a quantidade antes de procurar valores: "0,765KG" contém
  // "0,76", que não é dinheiro.
  const withoutQty = qtyMatch ? line.replace(qtyMatch[0], ' ') : line
  const values = moneyTokens(withoutQty)
  if (!qtyMatch && values.length === 0) return false
  if (qtyMatch) {
    item.quantity = parseDecimal(qtyMatch[1])
    item.unit = unitFromToken(qtyMatch[2])
  }
  if (values.length >= 2) {
    item.unitPriceCents = values[values.length - 2]
    item.totalCents = values[values.length - 1]
  } else if (values.length === 1) {
    // A nota traz preço unitário e total; quando só um sobrevive ao OCR,
    // o unitário é a leitura mais útil (o total sai da multiplicação) e
    // o item fica marcado para conferência.
    item.unitPriceCents = values[0]
    item.singleValue = true
  }
  return true
}

export function parseReceiptText(text: string): ParsedReceipt {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  const items: RawItem[] = []
  let discountCents = 0
  let current: RawItem | undefined
  let inItems = false

  for (const line of lines) {
    const normalized = normalizeSearchText(line)
    if (/item codigo descricao|qtde un vl/.test(normalized)) {
      inItems = true
      continue
    }
    if (/qtde\.? total de itens|valor a pagar|forma pagamento/.test(normalized)) {
      inItems = false
      current = undefined
      continue
    }
    if (/^desconto\b/i.test(line) || /\bdesconto\b.*-\s?\d/i.test(line)) {
      const values = moneyTokens(line)
      const negative = values.find((value) => value < 0)
      if (negative !== undefined) discountCents += Math.abs(negative)
      else if (values.length > 0) discountCents += Math.abs(values[0])
      continue
    }
    if (!inItems && items.length === 0) {
      // Antes do cabeçalho de itens só aceita linha numerada de item,
      // porque o OCR às vezes perde a linha "ITEM CODIGO DESCRICAO".
      if (!/^\d{1,3}\s+\d{4,14}\s+\S/.test(line)) continue
      inItems = true
    }
    if (!inItems) continue

    // O OCR costuma garra o número do item ("| 6569 CENOURA kg",
    // "7691150091504 LAVA ROUPA..."): aceita código no começo da linha
    // mesmo sem o número do item ou com lixo antes dele.
    const itemStart =
      line.match(/^\d{1,3}\s+(\d{4,14})\s+(.+)$/) ??
      line.match(/^\D{0,3}(\d{4,14})\s+([A-Za-zÀ-ÿ].{2,})$/)
    if (itemStart) {
      current = { code: itemStart[1], description: itemStart[2] }
      items.push(current)
      // Quantidade/valores podem vir na mesma linha, depois da descrição.
      const qtyIndex = current.description.search(QTY_RE)
      if (qtyIndex > 0 && moneyTokens(current.description).length > 0) {
        const tail = current.description.slice(qtyIndex)
        current.description = current.description.slice(0, qtyIndex)
        applyQtyLine(current, tail)
      }
      continue
    }

    if (current && current.totalCents === undefined) {
      if (applyQtyLine(current, line)) continue
      // Linha de continuação da descrição (nome quebrou em duas linhas).
      if (/[a-zà-ÿ]{3}/i.test(line) && moneyTokens(line).length === 0) {
        current.description = `${current.description} ${line}`
      }
    }
  }

  const drafts: ReceiptItemDraft[] = items
    .map((item) => {
      const description = cleanDescription(item.description)
      const quantity = item.quantity && item.quantity > 0 ? item.quantity : 1
      const unit = item.unit ?? 'unidade'
      let unitPriceCents = item.unitPriceCents ?? 0
      let totalCents = item.totalCents ?? 0
      if (totalCents <= 0 && unitPriceCents > 0) {
        totalCents = Math.round(quantity * unitPriceCents)
      }
      if (unitPriceCents <= 0 && totalCents > 0) {
        unitPriceCents = Math.round(totalCents / quantity)
      }
      const computed = Math.round(quantity * unitPriceCents)
      const needsReview =
        totalCents <= 0 ||
        unitPriceCents <= 0 ||
        Math.abs(computed - totalCents) > 2 ||
        (item.singleValue === true && quantity !== 1)
      return {
        description,
        ...(item.code && /^\d{8,14}$/.test(item.code) ? { code: item.code } : {}),
        quantity,
        unit,
        unitPriceCents,
        totalCents: totalCents > 0 ? totalCents : computed,
        ...packageFromDescription(description),
        needsReview,
      }
    })
    .filter((item) => item.description.length >= 2)

  return {
    ...(extractStoreName(lines) ? { storeName: extractStoreName(lines) } : {}),
    ...(extractDateTime(text) ? { purchasedAt: extractDateTime(text) } : {}),
    items: drafts,
    discountCents,
    ...(extractTotal(lines) !== undefined ? { totalCents: extractTotal(lines) } : {}),
    ...(extractPaymentMethod(text) ? { paymentMethod: extractPaymentMethod(text) } : {}),
    ...(extractNfceKey(text) ? { nfceKey: extractNfceKey(text) } : {}),
  }
}

/** Soma dos itens menos desconto, para conferir contra o total da nota. */
export function receiptItemsTotalCents(receipt: ParsedReceipt): number {
  return (
    receipt.items.reduce((sum, item) => sum + item.totalCents, 0) - receipt.discountCents
  )
}

function tokensOf(value: string): string[] {
  return normalizeSearchText(value)
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !/^\d+$/.test(token))
}

/** Semelhança simples por palavras (0 a 1), tolerante a nome abreviado. */
export function nameSimilarity(left: string, right: string): number {
  const leftTokens = new Set(tokensOf(left))
  const rightTokens = new Set(tokensOf(right))
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0
  const common = [...leftTokens].filter((token) => rightTokens.has(token)).length
  if (common === 0) return 0
  const containment = common / Math.min(leftTokens.size, rightTokens.size)
  const jaccard = common / new Set([...leftTokens, ...rightTokens]).size
  return Math.max(containment * 0.85, jaccard)
}

export function matchStore(
  storeName: string | undefined,
  stores: Store[],
): Store | undefined {
  if (!storeName) return undefined
  let best: Store | undefined
  let bestScore = 0
  for (const store of stores) {
    if (store.isArchived) continue
    const score = nameSimilarity(storeName, store.name)
    if (score > bestScore) {
      bestScore = score
      best = store
    }
  }
  return bestScore >= 0.5 ? best : undefined
}

export function matchProduct(
  description: string,
  products: CatalogProduct[],
): CatalogProduct | undefined {
  let best: CatalogProduct | undefined
  let bestScore = 0
  for (const product of products) {
    if (product.isArchived) continue
    const score = nameSimilarity(description, product.name)
    if (score > bestScore) {
      bestScore = score
      best = product
    }
  }
  return bestScore >= 0.5 ? best : undefined
}
