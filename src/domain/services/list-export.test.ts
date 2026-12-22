import { describe, expect, it } from 'vitest'
import type {
  PriceObservation,
  ShoppingList,
  ShoppingListItem,
} from '../entities/catalog'
import {
  buildListExportData,
  buildListText,
  buildSpreadsheetRows,
  MercadoImportError,
  parseMercadoFile,
  serializeMercadoFile,
  uniqueImportedListName,
} from './list-export'

const now = '2026-12-22T20:00:00.000Z'

const list: ShoppingList = {
  id: 'list-1',
  name: 'Teste 2',
  isArchived: false,
  createdAt: now,
  updatedAt: now,
}

function item(partial: Partial<ShoppingListItem>): ShoppingListItem {
  return {
    id: 'item-x',
    listId: 'list-1',
    description: 'Item',
    plannedQuantity: 1,
    plannedUnit: 'pacote',
    checked: false,
    sortOrder: 0,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
    ...partial,
  }
}

const agua500 = item({
  id: 'item-1',
  productId: 'prod-agua',
  presentationId: 'pres-500',
  description: 'Água — Imperial',
  brandSnapshot: 'Imperial',
  presentationLabelSnapshot: '500 ml',
  presentationQuantitySnapshot: 500,
  presentationUnitSnapshot: 'ml',
  plannedQuantity: 2,
  plannedUnit: 'pacote',
  notes: 'a da garrafa azul',
  sortOrder: 0,
})
const pao = item({
  id: 'item-2',
  description: 'Pão francês',
  plannedQuantity: 10,
  plannedUnit: 'unidade',
  checked: true,
  sortOrder: 1,
})

function observation(partial: Partial<PriceObservation>): PriceObservation {
  return {
    id: 'obs-x',
    productId: 'prod-agua',
    presentationId: 'pres-500',
    storeId: 'store-1',
    productNameSnapshot: 'Água',
    brandSnapshot: 'Imperial',
    presentationLabelSnapshot: '500 ml',
    packageQuantitySnapshot: 500,
    packageUnitSnapshot: 'ml',
    storeNameSnapshot: 'Mercado Central',
    priceCents: 350,
    observedAt: '2026-12-20',
    createdAt: now,
    updatedAt: now,
    ...partial,
  }
}

describe('list export data (Etapa 5)', () => {
  it('estimates from the latest observed price and reports coverage', () => {
    const data = buildListExportData(
      list,
      [agua500, pao],
      [
        observation({ id: 'obs-old', priceCents: 300, observedAt: '2026-12-01' }),
        observation({ id: 'obs-new', priceCents: 350, observedAt: '2026-12-20' }),
      ],
      now,
    )

    expect(data.items[0].estimatedUnitPriceCents).toBe(350)
    expect(data.items[0].estimatedSubtotalCents).toBe(700)
    expect(data.items[0].estimateSource).toEqual({
      storeName: 'Mercado Central',
      observedAt: '2026-12-20',
    })
    // Item avulso sem observação fica sem preço — nada é inventado.
    expect(data.items[1].estimatedSubtotalCents).toBeUndefined()
    expect(data.estimatedTotalCents).toBe(700)
    expect(data.pricedItemCount).toBe(1)
    expect(data.totalItemCount).toBe(2)
  })

  it('normalizes another presentation of the same product by content', () => {
    const data = buildListExportData(
      list,
      [agua500],
      [
        observation({
          presentationId: 'pres-1l',
          presentationLabelSnapshot: '1 L',
          packageQuantitySnapshot: 1,
          packageUnitSnapshot: 'l',
          priceCents: 600,
        }),
      ],
      now,
    )
    // 1 L a R$ 6,00 estima o pacote de 500 ml a R$ 3,00; 2 pacotes = R$ 6,00.
    expect(data.items[0].estimatedUnitPriceCents).toBe(300)
    expect(data.items[0].estimatedSubtotalCents).toBe(600)
  })

  it('builds spreadsheet rows with numeric prices and status', () => {
    const data = buildListExportData(list, [agua500, pao], [observation({})], now)
    const rows = buildSpreadsheetRows(data)
    expect(rows[0]).toEqual({
      produto: 'Água (500 ml)',
      marca: 'Imperial',
      quantidade: 2,
      unidade: 'pacote(s)',
      preco: 3.5,
      subtotal: 7,
      status: 'Pendente',
    })
    expect(rows[1].preco).toBeUndefined()
    expect(rows[1].status).toBe('Comprado')
  })

  it('builds plain text for WhatsApp with coverage', () => {
    const data = buildListExportData(list, [agua500, pao], [observation({})], now)
    const text = buildListText(data)
    expect(text).toContain('🛒 Teste 2')
    expect(text).toContain('Água — Imperial (500 ml)')
    expect(text).toContain('Obs.: a da garrafa azul')
    expect(text).toContain('Total estimado: R$ 7,00 (1 de 2 itens com preço conhecido)')
  })
})

describe('.mercado file (Etapa 5)', () => {
  it('round-trips a list without financial or history data', () => {
    const data = buildListExportData(list, [agua500, pao], [observation({})], now)
    const serialized = serializeMercadoFile(data)
    expect(serialized).not.toContain('purchase')
    expect(serialized).not.toContain('storeId')
    expect(serialized).not.toContain('list-1')

    const parsed = parseMercadoFile(serialized)
    expect(parsed.listName).toBe('Teste 2')
    expect(parsed.items).toHaveLength(2)
    expect(parsed.items[0]).toMatchObject({
      description: 'Água — Imperial',
      brand: 'Imperial',
      presentationQuantity: 500,
      presentationUnit: 'ml',
      quantity: 2,
      unit: 'pacote',
      notes: 'a da garrafa azul',
      estimatedUnitPriceCents: 350,
    })
    expect(parsed.items[1]).toMatchObject({ description: 'Pão francês', checked: true })
    expect(parsed.mergedDuplicates).toBe(0)
  })

  it('merges duplicate items summing quantities', () => {
    const file = JSON.stringify({
      format: 'preco-certo.mercado',
      version: 1,
      list: { name: 'Feira' },
      items: [
        { description: 'Banana', quantity: 6, unit: 'unidade', checked: true },
        { description: 'banana', quantity: 4, unit: 'unidade' },
        { description: 'Maçã', quantity: 1, unit: 'kg' },
      ],
    })
    const parsed = parseMercadoFile(file)
    expect(parsed.mergedDuplicates).toBe(1)
    expect(parsed.items).toHaveLength(2)
    expect(parsed.items[0].quantity).toBe(10)
    // Só fica "comprado" se todas as ocorrências estavam compradas.
    expect(parsed.items[0].checked).toBeUndefined()
  })

  it('rejects invalid files with clear messages', () => {
    expect(() => parseMercadoFile('não é json')).toThrow(MercadoImportError)
    expect(() => parseMercadoFile('{"format":"outro","version":1}')).toThrow(/não é uma lista/)
    expect(() =>
      parseMercadoFile(
        JSON.stringify({ format: 'preco-certo.mercado', version: 99, list: { name: 'X' }, items: [] }),
      ),
    ).toThrow(/versão mais nova/)
    expect(() =>
      parseMercadoFile(
        JSON.stringify({ format: 'preco-certo.mercado', version: 1, list: { name: 'X' }, items: [] }),
      ),
    ).toThrow(/vazia/)
    expect(() =>
      parseMercadoFile(
        JSON.stringify({
          format: 'preco-certo.mercado',
          version: 1,
          list: { name: 'X' },
          items: [{ description: 'Arroz', quantity: -1, unit: 'pacote' }],
        }),
      ),
    ).toThrow(/quantidade inválida/)
    expect(() =>
      parseMercadoFile(
        JSON.stringify({
          format: 'preco-certo.mercado',
          version: 1,
          list: { name: 'X' },
          items: [{ description: 'Arroz', quantity: 1, unit: 'litros' }],
        }),
      ),
    ).toThrow(/unidade inválida/)
  })

  it('never reuses an existing list name on import', () => {
    expect(uniqueImportedListName('Feira', [])).toBe('Feira')
    expect(uniqueImportedListName('Feira', ['feira'])).toBe('Feira (importada)')
    expect(uniqueImportedListName('Feira', ['Feira', 'Feira (importada)'])).toBe(
      'Feira (importada 2)',
    )
  })
})
