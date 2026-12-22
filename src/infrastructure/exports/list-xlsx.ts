import {
  buildSpreadsheetRows,
  SPREADSHEET_HEADERS,
  type ListExportData,
} from '../../domain/services/list-export'

/**
 * Gerador de XLSX da lista, sem biblioteca externa.
 *
 * Por que não SheetJS: a versão publicada no npm (xlsx@0.18.5) está
 * defasada em relação às correções do projeto e é pesada para gerar uma
 * planilha simples de uma aba. XLSX é um zip de XMLs; aqui escrevemos esse
 * pacote diretamente (zip sem compressão + XML da planilha), com preços e
 * quantidades como números formatáveis — validado com openpyxl/LibreOffice.
 * Textos do usuário vão como células de texto (inlineStr), nunca como
 * fórmula.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

interface ZipEntry {
  name: string
  data: Uint8Array
}

/** Zip mínimo, método "stored" (sem compressão), suficiente para XLSX. */
function buildZip(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder()
  const chunks: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0

  const u16 = (value: number) => new Uint8Array([value & 0xff, (value >>> 8) & 0xff])
  const u32 = (value: number) =>
    new Uint8Array([value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff])
  const push = (chunk: Uint8Array) => {
    chunks.push(chunk)
    offset += chunk.length
  }

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name)
    const crc = crc32(entry.data)
    const localOffset = offset
    // Cabeçalho local
    push(u32(0x04034b50))
    push(u16(20)) // versão necessária
    push(u16(0x0800)) // flag UTF-8
    push(u16(0)) // método stored
    push(u16(0)) // hora
    push(u16(0x21)) // data (1980-01-01)
    push(u32(crc))
    push(u32(entry.data.length))
    push(u32(entry.data.length))
    push(u16(nameBytes.length))
    push(u16(0)) // extra
    push(nameBytes)
    push(entry.data)

    // Entrada do diretório central
    const centralChunks: Uint8Array[] = [
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0x0800),
      u16(0),
      u16(0),
      u16(0x21),
      u32(crc),
      u32(entry.data.length),
      u32(entry.data.length),
      u16(nameBytes.length),
      u16(0), // extra
      u16(0), // comentário
      u16(0), // disco
      u16(0), // atributos internos
      u32(0), // atributos externos
      u32(localOffset),
      nameBytes,
    ]
    central.push(...centralChunks)
  }

  const centralOffset = offset
  for (const chunk of central) push(chunk)
  const centralSize = offset - centralOffset
  push(u32(0x06054b50))
  push(u16(0))
  push(u16(0))
  push(u16(entries.length))
  push(u16(entries.length))
  push(u32(centralSize))
  push(u32(centralOffset))
  push(u16(0)) // comentário

  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const result = new Uint8Array(total)
  let position = 0
  for (const chunk of chunks) {
    result.set(chunk, position)
    position += chunk.length
  }
  return result
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Remove caracteres de controle inválidos em XML 1.0.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
}

const COLUMN_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
const COLUMN_WIDTHS = [38, 18, 13, 13, 14, 14, 13]

// Índices de estilo em styles.xml
const STYLE = { header: 1, currency: 2, quantity: 3, totalLabel: 4, totalCurrency: 5 } as const

function textCell(ref: string, value: string, style?: number): string {
  const styleAttr = style !== undefined ? ` s="${style}"` : ''
  return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`
}

function numberCell(ref: string, value: number, style: number): string {
  return `<c r="${ref}" s="${style}"><v>${value}</v></c>`
}

function sheetXml(data: ListExportData): string {
  const rows = buildSpreadsheetRows(data)
  const xmlRows: string[] = []

  const headerCells = SPREADSHEET_HEADERS.map((header, index) =>
    textCell(`${COLUMN_LETTERS[index]}1`, header, STYLE.header),
  ).join('')
  xmlRows.push(`<row r="1">${headerCells}</row>`)

  rows.forEach((row, index) => {
    const r = index + 2
    const cells = [
      textCell(`A${r}`, row.produto),
      textCell(`B${r}`, row.marca),
      numberCell(`C${r}`, row.quantidade, STYLE.quantity),
      textCell(`D${r}`, row.unidade),
      row.preco !== undefined ? numberCell(`E${r}`, row.preco, STYLE.currency) : '',
      row.subtotal !== undefined ? numberCell(`F${r}`, row.subtotal, STYLE.currency) : '',
      textCell(`G${r}`, row.status),
    ].join('')
    xmlRows.push(`<row r="${r}">${cells}</row>`)
  })

  if (data.pricedItemCount > 0) {
    const r = rows.length + 2
    const label =
      data.pricedItemCount === data.totalItemCount
        ? 'Total estimado'
        : `Total estimado (${data.pricedItemCount} de ${data.totalItemCount} itens com preço)`
    xmlRows.push(
      `<row r="${r}">${textCell(`A${r}`, label, STYLE.totalLabel)}${numberCell(
        `F${r}`,
        data.estimatedTotalCents / 100,
        STYLE.totalCurrency,
      )}</row>`,
    )
  }

  const cols = COLUMN_WIDTHS.map(
    (width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`,
  ).join('')

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${cols}</cols>` +
    `<sheetData>${xmlRows.join('')}</sheetData>` +
    `</worksheet>`
  )
}

const STYLES_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<numFmts count="2">` +
  `<numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/>` +
  `<numFmt numFmtId="165" formatCode="0.###"/>` +
  `</numFmts>` +
  `<fonts count="3">` +
  `<font><sz val="11"/><name val="Calibri"/></font>` +
  `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
  `<font><b/><sz val="11"/><name val="Calibri"/></font>` +
  `</fonts>` +
  `<fills count="3">` +
  `<fill><patternFill patternType="none"/></fill>` +
  `<fill><patternFill patternType="gray125"/></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FF174438"/></patternFill></fill>` +
  `</fills>` +
  `<borders count="1"><border/></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="6">` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
  `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
  `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
  `<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
  `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
  `<xf numFmtId="164" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>` +
  `</cellXfs>` +
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
  `</styleSheet>`

export function generateListXlsx(data: ListExportData): Uint8Array {
  const encoder = new TextEncoder()
  const sheetName = 'Lista de compras'
  const entries: ZipEntry[] = [
    {
      name: '[Content_Types].xml',
      data: encoder.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
          `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
          `<Default Extension="xml" ContentType="application/xml"/>` +
          `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
          `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
          `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
          `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
          `</Types>`,
      ),
    },
    {
      name: '_rels/.rels',
      data: encoder.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
          `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
          `</Relationships>`,
      ),
    },
    {
      name: 'docProps/core.xml',
      data: encoder.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
          `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
          `xmlns:dc="http://purl.org/dc/elements/1.1/">` +
          `<dc:title>${escapeXml(data.listName)}</dc:title><dc:creator>Preço Certo</dc:creator>` +
          `</cp:coreProperties>`,
      ),
    },
    {
      name: 'xl/workbook.xml',
      data: encoder.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
          `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
          `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
          `<sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
          `</workbook>`,
      ),
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: encoder.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
          `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
          `</Relationships>`,
      ),
    },
    { name: 'xl/styles.xml', data: encoder.encode(STYLES_XML) },
    { name: 'xl/worksheets/sheet1.xml', data: encoder.encode(sheetXml(data)) },
  ]
  return buildZip(entries)
}
