import { describe, expect, it } from 'vitest'
import type { ListExportData } from '../../domain/services/list-export'
import { generateListPdf } from './list-pdf'
import { generateListXlsx } from './list-xlsx'

const data: ListExportData = {
  listName: 'Teste 2 — compra do mês',
  exportedAt: '2026-12-22T20:00:00.000Z',
  items: [
    {
      description: 'Água — Imperial',
      productName: 'Água',
      brand: 'Imperial',
      presentationLabel: '500 ml',
      presentationQuantity: 500,
      presentationUnit: 'ml',
      quantity: 2,
      unit: 'pacote',
      checked: false,
      notes: 'a da garrafa azul',
      estimatedUnitPriceCents: 350,
      estimatedSubtotalCents: 700,
      estimateSource: { storeName: 'Mercado Central', observedAt: '2026-12-20' },
    },
    {
      description: 'Pão francês',
      productName: 'Pão francês',
      quantity: 10,
      unit: 'unidade',
      checked: true,
    },
  ],
  estimatedTotalCents: 700,
  pricedItemCount: 1,
  totalItemCount: 2,
}

describe('list PDF generation (Etapa 5)', () => {
  it('produces a readable multi-section PDF with the list content', () => {
    const pdf = generateListPdf(data)
    const text = new TextDecoder('latin1').decode(pdf)
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text).toContain('/Type /Catalog')
    expect(text).toContain('%%EOF')
    // Conteúdo em WinAnsi com escapes octais; os trechos ASCII conferem a estrutura.
    expect(text).toContain('Total estimado')
    expect(text).toContain('Observa')
    expect(text).toContain('Mercado Central')
    expect(pdf.length).toBeGreaterThan(1500)
  })

  it('paginates long lists', () => {
    const longData: ListExportData = {
      ...data,
      items: Array.from({ length: 60 }, (_, index) => ({
        description: `Produto número ${index + 1} com nome bem comprido para quebrar linha`,
        productName: `Produto ${index + 1}`,
        quantity: 1,
        unit: 'unidade' as const,
        checked: false,
      })),
      totalItemCount: 60,
      pricedItemCount: 0,
      estimatedTotalCents: 0,
    }
    const text = new TextDecoder('latin1').decode(generateListPdf(longData))
    const pageCount = text.match(/\/Type \/Page[^s]/g)?.length ?? 0
    expect(pageCount).toBeGreaterThan(1)
  })
})

describe('list XLSX generation (Etapa 5)', () => {
  it('produces a zip package with sheet, styles and numeric prices', () => {
    const xlsx = generateListXlsx(data)
    // Assinatura zip local file header.
    expect([...xlsx.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04])
    const text = new TextDecoder().decode(xlsx)
    expect(text).toContain('[Content_Types].xml')
    expect(text).toContain('xl/worksheets/sheet1.xml')
    expect(text).toContain('Produto')
    expect(text).toContain('Marca')
    expect(text).toContain('Quantidade')
    expect(text).toContain('Status')
    // Preço e subtotal como números (reais), não texto.
    expect(text).toContain('<v>3.5</v>')
    expect(text).toContain('<v>7</v>')
    expect(text).toContain('Pendente')
    expect(text).toContain('Comprado')
    expect(text).toContain('Total estimado (1 de 2 itens com preço)')
  })

  it('escapes user text instead of emitting formulas', () => {
    const malicious: ListExportData = {
      ...data,
      items: [
        {
          description: '=SOMA(A1:A2) <script>',
          productName: '=SOMA(A1:A2) <script>',
          quantity: 1,
          unit: 'unidade',
          checked: false,
        },
      ],
      totalItemCount: 1,
      pricedItemCount: 0,
      estimatedTotalCents: 0,
    }
    const text = new TextDecoder().decode(generateListXlsx(malicious))
    expect(text).toContain('inlineStr')
    expect(text).toContain('&lt;script&gt;')
    expect(text).not.toContain('<f>')
  })
})
