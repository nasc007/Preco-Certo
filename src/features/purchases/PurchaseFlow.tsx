import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Check, Plus, ShoppingBasket, Trash2, X } from 'lucide-react'
import { purchaseService, shoppingListService } from '../../app/container'
import FormField from '../../components/FormField'
import InlineNotice from '../../components/InlineNotice'
import Modal from '../../components/Modal'
import Tip from '../../components/Tip'
import type {
  CatalogProduct,
  PlannedUnit,
  PurchaseDraft,
  PurchaseResult,
  PurchaseWithItems,
  ShoppingList,
  ShoppingListItem,
  Store,
} from '../../domain/entities/catalog'
import { parsePriceInputToCents } from '../../domain/validation/catalog'
import { centsToInputValue, formatMoney, toDateTimeLocalValue } from '../../shared/utils/format'

type RowStatus = 'pending' | 'bought' | 'not-found'

interface PurchaseRow {
  key: string
  status: RowStatus
  productId?: string
  presentationId?: string
  sourceListItemId?: string
  description: string
  brandSnapshot?: string
  presentationLabelSnapshot?: string
  presentationQuantitySnapshot?: number
  presentationUnitSnapshot?: ShoppingListItem['presentationUnitSnapshot']
  quantity: string
  unit: PlannedUnit
  price: string
  fromList: boolean
}

interface PurchaseFlowProps {
  lists: ShoppingList[]
  products: CatalogProduct[]
  stores: Store[]
  initialListId?: string
  /** Compra existente para correção (modo edição). */
  editing?: PurchaseWithItems
  onClose: () => void
  onSaved: (result: PurchaseResult) => void
}

const unitOptions: Array<{ value: PlannedUnit; label: string }> = [
  { value: 'pacote', label: 'pacote(s)' },
  { value: 'unidade', label: 'unidade(s)' },
  { value: 'kg', label: 'kg' },
  { value: 'g', label: 'g' },
  { value: 'l', label: 'L' },
  { value: 'ml', label: 'ml' },
]

let rowSequence = 0
function nextKey(): string {
  rowSequence += 1
  return `row-${rowSequence}`
}

function rowFromListItem(item: ShoppingListItem): PurchaseRow {
  return {
    key: nextKey(),
    status: 'pending',
    productId: item.productId,
    presentationId: item.presentationId,
    sourceListItemId: item.id,
    description: item.description,
    brandSnapshot: item.brandSnapshot,
    presentationLabelSnapshot: item.presentationLabelSnapshot,
    presentationQuantitySnapshot: item.presentationQuantitySnapshot,
    presentationUnitSnapshot: item.presentationUnitSnapshot,
    quantity: String(item.plannedQuantity).replace('.', ','),
    unit: item.plannedUnit,
    price: '',
    fromList: true,
  }
}

function parseQuantity(value: string): number {
  return Number(value.trim().replace(/\./g, '').replace(',', '.'))
}

function PurchaseFlow({
  lists,
  products,
  stores,
  initialListId,
  editing,
  onClose,
  onSaved,
}: PurchaseFlowProps) {
  const activeStores = stores.filter((store) => !store.isArchived)
  const selectableStores = editing
    ? stores.filter((store) => !store.isArchived || store.id === editing.purchase.storeId)
    : activeStores
  const activeLists = lists.filter((list) => !list.isArchived)
  const activeProducts = products.filter((product) => !product.isArchived)

  const [storeId, setStoreId] = useState(editing?.purchase.storeId ?? activeStores[0]?.id ?? '')
  const [purchasedAt, setPurchasedAt] = useState(
    toDateTimeLocalValue(editing ? new Date(editing.purchase.purchasedAt) : new Date()),
  )
  const [sourceListId, setSourceListId] = useState(
    editing?.purchase.sourceListId ?? initialListId ?? '',
  )
  const [rows, setRows] = useState<PurchaseRow[]>(() =>
    editing
      ? editing.items.map((item) => ({
          key: nextKey(),
          status: 'bought' as RowStatus,
          productId: item.productId,
          presentationId: item.presentationId,
          sourceListItemId: item.sourceListItemId,
          description: item.description,
          brandSnapshot: item.brandSnapshot,
          presentationLabelSnapshot: item.presentationLabelSnapshot,
          presentationQuantitySnapshot: item.presentationQuantitySnapshot,
          presentationUnitSnapshot: item.presentationUnitSnapshot,
          quantity: String(item.quantity).replace('.', ','),
          unit: item.unit,
          price: centsToInputValue(item.unitPriceCents),
          fromList: Boolean(item.sourceListItemId),
        }))
      : [],
  )
  const [notes, setNotes] = useState(editing?.purchase.notes ?? '')
  const [recordPrices, setRecordPrices] = useState(false)
  const [transferRemaining, setTransferRemaining] = useState(true)
  const [newListName, setNewListName] = useState('')
  const [loadingItems, setLoadingItems] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // Carrega os itens da lista de origem como pendentes (modo supermercado).
  useEffect(() => {
    if (editing || !sourceListId) return
    let cancelled = false
    setLoadingItems(true)
    shoppingListService
      .getById(sourceListId)
      .then((opened) => {
        if (cancelled || !opened) return
        setRows((current) => [
          ...opened.items.filter((item) => !item.checked).map(rowFromListItem),
          ...current.filter((row) => !row.fromList),
        ])
        setNewListName(`Pendências de ${opened.list.name}`)
      })
      .catch(() => {
        if (!cancelled) setError('Não foi possível carregar os itens da lista.')
      })
      .finally(() => {
        if (!cancelled) setLoadingItems(false)
      })
    return () => {
      cancelled = true
    }
  }, [editing, sourceListId])

  const boughtRows = rows.filter((row) => row.status === 'bought')
  const remainingRows = rows.filter((row) => row.status !== 'bought' && row.fromList)
  const partialTotalCents = useMemo(
    () =>
      boughtRows.reduce((sum, row) => {
        const priceCents = parsePriceInputToCents(row.price)
        const quantity = parseQuantity(row.quantity)
        if (!priceCents || !Number.isFinite(quantity) || quantity <= 0) return sum
        return sum + Math.round(quantity * priceCents)
      }, 0),
    [boughtRows],
  )

  const updateRow = (key: string, patch: Partial<PurchaseRow>) => {
    // Qualquer correção do usuário invalida o erro anterior: sem isso, o aviso
    // de uma tentativa antiga continua na tela mesmo com item e preço certos.
    setError('')
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  }

  // Comprei/Não achei são ações de definir o estado, não toggles: clicar de
  // novo no botão já ativo não desmarca (o botão ativo parece "confirmar", e
  // desmarcar fazia os campos de preço e o total sumirem). Para voltar a
  // pendente existe o "Desfazer" discreto no item marcado. O preço digitado
  // fica guardado na linha ao alternar entre os estados.
  const markBought = (row: PurchaseRow) => {
    if (row.status === 'bought') return
    updateRow(row.key, { status: 'bought' })
    // Leva o foco ao preço do item recém-marcado, rolando só se o campo
    // estiver fora da tela — rolar sempre desloca o conteúdo sob o dedo.
    requestAnimationFrame(() => {
      const input = document.querySelector<HTMLInputElement>(
        `[data-price-input="${row.key}"]`,
      )
      if (!input) return
      const rect = input.getBoundingClientRect()
      if (rect.top < 0 || rect.bottom > window.innerHeight) {
        input.scrollIntoView({ block: 'nearest' })
      }
      input.focus({ preventScroll: true })
    })
  }

  const markNotFound = (row: PurchaseRow) => {
    if (row.status === 'not-found') return
    updateRow(row.key, { status: 'not-found' })
  }

  const undoStatus = (row: PurchaseRow) => {
    updateRow(row.key, { status: 'pending' })
  }

  const addStandaloneRow = () => {
    setError('')
    setRows((current) => [
      ...current,
      {
        key: nextKey(),
        status: 'bought',
        description: '',
        quantity: '1',
        unit: 'unidade',
        price: '',
        fromList: false,
      },
    ])
  }

  const applyProductToRow = (row: PurchaseRow, productId: string) => {
    const product = activeProducts.find((item) => item.id === productId)
    if (!product) {
      updateRow(row.key, { productId: undefined, presentationId: undefined })
      return
    }
    const presentation = product.presentations.find((item) => !item.isArchived)
    updateRow(row.key, {
      productId: product.id,
      presentationId: presentation?.id,
      description: product.brand ? `${product.name} — ${product.brand}` : product.name,
      brandSnapshot: product.brand,
      presentationLabelSnapshot: presentation?.label,
      presentationQuantitySnapshot: presentation?.packageQuantity,
      presentationUnitSnapshot: presentation?.packageUnit,
      unit: presentation ? 'pacote' : row.unit,
    })
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')

    if (!storeId) {
      setError('Selecione o supermercado. Cadastre um em Supermercados, se ainda não houver.')
      return
    }
    if (boughtRows.length === 0) {
      setError('Marque ao menos um item como comprado, com o preço pago.')
      return
    }
    for (const row of boughtRows) {
      if (!row.description.trim()) {
        setError('Informe o nome de todos os itens comprados.')
        return
      }
      const quantity = parseQuantity(row.quantity)
      if (!Number.isFinite(quantity) || quantity <= 0) {
        setError(`Informe uma quantidade válida para “${row.description}”.`)
        return
      }
      if (!parsePriceInputToCents(row.price)) {
        setError(`Informe o preço pago de “${row.description}” (ex.: 12,90).`)
        return
      }
    }

    const draft: PurchaseDraft = {
      storeId,
      purchasedAt: new Date(purchasedAt).toISOString(),
      ...(sourceListId ? { sourceListId } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      // Compra lançada da foto da nota: desconto, pagamento e chave da
      // NFC-e são preservados ao corrigir a compra por aqui.
      ...(editing?.purchase.discountCents
        ? { discountCents: editing.purchase.discountCents }
        : {}),
      ...(editing?.purchase.paymentMethod
        ? { paymentMethod: editing.purchase.paymentMethod }
        : {}),
      ...(editing?.purchase.nfceKey ? { nfceKey: editing.purchase.nfceKey } : {}),
      items: boughtRows.map((row) => ({
        ...(row.productId ? { productId: row.productId } : {}),
        ...(row.presentationId ? { presentationId: row.presentationId } : {}),
        ...(row.sourceListItemId ? { sourceListItemId: row.sourceListItemId } : {}),
        description: row.description.trim(),
        ...(row.brandSnapshot ? { brandSnapshot: row.brandSnapshot } : {}),
        ...(row.presentationLabelSnapshot
          ? { presentationLabelSnapshot: row.presentationLabelSnapshot }
          : {}),
        ...(row.presentationQuantitySnapshot !== undefined
          ? { presentationQuantitySnapshot: row.presentationQuantitySnapshot }
          : {}),
        ...(row.presentationUnitSnapshot
          ? { presentationUnitSnapshot: row.presentationUnitSnapshot }
          : {}),
        quantity: parseQuantity(row.quantity),
        unit: row.unit,
        unitPriceCents: parsePriceInputToCents(row.price)!,
        recordPriceObservation: recordPrices && Boolean(row.productId && row.presentationId),
      })),
      ...(!editing && remainingRows.length > 0
        ? {
            remainingItems: remainingRows.map((row) => ({
              ...(row.productId ? { productId: row.productId } : {}),
              ...(row.presentationId ? { presentationId: row.presentationId } : {}),
              description: row.description,
              ...(row.brandSnapshot ? { brandSnapshot: row.brandSnapshot } : {}),
              ...(row.presentationLabelSnapshot
                ? { presentationLabelSnapshot: row.presentationLabelSnapshot }
                : {}),
              ...(row.presentationQuantitySnapshot !== undefined
                ? { presentationQuantitySnapshot: row.presentationQuantitySnapshot }
                : {}),
              ...(row.presentationUnitSnapshot
                ? { presentationUnitSnapshot: row.presentationUnitSnapshot }
                : {}),
              plannedQuantity: parseQuantity(row.quantity) > 0 ? parseQuantity(row.quantity) : 1,
              plannedUnit: row.unit,
            })),
            transferRemainingToNewList: transferRemaining,
            ...(newListName.trim() ? { newListName: newListName.trim() } : {}),
          }
        : {}),
    }

    setSaving(true)
    try {
      const result = editing
        ? await purchaseService.update(editing.purchase.id, draft)
        : await purchaseService.finalize(draft)
      onSaved(result)
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Não foi possível salvar a compra. Tente novamente.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={editing ? 'Corrigir compra' : 'Registrar compra'}
      description={
        editing
          ? 'Ajuste mercado, data, itens e preços. Os indicadores recalculam a partir da compra corrigida.'
          : 'Modo supermercado: confirme o mercado, marque o que comprou e informe o preço pago.'
      }
      onClose={onClose}
      width="large"
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Supermercado" htmlFor="purchase-store">
            <select
              id="purchase-store"
              className="field-control"
              value={storeId}
              onChange={(event) => {
                setError('')
                setStoreId(event.target.value)
              }}
            >
              <option value="">Selecione o supermercado</option>
              {selectableStores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                  {store.isArchived ? ' (arquivado)' : ''}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Data e hora da compra" htmlFor="purchase-date">
            <input
              id="purchase-date"
              className="field-control"
              type="datetime-local"
              value={purchasedAt}
              onChange={(event) => setPurchasedAt(event.target.value)}
            />
          </FormField>
          {!editing && (
            <FormField
              label="Lista de origem (opcional)"
              htmlFor="purchase-list"
              hint="Sem lista, registre uma compra avulsa adicionando os itens abaixo."
            >
              <select
                id="purchase-list"
                className="field-control"
                value={sourceListId}
                onChange={(event) => {
                  setSourceListId(event.target.value)
                  if (!event.target.value) {
                    setRows((current) => current.filter((row) => !row.fromList))
                  }
                }}
              >
                <option value="">Compra avulsa (sem lista)</option>
                {activeLists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.name}
                  </option>
                ))}
              </select>
            </FormField>
          )}
          <FormField label="Observações (opcional)" htmlFor="purchase-notes">
            <input
              id="purchase-notes"
              className="field-control"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ex.: compra do mês"
            />
          </FormField>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="text-sm font-extrabold tracking-[-0.02em] text-ink">Itens</h3>
            <button type="button" className="secondary-button" onClick={addStandaloneRow}>
              <Plus size={15} aria-hidden="true" />
              Adicionar item
            </button>
          </div>
          {loadingItems ? (
            <p className="text-xs text-muted" role="status">
              Carregando itens da lista...
            </p>
          ) : rows.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--pc-dfe5da)] p-4 text-xs leading-5 text-muted">
              Nenhum item ainda. Selecione uma lista de origem ou use “Adicionar item” para uma
              compra avulsa.
            </p>
          ) : (
            <div className="purchase-rows">
              {rows.map((row) => (
                <article
                  key={row.key}
                  className={`purchase-row purchase-row-${row.status}`}
                  aria-label={row.description || 'Item da compra'}
                >
                  <div className="min-w-0 flex-1">
                    {row.fromList || editing ? (
                      <>
                        <h4>{row.description}</h4>
                        <p>
                          {row.presentationLabelSnapshot && (
                            <span>{row.presentationLabelSnapshot} · </span>
                          )}
                          {row.brandSnapshot ?? ''}
                        </p>
                      </>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <select
                          aria-label="Produto do catálogo (opcional)"
                          className="field-control"
                          value={row.productId ?? ''}
                          onChange={(event) => applyProductToRow(row, event.target.value)}
                        >
                          <option value="">Item avulso (sem catálogo)</option>
                          {activeProducts.map((product) => (
                            <option key={product.id} value={product.id}>
                              {product.name}
                              {product.brand ? ` — ${product.brand}` : ''}
                            </option>
                          ))}
                        </select>
                        <input
                          aria-label="Nome do item"
                          className="field-control"
                          value={row.description}
                          onChange={(event) =>
                            updateRow(row.key, { description: event.target.value })
                          }
                          placeholder="Nome do item"
                        />
                      </div>
                    )}

                    {row.status === 'bought' && (
                      <div className="purchase-row-fields">
                        <label>
                          <span>Quantidade</span>
                          <input
                            className="field-control"
                            inputMode="decimal"
                            value={row.quantity}
                            onChange={(event) =>
                              updateRow(row.key, { quantity: event.target.value })
                            }
                            aria-label={`Quantidade de ${row.description || 'item'}`}
                          />
                        </label>
                        <label>
                          <span>Unidade</span>
                          <select
                            className="field-control"
                            value={row.unit}
                            onChange={(event) =>
                              updateRow(row.key, { unit: event.target.value as PlannedUnit })
                            }
                            aria-label={`Unidade de ${row.description || 'item'}`}
                          >
                            {unitOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          <span>Preço pago (R$)</span>
                          <input
                            className="field-control"
                            inputMode="decimal"
                            data-price-input={row.key}
                            value={row.price}
                            onChange={(event) =>
                              updateRow(row.key, { price: event.target.value })
                            }
                            placeholder="0,00"
                            aria-label={`Preço pago de ${row.description || 'item'}`}
                          />
                        </label>
                        <p className="purchase-row-subtotal">
                          {parsePriceInputToCents(row.price) &&
                          parseQuantity(row.quantity) > 0
                            ? formatMoney(
                                Math.round(
                                  parseQuantity(row.quantity) *
                                    parsePriceInputToCents(row.price)!,
                                ),
                              )
                            : '—'}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="purchase-row-actions">
                    {row.fromList && !editing && (
                      <>
                        <button
                          type="button"
                          className={`purchase-status-button ${row.status === 'bought' ? 'purchase-status-active' : ''}`}
                          onClick={() => markBought(row)}
                          aria-pressed={row.status === 'bought'}
                        >
                          <Check size={14} aria-hidden="true" />
                          Comprei
                        </button>
                        <button
                          type="button"
                          className={`purchase-status-button ${row.status === 'not-found' ? 'purchase-status-not-found' : ''}`}
                          onClick={() => markNotFound(row)}
                          aria-pressed={row.status === 'not-found'}
                        >
                          <X size={14} aria-hidden="true" />
                          Não achei
                        </button>
                        {row.status !== 'pending' && (
                          <button
                            type="button"
                            className="purchase-undo-button"
                            onClick={() => undoStatus(row)}
                            aria-label={`Desfazer marcação de ${row.description || 'item'}`}
                          >
                            Desfazer
                          </button>
                        )}
                      </>
                    )}
                    {(!row.fromList || editing) && (
                      <button
                        type="button"
                        className="icon-button shopping-item-remove"
                        aria-label={`Remover ${row.description || 'item'}`}
                        onClick={() =>
                          setRows((current) => current.filter((item) => item.key !== row.key))
                        }
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        <label className="purchase-option">
          <input
            type="checkbox"
            checked={recordPrices}
            onChange={(event) => setRecordPrices(event.target.checked)}
          />
          <span>
            Guardar os preços pagos para comparar depois. Isso só anota o preço neste mercado —
            não cria gasto novo.
          </span>
        </label>

        {!editing && remainingRows.length > 0 && (
          <div className="space-y-2">
            <Tip id="pendencias-nova-lista">
              Não achou algum item? Deixe a opção abaixo marcada: o que faltou vai para uma
              lista nova, para você comprar depois. Nada se perde.
            </Tip>
            <label className="purchase-option">
              <input
                type="checkbox"
                checked={transferRemaining}
                onChange={(event) => setTransferRemaining(event.target.checked)}
              />
              <span>
                Guardar {remainingRows.length}{' '}
                {remainingRows.length === 1 ? 'item que faltou' : 'itens que faltaram'}{' '}
                numa lista nova, para a próxima compra. A lista original não muda.
              </span>
            </label>
            {transferRemaining && (
              <FormField label="Nome da nova lista" htmlFor="purchase-new-list-name">
                <input
                  id="purchase-new-list-name"
                  className="field-control"
                  value={newListName}
                  onChange={(event) => setNewListName(event.target.value)}
                />
              </FormField>
            )}
          </div>
        )}

        <div className="purchase-footer">
          {error && <InlineNotice kind="error">{error}</InlineNotice>}
          <div className="purchase-total-bar">
            <span>
              <ShoppingBasket size={16} aria-hidden="true" />
              {boughtRows.length} {boughtRows.length === 1 ? 'item comprado' : 'itens comprados'}
            </span>
            <strong>
              Total parcial:{' '}
              {formatMoney(
                Math.max(0, partialTotalCents - (editing?.purchase.discountCents ?? 0)),
              )}
              {editing?.purchase.discountCents
                ? ` (desconto de ${formatMoney(editing.purchase.discountCents)})`
                : ''}
            </strong>
          </div>

          <div className="modal-actions">
            <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>
              Cancelar
            </button>
            <button type="submit" className="primary-button" disabled={saving}>
              {saving
                ? 'Salvando...'
                : editing
                  ? 'Salvar correção'
                  : `Finalizar compra · ${formatMoney(partialTotalCents)}`}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  )
}

export default PurchaseFlow
