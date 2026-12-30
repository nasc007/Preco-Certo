import { describe, expect, it } from 'vitest'
import type { CatalogProduct, Store } from '../entities/catalog'
import {
  extractNfceKey,
  matchProduct,
  matchStore,
  parseReceiptText,
  receiptItemsTotalCents,
} from './receipt-parser'

// Cupom totalmente fictício, no formato comum de NFC-e de supermercado.
const FICTIONAL_RECEIPT = `
CNPJ do Emitente 00.000.000/0001-00
MERCADO EXEMPLO HIPERMERCADO S/A LJ 01 - CIDADE EXEMPLO
RUA DAS FLORES, 100, CENTRO - CIDADE EXEMPLO-SC, FONE (47) 30000000
Documento Auxiliar da Nota Fiscal de Consumidor Eletronica
10/01/27 18:30:05 LJ 00001 PDV 002 DOC 12345 OP CAIXA
ITEM CODIGO DESCRICAO
QTDE UN VL UNIT VL TOTAL
001 7890000000001 ARROZ BRANCO TIPO1 5kg
1UN 24,99 24,99
002 1234 BANANA PRATA kg
1,250KG 6,49 8,11
003 5678 LEITE INTEGRAL 1L
2UN 5,79 11,58
004 9012 MANGA TOMMY kg 0,800KG 9,99 7,99
DESCONTO 5,00% R$ -0,40 7,59
Qtde. Total de Itens 4
Valor a Pagar R$ 52,27
FORMA PAGAMENTO VALOR PAGO
CARTAO DEBITO 52,27
`

function store(name: string): Store {
  return {
    id: name,
    name,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    isArchived: false,
  }
}

function product(name: string): CatalogProduct {
  return {
    id: name,
    name,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    isArchived: false,
    presentations: [],
  }
}

describe('parseReceiptText', () => {
  it('lê mercado, data, itens por kg/un, desconto, total e pagamento', () => {
    const receipt = parseReceiptText(FICTIONAL_RECEIPT)
    expect(receipt.storeName).toContain('MERCADO EXEMPLO')
    expect(receipt.purchasedAt).toBe('2027-01-10T18:30')
    expect(receipt.items).toHaveLength(4)
    expect(receipt.items[0]).toMatchObject({
      description: 'ARROZ BRANCO TIPO1 5kg',
      code: '7890000000001',
      quantity: 1,
      unit: 'unidade',
      unitPriceCents: 2499,
      totalCents: 2499,
      packageQuantity: 5,
      packageUnit: 'kg',
      needsReview: false,
    })
    expect(receipt.items[1]).toMatchObject({
      description: 'BANANA PRATA',
      quantity: 1.25,
      unit: 'kg',
      unitPriceCents: 649,
      totalCents: 811,
    })
    expect(receipt.items[3]).toMatchObject({ quantity: 0.8, unit: 'kg', totalCents: 799 })
    expect(receipt.discountCents).toBe(40)
    expect(receipt.totalCents).toBe(5227)
    expect(receipt.paymentMethod).toBe('Cartão de débito')
    expect(receiptItemsTotalCents(receipt)).toBe(5227)
  })

  it('marca item para revisão quando quantidade × preço não fecha', () => {
    const receipt = parseReceiptText(
      FICTIONAL_RECEIPT.replace('1,250KG 6,49 8,11', '1,250KG 6,49 9,99'),
    )
    expect(receipt.items[1].needsReview).toBe(true)
    expect(receiptItemsTotalCents(receipt)).not.toBe(receipt.totalCents)
  })

  it('texto ilegível não inventa itens', () => {
    const receipt = parseReceiptText('foto borrada sem nada legível\nxyz abc')
    expect(receipt.items).toHaveLength(0)
    expect(receipt.totalCents).toBeUndefined()
  })
})

describe('extractNfceKey', () => {
  it('extrai chave válida de URL de QR code e recusa dígito errado', () => {
    // Chave fictícia com dígito verificador calculado para o teste.
    const base = '4227010000000000010065001000001234100001234'
    let sum = 0
    let weight = 2
    for (let index = 42; index >= 0; index -= 1) {
      sum += Number(base[index]) * weight
      weight = weight === 9 ? 2 : weight + 1
    }
    const rest = sum % 11
    const dv = rest === 0 || rest === 1 ? 0 : 11 - rest
    const key = `${base}${dv}`
    expect(extractNfceKey(`https://exemplo.invalid/qr?p=${key}|2|1`)).toBe(key)
    expect(extractNfceKey(`p=${key.slice(0, 43)}${(dv + 1) % 10}`)).toBeUndefined()
  })
})

describe('casamento com cadastros', () => {
  it('casa mercado e produto por nome parecido, sem casar o diferente', () => {
    expect(matchStore('MERCADO EXEMPLO HIPERMERCADO', [store('Mercado Exemplo')])?.name).toBe(
      'Mercado Exemplo',
    )
    expect(matchStore('MERCADO EXEMPLO', [store('Padaria Central')])).toBeUndefined()
    expect(matchProduct('BANANA PRATA', [product('Banana'), product('Maçã')])?.name).toBe(
      'Banana',
    )
    expect(matchProduct('ARROZ BRANCO TIPO1 5kg', [product('Arroz')])?.name).toBe('Arroz')
    expect(matchProduct('SABAO EM PO 1kg', [product('Arroz'), product('Banana')])).toBeUndefined()
  })
})
