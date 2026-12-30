// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CatalogProduct, Store } from '../../domain/entities/catalog'

const createStore = vi.fn()
const createProduct = vi.fn()
const updateProduct = vi.fn()
const finalize = vi.fn()

vi.mock('../../app/container', () => ({
  catalogService: {
    createStore: (...args: unknown[]) => createStore(...args),
    createProduct: (...args: unknown[]) => createProduct(...args),
    updateProduct: (...args: unknown[]) => updateProduct(...args),
  },
  purchaseService: {
    finalize: (...args: unknown[]) => finalize(...args),
  },
}))

import ReceiptImport from './ReceiptImport'

// Cupom fictício (mesmo formato dos testes do parser).
const FICTIONAL_TEXT = `
MERCADO EXEMPLO HIPERMERCADO S/A LJ 01 - CIDADE EXEMPLO
Documento Auxiliar da Nota Fiscal de Consumidor Eletronica
10/01/27 18:30:05 LJ 00001 PDV 002 DOC 12345 OP CAIXA
ITEM CODIGO DESCRICAO
QTDE UN VL UNIT VL TOTAL
001 7890000000001 ARROZ BRANCO TIPO1 5kg
1UN 24,99 24,99
002 1234 BANANA PRATA kg
1,250KG 6,49 8,11
DESCONTO 5,00% R$ -0,40 7,71
Qtde. Total de Itens 2
Valor a Pagar R$ 32,70
FORMA PAGAMENTO VALOR PAGO
CARTAO DEBITO 32,70
`

const now = '2027-01-01T00:00:00.000Z'
const banana: CatalogProduct = {
  id: 'banana',
  name: 'Banana',
  isArchived: false,
  createdAt: now,
  updatedAt: now,
  presentations: [
    {
      id: 'banana-1kg',
      productId: 'banana',
      label: '1 kg',
      packageQuantity: 1,
      packageUnit: 'kg',
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    },
  ],
}
const stores: Store[] = []

describe('ReceiptImport (foto da nota)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createStore.mockResolvedValue({ id: 'store-new', name: 'MERCADO EXEMPLO HIPERMERCADO' })
    createProduct.mockResolvedValue({
      id: 'arroz',
      name: 'ARROZ BRANCO TIPO1 5kg',
      presentations: [{ id: 'arroz-5kg' }],
    })
    finalize.mockResolvedValue({
      purchase: { id: 'purchase-1', totalCents: 3270, storeNameSnapshot: 'Mercado Exemplo' },
      items: [],
      recordedPriceObservationCount: 2,
    })
    URL.createObjectURL = vi.fn(() => 'blob:foto')
    URL.revokeObjectURL = vi.fn()
  })

  it('lê a foto, mostra prévia editável e confirma criando compra e observações', async () => {
    const onSaved = vi.fn()
    const recognize = vi.fn(async () => ({ text: FICTIONAL_TEXT, confidence: 80 }))
    render(
      <ReceiptImport
        products={[banana]}
        stores={stores}
        purchases={[]}
        onClose={vi.fn()}
        onSaved={onSaved}
        recognize={recognize}
      />,
    )

    const input = screen.getByLabelText('Escolher foto da nota fiscal da galeria')
    fireEvent.change(input, {
      target: { files: [new File(['foto'], 'nota.jpg', { type: 'image/jpeg' })] },
    })
    fireEvent.click(await screen.findByRole('button', { name: /Ler a nota/ }))

    // Prévia: mercado novo reconhecido, itens e total conferindo.
    expect(await screen.findByDisplayValue(/MERCADO EXEMPLO/)).toBeTruthy()
    expect(screen.getByDisplayValue('ARROZ BRANCO TIPO1 5kg')).toBeTruthy()
    expect(screen.getByDisplayValue('BANANA PRATA')).toBeTruthy()
    expect(screen.getByText(/soma dos itens bate com o total da nota/)).toBeTruthy()
    // Banana casa com o produto existente; arroz entra como novo.
    expect((screen.getByLabelText(/Produto de BANANA/) as HTMLSelectElement).value).toBe('banana')
    expect((screen.getByLabelText(/Produto de ARROZ/) as HTMLSelectElement).value).toBe('new')

    fireEvent.click(screen.getByRole('button', { name: /Confirmar compra/ }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(createStore).toHaveBeenCalledWith(
      expect.objectContaining({ name: expect.stringContaining('MERCADO EXEMPLO') }),
    )
    expect(createProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        presentations: [
          expect.objectContaining({ packageQuantity: 5, packageUnit: 'kg' }),
        ],
      }),
    )
    const draft = finalize.mock.calls[0][0]
    expect(draft.discountCents).toBe(40)
    expect(draft.paymentMethod).toBe('Cartão de débito')
    expect(draft.items).toHaveLength(2)
    expect(draft.items[0]).toMatchObject({
      productId: 'arroz',
      presentationId: 'arroz-5kg',
      quantity: 1,
      unit: 'pacote',
      unitPriceCents: 2499,
      recordPriceObservation: true,
    })
    expect(draft.items[1]).toMatchObject({
      productId: 'banana',
      presentationId: 'banana-1kg',
      quantity: 1.25,
      unit: 'kg',
      unitPriceCents: 649,
      recordPriceObservation: true,
    })
  })

  it('oferece tirar foto (câmera traseira) e escolher da galeria', async () => {
    const recognize = vi.fn(async () => ({ text: FICTIONAL_TEXT, confidence: 80 }))
    render(
      <ReceiptImport
        products={[]}
        stores={[]}
        purchases={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        recognize={recognize}
      />,
    )

    expect(screen.getByRole('button', { name: /Tirar foto/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Escolher da galeria/ })).toBeTruthy()

    const cameraInput = screen.getByLabelText('Tirar foto da nota fiscal com a câmera')
    const galleryInput = screen.getByLabelText('Escolher foto da nota fiscal da galeria')
    expect(cameraInput.getAttribute('accept')).toBe('image/*')
    expect(cameraInput.getAttribute('capture')).toBe('environment')
    expect(galleryInput.getAttribute('accept')).toBe('image/*')
    expect(galleryInput.getAttribute('capture')).toBeNull()

    // Foto vinda da câmera segue para a leitura normalmente.
    fireEvent.change(cameraInput, {
      target: { files: [new File(['foto'], 'nota.jpg', { type: 'image/jpeg' })] },
    })
    fireEvent.click(await screen.findByRole('button', { name: /Ler a nota/ }))
    expect(await screen.findByDisplayValue(/MERCADO EXEMPLO/)).toBeTruthy()
    expect(recognize).toHaveBeenCalled()
  })

  it('foto ilegível mostra dica e não salva nada', async () => {
    const recognize = vi.fn(async () => ({ text: 'borrado', confidence: 10 }))
    render(
      <ReceiptImport
        products={[]}
        stores={[]}
        purchases={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        recognize={recognize}
      />,
    )
    fireEvent.change(screen.getByLabelText('Escolher foto da nota fiscal da galeria'), {
      target: { files: [new File(['foto'], 'nota.jpg', { type: 'image/jpeg' })] },
    })
    fireEvent.click(await screen.findByRole('button', { name: /Ler a nota/ }))
    expect(await screen.findByText(/Não consegui ler os itens dessa foto/)).toBeTruthy()
    expect(finalize).not.toHaveBeenCalled()
  })
})

const FICTIONAL_KEY = '42270111222333000181650010000001231123456783'
const FICTIONAL_QR_URL = `https://sat.sef.sc.gov.br/nfce/consulta?p=${FICTIONAL_KEY}|2|1|000001|0123456789ABCDEF0123456789ABCDEF01234567`
const FICTIONAL_PASTED = `
MERCADO EXEMPLO HIPERMERCADO S/A
ARROZ BRANCO TIPO1 5kg (Código: 7890000000001) Qtde.:1 UN: UN Vl. Unit.: 24,99 Vl. Total 24,99
BANANA PRATA (Código: 1234) Qtde.:1,250 UN: KG Vl. Unit.: 6,49 Vl. Total 8,11
Descontos R$: 0,40
Valor a pagar R$: 32,70
Forma de pagamento: Cartão de Débito
Emissão: 10/01/2027 18:30
`

describe('ReceiptImport (QR code da NFC-e)', () => {
  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    createStore.mockResolvedValue({ id: 'store-new', name: 'MERCADO EXEMPLO HIPERMERCADO' })
    createProduct.mockResolvedValue({
      id: 'arroz',
      name: 'ARROZ BRANCO TIPO1 5kg',
      presentations: [{ id: 'arroz-5kg' }],
    })
    finalize.mockResolvedValue({
      purchase: { id: 'purchase-1', totalCents: 3270, storeNameSnapshot: 'Mercado Exemplo' },
      items: [],
      recordedPriceObservationCount: 2,
    })
    URL.createObjectURL = vi.fn(() => 'blob:foto')
    URL.revokeObjectURL = vi.fn()
  })

  it('QR → busca bloqueada pela SEFAZ → colar conteúdo → prévia → confirmar', async () => {
    const onSaved = vi.fn()
    const decodeQr = vi.fn(async () => FICTIONAL_QR_URL)
    const fetchConsulta = vi.fn(async () => ({ ok: false as const, reason: 'blocked' as const }))
    render(
      <ReceiptImport
        products={[banana]}
        stores={stores}
        purchases={[]}
        onClose={vi.fn()}
        onSaved={onSaved}
        decodeQr={decodeQr}
        fetchConsulta={fetchConsulta}
      />,
    )

    // Foto do QR code identifica a nota.
    fireEvent.change(screen.getByLabelText('Tirar foto do QR code da nota com a câmera'), {
      target: { files: [new File(['qr'], 'qr.jpg', { type: 'image/jpeg' })] },
    })
    expect(await screen.findByText(/Nota identificada/)).toBeTruthy()
    expect(screen.getByText(/chave da nota é enviada só ao site oficial da SEFAZ/)).toBeTruthy()

    // Busca direta bloqueada (CORS): caminho honesto de abrir e colar.
    fireEvent.click(screen.getByRole('button', { name: /Tentar buscar os itens sozinho/ }))
    expect(await screen.findByText(/SEFAZ bloqueou a busca automática/)).toBeTruthy()
    const officialLink = screen.getByRole('link', { name: /Abrir consulta oficial/ })
    expect(officialLink.getAttribute('href')).toBe(FICTIONAL_QR_URL)
    expect(officialLink.getAttribute('target')).toBe('_blank')

    // Colar o conteúdo da consulta abre a prévia editável.
    fireEvent.change(
      screen.getByLabelText(/Cole aqui o conteúdo da página da SEFAZ/),
      { target: { value: FICTIONAL_PASTED } },
    )
    fireEvent.click(screen.getByRole('button', { name: /Ler conteúdo colado/ }))
    expect(await screen.findByDisplayValue(/MERCADO EXEMPLO/)).toBeTruthy()
    expect(screen.getByDisplayValue('BANANA PRATA')).toBeTruthy()
    expect(screen.getByText(/soma dos itens bate com o total da nota/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Confirmar compra/ }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const draft = finalize.mock.calls[0][0]
    expect(draft.nfceKey).toBe(FICTIONAL_KEY)
    expect(draft.discountCents).toBe(40)
    expect(draft.items).toHaveLength(2)
  })

  it('após identificar a nota, cartão de próximo passo em destaque com os dois botões e rolagem até ele', async () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    const decodeQr = vi.fn(async () => FICTIONAL_QR_URL)
    render(
      <ReceiptImport
        products={[]}
        stores={stores}
        purchases={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        decodeQr={decodeQr}
      />,
    )

    fireEvent.change(screen.getByLabelText('Tirar foto do QR code da nota com a câmera'), {
      target: { files: [new File(['qr'], 'qr.jpg', { type: 'image/jpeg' })] },
    })

    // Cartão de próximo passo visível, com os 3 passos em linguagem simples.
    expect(await screen.findByText(/Nota identificada!/)).toBeTruthy()
    expect(
      screen.getByText(/Próximo passo:/),
    ).toBeTruthy()
    expect(screen.getByText(/abrir a consulta oficial, salvar em/)).toBeTruthy()
    expect(scrollIntoView).toHaveBeenCalled()

    // Botão principal abre a consulta oficial .gov.br em nova aba,
    // preservando a tela do app atrás.
    const officialLink = screen.getByRole('link', { name: /Abrir consulta oficial/ })
    expect(officialLink.getAttribute('href')).toBe(FICTIONAL_QR_URL)
    expect(officialLink.getAttribute('href')).toContain('.gov.br')
    expect(officialLink.getAttribute('target')).toBe('_blank')
    expect(officialLink.getAttribute('rel')).toContain('noopener')

    // Secundário leva direto ao importador de PDF (mesmo input de arquivo).
    const fileInput = screen.getByLabelText(
      'Escolher arquivo PDF ou XML da nota fiscal',
    ) as HTMLInputElement
    const inputClick = vi.spyOn(fileInput, 'click').mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: /Já tenho o PDF — importar/ }))
    expect(inputClick).toHaveBeenCalledTimes(1)

    // Busca automática continua só como tentativa honesta, sem promessa.
    expect(
      screen.getByRole('button', { name: /Tentar buscar os itens sozinho \(a SEFAZ costuma bloquear\)/ }),
    ).toBeTruthy()

    // As outras opções continuam na tela (nada escondido).
    expect(screen.getByRole('button', { name: /Importar PDF ou XML da nota/ })).toBeTruthy()
    expect(screen.getByLabelText(/Cole aqui o conteúdo da página da SEFAZ/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Escanear QR code/ })).toBeTruthy()
    expect(screen.getByLabelText(/digite\/cole a chave de acesso/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Tirar foto/ })).toBeTruthy()
  })

  it('destaca o jeito mais fácil (câmera do celular no QR) e oferece Trocar câmera no scanner', async () => {
    const cameras = [
      { deviceId: 'principal', label: 'Back Main Camera' },
      { deviceId: 'ultra', label: 'Back Ultra Wide Camera' },
    ]
    let active = cameras[0]
    const switchCamera = vi.fn(async () => {
      active = cameras[(cameras.indexOf(active) + 1) % cameras.length]
      return active
    })
    const startScan = vi.fn(async () => ({
      stop: vi.fn(),
      cameras,
      get activeCamera() {
        return active
      },
      activeSettings: { width: 960, height: 1280, zoom: 1 },
      diagnostics: () => ({
        cameras,
        activeCamera: active,
        activeSettings: { width: 960, height: 1280, zoom: 1, focusMode: 'continuous' },
        capabilities: {
          focusMode: ['continuous', 'manual'],
          zoom: { min: 1, max: 10 },
          width: { min: 320, max: 1920 },
          height: { min: 240, max: 1440 },
        },
        appliedTuning: ['foco contínuo', 'ponto de foco central'],
      }),
      switchCamera,
    }))
    render(
      <ReceiptImport
        products={[]}
        stores={[]}
        purchases={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        startScan={startScan as never}
      />,
    )

    // Orientação oficial em destaque, sem remover os outros caminhos.
    expect(screen.getByText(/Jeito mais fácil:/)).toBeTruthy()
    expect(
      screen.getByText(/aponte a câmera do celular para o QR code da nota/),
    ).toBeTruthy()
    expect(screen.getAllByText(/Imprimir → Salvar como PDF/).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /Importar PDF ou XML da nota/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Foto do QR code/ })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Escanear QR code/ }))
    expect(
      await screen.findByText(/Câmera em uso: Back Main Camera \(960×1280\)/),
    ).toBeTruthy()
    // Diagnóstico de versão antiga em cache, visível no scanner.
    expect(screen.getByText(/Versão do app:/)).toBeTruthy()
    // Copiar diagnóstico: texto sem dados pessoais, com câmeras e
    // câmera real em uso, para colar na conversa.
    const writeText = vi.fn(async (_text: string) => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    fireEvent.click(screen.getByRole('button', { name: /Copiar diagnóstico/ }))
    expect(await screen.findByText(/Diagnóstico copiado — cole/)).toBeTruthy()
    const copied = writeText.mock.calls[0][0] as string
    expect(copied).toContain('Versão do app:')
    expect(copied).toContain('- Back Main Camera [principa…]')
    expect(copied).toContain('- Back Ultra Wide Camera [ultra…]')
    expect(copied).toContain('Câmera em uso: Back Main Camera')
    expect(copied).toContain('Resolução real: 960×1280')
    expect(copied).toContain('Zoom atual: 1x')
    expect(copied).toContain('Ajustes aplicados: foco contínuo, ponto de foco central')

    fireEvent.click(screen.getByRole('button', { name: /Trocar câmera/ }))
    expect(await screen.findByText(/Câmera em uso: Back Ultra Wide Camera/)).toBeTruthy()
    expect(switchCamera).toHaveBeenCalledTimes(1)
  })

  it('chave manual inválida é recusada com explicação', async () => {
    render(
      <ReceiptImport
        products={[]}
        stores={[]}
        purchases={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    )
    fireEvent.change(
      screen.getByLabelText(/digite\/cole a chave de acesso/),
      { target: { value: '1234 5678' } },
    )
    fireEvent.click(screen.getByRole('button', { name: /Usar esta chave/ }))
    expect(await screen.findByText(/Essa chave não é válida/)).toBeTruthy()
    expect(screen.queryByText(/Nota identificada/)).toBeNull()
  })

  it('nota já lançada avisa duplicidade já na identificação do QR', async () => {
    const decodeQr = vi.fn(async () => FICTIONAL_QR_URL)
    render(
      <ReceiptImport
        products={[]}
        stores={[]}
        purchases={[
          {
            purchase: {
              id: 'p1',
              storeNameSnapshot: 'Mercado Exemplo',
              nfceKey: FICTIONAL_KEY,
            },
            items: [],
          } as never,
        ]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        decodeQr={decodeQr}
      />,
    )
    fireEvent.change(screen.getByLabelText('Escolher foto do QR code da nota da galeria'), {
      target: { files: [new File(['qr'], 'qr.jpg', { type: 'image/jpeg' })] },
    })
    expect(await screen.findByText(/Esta nota já foi lançada/)).toBeTruthy()
  })
})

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


const FICTIONAL_PDF_TEXT = `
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
Número: 123 Série: 1 Emissão: 10/01/2027 18:30:05 - Via Consumidor
Chave de acesso:
${FICTIONAL_KEY.replace(/(\d{4})(?=\d)/g, '$1 ')}
`

describe('ReceiptImport (PDF/XML da nota)', () => {
  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    createStore.mockResolvedValue({ id: 'store-new', name: 'MERCADO EXEMPLO HIPERMERCADO' })
    createProduct.mockResolvedValue({
      id: 'arroz',
      name: 'ARROZ BRANCO TIPO1 5kg',
      presentations: [{ id: 'arroz-5kg' }],
    })
    finalize.mockResolvedValue({
      purchase: { id: 'purchase-1', totalCents: 3270, storeNameSnapshot: 'Mercado Exemplo' },
      items: [],
      recordedPriceObservationCount: 2,
    })
    URL.createObjectURL = vi.fn(() => 'blob:foto')
    URL.revokeObjectURL = vi.fn()
  })

  it('importa o arquivo XML, mostra prévia e confirma com a chave guardada', async () => {
    const onSaved = vi.fn()
    render(
      <ReceiptImport
        products={[banana]}
        stores={stores}
        purchases={[]}
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    )

    expect(screen.getByRole('button', { name: /Importar PDF ou XML da nota/ })).toBeTruthy()
    expect(screen.getByText(/O app não baixa sozinho da SEFAZ/)).toBeTruthy()
    const input = screen.getByLabelText('Escolher arquivo PDF ou XML da nota fiscal')
    expect(input.getAttribute('accept')).toContain('.xml')
    expect(input.getAttribute('accept')).toContain('.pdf')

    fireEvent.change(input, {
      target: {
        files: [new File([FICTIONAL_XML], 'nota.xml', { type: 'application/xml' })],
      },
    })

    expect(await screen.findByDisplayValue(/MERCADO EXEMPLO/)).toBeTruthy()
    expect(screen.getByDisplayValue('ARROZ BRANCO TIPO1 5kg')).toBeTruthy()
    expect(screen.getByDisplayValue('BANANA PRATA')).toBeTruthy()
    expect(screen.getByText(/soma dos itens bate com o total da nota/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Confirmar compra/ }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const draft = finalize.mock.calls[0][0]
    expect(draft.nfceKey).toBe(FICTIONAL_KEY)
    expect(draft.discountCents).toBe(40)
    expect(draft.paymentMethod).toBe('Cartão de débito')
    expect(draft.items).toHaveLength(2)
    expect(draft.notes).toMatch(/arquivo XML/)
  })

  it('arquivo que não é NFC-e é recusado com explicação e nada é salvo', async () => {
    render(
      <ReceiptImport
        products={[]}
        stores={[]}
        purchases={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    )
    fireEvent.change(screen.getByLabelText('Escolher arquivo PDF ou XML da nota fiscal'), {
      target: {
        files: [
          new File(['<outraCoisa><valor>10</valor></outraCoisa>'], 'arquivo.xml', {
            type: 'application/xml',
          }),
        ],
      },
    })
    expect(await screen.findByText(/não parece ser o XML de uma NFC-e/)).toBeTruthy()
    expect(finalize).not.toHaveBeenCalled()
  })

  it('XML de nota já lançada avisa duplicidade pela chave na prévia', async () => {
    render(
      <ReceiptImport
        products={[]}
        stores={[]}
        purchases={[
          {
            purchase: {
              id: 'p1',
              storeNameSnapshot: 'Mercado Exemplo',
              nfceKey: FICTIONAL_KEY,
            },
            items: [],
          } as never,
        ]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    )
    fireEvent.change(screen.getByLabelText('Escolher arquivo PDF ou XML da nota fiscal'), {
      target: {
        files: [new File([FICTIONAL_XML], 'nota.xml', { type: 'application/xml' })],
      },
    })
    expect(await screen.findByText(/já foi lançada em Mercado Exemplo/)).toBeTruthy()
    expect(finalize).not.toHaveBeenCalled()
  })

  it('importa o PDF da consulta, mostra prévia e confirma com a chave guardada', async () => {
    const onSaved = vi.fn()
    const extractPdf = vi.fn(async () => FICTIONAL_PDF_TEXT)
    render(
      <ReceiptImport
        products={[]}
        stores={stores}
        purchases={[]}
        onClose={vi.fn()}
        onSaved={onSaved}
        extractPdf={extractPdf}
      />,
    )
    expect(screen.getAllByText(/Imprimir → Salvar como PDF/).length).toBeGreaterThan(0)
    fireEvent.change(screen.getByLabelText('Escolher arquivo PDF ou XML da nota fiscal'), {
      target: {
        files: [new File(['%PDF-ficticio'], 'consulta.pdf', { type: 'application/pdf' })],
      },
    })
    expect(await screen.findByDisplayValue(/Distribuidora Exemplo/)).toBeTruthy()
    expect(screen.getAllByDisplayValue('Suco Exemplo 1l')).toHaveLength(2)
    expect(screen.getByDisplayValue('Agua Exemplo 500ml')).toBeTruthy()
    expect(screen.getByText(/soma dos itens bate com o total da nota/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Confirmar compra/ }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const draft = finalize.mock.calls[0][0]
    expect(draft.nfceKey).toBe(FICTIONAL_KEY)
    expect(draft.discountCents).toBe(200)
    expect(draft.paymentMethod).toBe('Cartão de débito')
    expect(draft.items).toHaveLength(3)
    expect(draft.notes).toMatch(/PDF da consulta/)
  })

  it('PDF sem texto extraível é recusado com dica de selecionar e colar', async () => {
    render(
      <ReceiptImport
        products={[]}
        stores={[]}
        purchases={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        extractPdf={vi.fn(async () => '   \n  ')}
      />,
    )
    fireEvent.change(screen.getByLabelText('Escolher arquivo PDF ou XML da nota fiscal'), {
      target: {
        files: [new File(['%PDF-foto'], 'foto.pdf', { type: 'application/pdf' })],
      },
    })
    expect(await screen.findByText(/não tem texto para ler/)).toBeTruthy()
    expect(screen.getByText(/selecione tudo na página, copie e cole/)).toBeTruthy()
    expect(finalize).not.toHaveBeenCalled()
  })

  it('PDF de nota já lançada avisa duplicidade pela chave na prévia', async () => {
    render(
      <ReceiptImport
        products={[]}
        stores={[]}
        purchases={[
          {
            purchase: {
              id: 'p1',
              storeNameSnapshot: 'Distribuidora Exemplo',
              nfceKey: FICTIONAL_KEY,
            },
            items: [],
          } as never,
        ]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        extractPdf={vi.fn(async () => FICTIONAL_PDF_TEXT)}
      />,
    )
    fireEvent.change(screen.getByLabelText('Escolher arquivo PDF ou XML da nota fiscal'), {
      target: {
        files: [new File(['%PDF-ficticio'], 'consulta.pdf', { type: 'application/pdf' })],
      },
    })
    expect(await screen.findByText(/já foi lançada em Distribuidora Exemplo/)).toBeTruthy()
    expect(finalize).not.toHaveBeenCalled()
  })
})

const FICTIONAL_BATCH_PDF_TEXT = `
Distribuidora Exemplo Ltda
CNPJ: 11.222.333/0001-81
Rua das Flores, 100 , 0 , , Centro , Blumenau , SC
Banana Prata (Código: 1234 ) Vl. Total
Qtde.: 1,250 UN: KG Vl. Unit.: 6,49 8,11
Suco Exemplo 1l (Código: 1000001 ) Vl. Total
Qtde.: 1 UN: UN Vl. Unit.: 9,99 9,99
Suco Exemplo 1l (Código: 1000001 ) Vl. Total
Qtde.: 1 UN: UN Vl. Unit.: 9,99 9,99
Agua Exemplo 500ml (Código: 1000002 ) Vl. Total
Qtde.: 12 UN: UN Vl. Unit.: 1,50 18,00
Qtd. total de itens: 4
Valor total R$: 46,09
Valor a pagar R$:
46,09
Forma de pagamento: Valor pago R$:
Cartão de Débito 46,09
Número: 124 Série: 1 Emissão: 10/01/2027 18:30:05 - Via Consumidor
Chave de acesso:
${FICTIONAL_KEY.replace(/(\d{4})(?=\d)/g, '$1 ')}
`

describe('ReceiptImport (produtos novos em lote)', () => {
  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    createStore.mockResolvedValue({ id: 'store-new', name: 'Distribuidora Exemplo' })
    createProduct.mockImplementation(async (draft: { name: string }) => ({
      id: `produto-${draft.name}`,
      name: draft.name,
      presentations: [{ id: `apresentacao-${draft.name}` }],
    }))
    finalize.mockResolvedValue({
      purchase: { id: 'purchase-1', totalCents: 4609, storeNameSnapshot: 'Distribuidora Exemplo' },
      items: [],
      recordedPriceObservationCount: 4,
    })
    URL.createObjectURL = vi.fn(() => 'blob:foto')
    URL.revokeObjectURL = vi.fn()
  })

  async function openBatchPreview() {
    const onSaved = vi.fn()
    render(
      <ReceiptImport
        products={[banana]}
        stores={stores}
        purchases={[]}
        onClose={vi.fn()}
        onSaved={onSaved}
        extractPdf={vi.fn(async () => FICTIONAL_BATCH_PDF_TEXT)}
      />,
    )
    fireEvent.change(screen.getByLabelText('Escolher arquivo PDF ou XML da nota fiscal'), {
      target: {
        files: [new File(['%PDF-ficticio'], 'consulta.pdf', { type: 'application/pdf' })],
      },
    })
    expect(await screen.findByDisplayValue(/Distribuidora Exemplo/)).toBeTruthy()
    return onSaved
  }

  it('resume casados × novos, cadastra em lote e repetido vira um produto só', async () => {
    const onSaved = await openBatchPreview()

    // Resumo: banana já está na base; suco (×2) e água são novos.
    expect(
      screen.getByText(/1 item casou com um produto da sua base · 3 são novos/),
    ).toBeTruthy()
    expect(screen.getAllByText(/Novo na sua base — será cadastrado ao confirmar/)).toHaveLength(3)

    // Novos já vêm marcados para cadastrar: lote de cadastrar está desabilitado,
    // o de não cadastrar desfaz em lote sem tocar no item casado.
    const registerAll = screen.getByRole('button', {
      name: /Cadastrar todos os produtos novos/,
    }) as HTMLButtonElement
    const skipAll = screen.getByRole('button', {
      name: /Não cadastrar os novos/,
    }) as HTMLButtonElement
    expect(registerAll.disabled).toBe(true)
    fireEvent.click(skipAll)
    expect(skipAll.disabled).toBe(true)
    expect(registerAll.disabled).toBe(false)
    for (const select of screen.getAllByLabelText(/Produto de Suco/)) {
      expect((select as HTMLSelectElement).value).toBe('none')
    }
    expect((screen.getByLabelText(/Produto de Banana/) as HTMLSelectElement).value).toBe(
      'banana',
    )

    // Um toque cadastra todos de novo.
    fireEvent.click(registerAll)
    for (const select of screen.getAllByLabelText(/Produto de Suco/)) {
      expect((select as HTMLSelectElement).value).toBe('new')
    }
    expect((screen.getByLabelText(/Produto de Agua/) as HTMLSelectElement).value).toBe('new')

    fireEvent.click(screen.getByRole('button', { name: /Confirmar compra/ }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())

    // Suco repetido cria UM produto; água cria outro. Banana reaproveita a base.
    expect(createProduct).toHaveBeenCalledTimes(2)
    const draft = finalize.mock.calls[0][0]
    expect(draft.items).toHaveLength(4)
    expect(draft.items[0]).toMatchObject({
      productId: 'banana',
      recordPriceObservation: true,
    })
    expect(draft.items[1].productId).toBe(draft.items[2].productId)
    expect(draft.items[1].presentationId).toBe(draft.items[2].presentationId)
    expect(draft.items[3].productId).not.toBe(draft.items[1].productId)
    for (const item of draft.items) {
      expect(item.recordPriceObservation).toBe(true)
    }
  })

  it('não cadastrar os novos em lote confirma sem criar produto', async () => {
    const onSaved = await openBatchPreview()

    fireEvent.click(screen.getByRole('button', { name: /Não cadastrar os novos/ }))
    // Ajuste individual depois do lote continua possível.
    fireEvent.change(screen.getByLabelText(/Produto de Agua/), {
      target: { value: 'new' },
    })

    fireEvent.click(screen.getByRole('button', { name: /Confirmar compra/ }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())

    // Só a água (reativada individualmente) é cadastrada; sucos ficam só na compra.
    expect(createProduct).toHaveBeenCalledTimes(1)
    expect(createProduct).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Agua Exemplo 500ml' }),
    )
    const draft = finalize.mock.calls[0][0]
    expect(draft.items[0]).toMatchObject({ productId: 'banana' })
    expect(draft.items[1].productId).toBeUndefined()
    expect(draft.items[2].productId).toBeUndefined()
    expect(draft.items[1].recordPriceObservation).toBe(false)
    expect(draft.items[3].productId).toBeTruthy()
    expect(draft.items[3].recordPriceObservation).toBe(true)
  })
})
