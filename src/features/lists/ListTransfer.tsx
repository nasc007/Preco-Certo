import { useEffect, useRef, useState } from 'react'
import {
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  MessageCircle,
  PackageOpen,
  Share2,
  Upload,
} from 'lucide-react'
import { listTransferService } from '../../app/container'
import InlineNotice from '../../components/InlineNotice'
import Modal from '../../components/Modal'
import type { ListImportResult, ShoppingList } from '../../domain/entities/catalog'
import {
  buildListText,
  formatExportDate,
  serializeMercadoFile,
  type ListExportData,
  type ParsedMercadoFile,
} from '../../domain/services/list-export'
import { generateListPdf } from '../../infrastructure/exports/list-pdf'
import { generateListXlsx } from '../../infrastructure/exports/list-xlsx'
import {
  canShareText,
  copyText,
  downloadBlob,
  listFileName,
  shareOrCopyText,
  shareOrDownloadFile,
  whatsAppShareUrl,
  type ShareOutcome,
} from '../../infrastructure/exports/share-file'
import { formatMoney, formatQuantity } from '../../shared/utils/format'

type Notice = { kind: 'success' | 'error'; text: string }

function outcomeText(
  outcome: ShareOutcome,
  fileLabel: string,
  viaShareButton = false,
): string | undefined {
  if (outcome === 'shared') return `${fileLabel} compartilhado.`
  if (outcome === 'downloaded' && viaShareButton) {
    // Sem Web Share (ex.: acesso por http://IP-da-rede): o arquivo foi
    // baixado; não é erro. Com o app em HTTPS o seletor nativo aparece.
    return (
      `Compartilhamento direto indisponível neste navegador, então o ${fileLabel} foi ` +
      'baixado para o aparelho — anexe o arquivo no WhatsApp para enviar. ' +
      'Com o app publicado em HTTPS, o seletor nativo de compartilhamento aparece aqui.'
    )
  }
  if (outcome === 'downloaded') return `${fileLabel} baixado para o aparelho.`
  if (outcome === 'copied') return 'Texto da lista copiado. É só colar onde quiser.'
  return undefined // cancelado pelo usuário: sem aviso
}

/* ------------------------------------------------------------------ */
/* Compartilhar / exportar a lista aberta                              */
/* ------------------------------------------------------------------ */

interface ShareListModalProps {
  list: ShoppingList
  onClose: () => void
}

export function ShareListModal({ list, onClose }: ShareListModalProps) {
  const [data, setData] = useState<ListExportData | undefined>()
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [showManualText, setShowManualText] = useState(false)
  const nativeShare = canShareText()

  useEffect(() => {
    let cancelled = false
    listTransferService
      .getExportData(list.id)
      .then((exportData) => {
        if (!cancelled) setData(exportData)
      })
      .catch(() => {
        if (!cancelled) setLoadError('Não foi possível preparar a lista para compartilhar.')
      })
    return () => {
      cancelled = true
    }
  }, [list.id])

  const run = async (key: string, action: () => Promise<string | undefined>) => {
    setBusy(key)
    setNotice(null)
    try {
      const text = await action()
      if (text) setNotice({ kind: 'success', text })
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Não foi possível concluir. Tente novamente.',
      })
    } finally {
      setBusy('')
    }
  }

  const pdfBlob = () =>
    new Blob([generateListPdf(data!) as BlobPart], { type: 'application/pdf' })
  const xlsxBlob = () =>
    new Blob([generateListXlsx(data!) as BlobPart], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
  const mercadoBlob = () =>
    new Blob([serializeMercadoFile(data!)], { type: 'application/json' })

  const formats = [
    {
      key: 'pdf',
      icon: FileText,
      title: 'PDF da lista',
      description: 'Para enviar, imprimir ou levar no celular, com preços estimados.',
      fileName: () => listFileName(list.name, 'pdf'),
      blob: pdfBlob,
      label: 'PDF',
    },
    {
      key: 'xlsx',
      icon: FileSpreadsheet,
      title: 'Planilha Excel (.xlsx)',
      description: 'Produto, marca, quantidade, preço estimado e status.',
      fileName: () => listFileName(list.name, 'xlsx'),
      blob: xlsxBlob,
      label: 'Planilha',
    },
    {
      key: 'mercado',
      icon: PackageOpen,
      title: 'Arquivo .mercado',
      description: 'Para outra pessoa importar esta lista no Preço Certo dela.',
      fileName: () => listFileName(list.name, 'mercado'),
      blob: mercadoBlob,
      label: 'Arquivo .mercado',
    },
  ]

  return (
    <Modal
      title={`Compartilhar “${list.name}”`}
      description={
        nativeShare
          ? 'Escolha o formato. No celular, compartilhar abre o seletor do aparelho (WhatsApp, e-mail etc.).'
          : 'Escolha o formato. Neste navegador os arquivos são baixados para você anexar onde quiser, e o texto pode ir direto para o WhatsApp.'
      }
      onClose={onClose}
      width="large"
    >
      <div className="transfer-body">
        {loadError && <InlineNotice kind="error">{loadError}</InlineNotice>}
        {!data && !loadError && (
          <p className="text-sm text-muted" role="status">
            Preparando a lista...
          </p>
        )}
        {data && (
          <>
            <p className="transfer-summary">
              {data.totalItemCount} {data.totalItemCount === 1 ? 'item' : 'itens'}
              {data.pricedItemCount > 0
                ? ` · total estimado ${formatMoney(data.estimatedTotalCents)} (${data.pricedItemCount} de ${data.totalItemCount} com preço conhecido)`
                : ' · sem preços conhecidos para estimar o total'}
            </p>

            <div className="transfer-options">
              {formats.map((format) => (
                <div key={format.key} className="transfer-option">
                  <span className="transfer-option-icon">
                    <format.icon size={20} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong>{format.title}</strong>
                    <small>{format.description}</small>
                  </span>
                  <span className="transfer-option-actions">
                    <button
                      type="button"
                      className="primary-button"
                      disabled={busy !== ''}
                      onClick={() =>
                        void run(`${format.key}-share`, async () =>
                          outcomeText(
                            await shareOrDownloadFile(
                              format.blob(),
                              format.fileName(),
                              `Lista ${list.name}`,
                            ),
                            format.label,
                            true,
                          ),
                        )
                      }
                    >
                      <Share2 size={15} aria-hidden="true" />
                      Compartilhar
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={busy !== ''}
                      aria-label={`Baixar ${format.title}`}
                      onClick={() =>
                        void run(`${format.key}-download`, async () => {
                          downloadBlob(format.blob(), format.fileName())
                          return `${format.label} baixado para o aparelho.`
                        })
                      }
                    >
                      <Download size={15} aria-hidden="true" />
                      Baixar
                    </button>
                  </span>
                </div>
              ))}

              <div className="transfer-option">
                <span className="transfer-option-icon">
                  <MessageCircle size={20} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <strong>Texto da lista</strong>
                  <small>Lista em texto simples, pronta para colar no WhatsApp.</small>
                </span>
                <span className="transfer-option-actions">
                  {nativeShare ? (
                    <button
                      type="button"
                      className="primary-button"
                      disabled={busy !== ''}
                      onClick={() =>
                        void run('text-share', async () =>
                          outcomeText(
                            await shareOrCopyText(buildListText(data), `Lista ${list.name}`),
                            'Texto',
                          ),
                        )
                      }
                    >
                      <Share2 size={15} aria-hidden="true" />
                      Compartilhar
                    </button>
                  ) : (
                    <a
                      className="primary-button transfer-whatsapp-link"
                      href={whatsAppShareUrl(buildListText(data))}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MessageCircle size={15} aria-hidden="true" />
                      Enviar no WhatsApp
                    </a>
                  )}
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy !== ''}
                    aria-label="Copiar texto da lista"
                    onClick={() =>
                      void run('text-copy', async () => {
                        try {
                          await copyText(buildListText(data))
                        } catch {
                          setShowManualText(true)
                          throw new Error(
                            'Não foi possível copiar automaticamente. Selecione o texto abaixo e copie manualmente.',
                          )
                        }
                        setShowManualText(false)
                        return 'Texto da lista copiado. É só colar onde quiser.'
                      })
                    }
                  >
                    <Copy size={15} aria-hidden="true" />
                    Copiar
                  </button>
                </span>
              </div>
            </div>

            {showManualText && (
              <label className="transfer-manual-text">
                <span>Texto da lista (toque para selecionar tudo)</span>
                <textarea
                  readOnly
                  rows={8}
                  value={buildListText(data)}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
            )}

            <p className="text-xs leading-5 text-muted">
              Os preços são estimativas a partir dos últimos preços que você observou, com a
              cobertura indicada no arquivo. O arquivo .mercado leva só a lista — sem compras,
              gastos ou histórico.
            </p>
          </>
        )}
      </div>

      <div className="transfer-footer">
        {notice && <InlineNotice kind={notice.kind}>{notice.text}</InlineNotice>}
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* ------------------------------------------------------------------ */
/* Importar lista .mercado                                             */
/* ------------------------------------------------------------------ */

interface ImportListModalProps {
  onClose: () => void
  onImported: (result: ListImportResult) => void
}

export function ImportListModal({ onClose, onImported }: ImportListModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [parsed, setParsed] = useState<ParsedMercadoFile | undefined>()
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [importing, setImporting] = useState(false)

  const handleFile = async (file: File | undefined) => {
    setError('')
    setParsed(undefined)
    if (!file) return
    setFileName(file.name)
    try {
      const text = await file.text()
      setParsed(listTransferService.parseMercado(text))
    } catch (parseError) {
      setError(
        parseError instanceof Error
          ? parseError.message
          : 'Não foi possível ler este arquivo. Confira se é uma lista .mercado.',
      )
    }
  }

  const confirmImport = async () => {
    if (!parsed) return
    setImporting(true)
    setError('')
    try {
      const result = await listTransferService.importMercado(parsed)
      onImported(result)
    } catch (importError) {
      setError(
        importError instanceof Error
          ? importError.message
          : 'Não foi possível importar a lista. Tente novamente.',
      )
      setImporting(false)
    }
  }

  return (
    <Modal
      title="Importar lista .mercado"
      description="Selecione o arquivo que outra pessoa compartilhou com você. Nada é gravado antes da sua confirmação."
      onClose={onClose}
      width="large"
    >
      <div className="transfer-body">
        <input
          ref={fileInputRef}
          type="file"
          accept=".mercado,application/json"
          className="sr-only"
          aria-label="Selecionar arquivo .mercado"
          onChange={(event) => void handleFile(event.target.files?.[0])}
        />
        <button
          type="button"
          className="secondary-button transfer-file-button"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={16} aria-hidden="true" />
          {fileName ? `Arquivo: ${fileName}` : 'Selecionar arquivo .mercado'}
        </button>

        {error && <InlineNotice kind="error">{error}</InlineNotice>}

        {parsed && (
          <div className="transfer-preview">
            <p className="transfer-summary">
              Lista <strong>“{parsed.listName}”</strong> · {parsed.items.length}{' '}
              {parsed.items.length === 1 ? 'item' : 'itens'}
              {parsed.exportedAt ? ` · exportada em ${formatExportDate(parsed.exportedAt)}` : ''}
            </p>
            {parsed.mergedDuplicates > 0 && (
              <p className="text-xs leading-5 text-muted">
                {parsed.mergedDuplicates}{' '}
                {parsed.mergedDuplicates === 1
                  ? 'item repetido foi juntado'
                  : 'itens repetidos foram juntados'}{' '}
                somando as quantidades.
              </p>
            )}
            <ul className="transfer-preview-items">
              {parsed.items.map((item, index) => (
                <li key={`${item.description}-${index}`}>
                  <span className="min-w-0 flex-1">
                    {item.checked ? '✅ ' : ''}
                    {item.description}
                    {item.presentationLabel ? ` (${item.presentationLabel})` : ''}
                    {item.notes ? <small>Obs.: {item.notes}</small> : null}
                  </span>
                  <span>{formatQuantity(item.quantity, item.unit)}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs leading-5 text-muted">
              A importação cria uma lista nova, sem apagar nem alterar as suas. Produtos e
              apresentações que já existem no seu catálogo são reutilizados; os que faltarem são
              cadastrados.
            </p>
          </div>
        )}
      </div>

      <div className="transfer-footer">
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={importing}>
            Cancelar
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={!parsed || importing}
            onClick={() => void confirmImport()}
          >
            {importing ? 'Importando...' : 'Importar lista'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
