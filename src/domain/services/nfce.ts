import type { PlannedUnit } from '../entities/catalog'
import {
  extractNfceKey,
  parseReceiptText,
  type ParsedReceipt,
  type ReceiptItemDraft,
} from './receipt-parser'

/**
 * NFC-e pelo QR code / chave de acesso.
 *
 * O QR code do cupom NÃO contém os itens: ele traz a URL de consulta
 * pública da SEFAZ do estado com o parâmetro `p` (chave|versão|ambiente|
 * identificador do CSC|hash, na versão 2). Os itens só existem na página
 * oficial de consulta.
 *
 * Limite importante: as páginas de consulta das SEFAZ não liberam CORS,
 * então um site estático (GitHub Pages, sem servidor) em geral NÃO
 * consegue buscar a página por `fetch` — o navegador bloqueia a leitura
 * da resposta. Por isso o fluxo é: tentar a busca direta (funciona se um
 * dia a SEFAZ liberar) e, se bloquear, abrir a consulta oficial em nova
 * aba para a pessoa copiar o conteúdo da página e colar aqui, onde o
 * parser lê no próprio aparelho. Nunca fingir que buscou quando não
 * buscou.
 */

export interface NfceQrInfo {
  /** Chave de acesso de 44 dígitos, com dígito verificador válido. */
  key: string
  /** URL oficial de consulta (do QR, ou montada para a UF conhecida). */
  consultaUrl?: string
  /** Código IBGE da UF do emitente (2 primeiros dígitos da chave). */
  ufCode: string
  /** true quando a URL veio do QR code impresso no cupom. */
  fromQr: boolean
}

/** URLs oficiais de consulta por chave, por código IBGE da UF. */
const CONSULTA_URL_BY_UF: Record<string, string> = {
  // Santa Catarina (SEF/SC)
  '42': 'https://sat.sef.sc.gov.br/nfce/consulta',
  // Paraná (SEFA/PR)
  '41': 'https://www.fazenda.pr.gov.br/nfce/consulta',
  // Rio Grande do Sul (SEFAZ Virtual RS)
  '43': 'https://dfe-portal.svrs.rs.gov.br/Nfce/Consulta',
  // São Paulo (SEFAZ/SP)
  '35': 'https://www.nfce.fazenda.sp.gov.br/consulta',
  // Goiás (SEFAZ/GO)
  '52': 'https://nfe.sefaz.go.gov.br/nfeweb/sites/nfce/consulta',
}

function isOfficialConsultaUrl(url: URL): boolean {
  // Só aceita URL https de domínio governamental brasileiro: o QR é
  // impresso pela loja e não deve virar link para site qualquer.
  return url.protocol === 'https:' && /\.gov\.br$/i.test(url.hostname)
}

/**
 * Interpreta o conteúdo lido do QR code (URL de consulta com `p=`) ou
 * uma chave de acesso digitada/colada. Retorna undefined se não houver
 * chave válida (44 dígitos com dígito verificador correto).
 */
export function parseNfceQrContent(content: string): NfceQrInfo | undefined {
  const trimmed = content.trim()
  if (!trimmed) return undefined

  // URL do QR code.
  try {
    const url = new URL(trimmed)
    const p = url.searchParams.get('p') ?? ''
    const keyFromP = p.split('|')[0]?.replace(/\D/g, '')
    const key =
      keyFromP && keyFromP.length === 44
        ? extractNfceKey(keyFromP)
        : extractNfceKey(trimmed)
    if (key) {
      return {
        key,
        ...(isOfficialConsultaUrl(url) ? { consultaUrl: url.href } : {}),
        ufCode: key.slice(0, 2),
        fromQr: true,
      }
    }
    return undefined
  } catch {
    // Não é URL: tenta como chave digitada (com ou sem espaços/blocos).
  }

  const key = extractNfceKey(trimmed)
  if (!key) return undefined
  const base = CONSULTA_URL_BY_UF[key.slice(0, 2)]
  return {
    key,
    // Sem os parâmetros do QR (hash do CSC), a consulta por chave pede
    // digitar a chave e o captcha na página oficial; o link leva direto
    // ao formulário da UF quando ela é conhecida.
    ...(base ? { consultaUrl: base } : {}),
    ufCode: key.slice(0, 2),
    fromQr: false,
  }
}

/** URL para abrir a consulta oficial em nova aba. */
export function nfceConsultaUrl(info: NfceQrInfo): string | undefined {
  return info.consultaUrl
}

// ---------------------------------------------------------------------------
// Parse do conteúdo da consulta (HTML colado/buscado, texto copiado ou XML)
// ---------------------------------------------------------------------------

function moneyToCents(token: string): number {
  const cleaned = token.replace(/[^\d.,-]/g, '').trim()
  if (!cleaned) return 0
  const negative = cleaned.startsWith('-')
  const unsigned = cleaned.replace(/-/g, '')
  const value = unsigned.includes(',')
    ? Number(unsigned.replace(/\./g, '').replace(',', '.'))
    : Number(unsigned)
  if (!Number.isFinite(value)) return 0
  const cents = Math.round(value * 100)
  return negative ? -cents : cents
}

function decimalToNumber(token: string): number {
  const cleaned = token.replace(/[^\d.,]/g, '')
  if (!cleaned) return 0
  // XML usa ponto decimal; página da SEFAZ usa vírgula.
  const value = cleaned.includes(',')
    ? Number(cleaned.replace(/\./g, '').replace(',', '.'))
    : Number(cleaned)
  return Number.isFinite(value) ? value : 0
}

function unitFromToken(token: string): PlannedUnit {
  const upper = token.trim().toUpperCase()
  if (upper.startsWith('KG')) return 'kg'
  if (upper === 'L' || upper.startsWith('LT')) return 'l'
  if (upper === 'ML') return 'ml'
  if (upper === 'G' || upper.startsWith('GR')) return 'g'
  return 'unidade'
}

function cleanStoreName(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/\bS\/?A\b.*$/i, '')
    .replace(/\bLTDA\b.*$/i, '')
    .trim()
}

function packageFromDescription(description: string): {
  packageQuantity?: number
  packageUnit?: ReceiptItemDraft['packageUnit']
} {
  const match = description.match(/(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b/i)
  if (!match) return {}
  const quantity = decimalToNumber(match[1])
  if (quantity <= 0) return {}
  return {
    packageQuantity: quantity,
    packageUnit: match[2].toLowerCase() as ReceiptItemDraft['packageUnit'],
  }
}

function finalizeItems(
  rawItems: Array<Omit<ReceiptItemDraft, 'needsReview' | 'packageQuantity' | 'packageUnit'>>,
): ReceiptItemDraft[] {
  return rawItems
    .filter((item) => item.description.trim().length >= 2)
    .map((item) => {
      const quantity = item.quantity > 0 ? item.quantity : 1
      let unitPriceCents = item.unitPriceCents
      let totalCents = item.totalCents
      if (totalCents <= 0 && unitPriceCents > 0) {
        totalCents = Math.round(quantity * unitPriceCents)
      }
      if (unitPriceCents <= 0 && totalCents > 0) {
        unitPriceCents = Math.round(totalCents / quantity)
      }
      const computed = Math.round(quantity * unitPriceCents)
      return {
        ...item,
        description: item.description.replace(/\s+/g, ' ').trim(),
        quantity,
        unitPriceCents,
        totalCents: totalCents > 0 ? totalCents : computed,
        ...packageFromDescription(item.description),
        needsReview:
          unitPriceCents <= 0 || totalCents <= 0 || Math.abs(computed - totalCents) > 2,
      }
    })
}

function paymentLabel(raw: string): string | undefined {
  // No PDF da consulta, o texto sai com letras separadas por espaço
  // ("Cart ã o de D é bito"): comparar sem acentos e sem espaços.
  const text = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '')
  if (/credito/.test(text)) return 'Cartão de crédito'
  if (/debito/.test(text)) return 'Cartão de débito'
  if (/pix/.test(text)) return 'Pix'
  if (/dinheiro/.test(text)) return 'Dinheiro'
  if (/vale|ticket|alimenta/.test(text)) return 'Vale'
  return undefined
}

/**
 * Parse do HTML da página de consulta (layout DANFE NFC-e usado por
 * várias SEFAZ: tabela #tabResult com .txtTit/.RCod/.Rqtd/.RUN/
 * .RvlUnit/.valor e bloco #totalNota). Também aceita o texto copiado da
 * página (sem tags) e o XML da NFC-e colado.
 */
export function parseNfceConsultaContent(content: string): ParsedReceipt {
  const trimmed = content.trim()
  if (/<\?xml|<nfeProc|<NFe[\s>]|<infNFe/i.test(trimmed)) {
    const fromXml = parseNfceXml(trimmed)
    if (fromXml.items.length > 0) return fromXml
  }
  if (/<(html|table|div|span|tr|td)[\s>]/i.test(trimmed)) {
    const fromHtml = parseNfceHtml(trimmed)
    if (fromHtml.items.length > 0) return fromHtml
  }
  return parseNfcePastedText(trimmed)
}

function parseNfceHtml(html: string): ParsedReceipt {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const textOf = (selector: string, root: ParentNode = doc): string =>
    root.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''

  const storeNameRaw =
    textOf('#u20') || textOf('.txtTopo') || textOf('#emitente') || textOf('.emitente')
  const bodyText = doc.body?.textContent?.replace(/\s+/g, ' ') ?? ''

  const items: Array<Omit<ReceiptItemDraft, 'needsReview'>> = []
  const rows = doc.querySelectorAll('#tabResult tr, table#tabResult tr')
  rows.forEach((row) => {
    const title =
      row.querySelector('.txtTit, .txtTit2')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    if (!title) return
    const description = title.replace(/^-\[\d+\]-\s*/, '').trim()
    const codeText = row.querySelector('.RCod')?.textContent ?? ''
    const code = codeText.match(/(\d{8,14})/)?.[1]
    const qtyText = row.querySelector('.Rqtd')?.textContent ?? ''
    const unitText = row.querySelector('.RUN')?.textContent ?? ''
    const unitPriceText = row.querySelector('.RvlUnit')?.textContent ?? ''
    const totalText =
      row.querySelector('.valor')?.textContent ??
      row.querySelector('.txtTit3')?.textContent ??
      ''
    const quantity = decimalToNumber(qtyText.replace(/qtde\.?:?/i, '')) || 1
    const unit = unitFromToken(unitText.replace(/un:?\s*/i, ''))
    items.push({
      description,
      ...(code ? { code } : {}),
      quantity,
      unit,
      unitPriceCents: moneyToCents(unitPriceText.replace(/vl\.\s*unit\.?:?/i, '')),
      totalCents: moneyToCents(totalText.replace(/vl\.\s*total/i, '')),
    })
  })

  // Totais: #totalNota traz linhas "label valor" (total, desconto, pago).
  let totalCents: number | undefined
  let discountCents = 0
  const totalBlock = doc.querySelector('#totalNota')
  if (totalBlock) {
    totalBlock.querySelectorAll('div, tr, li').forEach((line) => {
      const lineText = line.textContent?.replace(/\s+/g, ' ').trim() ?? ''
      const values = [...lineText.matchAll(/-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+[.,]\d{2}/g)].map(
        (match) => moneyToCents(match[0]),
      )
      if (values.length === 0) return
      if (/desconto/i.test(lineText)) {
        discountCents = Math.max(discountCents, Math.abs(values[values.length - 1]))
      } else if (/valor a pagar|valor total|total a pagar/i.test(lineText)) {
        totalCents = values[values.length - 1]
      }
    })
    if (totalCents === undefined) {
      const max = textOf('.totalNumb.txtMax', totalBlock) || textOf('.totalNumb', totalBlock)
      if (max) totalCents = moneyToCents(max)
    }
  }

  const dateMatch = bodyText.match(
    /(\d{2})\/(\d{2})\/(\d{4})(?:\s+(?:às\s+)?(\d{2}):(\d{2})(?::(\d{2}))?)?/,
  )
  const purchasedAt = dateMatch
    ? `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}T${dateMatch[4] ?? '12'}:${dateMatch[5] ?? '00'}`
    : undefined

  return {
    ...(storeNameRaw ? { storeName: cleanStoreName(storeNameRaw) } : {}),
    ...(purchasedAt ? { purchasedAt } : {}),
    items: finalizeItems(items),
    discountCents,
    ...(totalCents !== undefined && totalCents > 0 ? { totalCents } : {}),
    ...(paymentLabel(bodyText) ? { paymentMethod: paymentLabel(bodyText) } : {}),
    ...(extractNfceKey(bodyText) ? { nfceKey: extractNfceKey(bodyText) } : {}),
  }
}

function parseNfceXml(xml: string): ParsedReceipt {
  const doc = new DOMParser().parseFromString(xml, 'text/xml')
  const textOf = (selector: string, root: ParentNode = doc): string =>
    root.querySelector(selector)?.textContent?.trim() ?? ''

  const storeNameRaw = textOf('emit > xFant') || textOf('emit > xNome')
  const dhEmi = textOf('ide > dhEmi') || textOf('ide > dEmi')
  const purchasedAt = dhEmi ? dhEmi.slice(0, 16) : undefined

  const items: Array<Omit<ReceiptItemDraft, 'needsReview'>> = []
  doc.querySelectorAll('det').forEach((det) => {
    const prod = det.querySelector('prod')
    if (!prod) return
    const description = textOf('xProd', prod)
    const code = textOf('cEAN', prod)
    items.push({
      description,
      ...(code && /^\d{8,14}$/.test(code) ? { code } : {}),
      quantity: decimalToNumber(textOf('qCom', prod)) || 1,
      unit: unitFromToken(textOf('uCom', prod)),
      unitPriceCents: moneyToCents(textOf('vUnCom', prod)),
      totalCents: moneyToCents(textOf('vProd', prod)),
    })
  })

  const discountCents = moneyToCents(textOf('total > ICMSTot > vDesc'))
  const totalCents = moneyToCents(textOf('total > ICMSTot > vNF'))
  const tPag = textOf('pag > detPag > tPag')
  const paymentByCode: Record<string, string> = {
    '01': 'Dinheiro',
    '03': 'Cartão de crédito',
    '04': 'Cartão de débito',
    '17': 'Pix',
    '10': 'Vale',
    '11': 'Vale',
  }
  const keyFromId = doc.querySelector('infNFe')?.getAttribute('Id') ?? ''

  return {
    ...(storeNameRaw ? { storeName: cleanStoreName(storeNameRaw) } : {}),
    ...(purchasedAt ? { purchasedAt } : {}),
    items: finalizeItems(items),
    discountCents: Math.abs(discountCents),
    ...(totalCents > 0 ? { totalCents } : {}),
    ...(paymentByCode[tPag] ? { paymentMethod: paymentByCode[tPag] } : {}),
    ...(extractNfceKey(keyFromId) ? { nfceKey: extractNfceKey(keyFromId) } : {}),
  }
}

/**
 * Texto copiado da página de consulta (Ctrl+A / selecionar tudo e
 * copiar). O layout copiado varia por SEFAZ; o padrão mais comum traz,
 * por item, descrição + "(Código: …)" + "Qtde.:… UN: … Vl. Unit.: …" +
 * "Vl. Total …". Sem esse padrão, cai no parser de cupom (OCR).
 */
export function parseNfcePastedText(text: string): ParsedReceipt {
  const normalized = text.replace(/\u00a0/g, ' ')
  const items: Array<Omit<ReceiptItemDraft, 'needsReview'>> = []

  // Layout DANFE da consulta (texto selecionado ou PDF impresso):
  // "Descrição (Código: 123 )" — com espaço antes do parêntese — e o
  // "Vl. Total" pode vir no fim da linha da descrição (PDF, valor
  // solto depois do preço unitário) ou depois do preço unitário
  // (texto copiado, valor na linha seguinte). Itens repetidos são
  // itens distintos da nota: nunca deduplicar linhas iguais aqui.
  //
  // Variações reais do PDF impresso (consulta SC, outro mercado):
  // - a unidade vem com um dígito colado ("UN: UN1", "UN: KG1") —
  //   sem aceitar o dígito, nenhum item casa e a nota vem vazia;
  // - no primeiro item, o parêntese do código quebra entre linhas e
  //   o valor total aparece antes do "Qtde.:":
  //   "Descrição (Código: 123 Vl. Total\n) 18,99\nQtde.: 1 ...".
  const itemPattern =
    /([^\n]{3,}?)\s*\(C[óo]digo:\s*([\dA-Za-z.-]+)\s*(?:Vl\.\s*Total\s*)?\)?\s*(?:Vl\.\s*Total\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})?\s*Qtde\.?:\s*([\d.,]+)\s*UN:\s*([A-Za-z]+)\d*\s*Vl\.\s*Unit\.?:\s*([\d.,]+)(?:\s*Vl\.\s*Total)?\s*(\d{1,3}(?:\.\d{3})*,\d{2})?/gi
  for (const match of normalized.matchAll(itemPattern)) {
    const description = match[1]
      .replace(/^.*?(?:DOCUMENTO AUXILIAR[^\n]*\n)?/i, '')
      .replace(/^-\[\d+\]-\s*/, '')
      .replace(/\s+/g, ' ')
      .trim()
    const code = /^\d{8,14}$/.test(match[2]) ? match[2] : undefined
    items.push({
      description,
      ...(code ? { code } : {}),
      quantity: decimalToNumber(match[4]) || 1,
      unit: unitFromToken(match[5]),
      unitPriceCents: moneyToCents(match[6]),
      // Total depois do preço unitário ou, no item quebrado, antes
      // do "Qtde.:" — o que vier preenchido.
      totalCents: match[7]
        ? moneyToCents(match[7])
        : match[3]
          ? moneyToCents(match[3])
          : 0,
    })
  }

  if (items.length === 0) {
    // Pode ser o texto do cupom impresso ou layout diferente: o parser
    // de cupom já trata ITEM/CODIGO/DESCRICAO e totais.
    return parseReceiptText(normalized)
  }

  const lines = normalized.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  // Emitente: a linha logo antes do CNPJ (nem todo mercado tem
  // "mercado" no nome); sem CNPJ, procura nome típico de mercado.
  const cnpjIndex = lines.findIndex((line) => /^CNPJ[:\s]/i.test(line))
  const storeLine =
    (cnpjIndex > 0 &&
    !/documento auxiliar|nota fiscal|nfce|nfc-e/i.test(lines[cnpjIndex - 1])
      ? lines[cnpjIndex - 1]
      : undefined) ??
    lines.find((line) => /mercado|hiper|super|atacad|varej|mercearia|emp[óo]rio/i.test(line))
  // Totais: o valor pode estar na mesma linha do rótulo ou na linha
  // seguinte ("Valor a pagar R$:\n108,29" no PDF da consulta).
  const labeledValue = (label: RegExp): number | undefined => {
    const match = normalized.match(
      new RegExp(`${label.source}[^\\d-]{0,12}(-?\\d{1,3}(?:\\.\\d{3})*,\\d{2})`, 'i'),
    )
    return match ? moneyToCents(match[1]) : undefined
  }
  const discountCents = Math.abs(labeledValue(/descontos?\s*R\$?:?/) ?? 0)
  const totalCents =
    labeledValue(/valor a pagar\s*R\$?:?/) ??
    labeledValue(/total a pagar\s*R\$?:?/) ??
    labeledValue(/valor total\s*R\$?:?/)
  const dateMatch =
    normalized.match(
      /Emiss[ãa]o:?\s*(\d{2})\/(\d{2})\/(\d{4})(?:\s+(?:às\s+)?(\d{2}):(\d{2}))?/i,
    ) ??
    normalized.match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(?:às\s+)?(\d{2}):(\d{2}))?/)

  return {
    ...(storeLine ? { storeName: cleanStoreName(storeLine) } : {}),
    ...(dateMatch
      ? {
          purchasedAt: `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}T${dateMatch[4] ?? '12'}:${dateMatch[5] ?? '00'}`,
        }
      : {}),
    items: finalizeItems(items),
    discountCents,
    ...(totalCents !== undefined && totalCents > 0 ? { totalCents } : {}),
    ...(paymentLabel(normalized) ? { paymentMethod: paymentLabel(normalized) } : {}),
    ...(extractNfceKey(normalized) ? { nfceKey: extractNfceKey(normalized) } : {}),
  }
}

export type NfceFetchResult =
  | { ok: true; receipt: ParsedReceipt }
  | { ok: false; reason: 'blocked' | 'empty' | 'http'; status?: number }

/**
 * Tenta buscar a página oficial de consulta direto do navegador.
 * Na prática as SEFAZ não liberam CORS, então o esperado é `blocked`
 * e a tela oferece abrir a consulta oficial e colar o conteúdo.
 * Só deve ser chamado após toque explícito da pessoa (a chave da nota
 * é enviada ao site oficial da SEFAZ).
 */
export async function fetchNfceConsulta(
  consultaUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<NfceFetchResult> {
  let response: Response
  try {
    response = await fetchFn(consultaUrl, { credentials: 'omit' })
  } catch {
    // TypeError de rede/CORS: o navegador não deixa ler a resposta.
    return { ok: false, reason: 'blocked' }
  }
  if (!response.ok) return { ok: false, reason: 'http', status: response.status }
  const html = await response.text()
  const receipt = parseNfceConsultaContent(html)
  if (receipt.items.length === 0) return { ok: false, reason: 'empty' }
  return { ok: true, receipt }
}
