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

    const select = (await screen.findByLabelText(
      /Lista de compras ou compra lançada/,
    )) as HTMLSelectElement
    // Grupos separados: listas de um lado, compras lançadas do outro.
    expect(screen.getByRole('group', { name: 'Minhas listas de compras' })).toBeTruthy()
    expect(
      screen.getByRole('group', { name: 'Compras lançadas (da nota e do histórico)' }),
    ).toBeTruthy()
    expect(screen.getByRole('option', { name: 'Compras do mês' })).toBeTruthy()
    expect(
      screen.getByRole('option', { name: /Mercado A · 3 itens/ }),
    ).toBeTruthy()

    fireEvent.change(select, { target: { value: 'compra:compra-nota' } })

    // Estimativa com o preço real pago: arroz 24,90 + banana 2 kg × 7,99.
    expect(await screen.findByText(/Comparando a cesta da compra/)).toBeTruthy()
    expect(screen.getAllByText(/40,88/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/2 de 3 itens com preço/).length).toBeGreaterThan(0)
    // Item avulso marcado como fora, sem preço inventado.
    expect(screen.getByText(/Item só da nota — sem produto da base/)).toBeTruthy()
    // Atalho discreto para a lista editável do mês seguinte.
    expect(
      screen.getByRole('button', { name: /Criar lista desta compra/ }),
    ).toBeTruthy()
    // Selecionar/comparar não cria lista nem busca lista salva.
    expect(createFromPurchase).not.toHaveBeenCalled()
    expect(getListById).not.toHaveBeenCalled()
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
