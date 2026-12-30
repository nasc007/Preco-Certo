// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import {
  fetchNfceConsulta,
  parseNfceConsultaContent,
  parseNfceQrContent,
} from './nfce'

// Chave fictícia com dígito verificador válido (UF 42 = SC, modelo 65).
const FICTIONAL_KEY = '42270111222333000181650010000001231123456783'
const FICTIONAL_QR_URL = `https://sat.sef.sc.gov.br/nfce/consulta?p=${FICTIONAL_KEY}|2|1|000001|0123456789ABCDEF0123456789ABCDEF01234567`

// HTML fictício no layout DANFE NFC-e das consultas das SEFAZ
// (#tabResult + #totalNota), com mercado e itens inventados.
const FICTIONAL_HTML = `<!doctype html><html><body>
<div id="u20" class="txtTopo">MERCADO EXEMPLO HIPERMERCADO S/A</div>
<div class="text">CNPJ: 11.222.333/0001-81</div>
<table id="tabResult">
  <tr id="Item + 1">
    <td><span class="txtTit2">-[001]-ARROZ BRANCO TIPO1 5kg</span>
      <span class="RCod">(Código: 7890000000001)</span><br>
      <span class="Rqtd"><strong>Qtde.:</strong>1</span>
      <span class="RUN"><strong>UN: </strong>UN</span>
      <span class="RvlUnit"><strong>Vl. Unit.:</strong> 24,99</span></td>
    <td class="txtTit3 noWrap">Vl. Total<br><span class="valor">24,99</span></td>
  </tr>
  <tr id="Item + 2">
    <td><span class="txtTit2">-[002]-BANANA PRATA</span>
      <span class="RCod">(Código: 1234)</span><br>
      <span class="Rqtd"><strong>Qtde.:</strong>1,250</span>
      <span class="RUN"><strong>UN: </strong>KG</span>
      <span class="RvlUnit"><strong>Vl. Unit.:</strong> 6,49</span></td>
    <td class="txtTit3 noWrap">Vl. Total<br><span class="valor">8,11</span></td>
  </tr>
</table>
<div id="totalNota" class="txtRight">
  <div id="linhaTotal"><label>Valor total R$:</label><span class="totalNumb">33,10</span></div>
  <div id="linhaTotal"><label>Descontos R$:</label><span class="totalNumb">0,40</span></div>
  <div id="linhaTotal"><label>Valor a pagar R$:</label><span class="totalNumb txtMax">32,70</span></div>
  <div id="linhaTotal"><label>Forma de pagamento:</label><span>Cartão de Débito</span></div>
</div>
<div>Emissão: 10/01/2027 18:30:05</div>
<div>Chave de acesso: ${FICTIONAL_KEY}</div>
</body></html>`

const FICTIONAL_PASTED_TEXT = `
MERCADO EXEMPLO HIPERMERCADO S/A
ARROZ BRANCO TIPO1 5kg (Código: 7890000000001) Qtde.:1 UN: UN Vl. Unit.: 24,99 Vl. Total 24,99
BANANA PRATA (Código: 1234) Qtde.:1,250 UN: KG Vl. Unit.: 6,49 Vl. Total 8,11
Descontos R$: 0,40
Valor a pagar R$: 32,70
Forma de pagamento: Cartão de Débito
Emissão: 10/01/2027 18:30
`

const FICTIONAL_XML = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe>
<infNFe Id="NFe${FICTIONAL_KEY}" versao="4.00">
<ide><dhEmi>2027-01-10T18:30:05-03:00</dhEmi></ide>
<emit><xNome>MERCADO EXEMPLO HIPERMERCADO S/A</xNome></emit>
<det nItem="1"><prod><cEAN>7890000000001</cEAN><xProd>ARROZ BRANCO TIPO1 5kg</xProd>
<qCom>1.0000</qCom><uCom>UN</uCom><vUnCom>24.9900</vUnCom><vProd>24.99</vProd></prod></det>
<det nItem="2"><prod><cEAN>SEM GTIN</cEAN><xProd>BANANA PRATA</xProd>
<qCom>1.2500</qCom><uCom>KG</uCom><vUnCom>6.4900</vUnCom><vProd>8.11</vProd></prod></det>
<total><ICMSTot><vDesc>0.40</vDesc><vNF>32.70</vNF></ICMSTot></total>
<pag><detPag><tPag>04</tPag><vPag>32.70</vPag></detPag></pag>
</infNFe></NFe></nfeProc>`


// Texto fictício no layout DANFE da consulta SC (selecionar tudo e
// copiar): emitente sem "mercado" no nome, espaço antes do parêntese
// do código, item repetido, quantidade maior que 1, pagamento colado
// no valor e chave em grupos.
const FICTIONAL_CONSULTA_TEXT = `
NFC-e
DOCUMENTO AUXILIAR DA NOTA FISCAL DE CONSUMIDOR ELETRÔNICA
Distribuidora Exemplo Ltda
CNPJ: 11.222.333/0001-81
Rua das Flores, 100 , 0 , , Centro , Blumenau , SC
Filtrar itens...
Suco Exemplo 1l (Código: 1000001 )
Qtde.:1  UN: UN  Vl. Unit.:   9,99 \tVl. Total
9,99
Suco Exemplo 1l (Código: 1000001 )
Qtde.:1  UN: UN  Vl. Unit.:   9,99 \tVl. Total
9,99
Agua Exemplo 500ml (Código: 1000002 )
Qtde.:12  UN: UN  Vl. Unit.:   1,50 \tVl. Total
18,00
Qtd. total de itens:3
Valor total R$:37,98
Descontos R$:2,00
Valor a pagar R$:35,98
Forma de pagamento:Valor pago R$:
Cartão de Débito35,98
Troco0,00
EMISSÃO NORMAL
Número: 123 Série: 1 Emissão: 10/01/2027 18:30:05 - Via Consumidor
Chave de acesso:
${FICTIONAL_KEY.replace(/(\d{4})(?=\d)/g, '$1 ')}
Consumidor não identificado
`

// Mesmo conteúdo como sai do PDF impresso da consulta (linhas
// reconstruídas por posição): "Vl. Total" no fim da linha da
// descrição, valor total solto depois do preço unitário, "Valor a
// pagar" com o valor na linha seguinte e pagamento com letras
// separadas por espaço.
const FICTIONAL_CONSULTA_PDF_TEXT = `
Distribuidora Exemplo Ltda
CNPJ: 11.222.333/0001-81
Rua das Flores, 100 , 0 , , Centro , Blumenau , SC
Suco Exemplo 1l (Código: 1000001 ) Vl. Total
Qtde.: 1 UN: UN Vl. Unit.: 9,99 9,99
Suco Exemplo 1l (Código: 1000001 ) Vl. Total
Qtde.: 1 UN: UN Vl. Unit.: 9,99 9,99
Agua Exemplo 500ml (Código: 1000002 ) Vl. Total
Qtde.: 12 UN: UN Vl. Unit.: 1,50 18,00
Qtd. total de itens: 3
Valor total R$: 37,98
Descontos R$: 2,00
Valor a pagar R$:
35,98
Forma de pagamento: Valor pago R$:
Cart ã o de D é bito 35,98
Troco 0,00
Número: 123 Série: 1 Emissão: 10/01/2027 18:30:05 - Via Consumidor
Chave de acesso:
${FICTIONAL_KEY.replace(/(\d{4})(?=\d)/g, '$1 ')}
`

// Variação real do PDF impresso da consulta SC em outro mercado:
// unidade com dígito colado ("UN: UN1", "UN: KG1") e, no primeiro
// item, parêntese do código quebrado entre linhas com o valor total
// antes do "Qtde.:". Sem tratar isso, nenhum item casava.
const FICTIONAL_CONSULTA_PDF_TEXT_UN1 = `
Mercado Exemplo Hipermercado S/A
CNPJ: 11.222.333/0001-81
Rua das Flores, 100 , 0 , , Centro , Blumenau , SC
Sabao Exemplo Cx 1,6kg (Código: 10001 Vl. Total
) 18,99
Qtde.: 1 UN: UN1 Vl. Unit.: 18,99
Cenoura Exemplo kg (Código: 10002 ) Vl. Total
Qtde.: 0,765 UN: KG1 Vl. Unit.: 7,79 5,96
Banana Exemplo kg (Código: 10003 ) Vl. Total
Qtde.: 1,505 UN: KG1 Vl. Unit.: 5,99 9,01
Qtd. total de itens: 3
Valor total R$: 33,96
Descontos R$: 0,59
Valor a pagar R$:
33,37
Forma de pagamento: Valor pago R$:
Dinheiro 33,37
Número: 123 Série: 1 Emissão: 10/01/2027 18:30:05 - Via Consumidor
Chave de acesso:
${FICTIONAL_KEY.replace(/(\d{4})(?=\d)/g, '$1 ')}
`

describe('parseNfceQrContent', () => {
  it('lê a URL do QR code oficial e extrai a chave', () => {
    const info = parseNfceQrContent(FICTIONAL_QR_URL)
    expect(info?.key).toBe(FICTIONAL_KEY)
    expect(info?.consultaUrl).toBe(FICTIONAL_QR_URL)
    expect(info?.ufCode).toBe('42')
    expect(info?.fromQr).toBe(true)
  })

  it('aceita a chave digitada em blocos e monta a consulta da UF', () => {
    const grouped = FICTIONAL_KEY.replace(/(\d{4})(?=\d)/g, '$1 ')
    const info = parseNfceQrContent(grouped)
    expect(info?.key).toBe(FICTIONAL_KEY)
    expect(info?.consultaUrl).toContain('sat.sef.sc.gov.br/nfce/consulta')
    expect(info?.fromQr).toBe(false)
  })

  it('recusa chave com dígito verificador errado', () => {
    const wrong = `${FICTIONAL_KEY.slice(0, 43)}${(Number(FICTIONAL_KEY[43]) + 1) % 10}`
    expect(parseNfceQrContent(wrong)).toBeUndefined()
    expect(parseNfceQrContent(`https://sat.sef.sc.gov.br/nfce/consulta?p=${wrong}|2|1`)).toBeUndefined()
  })

  it('não vira link para site que não é oficial', () => {
    const info = parseNfceQrContent(
      `https://exemplo-malicioso.com/nfce?p=${FICTIONAL_KEY}|2|1|1|ABC`,
    )
    expect(info?.key).toBe(FICTIONAL_KEY)
    expect(info?.consultaUrl).toBeUndefined()
  })
})

describe('parseNfceConsultaContent', () => {
  it('lê o HTML da consulta: mercado, itens, desconto, total e pagamento', () => {
    const receipt = parseNfceConsultaContent(FICTIONAL_HTML)
    expect(receipt.storeName).toContain('MERCADO EXEMPLO')
    expect(receipt.purchasedAt).toBe('2027-01-10T18:30')
    expect(receipt.items).toHaveLength(2)
    expect(receipt.items[0]).toMatchObject({
      description: 'ARROZ BRANCO TIPO1 5kg',
      code: '7890000000001',
      quantity: 1,
      unitPriceCents: 2499,
      totalCents: 2499,
      needsReview: false,
    })
    expect(receipt.items[1]).toMatchObject({
      description: 'BANANA PRATA',
      quantity: 1.25,
      unit: 'kg',
      unitPriceCents: 649,
      totalCents: 811,
    })
    expect(receipt.discountCents).toBe(40)
    expect(receipt.totalCents).toBe(3270)
    expect(receipt.paymentMethod).toBe('Cartão de débito')
    expect(receipt.nfceKey).toBe(FICTIONAL_KEY)
  })

  it('lê o texto copiado da página da SEFAZ', () => {
    const receipt = parseNfceConsultaContent(FICTIONAL_PASTED_TEXT)
    expect(receipt.storeName).toContain('MERCADO EXEMPLO')
    expect(receipt.items).toHaveLength(2)
    expect(receipt.items[1]).toMatchObject({ quantity: 1.25, unit: 'kg', totalCents: 811 })
    expect(receipt.discountCents).toBe(40)
    expect(receipt.totalCents).toBe(3270)
    expect(receipt.paymentMethod).toBe('Cartão de débito')
  })

  it('lê o XML da NFC-e colado', () => {
    const receipt = parseNfceConsultaContent(FICTIONAL_XML)
    expect(receipt.storeName).toContain('MERCADO EXEMPLO')
    expect(receipt.purchasedAt).toBe('2027-01-10T18:30')
    expect(receipt.items).toHaveLength(2)
    expect(receipt.items[0]).toMatchObject({ code: '7890000000001', totalCents: 2499 })
    expect(receipt.discountCents).toBe(40)
    expect(receipt.totalCents).toBe(3270)
    expect(receipt.paymentMethod).toBe('Cartão de débito')
    expect(receipt.nfceKey).toBe(FICTIONAL_KEY)
  })


  it.each([
    ['texto selecionado', () => FICTIONAL_CONSULTA_TEXT],
    ['texto do PDF impresso', () => FICTIONAL_CONSULTA_PDF_TEXT],
  ])('lê o layout DANFE da consulta SC (%s) sem deduplicar item repetido', (_label, getText) => {
    const receipt = parseNfceConsultaContent(getText())
    expect(receipt.storeName).toContain('Distribuidora Exemplo')
    expect(receipt.purchasedAt).toBe('2027-01-10T18:30')
    expect(receipt.items).toHaveLength(3)
    expect(receipt.items[0]).toMatchObject({ quantity: 1, unitPriceCents: 999, totalCents: 999 })
    expect(receipt.items[1]).toMatchObject({ quantity: 1, unitPriceCents: 999, totalCents: 999 })
    expect(receipt.items[2]).toMatchObject({ quantity: 12, unitPriceCents: 150, totalCents: 1800 })
    expect(receipt.discountCents).toBe(200)
    expect(receipt.totalCents).toBe(3598)
    expect(receipt.paymentMethod).toBe('Cartão de débito')
    expect(receipt.nfceKey).toBe(FICTIONAL_KEY)
    const sum = receipt.items.reduce((acc, item) => acc + item.totalCents, 0)
    expect(sum - receipt.discountCents).toBe(receipt.totalCents)
  })

  it('lê o PDF com unidade UN1/KG1 e parêntese do código quebrado', () => {
    const receipt = parseNfceConsultaContent(FICTIONAL_CONSULTA_PDF_TEXT_UN1)
    expect(receipt.storeName).toContain('Mercado Exemplo')
    expect(receipt.purchasedAt).toBe('2027-01-10T18:30')
    expect(receipt.items).toHaveLength(3)
    // Primeiro item: total veio antes do "Qtde.:".
    expect(receipt.items[0]).toMatchObject({
      description: 'Sabao Exemplo Cx 1,6kg',
      quantity: 1,
      unit: 'unidade',
      unitPriceCents: 1899,
      totalCents: 1899,
    })
    expect(receipt.items[1]).toMatchObject({
      quantity: 0.765,
      unit: 'kg',
      unitPriceCents: 779,
      totalCents: 596,
    })
    expect(receipt.items[2]).toMatchObject({ quantity: 1.505, unit: 'kg', totalCents: 901 })
    expect(receipt.discountCents).toBe(59)
    expect(receipt.totalCents).toBe(3337)
    expect(receipt.nfceKey).toBe(FICTIONAL_KEY)
    const sum = receipt.items.reduce((acc, item) => acc + item.totalCents, 0)
    expect(sum - receipt.discountCents).toBe(receipt.totalCents)
  })

  it('conteúdo sem itens retorna lista vazia (nada inventado)', () => {
    expect(parseNfceConsultaContent('página qualquer sem nota').items).toHaveLength(0)
  })
})

describe('fetchNfceConsulta', () => {
  it('busca direta que funciona retorna a nota interpretada', async () => {
    const fetchFn = vi.fn(async () => new Response(FICTIONAL_HTML, { status: 200 }))
    const result = await fetchNfceConsulta(FICTIONAL_QR_URL, fetchFn as typeof fetch)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.receipt.items).toHaveLength(2)
  })

  it('bloqueio de CORS vira reason blocked, sem fingir sucesso', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    const result = await fetchNfceConsulta(FICTIONAL_QR_URL, fetchFn as typeof fetch)
    expect(result).toEqual({ ok: false, reason: 'blocked' })
  })
})
