// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShoppingList, ShoppingListItem, Store } from '../../domain/entities/catalog'

const finalize = vi.fn()
const getById = vi.fn()

vi.mock('../../app/container', () => ({
  purchaseService: {
    finalize: (...args: unknown[]) => finalize(...args),
    update: vi.fn(),
  },
  shoppingListService: {
    getById: (...args: unknown[]) => getById(...args),
  },
}))

import PurchaseFlow from './PurchaseFlow'

const now = '2026-12-22T20:00:00.000Z'
const store: Store = {
  id: 'store-1',
  name: 'Mercado Teste',
  isArchived: false,
  createdAt: now,
  updatedAt: now,
}
const list: ShoppingList = {
  id: 'list-1',
  name: 'Teste 2',
  isArchived: false,
  createdAt: now,
  updatedAt: now,
}
const items: ShoppingListItem[] = [
  {
    id: 'item-1',
    listId: 'list-1',
    description: 'Água — Imperial 500 ml',
    plannedQuantity: 1,
    plannedUnit: 'pacote',
    checked: false,
    sortOrder: 0,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'item-2',
    listId: 'list-1',
    description: 'Água — Imperial 1 L',
    plannedQuantity: 1,
    plannedUnit: 'pacote',
    checked: false,
    sortOrder: 1,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  },
]

describe('PurchaseFlow (modo supermercado)', () => {
  beforeEach(() => {
    finalize.mockReset()
    getById.mockReset()
    getById.mockResolvedValue({ list, items })
    finalize.mockResolvedValue({
      purchase: { id: 'purchase-1', totalCents: 500, storeNameSnapshot: 'Mercado Teste' },
      items: [],
      recordedPriceObservationCount: 0,
    })
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('limpa o erro antigo ao marcar Comprei e informar o preço, e finaliza a compra', async () => {
    const onSaved = vi.fn()
    render(
      <PurchaseFlow
        lists={[list]}
        products={[]}
        stores={[store]}
        initialListId="list-1"
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    )

    // Itens da lista carregam como pendentes.
    expect(await screen.findByText('Água — Imperial 500 ml')).toBeTruthy()

    // Tentativa de finalizar sem marcar nada gera o erro.
    fireEvent.click(screen.getByRole('button', { name: /Finalizar compra/ }))
    expect(
      await screen.findByText('Marque ao menos um item como comprado, com o preço pago.'),
    ).toBeTruthy()

    // Marcar Comprei revela quantidade/preço e já limpa o erro residual.
    fireEvent.click(screen.getAllByRole('button', { name: 'Comprei' })[0])
    const priceInput = await screen.findByLabelText('Preço pago de Água — Imperial 500 ml')
    expect(
      screen.queryByText('Marque ao menos um item como comprado, com o preço pago.'),
    ).toBeNull()

    // Informar o preço atualiza subtotal e total parcial.
    fireEvent.change(priceInput, { target: { value: '5' } })
    expect(screen.getByText('Total parcial: R$ 5,00')).toBeTruthy()

    // Finalizar salva a compra com o item marcado e o preço informado.
    fireEvent.click(screen.getByRole('button', { name: /Finalizar compra/ }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(finalize).toHaveBeenCalledTimes(1)
    const draft = finalize.mock.calls[0][0]
    expect(draft.storeId).toBe('store-1')
    expect(draft.items).toHaveLength(1)
    expect(draft.items[0]).toMatchObject({
      description: 'Água — Imperial 500 ml',
      quantity: 1,
      unitPriceCents: 500,
    })
    // O item não comprado vai para a lista de pendências.
    expect(draft.remainingItems).toHaveLength(1)
    expect(draft.remainingItems[0].description).toBe('Água — Imperial 1 L')
  })

  it('clicar de novo em Comprei não desmarca nem apaga preço e total; alternar mantém o preço', async () => {
    render(
      <PurchaseFlow
        lists={[list]}
        products={[]}
        stores={[store]}
        initialListId="list-1"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    )
    expect(await screen.findByText('Água — Imperial 500 ml')).toBeTruthy()

    const boughtButton = () => screen.getAllByRole('button', { name: 'Comprei' })[0]
    const notFoundButton = () => screen.getAllByRole('button', { name: 'Não achei' })[0]

    // Marca, informa o preço e clica em Comprei de novo (o botão ativo
    // parece "confirmar"): continua comprado, com preço e total intactos.
    fireEvent.click(boughtButton())
    const priceInput = await screen.findByLabelText('Preço pago de Água — Imperial 500 ml')
    fireEvent.change(priceInput, { target: { value: '3,5' } })
    expect(screen.getByText('Total parcial: R$ 3,50')).toBeTruthy()

    fireEvent.click(boughtButton())
    expect(boughtButton().getAttribute('aria-pressed')).toBe('true')
    expect(
      (screen.getByLabelText('Preço pago de Água — Imperial 500 ml') as HTMLInputElement)
        .value,
    ).toBe('3,5')
    expect(screen.getByText('Total parcial: R$ 3,50')).toBeTruthy()
    expect(screen.getByText('1 item comprado')).toBeTruthy()

    // Alternar para Não achei (e reclicar) também não desmarca; ao voltar
    // para Comprei, o preço digitado continua lá.
    fireEvent.click(notFoundButton())
    fireEvent.click(notFoundButton())
    expect(notFoundButton().getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByLabelText('Preço pago de Água — Imperial 500 ml')).toBeNull()
    expect(screen.getAllByText('Total parcial: R$ 0,00').length).toBeGreaterThan(0)

    fireEvent.click(boughtButton())
    expect(
      (screen.getByLabelText('Preço pago de Água — Imperial 500 ml') as HTMLInputElement)
        .value,
    ).toBe('3,5')
    expect(screen.getByText('Total parcial: R$ 3,50')).toBeTruthy()

    // Voltar a pendente só pelo Desfazer discreto, preservando o preço.
    fireEvent.click(
      screen.getByRole('button', { name: 'Desfazer marcação de Água — Imperial 500 ml' }),
    )
    expect(boughtButton().getAttribute('aria-pressed')).toBe('false')
    expect(screen.getAllByText('Total parcial: R$ 0,00').length).toBeGreaterThan(0)
    fireEvent.click(boughtButton())
    expect(
      (screen.getByLabelText('Preço pago de Água — Imperial 500 ml') as HTMLInputElement)
        .value,
    ).toBe('3,5')
  })
})
