import { useCallback, useEffect, useMemo, useState } from 'react'
import { Archive, ArchiveRestore, MapPin, Pencil, Plus, Search, Store } from 'lucide-react'
import EmptyState from '../../components/EmptyState'
import InlineNotice from '../../components/InlineNotice'
import PageHeader from '../../components/PageHeader'
import { catalogService } from '../../app/container'
import type { RecordStatus, Store as StoreRecord, StoreDraft } from '../../domain/entities/catalog'
import { normalizeSearchText } from '../../domain/validation/catalog'
import StoreForm from './StoreForm'

type Notice = { kind: 'success' | 'error'; text: string }

const statuses: RecordStatus[] = ['active', 'archived', 'all']

function StoresPage() {
  const [stores, setStores] = useState<StoreRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<RecordStatus>('active')
  const [storeToEdit, setStoreToEdit] = useState<StoreRecord | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)

  const reload = useCallback(async () => {
    setLoadError('')
    setLoading(true)
    try {
      setStores(await catalogService.listStores({ status: 'all' }))
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Não foi possível carregar os supermercados.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const filteredStores = useMemo(() => {
    const query = normalizeSearchText(search)
    return stores.filter((store) => {
      if (status === 'active' && store.isArchived) return false
      if (status === 'archived' && !store.isArchived) return false
      if (
        query &&
        !normalizeSearchText(`${store.name} ${store.locationLabel ?? ''} ${store.notes ?? ''}`).includes(query)
      ) {
        return false
      }
      return true
    })
  }, [stores, search, status])

  const saveStore = async (draft: StoreDraft) => {
    const editing = storeToEdit !== null
    if (storeToEdit) {
      await catalogService.updateStore(storeToEdit.id, draft)
    } else {
      await catalogService.createStore(draft)
    }
    setShowForm(false)
    setStoreToEdit(null)
    setNotice({ kind: 'success', text: editing ? 'Supermercado atualizado.' : 'Supermercado cadastrado.' })
    await reload()
  }

  const toggleArchive = async (store: StoreRecord) => {
    const nextArchived = !store.isArchived
    const action = nextArchived ? 'arquivar' : 'reativar'
    if (!window.confirm(`Deseja ${action} “${store.name}”? O registro não será excluído.`)) return

    try {
      await catalogService.archiveStore(store.id, nextArchived)
      setNotice({
        kind: 'success',
        text: nextArchived ? 'Supermercado arquivado; os dados foram preservados.' : 'Supermercado reativado.',
      })
      await reload()
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Não foi possível atualizar o supermercado.',
      })
    }
  }

  return (
    <>
      <div className="feature-heading">
        <PageHeader
          title="Supermercados"
          description="Os mercados onde você costuma comprar. Cadastre o primeiro para começar."
        />
        <button
          type="button"
          className="primary-button feature-heading-action"
          onClick={() => {
            setStoreToEdit(null)
            setShowForm(true)
          }}
        >
          <Plus size={17} aria-hidden="true" />
          Novo supermercado
        </button>
      </div>

      {notice && (
        <div className="mb-5">
          <InlineNotice kind={notice.kind}>{notice.text}</InlineNotice>
        </div>
      )}

      {loadError && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <InlineNotice kind="error">{loadError}</InlineNotice>
          <button type="button" className="secondary-button" onClick={() => void reload()}>
            Tentar novamente
          </button>
        </div>
      )}

      <div className="filter-toolbar">
        <label className="search-field">
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Buscar supermercado</span>
          <input
            type="search"
            placeholder="Buscar por nome ou localização"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <select
          aria-label="Filtrar supermercados por situação"
          className="filter-control"
          value={status}
          onChange={(event) => setStatus(event.target.value as RecordStatus)}
        >
          {statuses.map((value) => (
            <option key={value} value={value}>
              {value === 'active' ? 'Ativos' : value === 'archived' ? 'Arquivados' : 'Todos'}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <p className="loading-message" role="status">Carregando supermercados…</p>
      ) : filteredStores.length === 0 ? (
        <EmptyState
          icon={search || status !== 'active' ? Search : Store}
          title={
            stores.length === 0
              ? 'Nenhum supermercado cadastrado'
              : search
                ? 'Nenhum supermercado encontrado'
                : status === 'archived'
                  ? 'Nenhum supermercado arquivado'
                  : 'Nenhum supermercado ativo'
          }
          description={
            stores.length === 0
              ? 'Comece cadastrando o mercado onde você costuma comprar. É só o nome dele.'
              : 'Tente outra busca ou altere o filtro de situação.'
          }
          action={
            stores.length === 0
              ? {
                  label: 'Cadastrar meu primeiro supermercado',
                  onClick: () => {
                    setStoreToEdit(null)
                    setShowForm(true)
                  },
                }
              : undefined
          }
        />
      ) : (
        <div className="catalog-grid">
          {filteredStores.map((store) => (
            <StoreCard
              key={store.id}
              store={store}
              onEdit={() => {
                setStoreToEdit(store)
                setShowForm(true)
              }}
              onToggleArchive={() => void toggleArchive(store)}
            />
          ))}
        </div>
      )}

      {showForm && (
        <StoreForm
          key={storeToEdit?.id ?? 'new-store'}
          store={storeToEdit ?? undefined}
          onClose={() => {
            setShowForm(false)
            setStoreToEdit(null)
          }}
          onSave={saveStore}
        />
      )}
    </>
  )
}

interface StoreCardProps {
  store: StoreRecord
  onEdit: () => void
  onToggleArchive: () => void
}

function StoreCard({ store, onEdit, onToggleArchive }: StoreCardProps) {
  const ArchiveIcon = store.isArchived ? ArchiveRestore : Archive

  return (
    <article className={`catalog-card ${store.isArchived ? 'catalog-card-archived' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="catalog-card-icon catalog-card-icon-store">
          <Store size={19} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-sm font-extrabold tracking-[-0.025em] text-ink">
              {store.name}
            </h2>
            {store.isArchived && <span className="status-pill status-pill-archived">Arquivado</span>}
          </div>
          <p className="mt-1 flex items-center gap-1 text-xs text-muted">
            {store.locationLabel ? (
              <>
                <MapPin size={13} aria-hidden="true" />
                <span className="truncate">{store.locationLabel}</span>
              </>
            ) : (
              'Localização não informada'
            )}
          </p>
          {store.notes && <p className="mt-3 line-clamp-2 text-xs leading-5 text-muted">{store.notes}</p>}
        </div>
      </div>
      <div className="catalog-card-footer">
        <span className="text-[11px] font-medium text-muted">
          {store.isArchived ? 'Fora dos filtros ativos' : 'Estabelecimento ativo'}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="text-action"
            aria-label={`Editar ${store.name}`}
            onClick={onEdit}
          >
            <Pencil size={14} aria-hidden="true" />
            Editar
          </button>
          <button
            type="button"
            className="icon-button icon-button-small"
            aria-label={`${store.isArchived ? 'Reativar' : 'Arquivar'} ${store.name}`}
            title={store.isArchived ? 'Reativar supermercado' : 'Arquivar supermercado'}
            onClick={onToggleArchive}
          >
            <ArchiveIcon size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  )
}

export default StoresPage
