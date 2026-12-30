// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
