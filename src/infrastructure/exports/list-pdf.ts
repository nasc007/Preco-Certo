import {
  formatExportDate,
  plannedUnitLabel,
  type ListExportData,
  type ListExportItem,
} from '../../domain/services/list-export'

/**
 * Gerador de PDF da lista, sem biblioteca externa.
 *
 * Por que não jsPDF nem window.print: compartilhar no WhatsApp exige um
 * arquivo PDF de verdade (a janela de impressão não entrega arquivo para a
 * Web Share API) e o jsPDF adicionaria centenas de KB ao bundle para um
 * documento simples de texto/tabela. Este gerador escreve um PDF 1.4
 * mínimo, com fontes padrão Helvetica (WinAnsi, acentos do português),
 * várias páginas e texto selecionável — validado com pdftotext/LibreOffice.
 */

const PAGE_WIDTH = 595.28 // A4
const PAGE_HEIGHT = 841.89
const MARGIN = 42
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2

// Colunas da tabela (x inicial e largura), da esquerda para a direita.
const COLUMNS = {
  check: { x: MARGIN, width: 18 },
  item: { x: MARGIN + 22, width: 252 },
  quantity: { x: MARGIN + 282, width: 72 },
  unitPrice: { x: MARGIN + 362, width: 72 },
  subtotal: { x: MARGIN + 442, width: 69 },
} as const

type FontName = 'regular' | 'bold'

/** Largura aproximada de um caractere Helvetica, em fração do tamanho da fonte. */
function charWidthFactor(char: string): number {
  if (char === ' ') return 0.278
  if ('ilj.,:;|!'.includes(char)) return 0.278
  if ('ftr()[]'.includes(char)) return 0.333
  if ('mwMW'.includes(char)) return 0.889
  if (char >= 'A' && char <= 'Z') return 0.667
  if (char >= '0' && char <= '9') return 0.556
  return 0.556
}

function textWidth(text: string, fontSize: number): number {
  let width = 0
  for (const char of text) width += charWidthFactor(char) * fontSize
  return width
}

function wrapText(text: string, fontSize: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length === 0) return ['']
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (textWidth(candidate, fontSize) <= maxWidth || !current) {
      current = candidate
    } else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  // Palavra única maior que a coluna: quebra na marra para não vazar.
  return lines.flatMap((line) => {
    if (textWidth(line, fontSize) <= maxWidth) return [line]
    const chunks: string[] = []
    let chunk = ''
    for (const char of line) {
      if (textWidth(chunk + char, fontSize) > maxWidth && chunk) {
        chunks.push(chunk)
        chunk = char
      } else {
        chunk += char
      }
    }
    if (chunk) chunks.push(chunk)
    return chunks
  })
}

/** Caracteres fora do Latin-1 que existem no WinAnsiEncoding. */
const WIN_ANSI_EXTRA: Record<string, number> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87,
  'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e,
  '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97,
  '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
}

function encodeWinAnsi(text: string): number[] {
  const bytes: number[] = []
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0x3f
    if (code < 0x80) bytes.push(code)
    else if (WIN_ANSI_EXTRA[char] !== undefined) bytes.push(WIN_ANSI_EXTRA[char])
    else if (code <= 0xff) bytes.push(code)
    else bytes.push(0x3f) // '?' para emoji/símbolos fora do WinAnsi
  }
  return bytes
}

function escapePdfText(text: string): string {
  let result = ''
  for (const byte of encodeWinAnsi(text)) {
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) result += `\\${String.fromCharCode(byte)}`
    else if (byte < 0x20 || byte > 0x7e) result += `\\${byte.toString(8).padStart(3, '0')}`
    else result += String.fromCharCode(byte)
  }
  return result
}

class PdfPage {
  private commands: string[] = []
  y = PAGE_HEIGHT - MARGIN

  text(
    value: string,
    options: { x: number; size?: number; font?: FontName; color?: string; align?: 'left' | 'right' },
  ): void {
    const size = options.size ?? 10
    const font = options.font === 'bold' ? 'F2' : 'F1'
    const width = textWidth(value, size)
    const x = options.align === 'right' ? options.x - width : options.x
    const [r, g, b] = (options.color ?? '0.11 0.16 0.14').split(' ')
    this.commands.push(
      `BT /${font} ${size} Tf ${r} ${g} ${b} rg ${x.toFixed(2)} ${this.y.toFixed(2)} Td (${escapePdfText(value)}) Tj ET`,
    )
  }

  line(x1: number, x2: number, y: number, color = '0.88 0.90 0.86', width = 0.7): void {
    this.commands.push(`${color} RG ${width} w ${x1} ${y.toFixed(2)} m ${x2} ${y.toFixed(2)} l S`)
  }

  checkbox(x: number, y: number, checked: boolean): void {
    const size = 10
    this.commands.push(
      `0.35 0.45 0.40 RG 0.9 w ${x} ${(y - 1).toFixed(2)} ${size} ${size} re S`,
    )
    if (checked) {
      this.commands.push(
        `0.09 0.27 0.22 RG 1.6 w ${x + 2} ${(y + 3.5).toFixed(2)} m ${x + 4.2} ${(y + 1.2).toFixed(2)} l ${x + 8.2} ${(y + 7.5).toFixed(2)} l S`,
      )
    }
  }

  toStream(): string {
    return this.commands.join('\n')
  }
}

function formatMoney(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
}

function formatQuantity(quantity: number): string {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(quantity)
}

function itemTitleLines(item: ListExportItem): string[] {
  const presentation = item.presentationLabel ? ` (${item.presentationLabel})` : ''
  return wrapText(`${item.description}${presentation}`, 10, COLUMNS.item.width)
}

function itemDetailLines(item: ListExportItem): string[] {
  const details: string[] = []
  if (item.estimateSource) {
    details.push(
      `Preço estimado: último observado em ${item.estimateSource.storeName}, ${formatExportDate(item.estimateSource.observedAt)}`,
    )
  }
  if (item.notes) details.push(`Obs.: ${item.notes}`)
  return details.flatMap((detail) => wrapText(detail, 8, COLUMNS.item.width))
}

export function generateListPdf(data: ListExportData): Uint8Array {
  const pages: PdfPage[] = []
  let page = new PdfPage()
  pages.push(page)

  const newPage = () => {
    page = new PdfPage()
    pages.push(page)
    drawTableHeader()
  }

  const drawHeader = () => {
    page.text('Preço Certo', { x: MARGIN, size: 9, font: 'bold', color: '0.09 0.27 0.22' })
    page.text(`Exportado em ${formatExportDate(data.exportedAt)}`, {
      x: PAGE_WIDTH - MARGIN,
      size: 9,
      color: '0.45 0.50 0.47',
      align: 'right',
    })
    page.y -= 22
    for (const line of wrapText(data.listName, 20, CONTENT_WIDTH)) {
      page.text(line, { x: MARGIN, size: 20, font: 'bold' })
      page.y -= 24
    }
    page.y -= 2
    page.text(
      `${data.totalItemCount} ${data.totalItemCount === 1 ? 'item' : 'itens'} · preços estimados a partir dos últimos preços observados`,
      { x: MARGIN, size: 9, color: '0.45 0.50 0.47' },
    )
    page.y -= 16
  }

  function drawTableHeader() {
    page.text('Item', { x: COLUMNS.item.x, size: 8.5, font: 'bold', color: '0.45 0.50 0.47' })
    page.text('Qtd.', {
      x: COLUMNS.quantity.x + COLUMNS.quantity.width,
      size: 8.5,
      font: 'bold',
      color: '0.45 0.50 0.47',
      align: 'right',
    })
    page.text('Preço est.', {
      x: COLUMNS.unitPrice.x + COLUMNS.unitPrice.width,
      size: 8.5,
      font: 'bold',
      color: '0.45 0.50 0.47',
      align: 'right',
    })
    page.text('Subtotal', {
      x: COLUMNS.subtotal.x + COLUMNS.subtotal.width,
      size: 8.5,
      font: 'bold',
      color: '0.45 0.50 0.47',
      align: 'right',
    })
    page.y -= 6
    page.line(MARGIN, PAGE_WIDTH - MARGIN, page.y)
    page.y -= 16
  }

  drawHeader()
  drawTableHeader()

  for (const item of data.items) {
    const titleLines = itemTitleLines(item)
    const detailLines = itemDetailLines(item)
    const rowHeight = titleLines.length * 13 + detailLines.length * 10.5 + 12
    if (page.y - rowHeight < MARGIN + 70) newPage()

    const rowTop = page.y
    page.checkbox(COLUMNS.check.x, rowTop - 9, item.checked)
    titleLines.forEach((line, index) => {
      page.text(line, { x: COLUMNS.item.x, size: 10, font: index === 0 ? 'bold' : 'regular' })
      page.y -= 13
    })
    detailLines.forEach((line) => {
      page.text(line, { x: COLUMNS.item.x, size: 8, color: '0.45 0.50 0.47' })
      page.y -= 10.5
    })

    // Colunas numéricas alinhadas ao topo da linha.
    const savedY = page.y
    page.y = rowTop
    page.text(`${formatQuantity(item.quantity)} ${plannedUnitLabel(item.unit)}`, {
      x: COLUMNS.quantity.x + COLUMNS.quantity.width,
      size: 10,
      align: 'right',
    })
    page.text(
      item.estimatedUnitPriceCents !== undefined ? formatMoney(item.estimatedUnitPriceCents) : '—',
      { x: COLUMNS.unitPrice.x + COLUMNS.unitPrice.width, size: 10, align: 'right' },
    )
    page.text(
      item.estimatedSubtotalCents !== undefined ? formatMoney(item.estimatedSubtotalCents) : '—',
      {
        x: COLUMNS.subtotal.x + COLUMNS.subtotal.width,
        size: 10,
        font: 'bold',
        align: 'right',
      },
    )
    page.y = savedY - 4
    page.line(MARGIN, PAGE_WIDTH - MARGIN, page.y)
    page.y -= 14
  }

  // Total estimado com cobertura explícita.
  if (page.y < MARGIN + 130) newPage()
  page.y -= 6
  if (data.pricedItemCount > 0) {
    page.text('Total estimado', { x: COLUMNS.item.x, size: 12, font: 'bold' })
    page.text(formatMoney(data.estimatedTotalCents), {
      x: COLUMNS.subtotal.x + COLUMNS.subtotal.width,
      size: 12,
      font: 'bold',
      color: '0.09 0.27 0.22',
      align: 'right',
    })
    page.y -= 16
    page.text(
      data.pricedItemCount === data.totalItemCount
        ? `Todos os ${data.totalItemCount} itens têm preço conhecido. O valor é uma estimativa, não o total da compra.`
        : `${data.pricedItemCount} de ${data.totalItemCount} itens com preço conhecido; os demais não entram no total.`,
      { x: COLUMNS.item.x, size: 8.5, color: '0.45 0.50 0.47' },
    )
    page.y -= 22
  } else {
    page.text('Sem preços conhecidos para estimar o total desta lista.', {
      x: COLUMNS.item.x,
      size: 10,
      color: '0.45 0.50 0.47',
    })
    page.y -= 22
  }

  // Espaço para observações manuscritas.
  page.text('Observações', { x: MARGIN, size: 11, font: 'bold' })
  page.y -= 10
  for (let index = 0; index < 4; index += 1) {
    page.y -= 22
    if (page.y < MARGIN + 30) break
    page.line(MARGIN, PAGE_WIDTH - MARGIN, page.y)
  }

  // Rodapé com paginação em todas as páginas.
  pages.forEach((pdfPage, index) => {
    const savedY = pdfPage.y
    pdfPage.y = MARGIN - 14
    pdfPage.text(`Preço Certo · ${data.listName}`, {
      x: MARGIN,
      size: 8,
      color: '0.55 0.60 0.57',
    })
    pdfPage.text(`Página ${index + 1} de ${pages.length}`, {
      x: PAGE_WIDTH - MARGIN,
      size: 8,
      color: '0.55 0.60 0.57',
      align: 'right',
    })
    pdfPage.y = savedY
  })

  return assemblePdf(pages.map((pdfPage) => pdfPage.toStream()), data.listName)
}

function assemblePdf(pageStreams: string[], title: string): Uint8Array {
  const objects: string[] = []
  const addObject = (body: string): number => {
    objects.push(body)
    return objects.length // número do objeto (1-based)
  }

  // Reservas: 1 catálogo, 2 páginas, 3 fonte regular, 4 fonte negrito.
  objects.push('', '', '', '')
  const pageObjectNumbers: number[] = []
  for (const stream of pageStreams) {
    const contentNumber = addObject(
      `<< /Length ${encodeWinAnsi(stream).length} >>\nstream\n${stream}\nendstream`,
    )
    const pageNumber = addObject(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNumber} 0 R >>`,
    )
    pageObjectNumbers.push(pageNumber)
  }
  const infoNumber = addObject(
    `<< /Title (${escapePdfText(title)}) /Creator (Preço Certo) /Producer (Preço Certo) >>`,
  )

  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>'
  objects[1] =
    `<< /Type /Pages /Count ${pageObjectNumbers.length} ` +
    `/Kids [${pageObjectNumbers.map((number) => `${number} 0 R`).join(' ')}] >>`
  objects[2] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  objects[3] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'

  let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'
  const offsets: number[] = []
  objects.forEach((body, index) => {
    offsets.push(encodeWinAnsi(pdf).length)
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`
  })
  const xrefOffset = encodeWinAnsi(pdf).length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`
  }
  pdf +=
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoNumber} 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`

  return new Uint8Array(encodeWinAnsi(pdf))
}
