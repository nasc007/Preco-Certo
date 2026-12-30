// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  PurchaseWithItems,
  ShoppingList,
  ShoppingListItem,
  Store,
} from '../../domain/entities/catalog'
import { compareShoppingListPrices } from '../../domain/services/price-comparison'
import { observationsFromPurchases } from '../../domain/services/purchase-prices'

const now = '2026-12-20T15:05:00.000Z'

function store(id: string, name: string): Store {
  return { id, name, createdAt: now, updatedAt: now, isArchived: false }
}

const stores = [store('mercado-a', 'Mercado A'), store('mercado-b', 'Mercado B')]

const importedPurchase: PurchaseWithItems = {
  purchase: {
    id: 'compra-nota',
    storeId: 'mercado-a',
    storeNameSnapshot: 'Mercado A',
    purchasedAt: '2026-12-20T15:00:00.000Z',
    totalCents: 5000,
    nfceKey: 'chave-ficticia',
    notes: 'Lançada da nota fiscal.',
    createdAt: now,
    updatedAt: now,
  },
  items: [
    {
      id: 'item-arroz',
      purchaseId: 'compra-nota',
      productId: 'arroz',
      presentationId: 'arroz-5kg',
      description: 'Arroz 5 kg',
      presentationLabelSnapshot: '5 kg',
      presentationQuantitySnapshot: 5,
      presentationUnitSnapshot: 'kg',
      quantity: 1,
      unit: 'pacote',
      unitPriceCents: 2490,
      subtotalCents: 2490,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'item-banana',
      purchaseId: 'compra-nota',
      productId: 'banana',
      presentationId: 'banana-1kg',
      description: 'Banana',
      presentationLabelSnapshot: '1 kg',
      presentationQuantitySnapshot: 1,
      presentationUnitSnapshot: 'kg',
      quantity: 2,
      unit: 'kg',
      unitPriceCents: 799,
      subtotalCents: 1598,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'item-avulso',
      purchaseId: 'compra-nota',
      description: 'Item só da nota',
      quantity: 1,
      unit: 'unidade',
      unitPriceCents: 912,
      subtotalCents: 912,
      sortOrder: 2,
      createdAt: now,
      updatedAt: now,
    },
  ],
}

const existingList: ShoppingList = {
  id: 'lista-mes',
  name: 'Compras do mês',
  createdAt: now,
  updatedAt: now,
  isArchived: false,
}

const listPurchases = vi.fn()
const listLists = vi.fn()
const getListById = vi.fn()
const createFromPurchase = vi.fn()
const compareList = vi.fn()

vi.mock('../../app/container', () => ({
  catalogService: {
    listProducts: vi.fn(async () => []),
    listCategories: vi.fn(async () => []),
    listStores: vi.fn(async () => stores),
    createProduct: vi.fn(),
  },
  shoppingListService: {
    list: (...args: unknown[]) => listLists(...args),
    getById: (...args: unknown[]) => getListById(...args),
    createFromPurchase: (...args: unknown[]) => createFromPurchase(...args),
  },
  purchaseService: {
    list: (...args: unknown[]) => listPurchases(...args),
  },
  priceService: {
    purchasePriceSummary: vi.fn(async () => ({
      linkedItemCount: 2,
      unlinkedItemCount: 1,
      unlinkedDescriptions: ['Item só da nota'],
    })),
    compareProduct: vi.fn(async () => undefined),
    compareList: (...args: unknown[]) => compareList(...args),
    record: vi.fn(),
  },
}))

import ComparatorPage from './index'

async function chooseBasket(optionName: RegExp) {
  fireEvent.click(
    await screen.findByRole('button', {
      name: /Lista de compras ou compra lançada:/,
    }),
  )
  fireEvent.click(await screen.findByRole('option', { name: optionName }))
}

describe('Comparador — selecionar compra lançada', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    listPurchases.mockResolvedValue([importedPurchase])
    listLists.mockResolvedValue([existingList])
    getListById.mockResolvedValue({ list: existingList, items: [] })
    createFromPurchase.mockResolvedValue({
      list: { ...existingList, id: 'lista-nova', name: 'Compras de Janeiro de 2027' },
      itemCount: 3,
      linkedItemCount: 2,
      standaloneItemCount: 1,
      alreadyExisted: false,
    })
    compareList.mockImplementation(
      async (items: ShoppingListItem[], allStores: Store[], split?: [string, string]) =>
        compareShoppingListPrices(
          items,
          observationsFromPurchases([importedPurchase]),
          allStores,
          split,
        ),
    )
  })

  afterEach(() => {
    cleanup()
  })

  it('seletor mostra listas e compras importadas separadas e compara a cesta da compra sem criar lista', async () => {
    render(<ComparatorPage />)
    fireEvent.click(await screen.findByRole('tab', { name: /Comparar lista/ }))

    // Seletor próprio do app (bottom sheet), não o <select> nativo.
    fireEvent.click(
      await screen.findByRole('button', {
        name: /Lista de compras ou compra lançada: Selecione/,
      }),
    )
    expect(screen.getByRole('dialog')).toBeTruthy()
    // Grupos separados: listas de um lado, compras lançadas do outro.
    expect(screen.getByRole('group', { name: 'Minhas listas de compras' })).toBeTruthy()
    expect(
      screen.getByRole('group', { name: 'Compras lançadas (da nota e do histórico)' }),
    ).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Minhas listas de compras' })).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'Compras lançadas (da nota e do histórico)' }),
    ).toBeTruthy()
    expect(screen.getByRole('option', { name: /Compras do mês/ })).toBeTruthy()

    fireEvent.click(
      screen.getByRole('option', { name: /Mercado A.*3 itens.*50,00/ }),
    )
    // Selecionar fecha o painel e o botão mostra a seleção atual.
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(
      screen.getByRole('button', {
        name: /Lista de compras ou compra lançada: Mercado A/,
      }),
    ).toBeTruthy()

    // Estimativa com o preço real pago: arroz 24,90 + banana 2 kg × 7,99.
    expect(await screen.findByText(/Comparando a cesta da compra/)).toBeTruthy()
    expect(screen.getAllByText(/40,88/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/2 de 3 itens com preço/).length).toBeGreaterThan(0)
    // Mercado sem nenhum preço não vira cartão com R$ 0,00: vira linha resumo.
    expect(screen.getByText(/Outro 1 mercado ainda sem preços para comparar esta cesta/)).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Mercado B' })).toBeNull()
    expect(screen.queryByText(/R\$ 0,00/)).toBeNull()
    // Detalhe item a item começa recolhido e expande no toque.
    expect(screen.queryByText('Arroz 5 kg')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Ver itens \(2\)/ }))
    expect(await screen.findByText('Arroz 5 kg')).toBeTruthy()
    expect(screen.getByText(/1 item\(ns\) sem preço comparável neste mercado/)).toBeTruthy()
    // Sem segundo mercado com cobertura, divisão vira uma linha discreta.
    expect(screen.queryByRole('heading', { name: /Simular divisão/ })).toBeNull()
    expect(screen.getByText(/falta preço\s+desta cesta em outro mercado/)).toBeTruthy()
    // Sem outro mercado completo, nada de selo de menor custo.
    expect(screen.queryByText('Menor custo')).toBeNull()
    // Item avulso marcado como fora, sem preço inventado (seção recolhida).
    expect(screen.queryByText(/Item só da nota — sem produto da base/)).toBeNull()
    const unpricedSection = screen.getByRole('heading', { name: /Itens sem preço conhecido \(1\)/ })
    fireEvent.click(
      unpricedSection.parentElement!.querySelector('button')!,
    )
    expect(await screen.findByText(/Item só da nota — sem produto da base/)).toBeTruthy()
    // Atalho discreto para a lista editável do mês seguinte.
    expect(
      screen.getByRole('button', { name: /Criar lista desta compra/ }),
    ).toBeTruthy()
    // Selecionar/comparar não cria lista nem busca lista salva.
    expect(createFromPurchase).not.toHaveBeenCalled()
    expect(getListById).not.toHaveBeenCalled()
  })

  it('divisão e selo de menor custo só entre mercados comparáveis', async () => {
    const listItems: ShoppingListItem[] = [0, 1].map((index) => ({
      id: `item-${index}`,
      listId: 'lista-mes',
      productId: `produto-${index}`,
      description: `Produto ${index}`,
      plannedQuantity: 1,
      plannedUnit: 'pacote',
      checked: false,
      sortOrder: index,
      createdAt: now,
      updatedAt: now,
      isArchived: false,
    }))
    getListById.mockResolvedValue({ list: existingList, items: listItems })
    compareList.mockResolvedValue({
      estimates: [
        {
          storeId: 'mercado-a', storeName: 'Mercado A', estimatedTotalCents: 4000,
          knownItemCount: 2, unknownItemCount: 0, prices: [],
        },
        {
          storeId: 'mercado-b', storeName: 'Mercado B', estimatedTotalCents: 4500,
          knownItemCount: 2, unknownItemCount: 0, prices: [],
        },
        {
          storeId: 'mercado-c', storeName: 'Mercado C', estimatedTotalCents: 0,
          knownItemCount: 0, unknownItemCount: 2, prices: [],
        },
      ],
      comparableItemCount: 2,
      unknownItemCount: 0,
      potentialSavingsCents: 500,
      lowestCompleteStoreId: 'mercado-a',
      lowestCompleteStoreName: 'Mercado A',
      split: {
        storeIds: ['mercado-a', 'mercado-b'],
        estimatedTotalCents: 3900,
        knownItemCount: 2,
        unknownItemCount: 0,
        assignments: [],
      },
    })
    render(<ComparatorPage />)
    fireEvent.click(await screen.findByRole('tab', { name: /Comparar lista/ }))
    await chooseBasket(/Compras do mês/)

    // Selo só no mercado completo mais barato; mercado sem preço vira resumo.
    expect(await screen.findByText('Menor custo')).toBeTruthy()
    expect(screen.getByText(/Menor custo com cobertura completa/)).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Mercado C' })).toBeNull()
    expect(screen.getByText(/Outro 1 mercado ainda sem preços/)).toBeTruthy()
    // Com dois mercados comparáveis, a divisão aparece (detalhe recolhido).
    expect(screen.getByRole('heading', { name: /Simular divisão/ })).toBeTruthy()
    expect(screen.getByText(/Estimativa da divisão/)).toBeTruthy()
    // Seletores da divisão só oferecem mercados com cobertura.
    fireEvent.click(
      screen.getByRole('button', { name: /Primeiro supermercado:/ }),
    )
    expect(screen.getByRole('option', { name: /Mercado A/ })).toBeTruthy()
    expect(screen.queryByRole('option', { name: /Mercado C/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar seletor' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('um só mercado completo: frase corrida com o nome e sem aviso de subtotal', async () => {
    const listItems: ShoppingListItem[] = [0, 1].map((index) => ({
      id: `item-${index}`,
      listId: 'lista-mes',
      productId: `produto-${index}`,
      description: `Produto ${index}`,
      plannedQuantity: 1,
      plannedUnit: 'pacote',
      checked: false,
      sortOrder: index,
      createdAt: now,
      updatedAt: now,
      isArchived: false,
    }))
    getListById.mockResolvedValue({ list: existingList, items: listItems })
    compareList.mockResolvedValue({
      estimates: [
        {
          storeId: 'mercado-a', storeName: 'Mercado A', estimatedTotalCents: 4000,
          knownItemCount: 2, unknownItemCount: 0, prices: [],
        },
        {
          storeId: 'mercado-b', storeName: 'Mercado B', estimatedTotalCents: 0,
          knownItemCount: 0, unknownItemCount: 2, prices: [],
        },
      ],
      comparableItemCount: 0,
      unknownItemCount: 0,
      potentialSavingsCents: 0,
      lowestCompleteStoreId: null,
      lowestCompleteStoreName: null,
      split: null,
    })
    render(<ComparatorPage />)
    fireEvent.click(await screen.findByRole('tab', { name: /Comparar lista/ }))
    await chooseBasket(/Compras do mês/)

    expect(
      await screen.findByText(/Só um mercado tem preço para a cesta inteira:/),
    ).toBeTruthy()
    expect(screen.getByText(/Ainda não há outro completo para comparar/)).toBeTruthy()
    // Cesta completa e preços recentes: sem linha de aviso repetindo subtotal.
    expect(screen.queryByText(/Preços mais recentes por mercado/)).toBeNull()
    expect(screen.queryByText(/subtotal parcial não é o total/)).toBeNull()
  })

  it('seletor marca o selecionado, fecha tocando fora e permite limpar', async () => {
    render(<ComparatorPage />)
    fireEvent.click(await screen.findByRole('tab', { name: /Comparar lista/ }))
    await chooseBasket(/Compras do mês/)

    // Reabrir mostra a lista marcada como selecionada.
    fireEvent.click(
      screen.getByRole('button', {
        name: /Lista de compras ou compra lançada: Compras do mês/,
      }),
    )
    const selectedOption = await screen.findByRole('option', {
      name: /Compras do mês/,
    })
    expect(selectedOption.getAttribute('aria-selected')).toBe('true')
    expect(
      screen.getByRole('option', { name: /Mercado A/ }).getAttribute('aria-selected'),
    ).toBe('false')

    // Tocar fora (fundo) fecha sem mudar a seleção.
    fireEvent.click(screen.getByRole('button', { name: 'Fechar seletor tocando fora' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    // Limpar volta ao estado sem seleção.
    fireEvent.click(
      screen.getByRole('button', {
        name: /Lista de compras ou compra lançada: Compras do mês/,
      }),
    )
    fireEvent.click(await screen.findByRole('option', { name: 'Limpar seleção' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(
      await screen.findByText('Escolha uma lista ou compra para comparar'),
    ).toBeTruthy()
  })

  it('estado vazio honesto sem listas nem compras', async () => {
    listPurchases.mockResolvedValue([])
    listLists.mockResolvedValue([])
    render(<ComparatorPage />)
    fireEvent.click(await screen.findByRole('tab', { name: /Comparar lista/ }))
    expect(await screen.findByText('Nada para comparar ainda')).toBeTruthy()
    expect(
      screen.getByText(/lance uma compra da nota no Histórico/),
    ).toBeTruthy()
    await waitFor(() => expect(compareList).not.toHaveBeenCalled())
  })
})
