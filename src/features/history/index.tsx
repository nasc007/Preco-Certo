import { useCallback, useEffect, useState } from 'react'
import { ClipboardList, Pencil, Plus, QrCode, ReceiptText, Trash2 } from 'lucide-react'
import { catalogService, purchaseService, shoppingListService } from '../../app/container'
import EmptyState from '../../components/EmptyState'
import InlineNotice from '../../components/InlineNotice'
import Modal from '../../components/Modal'
import PageHeader from '../../components/PageHeader'
import type {
  CatalogProduct,
  PurchaseResult,
  PurchaseWithItems,
  ShoppingList,
  Store,
} from '../../domain/entities/catalog'
import { suggestedListNameFromPurchase } from '../../domain/services/purchase-prices'
import { formatDateTime, formatMoney, formatQuantity } from '../../shared/utils/format'
import PurchaseFlow from '../purchases/PurchaseFlow'
import ReceiptImport from '../receipts/ReceiptImport'

type Notice = { kind: 'success' | 'error'; text: string }

function HistoryPage() {
  const [purchases, setPurchases] = useState<PurchaseWithItems[]>([])
  const [lists, setLists] = useState<ShoppingList[]>([])
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [stores, setStores] = useState<Store[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [selected, setSelected] = useState<PurchaseWithItems | null>(null)
  const [showFlow, setShowFlow] = useState(false)
  const [showReceipt, setShowReceipt] = useState(false)
  const [editing, setEditing] = useState<PurchaseWithItems | undefined>(undefined)
  const [creatingListFor, setCreatingListFor] = useState<PurchaseWithItems | null>(null)
  const [newListName, setNewListName] = useState('')
  const [savingList, setSavingList] = useState(false)

  const reload = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const [nextPurchases, nextLists, nextProducts, nextStores] = await Promise.all([
        purchaseService.list(),
        shoppingListService.list({ status: 'all' }),
        catalogService.listProducts({ status: 'all' }),
        catalogService.listStores({ status: 'all' }),
      ])
      setPurchases(nextPurchases)
      setLists(nextLists)
      setProducts(nextProducts)
      setStores(nextStores)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Não foi possível carregar o histórico.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const handleSaved = async (result: PurchaseResult) => {
    setShowFlow(false)
    setShowReceipt(false)
    const wasEditing = Boolean(editing)
    setEditing(undefined)
    setSelected(null)
    const extras = [
      result.transferredList
        ? `Itens pendentes transferidos para a lista “${result.transferredList.name}”.`
        : '',
      result.recordedPriceObservationCount > 0
        ? `${result.recordedPriceObservationCount} preço(s) salvo(s) como observação.`
        : '',
    ]
      .filter(Boolean)
      .join(' ')
    setNotice({
      kind: 'success',
      text: `${wasEditing ? 'Compra corrigida' : 'Compra registrada'}: ${formatMoney(result.purchase.totalCents)} em ${result.purchase.storeNameSnapshot}.${extras ? ` ${extras}` : ''}`,
    })
    await reload()
  }

  const openCreateList = (entry: PurchaseWithItems) => {
    setCreatingListFor(entry)
    setNewListName(suggestedListNameFromPurchase(entry))
  }

  const confirmCreateList = async () => {
    if (!creatingListFor || savingList) return
    if (!newListName.trim()) {
      setNotice({ kind: 'error', text: 'Informe o nome da nova lista.' })
      return
    }
    setSavingList(true)
    try {
      const result = await shoppingListService.createFromPurchase(
        creatingListFor.purchase.id,
        newListName,
      )
      setCreatingListFor(null)
      setSelected(null)
      setNotice({
        kind: 'success',
        text: result.alreadyExisted
          ? `A lista “${result.list.name}” já existia com ${result.itemCount} item(ns) desta compra — nada foi duplicado. Ela está em Minhas listas e já pode ser comparada.`
          : `Lista “${result.list.name}” criada com ${result.itemCount} item(ns) desta compra (${result.linkedItemCount} ligado(s) à sua base, ${result.standaloneItemCount} avulso(s)). Ela está em Minhas listas e já pode ser comparada com os preços reais pagos.`,
      })
      await reload()
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Não foi possível criar a lista desta compra.',
      })
    } finally {
      setSavingList(false)
    }
  }

  const removePurchase = async (entry: PurchaseWithItems) => {
    const confirmed = window.confirm(
      `Excluir a compra de ${formatMoney(entry.purchase.totalCents)} em ${entry.purchase.storeNameSnapshot} (${formatDateTime(entry.purchase.purchasedAt)})? Os indicadores serão recalculados sem ela.`,
    )
    if (!confirmed) return
    try {
      await purchaseService.remove(entry.purchase.id)
      setSelected(null)
      setNotice({ kind: 'success', text: 'Compra excluída.' })
      await reload()
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Não foi possível excluir a compra.',
      })
    }
  }

  return (
    <>
      <div className="feature-heading">
        <PageHeader
          title="Histórico de compras"
          description="Suas compras já feitas, com itens e preços pagos. É daqui que saem os gastos do painel."
        />
        <div className="feature-heading-actions">
          <button
            type="button"
            className="secondary-button feature-heading-action"
            onClick={() => setShowReceipt(true)}
          >
            <QrCode size={17} aria-hidden="true" />
            Lançar da nota (PDF/XML/QR/foto)
          </button>
          <button
            type="button"
            className="primary-button feature-heading-action"
            onClick={() => {
              setEditing(undefined)
              setShowFlow(true)
            }}
          >
            <Plus size={17} aria-hidden="true" />
            Registrar compra
          </button>
        </div>
      </div>

      {notice && (
        <div className="mb-4">
          <InlineNotice kind={notice.kind}>{notice.text}</InlineNotice>
        </div>
      )}
      {loadError && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <InlineNotice kind="error">{loadError}</InlineNotice>
          <button type="button" className="secondary-button" onClick={() => void reload()}>
            Tentar novamente
          </button>
        </div>
      )}

      {loading ? (
        <div className="empty-state-card" role="status">
          Carregando histórico...
        </div>
      ) : purchases.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="Nenhuma compra registrada ainda"
          description="Quando você finalizar uma compra pela lista (ou registrar uma compra aqui), ela aparece neste histórico. Só entra o que você realmente comprou — preço apenas anotado não é gasto."
          action={{
            label: 'Registrar uma compra',
            onClick: () => {
              setEditing(undefined)
              setShowFlow(true)
            },
          }}
        />
      ) : (
        <div className="purchase-history-list">
          {purchases.map((entry) => (
            <article key={entry.purchase.id} className="purchase-history-card">
              <button type="button" className="purchase-history-main" onClick={() => setSelected(entry)}>
                <span className="shopping-list-card-icon">
                  <ReceiptText size={19} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 text-left">
                  <strong>{entry.purchase.storeNameSnapshot}</strong>
                  <small>
                    {formatDateTime(entry.purchase.purchasedAt)} · {entry.items.length}{' '}
                    {entry.items.length === 1 ? 'item' : 'itens'}
                    {entry.purchase.sourceListNameSnapshot
                      ? ` · lista “${entry.purchase.sourceListNameSnapshot}”`
                      : ' · compra avulsa'}
                  </small>
                </span>
                <strong className="purchase-history-total">
                  {formatMoney(entry.purchase.totalCents)}
                </strong>
              </button>
              <div className="shopping-list-card-actions">
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Corrigir compra em ${entry.purchase.storeNameSnapshot}`}
                  onClick={() => {
                    setEditing(entry)
                    setShowFlow(true)
                  }}
                >
                  <Pencil size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button shopping-item-remove"
                  aria-label={`Excluir compra em ${entry.purchase.storeNameSnapshot}`}
                  onClick={() => void removePurchase(entry)}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {selected && (
        <Modal
          title={`Compra em ${selected.purchase.storeNameSnapshot}`}
          description={`${formatDateTime(selected.purchase.purchasedAt)}${
            selected.purchase.sourceListNameSnapshot
              ? ` · lista “${selected.purchase.sourceListNameSnapshot}”`
              : ' · compra avulsa'
          }${selected.purchase.notes ? ` · ${selected.purchase.notes}` : ''}`}
          onClose={() => setSelected(null)}
          width="large"
        >
          <div className="purchase-detail-items">
            {selected.items.map((item) => (
              <div key={item.id} className="purchase-detail-item">
                <div className="min-w-0 flex-1">
                  <strong>{item.description}</strong>
                  <small>
                    {item.presentationLabelSnapshot ? `${item.presentationLabelSnapshot} · ` : ''}
                    {formatQuantity(item.quantity, item.unit)} × {formatMoney(item.unitPriceCents)}
                  </small>
                </div>
                <strong>{formatMoney(item.subtotalCents)}</strong>
              </div>
            ))}
          </div>
          {selected.purchase.discountCents ? (
            <div className="purchase-total-bar">
              <span>Desconto da nota</span>
              <strong>-{formatMoney(selected.purchase.discountCents)}</strong>
            </div>
          ) : null}
          <div className="purchase-total-bar">
            <span>
              Total da compra
              {selected.purchase.paymentMethod
                ? ` · ${selected.purchase.paymentMethod}`
                : ''}
              {selected.purchase.nfceKey
                ? ` · NFC-e …${selected.purchase.nfceKey.slice(-6)}`
                : ''}
            </span>
            <strong>{formatMoney(selected.purchase.totalCents)}</strong>
          </div>
          <div className="modal-actions">
            <button type="button" className="secondary-button" onClick={() => void removePurchase(selected)}>
              <Trash2 size={15} aria-hidden="true" />
              Excluir compra
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => openCreateList(selected)}
            >
              <ClipboardList size={15} aria-hidden="true" />
              Criar lista desta compra
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setEditing(selected)
                setSelected(null)
                setShowFlow(true)
              }}
            >
              <Pencil size={15} aria-hidden="true" />
              Corrigir compra
            </button>
            <button type="button" className="primary-button" onClick={() => setSelected(null)}>
              Fechar
            </button>
          </div>
        </Modal>
      )}

      {creatingListFor && (
        <Modal
          title="Criar lista desta compra"
          description={`Nova lista com os ${creatingListFor.items.length} item(ns) e quantidades da compra em ${creatingListFor.purchase.storeNameSnapshot} (${formatDateTime(creatingListFor.purchase.purchasedAt)}), para repetir no mês seguinte. Nenhum preço é inventado: a estimativa usa só preços reais já conhecidos.`}
          onClose={() => {
            if (!savingList) setCreatingListFor(null)
          }}
        >
          <label className="form-field">
            <span className="field-label">Nome da nova lista</span>
            <input
              className="field-control"
              value={newListName}
              maxLength={100}
              onChange={(event) => setNewListName(event.target.value)}
              aria-label="Nome da nova lista"
            />
          </label>
          <p className="purchase-detail-note">
            {creatingListFor.items.filter((item) => item.productId).length} item(ns)
            ligado(s) à sua base de produtos e{' '}
            {creatingListFor.items.filter((item) => !item.productId).length} avulso(s).
            Item avulso entra na lista, mas só compara preço depois de cadastrar o
            produto na base.
          </p>
          <div className="modal-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={savingList}
              onClick={() => setCreatingListFor(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={savingList || !newListName.trim()}
              onClick={() => void confirmCreateList()}
            >
              {savingList ? 'Criando lista...' : 'Criar lista'}
            </button>
          </div>
        </Modal>
      )}

      {showReceipt && (
        <ReceiptImport
          products={products}
          stores={stores}
          purchases={purchases}
          onClose={() => setShowReceipt(false)}
          onSaved={(result) => void handleSaved(result)}
        />
      )}

      {showFlow && (
        <PurchaseFlow
          lists={lists}
          products={products}
          stores={stores}
          editing={editing}
          onClose={() => {
            setShowFlow(false)
            setEditing(undefined)
          }}
          onSaved={(result) => void handleSaved(result)}
        />
      )}
    </>
  )
}

export default HistoryPage
