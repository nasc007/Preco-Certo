import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  ClipboardCopy,
  ExternalLink,
  FileUp,
  ImagePlus,
  Plus,
  QrCode,
  RotateCw,
  ScanLine,
  SwitchCamera,
  Trash2,
} from 'lucide-react'
import { catalogService, purchaseService } from '../../app/container'
import FormField from '../../components/FormField'
import InlineNotice from '../../components/InlineNotice'
import Modal from '../../components/Modal'
import type {
  CatalogProduct,
  PlannedUnit,
  PurchaseItemDraft,
  PurchaseResult,
  PurchaseWithItems,
  Store,
} from '../../domain/entities/catalog'
import {
  matchProduct,
  matchStore,
  parseReceiptText,
  type ParsedReceipt,
  type ReceiptItemDraft,
} from '../../domain/services/receipt-parser'
import {
  fetchNfceConsulta,
  parseNfceConsultaContent,
  parseNfceQrContent,
  type NfceQrInfo,
} from '../../domain/services/nfce'
import {
  normalizeSearchText,
  parsePriceInputToCents,
} from '../../domain/validation/catalog'
import {
  recognizeReceiptPhoto,
  type ReceiptOcrProgress,
} from '../../infrastructure/ocr/receipt-ocr'
import { extractPdfText } from '../../infrastructure/pdf/nfce-pdf'
import {
  decodeQrFromPhoto,
  startQrCameraScan,
  type QrCameraSession,
} from '../../infrastructure/qr/qr-decode'
import { BUILD_LABEL } from '../../build-info'
import { centsToInputValue, formatMoney, toDateTimeLocalValue } from '../../shared/utils/format'

interface ReceiptRow {
  key: string
  description: string
  code?: string
  quantity: string
  unit: PlannedUnit
  unitPrice: string
  packageQuantity?: number
  packageUnit?: ReceiptItemDraft['packageUnit']
  needsReview: boolean
  /** productId existente, 'new' para cadastrar, 'none' para só a compra. */
  productChoice: string
  /** Produto da base casado automaticamente na leitura, se houve casamento. */
  matchedProductId?: string
}

interface ReceiptImportProps {
  products: CatalogProduct[]
  stores: Store[]
  purchases: PurchaseWithItems[]
  onClose: () => void
  onSaved: (result: PurchaseResult) => void
  /** Injetável para teste; em produção é o OCR no aparelho. */
  recognize?: typeof recognizeReceiptPhoto
  /** Injetável para teste; em produção lê o QR no aparelho. */
  decodeQr?: typeof decodeQrFromPhoto
  /** Injetável para teste; em produção tenta buscar na SEFAZ. */
  fetchConsulta?: typeof fetchNfceConsulta
  /** Injetável para teste; em produção extrai o texto do PDF no aparelho. */
  extractPdf?: typeof extractPdfText
  /** Injetável para teste; em produção escaneia o QR pela câmera ao vivo. */
  startScan?: typeof startQrCameraScan
}

const unitOptions: Array<{ value: PlannedUnit; label: string }> = [
  { value: 'unidade', label: 'un.' },
  { value: 'pacote', label: 'pacote' },
  { value: 'kg', label: 'kg' },
  { value: 'g', label: 'g' },
  { value: 'l', label: 'L' },
  { value: 'ml', label: 'ml' },
]

let rowSequence = 0
function nextKey(): string {
  rowSequence += 1
  return `receipt-row-${rowSequence}`
}

function parseQuantity(value: string): number {
  return Number(value.trim().replace(/\./g, '').replace(',', '.'))
}

function rowTotalCents(row: ReceiptRow): number {
  const quantity = parseQuantity(row.quantity)
  const unitPrice = parsePriceInputToCents(row.unitPrice) ?? 0
  if (!Number.isFinite(quantity) || quantity <= 0) return 0
  return Math.round(quantity * unitPrice)
}

function ReceiptImport({
  products,
  stores,
  purchases,
  onClose,
  onSaved,
  recognize = recognizeReceiptPhoto,
  decodeQr = decodeQrFromPhoto,
  fetchConsulta = fetchNfceConsulta,
  extractPdf = extractPdfText,
  startScan = startQrCameraScan,
}: ReceiptImportProps) {
  const activeStores = stores.filter((store) => !store.isArchived)
  const activeProducts = products.filter((product) => !product.isArchived)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)
  const qrCameraInputRef = useRef<HTMLInputElement>(null)
  const qrGalleryInputRef = useRef<HTMLInputElement>(null)
  const xmlInputRef = useRef<HTMLInputElement>(null)
  const nextStepRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const cameraSessionRef = useRef<QrCameraSession | null>(null)

  // Fluxo QR code (principal): chave identificada → buscar na SEFAZ ou
  // abrir a consulta oficial e colar o conteúdo.
  const [qrInfo, setQrInfo] = useState<NfceQrInfo | null>(null)
  const [manualKey, setManualKey] = useState('')
  const [pastedContent, setPastedContent] = useState('')
  const [fetching, setFetching] = useState(false)
  const [fetchBlocked, setFetchBlocked] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [cameraCount, setCameraCount] = useState(0)
  const [cameraLabel, setCameraLabel] = useState('')
  const [cameraSettings, setCameraSettings] = useState('')
  const [switchingCamera, setSwitchingCamera] = useState(false)
  const [diagnosticCopied, setDiagnosticCopied] = useState(false)
  const [diagnosticText, setDiagnosticText] = useState('')
  const [sourceNote, setSourceNote] = useState('Lançada da foto da nota fiscal.')

  useEffect(
    () => () => {
      cameraSessionRef.current?.stop()
    },
    [],
  )

  // Nota identificada (scanner, foto/galeria do QR ou chave manual): o
  // cartão de próximo passo aparece no topo e a tela rola até ele, para
  // a pessoa não ficar parada sem saber onde continua — nada acontece
  // sozinho depois da leitura, então o próximo toque precisa estar óbvio.
  useEffect(() => {
    if (qrInfo) {
      nextStepRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    }
  }, [qrInfo])

  const [file, setFile] = useState<File | null>(null)
  const [imageUrl, setImageUrl] = useState('')
  const [rotation, setRotation] = useState(0)
  const [processing, setProcessing] = useState(false)
  const [progress, setProgress] = useState<ReceiptOcrProgress | null>(null)
  const [error, setError] = useState('')
  const [parsed, setParsed] = useState<ParsedReceipt | null>(null)

  const [storeChoice, setStoreChoice] = useState('')
  const [newStoreName, setNewStoreName] = useState('')
  const [purchasedAt, setPurchasedAt] = useState(toDateTimeLocalValue(new Date()))
  const [rows, setRows] = useState<ReceiptRow[]>([])
  const [discount, setDiscount] = useState('')
  const [receiptTotal, setReceiptTotal] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('')
  const [nfceKey, setNfceKey] = useState('')
  const [recordPrices, setRecordPrices] = useState(true)
  const [saving, setSaving] = useState(false)

  const itemsTotalCents = useMemo(
    () => rows.reduce((sum, row) => sum + rowTotalCents(row), 0),
    [rows],
  )
  const discountCents = discount.trim() ? (parsePriceInputToCents(discount) ?? 0) : 0
  const finalTotalCents = Math.max(0, itemsTotalCents - discountCents)
  const receiptTotalCents = receiptTotal.trim()
    ? parsePriceInputToCents(receiptTotal)
    : undefined
  const divergenceCents =
    receiptTotalCents !== undefined ? finalTotalCents - receiptTotalCents : undefined
  const duplicatePurchase = nfceKey
    ? purchases.find((entry) => entry.purchase.nfceKey === nfceKey)
    : undefined

  const chooseFile = (nextFile: File | null) => {
    setError('')
    setParsed(null)
    setFile(nextFile)
    setRotation(0)
    if (imageUrl) URL.revokeObjectURL(imageUrl)
    setImageUrl(nextFile ? URL.createObjectURL(nextFile) : '')
  }

  /** Alimenta a prévia editável a partir de uma nota já interpretada. */
  const applyReceipt = (receipt: ParsedReceipt, note: string) => {
      setSourceNote(note)
      setParsed(receipt)
      const matchedStore = matchStore(receipt.storeName, activeStores)
      setStoreChoice(matchedStore?.id ?? (receipt.storeName ? 'new' : (activeStores[0]?.id ?? 'new')))
      setNewStoreName(receipt.storeName ?? '')
      if (receipt.purchasedAt) setPurchasedAt(receipt.purchasedAt)
      setRows(
        receipt.items.map((item) => {
          const matched = matchProduct(item.description, activeProducts)
          return {
            key: nextKey(),
            description: item.description,
            ...(item.code ? { code: item.code } : {}),
            quantity: String(item.quantity).replace('.', ','),
            unit: item.unit,
            unitPrice: item.unitPriceCents > 0 ? centsToInputValue(item.unitPriceCents) : '',
            ...(item.packageQuantity
              ? { packageQuantity: item.packageQuantity, packageUnit: item.packageUnit }
              : {}),
            needsReview: item.needsReview,
            productChoice: matched?.id ?? 'new',
            ...(matched ? { matchedProductId: matched.id } : {}),
          }
        }),
      )
      setDiscount(receipt.discountCents > 0 ? centsToInputValue(receipt.discountCents) : '')
      setReceiptTotal(receipt.totalCents ? centsToInputValue(receipt.totalCents) : '')
      setPaymentMethod(receipt.paymentMethod ?? '')
      setNfceKey(receipt.nfceKey ?? qrInfo?.key ?? '')
  }

  const readPhoto = async () => {
    if (!file) return
    setError('')
    setProcessing(true)
    setProgress({ progress: 0, label: 'Preparando a foto…' })
    try {
      const result = await recognize(file, rotation, setProgress)
      const receipt = parseReceiptText(result.text)
      if (result.nfceKey) receipt.nfceKey = result.nfceKey
      if (receipt.items.length === 0) {
        setError(
          'Não consegui ler os itens dessa foto. Tente o QR code da nota (acima), que é mais confiável, ou fotografe de novo com boa luz, a nota inteira e bem aberta (sem dobra), de frente e sem sombra.',
        )
        return
      }
      applyReceipt(receipt, 'Lançada da foto da nota fiscal.')
    } catch {
      setError(
        'A leitura da foto falhou neste aparelho. Na primeira vez é preciso internet para baixar o leitor de notas; depois ele fica salvo e funciona offline. Confira a conexão e tente de novo, ou use o QR code da nota.',
      )
    } finally {
      setProcessing(false)
      setProgress(null)
    }
  }

  // --- QR code / chave de acesso -------------------------------------------

  const acceptQrContent = (content: string | undefined) => {
    const info = content ? parseNfceQrContent(content) : undefined
    if (!info) {
      setError(
        'Não reconheci uma chave de NFC-e válida nesse QR code. Confira se é o QR code do cupom fiscal (o quadradinho no fim da nota) e tente de novo, ou digite a chave de 44 números impressa na nota.',
      )
      return
    }
    setError('')
    setFetchBlocked(false)
    setQrInfo(info)
    setNfceKey(info.key)
  }

  const readQrPhoto = async (photo: File | null) => {
    if (!photo) return
    setError('')
    setProcessing(true)
    try {
      acceptQrContent(await decodeQr(photo))
    } catch {
      setError(
        'Não consegui ler o QR code dessa foto. Fotografe só o quadradinho do QR code, bem de perto, de frente e com boa luz — ou digite a chave de 44 números impressa na nota.',
      )
    } finally {
      setProcessing(false)
    }
  }

  const describeCamera = (session: QrCameraSession) => {
    setCameraLabel(session.activeCamera?.label ?? '')
    const { width, height, zoom } = session.activeSettings
    setCameraSettings(
      [
        width && height ? `${width}×${height}` : '',
        zoom && zoom > 1 ? `zoom ${zoom.toFixed(1).replace('.', ',')}x` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    )
  }

  const stopScanning = () => {
    cameraSessionRef.current?.stop()
    cameraSessionRef.current = null
    setScanning(false)
    setCameraCount(0)
    setCameraLabel('')
    setCameraSettings('')
    setDiagnosticCopied(false)
    setDiagnosticText('')
  }

  /** Alterna entre as câmeras traseiras até achar a que foca no QR. */
  const switchCamera = async () => {
    const session = cameraSessionRef.current
    if (!session || switchingCamera) return
    setSwitchingCamera(true)
    try {
      const next = await session.switchCamera()
      if (next) describeCamera(session)
    } catch {
      setError(
        'Não consegui trocar de câmera neste aparelho. Continue com a atual ou use o jeito mais fácil: a câmera do celular direto no QR code da nota, salvando o PDF da consulta.',
      )
    } finally {
      setSwitchingCamera(false)
    }
  }

  /**
   * Copia o diagnóstico da câmera (sem dados pessoais) para a pessoa
   * colar na conversa e diagnosticarmos com dados do aparelho dela:
   * versão, câmeras enumeradas, câmera real em uso, resolução, zoom,
   * foco e capacidades. Sem clipboard (contexto inseguro), mostra o
   * texto selecionável na tela.
   */
  const copyCameraDiagnostic = async () => {
    const session = cameraSessionRef.current
    if (!session) return
    const diag = session.diagnostics()
    const shortId = (deviceId: string) =>
      deviceId ? `${deviceId.slice(0, 8)}…` : '(sem id)'
    const range = (value?: { min?: number; max?: number }) =>
      value ? `${value.min ?? '?'}–${value.max ?? '?'}` : 'não exposto'
    const { width, height, zoom, focusMode, facingMode } = diag.activeSettings
    const text = [
      'Diagnóstico da câmera — Preço Certo (scanner QR)',
      `Versão do app: ${BUILD_LABEL}`,
      'Câmeras enumeradas:',
      ...(diag.cameras.length
        ? diag.cameras.map(
            (camera) => `- ${camera.label} [${shortId(camera.deviceId)}]`,
          )
        : ['- (nenhuma enumerada)']),
      `Câmera em uso: ${diag.activeCamera?.label ?? '(não identificada)'} [${shortId(diag.activeCamera?.deviceId ?? '')}]`,
      `Resolução real: ${width && height ? `${width}×${height}` : 'não exposta'}`,
      `Zoom atual: ${zoom !== undefined ? `${zoom}x` : 'não exposto'} (capacidade: ${range(diag.capabilities.zoom)})`,
      `Foco atual: ${focusMode ?? 'não exposto'} (modos: ${diag.capabilities.focusMode?.join(', ') || 'não expostos'})`,
      `FacingMode: ${facingMode ?? 'não exposto'}`,
      `Largura suportada: ${range(diag.capabilities.width)} · Altura suportada: ${range(diag.capabilities.height)}`,
      `Ajustes aplicados: ${diag.appliedTuning.join(', ') || 'nenhum'}`,
    ].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setDiagnosticCopied(true)
      setDiagnosticText('')
    } catch {
      setDiagnosticCopied(false)
      setDiagnosticText(text)
    }
  }

  const startScanning = async () => {
    setError('')
    setScanning(true)
    // O <video> precisa existir antes de ligar a câmera.
    await new Promise((resolve) => setTimeout(resolve, 50))
    if (!videoRef.current) {
      setScanning(false)
      return
    }
    try {
      const session = await startScan(videoRef.current, (content) => {
        setScanning(false)
        setCameraCount(0)
        setCameraLabel('')
        setCameraSettings('')
        cameraSessionRef.current = null
        acceptQrContent(content)
      })
      cameraSessionRef.current = session
      setCameraCount(session.cameras.length)
      describeCamera(session)
    } catch {
      setScanning(false)
      setError(
        'Não consegui abrir a câmera ao vivo (permissão negada ou aparelho sem suporte). Use “Foto do QR code” ou digite a chave da nota.',
      )
    }
  }

  const useManualKey = () => {
    const info = parseNfceQrContent(manualKey)
    if (!info) {
      setError(
        'Essa chave não é válida: são 44 números, impressos em blocos de 4 no cupom, perto do QR code. Confira se não faltou nem trocou nenhum número.',
      )
      return
    }
    setError('')
    setFetchBlocked(false)
    setQrInfo(info)
    setNfceKey(info.key)
  }

  const searchSefaz = async () => {
    if (!qrInfo?.consultaUrl) return
    setError('')
    setFetching(true)
    try {
      const result = await fetchConsulta(qrInfo.consultaUrl)
      if (result.ok) {
        if (!result.receipt.nfceKey) result.receipt.nfceKey = qrInfo.key
        applyReceipt(result.receipt, 'Lançada pelo QR code da NFC-e (consulta à SEFAZ).')
        return
      }
      // Esperado na prática: a SEFAZ não libera a leitura da página por
      // outro site (CORS). Caminho honesto: abrir a consulta oficial e
      // colar o conteúdo aqui.
      setFetchBlocked(true)
    } finally {
      setFetching(false)
    }
  }

  const readPastedContent = () => {
    const receipt = parseNfceConsultaContent(pastedContent)
    if (receipt.items.length === 0) {
      setError(
        'Não encontrei os itens nesse conteúdo colado. Na página da SEFAZ, selecione tudo (toque e segure → Selecionar tudo → Copiar) e cole aqui de novo — ou cole o XML da nota, se tiver.',
      )
      return
    }
    if (!receipt.nfceKey && qrInfo) receipt.nfceKey = qrInfo.key
    setError('')
    applyReceipt(receipt, 'Lançada pelo QR code da NFC-e (conteúdo da consulta à SEFAZ).')
  }

  /**
   * Importa o arquivo da nota: PDF impresso da consulta oficial
   * (caminho que funciona quando a SEFAZ não deixa baixar o XML sem
   * certificado), XML quando a UF oferece, ou .txt/.html salvos da
   * página. O arquivo é lido só neste aparelho; o app não baixa nada
   * sozinho da SEFAZ.
   */
  const readNoteFile = async (noteFile: File | null) => {
    if (!noteFile) return
    setError('')
    if (noteFile.size > 10 * 1024 * 1024) {
      setError(
        'Esse arquivo é grande demais para ser uma nota (mais de 10 MB). Confira se escolheu o arquivo certo.',
      )
      return
    }
    const isPdf =
      noteFile.type === 'application/pdf' || /\.pdf$/i.test(noteFile.name)
    setProcessing(true)
    try {
      const content = isPdf ? await extractPdf(noteFile) : await noteFile.text()
      if (isPdf && content.replace(/\s/g, '').length < 40) {
        setError(
          'Esse PDF não tem texto para ler (parece foto ou imagem da página). Na consulta oficial da SEFAZ, use Imprimir → Salvar como PDF, ou selecione tudo na página, copie e cole no campo abaixo.',
        )
        return
      }
      const receipt = parseNfceConsultaContent(content)
      if (receipt.items.length === 0) {
        setError(
          isPdf
            ? 'Não encontrei os itens nesse PDF. Confira se é o PDF impresso da consulta da nota (Imprimir → Salvar como PDF na página oficial da SEFAZ) — ou selecione tudo na página, copie e cole no campo abaixo.'
            : 'Esse arquivo não parece ser o XML de uma NFC-e: não encontrei os itens da nota nele. Se o seu estado não deixa baixar o XML, imprima a consulta em PDF (Imprimir → Salvar como PDF) e importe o PDF aqui.',
        )
        return
      }
      if (!receipt.nfceKey && qrInfo) receipt.nfceKey = qrInfo.key
      applyReceipt(
        receipt,
        isPdf
          ? 'Lançada do PDF da consulta da NFC-e.'
          : 'Lançada do arquivo XML da NFC-e.',
      )
    } catch {
      setError(
        isPdf
          ? 'Não consegui ler esse PDF neste aparelho. Na primeira vez é preciso internet para baixar o leitor de PDF; depois ele fica salvo e funciona offline. Confira a conexão e tente de novo — ou selecione tudo na página da SEFAZ, copie e cole no campo abaixo.'
          : 'Não consegui ler esse arquivo. Confira se é o .xml da nota baixado da consulta oficial da SEFAZ e tente de novo.',
      )
    } finally {
      setProcessing(false)
    }
  }

  const updateRow = (key: string, patch: Partial<ReceiptRow>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  }

  // Resumo da prévia: o que já está na base da pessoa e o que é novo.
  const matchedRows = rows.filter((row) => row.matchedProductId)
  const newRows = rows.filter((row) => !row.matchedProductId)
  const allNewRegistered =
    newRows.length > 0 && newRows.every((row) => row.productChoice === 'new')
  const allNewSkipped =
    newRows.length > 0 && newRows.every((row) => row.productChoice === 'none')

  /** Marca todos os itens sem casamento de uma vez; o ajuste fino continua item a item. */
  const setNewRowsChoice = (choice: 'new' | 'none') => {
    setRows((current) =>
      current.map((row) => (row.matchedProductId ? row : { ...row, productChoice: choice })),
    )
  }

  const addRow = () => {
    setRows((current) => [
      ...current,
      {
        key: nextKey(),
        description: '',
        quantity: '1',
        unit: 'unidade',
        unitPrice: '',
        needsReview: false,
        productChoice: 'new',
      },
    ])
  }

  /**
   * Garante produto + apresentação para a linha, criando o que faltar.
   * Itens repetidos/iguais da mesma nota apontam para o mesmo produto novo
   * (cache por nome + código), nunca criam dois produtos iguais.
   */
  const resolveProduct = async (
    row: ReceiptRow,
    createdNewProducts: Map<
      string,
      { product: CatalogProduct; presentationByDraft: Map<string, string> }
    >,
  ): Promise<{ productId: string; presentationId: string } | undefined> => {
    if (row.productChoice === 'none') return undefined
    const presentationDraft = row.packageQuantity
      ? { packageQuantity: row.packageQuantity, packageUnit: row.packageUnit ?? 'unidade' }
      : row.unit === 'kg' || row.unit === 'l' || row.unit === 'g' || row.unit === 'ml'
        ? { packageQuantity: 1, packageUnit: row.unit }
        : { packageQuantity: 1, packageUnit: 'unidade' as const }

    if (row.productChoice === 'new') {
      const draftKey = `${presentationDraft.packageQuantity}|${presentationDraft.packageUnit}`
      const cacheKey = `${normalizeSearchText(row.description).replace(/\s+/g, ' ')}|${row.code ?? ''}`
      const cached = createdNewProducts.get(cacheKey)
      if (cached) {
        const knownPresentationId = cached.presentationByDraft.get(draftKey)
        if (knownPresentationId) {
          return { productId: cached.product.id, presentationId: knownPresentationId }
        }
        // Mesmo produto novo, outra apresentação (ex.: 500 ml e 1 L na nota).
        const updated = await catalogService.updateProduct(cached.product.id, {
          name: cached.product.name,
          ...(cached.product.brand ? { brand: cached.product.brand } : {}),
          ...(cached.product.categoryId ? { categoryId: cached.product.categoryId } : {}),
          presentations: [
            ...cached.product.presentations
              .filter((presentation) => !presentation.isArchived)
              .map((presentation) => ({
                id: presentation.id,
                packageQuantity: presentation.packageQuantity,
                packageUnit: presentation.packageUnit,
                ...(presentation.barcode ? { barcode: presentation.barcode } : {}),
              })),
            { ...presentationDraft, ...(row.code ? { barcode: row.code } : {}) },
          ],
        })
        const created = updated.presentations.find(
          (presentation) =>
            presentation.packageQuantity === presentationDraft.packageQuantity &&
            presentation.packageUnit === presentationDraft.packageUnit,
        )
        if (!created) return undefined
        cached.product = updated
        cached.presentationByDraft.set(draftKey, created.id)
        return { productId: updated.id, presentationId: created.id }
      }
      const created = await catalogService.createProduct({
        name: row.description.trim(),
        presentations: [
          { ...presentationDraft, ...(row.code ? { barcode: row.code } : {}) },
        ],
      })
      createdNewProducts.set(cacheKey, {
        product: created,
        presentationByDraft: new Map([[draftKey, created.presentations[0].id]]),
      })
      return { productId: created.id, presentationId: created.presentations[0].id }
    }

    const product = activeProducts.find((item) => item.id === row.productChoice)
    if (!product) return undefined
    const compatible = product.presentations.find(
      (presentation) =>
        !presentation.isArchived &&
        presentation.packageQuantity === presentationDraft.packageQuantity &&
        presentation.packageUnit === presentationDraft.packageUnit,
    )
    if (compatible) return { productId: product.id, presentationId: compatible.id }
    const updated = await catalogService.updateProduct(product.id, {
      name: product.name,
      ...(product.brand ? { brand: product.brand } : {}),
      ...(product.categoryId ? { categoryId: product.categoryId } : {}),
      presentations: [
        ...product.presentations
          .filter((presentation) => !presentation.isArchived)
          .map((presentation) => ({
            id: presentation.id,
            packageQuantity: presentation.packageQuantity,
            packageUnit: presentation.packageUnit,
            ...(presentation.barcode ? { barcode: presentation.barcode } : {}),
          })),
        { ...presentationDraft, ...(row.code ? { barcode: row.code } : {}) },
      ],
    })
    const created = updated.presentations.find(
      (presentation) =>
        presentation.packageQuantity === presentationDraft.packageQuantity &&
        presentation.packageUnit === presentationDraft.packageUnit,
    )
    return created ? { productId: product.id, presentationId: created.id } : undefined
  }

  const confirm = async () => {
    setError('')
    if (rows.length === 0) {
      setError('Adicione ao menos um item da nota.')
      return
    }
    for (const row of rows) {
      if (!row.description.trim()) {
        setError('Informe o nome de todos os itens (ou remova a linha vazia).')
        return
      }
      const quantity = parseQuantity(row.quantity)
      if (!Number.isFinite(quantity) || quantity <= 0) {
        setError(`Informe uma quantidade válida para “${row.description}”.`)
        return
      }
      if (!parsePriceInputToCents(row.unitPrice)) {
        setError(`Informe o preço de “${row.description}” (ex.: 12,90).`)
        return
      }
    }
    if (storeChoice === 'new' && !newStoreName.trim()) {
      setError('Informe o nome do supermercado.')
      return
    }
    if (!storeChoice) {
      setError('Selecione o supermercado.')
      return
    }

    setSaving(true)
    try {
      const storeId =
        storeChoice === 'new'
          ? (await catalogService.createStore({ name: newStoreName.trim() })).id
          : storeChoice
      const items: PurchaseItemDraft[] = []
      const createdNewProducts = new Map<
        string,
        { product: CatalogProduct; presentationByDraft: Map<string, string> }
      >()
      for (const row of rows) {
        const resolved = await resolveProduct(row, createdNewProducts)
        items.push({
          ...(resolved ?? {}),
          description: row.description.trim(),
          quantity: parseQuantity(row.quantity),
          unit: row.packageQuantity && row.unit === 'unidade' ? 'pacote' : row.unit,
          unitPriceCents: parsePriceInputToCents(row.unitPrice)!,
          recordPriceObservation: recordPrices && Boolean(resolved),
        })
      }
      const result = await purchaseService.finalize({
        storeId,
        purchasedAt: new Date(purchasedAt).toISOString(),
        ...(discountCents > 0 ? { discountCents } : {}),
        ...(paymentMethod.trim() ? { paymentMethod: paymentMethod.trim() } : {}),
        ...(nfceKey ? { nfceKey } : {}),
        notes: sourceNote,
        items,
      })
      onSaved(result)
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'Não foi possível salvar a compra. Confira os itens e tente de novo.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title="Lançar da nota fiscal"
      description="Importe o PDF ou o XML da nota, use o QR code ou a foto do cupom. Nada é salvo antes de você conferir e confirmar."
      onClose={onClose}
      width="large"
    >
      {error && (
        <div className="mb-4">
          <InlineNotice kind="error">{error}</InlineNotice>
        </div>
      )}

      {!parsed && (
        <div className="receipt-step">
          {qrInfo ? (
            <div className="receipt-next-step" ref={nextStepRef} role="status">
              <h3 className="receipt-next-step-title">
                ✅ Nota identificada! (chave terminada em …{qrInfo.key.slice(-6)})
              </h3>
              <p className="receipt-next-step-text">
                <strong>Próximo passo:</strong> abrir a consulta oficial, salvar em
                PDF e importar aqui. É rapidinho:
              </p>
              <ol className="receipt-next-step-list">
                <li>
                  Toque em <strong>“Abrir consulta oficial”</strong> — abre em outra
                  aba e este app fica aqui atrás, esperando.
                </li>
                <li>
                  Na página da nota, toque em <strong>Imprimir → Salvar como PDF</strong>.
                </li>
                <li>
                  Volte para cá e toque em <strong>“Já tenho o PDF — importar”</strong>.
                </li>
              </ol>
              {duplicatePurchase && (
                <InlineNotice kind="error">
                  {`Esta nota já foi lançada em ${duplicatePurchase.purchase.storeNameSnapshot}. Se confirmar de novo, a compra fica duplicada.`}
                </InlineNotice>
              )}
              <div className="receipt-next-step-actions">
                {qrInfo.consultaUrl ? (
                  <a
                    className="primary-button receipt-link-button receipt-next-step-primary"
                    href={qrInfo.consultaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={18} aria-hidden="true" />
                    Abrir consulta oficial
                  </a>
                ) : (
                  <p className="receipt-hint">
                    Não consegui montar o link da consulta do seu estado. Abra a
                    consulta da NFC-e da SEFAZ do seu estado, digite a chave da nota,
                    salve em PDF e importe aqui embaixo.
                  </p>
                )}
                <button
                  type="button"
                  className="secondary-button receipt-next-step-secondary"
                  onClick={() => xmlInputRef.current?.click()}
                  disabled={processing}
                >
                  <FileUp size={17} aria-hidden="true" />
                  {processing ? 'Lendo arquivo…' : 'Já tenho o PDF — importar'}
                </button>
                {qrInfo.consultaUrl && (
                  <button
                    type="button"
                    className="receipt-next-step-attempt"
                    onClick={() => void searchSefaz()}
                    disabled={fetching}
                  >
                    <ScanLine size={15} aria-hidden="true" />
                    {fetching
                      ? 'Tentando buscar…'
                      : 'Tentar buscar os itens sozinho (a SEFAZ costuma bloquear)'}
                  </button>
                )}
              </div>
              <p className="receipt-hint">
                A chave da nota é enviada só ao site oficial da SEFAZ, e só quando
                você toca num desses botões. A foto nunca é enviada.
              </p>
              {fetchBlocked && (
                <InlineNotice kind="info">
                  Como esperado, a SEFAZ bloqueou a busca automática (é uma trava de
                  segurança dela). Sem problema: siga os 3 passos acima — abrir a
                  consulta oficial, salvar em PDF e importar aqui. Ou, se preferir,
                  selecione tudo na página da nota, copie e cole no campo mais abaixo.
                </InlineNotice>
              )}
            </div>
          ) : (
            <InlineNotice kind="success">
              <strong>Jeito mais fácil:</strong> aponte a câmera do celular para o QR
              code da nota — ela abre a consulta oficial com a lista de compras; lá,
              toque em <strong>Imprimir → Salvar como PDF</strong> e importe o PDF
              aqui embaixo.
            </InlineNotice>
          )}
          {/* --- PDF/XML da nota (arquivo da consulta oficial) --- */}
          <div className="receipt-qr">
            <h3 className="receipt-section-title">
              <FileUp size={17} aria-hidden="true" /> PDF ou XML da nota (recomendado)
            </h3>
            <p className="receipt-hint">
              Importe o arquivo da nota aqui: mercado, itens, preços e total vêm
              exatos, sem depender de ler foto nem QR code. O arquivo é lido só neste
              aparelho.
            </p>
            <p className="receipt-hint">
              <strong>Como conseguir o arquivo:</strong> abra a consulta oficial da
              SEFAZ pelo QR code ou pela chave da nota (abaixo) e, na página da nota,
              toque em <strong>Imprimir → Salvar como PDF</strong> — esse caminho
              funciona mesmo quando o estado não deixa baixar o XML sem certificado.
              Se o seu estado oferecer o download do XML, ele também é aceito aqui.
              Outra opção: selecionar tudo na página, copiar e colar no campo do QR
              code, abaixo. O app não baixa sozinho da SEFAZ — o navegador não deixa
              outro site ler a página dela, e não há servidor por trás do Preço Certo.
              Quem salva é você, na página oficial; o app só lê o arquivo já salvo.
            </p>
            <input
              ref={xmlInputRef}
              type="file"
              accept=".pdf,.xml,.txt,.html,.htm,application/pdf,application/xml,text/xml,text/plain,text/html"
              className="receipt-file-input"
              aria-label="Escolher arquivo PDF ou XML da nota fiscal"
              onChange={(event) => {
                void readNoteFile(event.target.files?.[0] ?? null)
                event.target.value = ''
              }}
            />
            <div className="receipt-actions">
              <button
                type="button"
                className="primary-button"
                onClick={() => xmlInputRef.current?.click()}
                disabled={processing}
              >
                <FileUp size={17} aria-hidden="true" />
                {processing ? 'Lendo arquivo…' : 'Importar PDF ou XML da nota'}
              </button>
            </div>
          </div>

          {/* --- QR code da NFC-e --- */}
          <div className="receipt-qr">
            <h3 className="receipt-section-title">
              <QrCode size={17} aria-hidden="true" /> QR code da nota
            </h3>
            <p className="receipt-hint">
              Aponte para o quadradinho do QR code no fim do cupom. Ele identifica a nota
              na SEFAZ — os itens vêm da consulta oficial, sem depender de ler a foto do
              papel.
            </p>
            <input
              ref={qrCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="receipt-file-input"
              aria-label="Tirar foto do QR code da nota com a câmera"
              onChange={(event) => {
                void readQrPhoto(event.target.files?.[0] ?? null)
                event.target.value = ''
              }}
            />
            <input
              ref={qrGalleryInputRef}
              type="file"
              accept="image/*"
              className="receipt-file-input"
              aria-label="Escolher foto do QR code da nota da galeria"
              onChange={(event) => {
                void readQrPhoto(event.target.files?.[0] ?? null)
                event.target.value = ''
              }}
            />
            {scanning ? (
              <>
                <div className="receipt-scan-frame">
                  <video
                    ref={videoRef}
                    className="receipt-photo receipt-scan-video"
                    aria-label="Câmera escaneando o QR code da nota"
                    muted
                  />
                  <div className="receipt-scan-guide" aria-hidden="true" />
                </div>
                <p className="receipt-hint" role="status">
                  Deixe o QR code inteiro dentro do quadro, a uns 15–25 cm da câmera,
                  com boa luz e sem sombra. Aproxime devagar até focar e segure firme
                  por alguns segundos — QR de cupom é pequeno e a câmera precisa de um
                  instante para focar.
                  {cameraCount > 1 &&
                    ' Se a imagem ficar borrada de perto, toque em “Trocar câmera”: celular com várias traseiras às vezes abre na ultrawide, que não foca no QR pequeno.'}
                  {cameraLabel &&
                    ` Câmera em uso: ${cameraLabel}${cameraSettings ? ` (${cameraSettings})` : ''}.`}
                  {` Versão do app: ${BUILD_LABEL}.`}
                </p>
                <div className="receipt-actions">
                  {cameraCount > 1 && (
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => void switchCamera()}
                      disabled={switchingCamera}
                    >
                      <SwitchCamera size={16} aria-hidden="true" />
                      {switchingCamera ? 'Trocando…' : 'Trocar câmera'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => void copyCameraDiagnostic()}
                  >
                    <ClipboardCopy size={16} aria-hidden="true" />
                    {diagnosticCopied ? 'Diagnóstico copiado' : 'Copiar diagnóstico'}
                  </button>
                  <button type="button" className="secondary-button" onClick={stopScanning}>
                    Parar câmera
                  </button>
                </div>
                {diagnosticCopied && (
                  <p className="receipt-hint" role="status">
                    Diagnóstico copiado — cole na conversa para analisarmos a câmera do
                    seu aparelho. Não vai nenhum dado pessoal.
                  </p>
                )}
                {diagnosticText && (
                  <textarea
                    className="receipt-diagnostic-text"
                    readOnly
                    rows={10}
                    value={diagnosticText}
                    aria-label="Diagnóstico da câmera para copiar manualmente"
                    onFocus={(event) => event.target.select()}
                  />
                )}
              </>
            ) : (
              <div className="receipt-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void startScanning()}
                >
                  <QrCode size={17} aria-hidden="true" />
                  Escanear QR code
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => qrCameraInputRef.current?.click()}
                  disabled={processing}
                >
                  <Camera size={16} aria-hidden="true" />
                  Foto do QR code
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => qrGalleryInputRef.current?.click()}
                  disabled={processing}
                >
                  <ImagePlus size={16} aria-hidden="true" />
                  QR da galeria
                </button>
              </div>
            )}
            <div className="receipt-manual-key">
              <FormField
                label="Ou digite/cole a chave de acesso (44 números do cupom)"
                htmlFor="receipt-manual-key"
              >
                <input
                  id="receipt-manual-key"
                  className="field-control"
                  inputMode="numeric"
                  value={manualKey}
                  onChange={(event) => setManualKey(event.target.value)}
                  placeholder="0000 0000 0000 …"
                />
              </FormField>
              <button
                type="button"
                className="secondary-button"
                onClick={useManualKey}
                disabled={!manualKey.trim()}
              >
                Usar esta chave
              </button>
            </div>

            {qrInfo && (
              <div className="receipt-qr-found">
                <p className="receipt-hint">
                  <strong>Outra opção:</strong> em vez de salvar o PDF, selecione tudo
                  na página da consulta oficial (toque e segure → Selecionar tudo →
                  Copiar), volte aqui e cole no campo abaixo.
                </p>
                <FormField
                  label="Cole aqui o conteúdo da página da SEFAZ (ou o XML da nota)"
                  htmlFor="receipt-pasted"
                >
                  <textarea
                    id="receipt-pasted"
                    className="field-control receipt-paste"
                    value={pastedContent}
                    onChange={(event) => setPastedContent(event.target.value)}
                    placeholder="Cole o texto copiado da consulta oficial…"
                    rows={4}
                  />
                </FormField>
                <div className="receipt-actions">
                  <button
                    type="button"
                    className="primary-button"
                    onClick={readPastedContent}
                    disabled={!pastedContent.trim()}
                  >
                    Ler conteúdo colado
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* --- Foto da nota / OCR (alternativa) --- */}
          <h3 className="receipt-section-title">
            <Camera size={17} aria-hidden="true" /> Foto da nota (alternativa)
          </h3>
          <p className="receipt-hint">
            Sem QR code legível, dá para ler a foto do cupom no próprio aparelho. A foto
            não é enviada para servidor nenhum nem fica guardada — mas cupom torto ou
            dobrado lê mal, e você confere tudo na prévia.
          </p>
          {/* Dois inputs: com capture, o celular abre direto a câmera
              traseira; sem capture, abre a galeria. Um input só não
              oferece as duas opções de forma confiável no Android. */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="receipt-file-input"
            aria-label="Tirar foto da nota fiscal com a câmera"
            onChange={(event) => {
              chooseFile(event.target.files?.[0] ?? null)
              event.target.value = ''
            }}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            className="receipt-file-input"
            aria-label="Escolher foto da nota fiscal da galeria"
            onChange={(event) => {
              chooseFile(event.target.files?.[0] ?? null)
              event.target.value = ''
            }}
          />
          {!file ? (
            <>
              <p className="receipt-hint">
                Tire a foto com a nota bem aberta, de frente, com boa luz e sem sombra —
                cupom dobrado ou torto lê mal. Se a nota for comprida, vale fotografar em
                duas partes e lançar em duas compras, ou conferir item a item na prévia.
              </p>
              <div className="receipt-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => cameraInputRef.current?.click()}
                >
                  <Camera size={17} aria-hidden="true" />
                  Tirar foto
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => galleryInputRef.current?.click()}
                >
                  <ImagePlus size={16} aria-hidden="true" />
                  Escolher da galeria
                </button>
              </div>
            </>
          ) : (
            <>
              {imageUrl && (
                <img
                  src={imageUrl}
                  alt="Foto da nota fiscal escolhida"
                  className="receipt-photo"
                  style={{ transform: `rotate(${rotation}deg)` }}
                />
              )}
              {processing && progress ? (
                <div className="receipt-progress" role="status">
                  <span>{progress.label}</span>
                  <div className="receipt-progress-bar">
                    <div style={{ width: `${Math.round(progress.progress * 100)}%` }} />
                  </div>
                </div>
              ) : (
                <div className="receipt-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setRotation((current) => (current + 90) % 360)}
                  >
                    <RotateCw size={16} aria-hidden="true" />
                    Girar foto
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => cameraInputRef.current?.click()}
                  >
                    <Camera size={16} aria-hidden="true" />
                    Tirar outra foto
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => galleryInputRef.current?.click()}
                  >
                    <ImagePlus size={16} aria-hidden="true" />
                    Escolher da galeria
                  </button>
                  <button type="button" className="primary-button" onClick={() => void readPhoto()}>
                    <ScanLine size={17} aria-hidden="true" />
                    Ler a nota
                  </button>
                </div>
              )}
              <p className="receipt-hint">
                Na primeira leitura, o leitor de notas (cerca de 5 MB) é baixado deste site;
                depois fica salvo no aparelho e lê offline. A foto em si nunca sai daqui.
              </p>
            </>
          )}
        </div>
      )}

      {parsed && (
        <div className="receipt-step">
          <InlineNotice kind="info">
            Confira tudo antes de salvar: a leitura de foto pode errar letras e valores.
            Itens marcados precisam de atenção especial.
          </InlineNotice>
          {duplicatePurchase && (
            <div className="mt-3">
              <InlineNotice kind="error">
                {`Esta nota (mesma chave da NFC-e) já foi lançada em ${duplicatePurchase.purchase.storeNameSnapshot}. Se confirmar de novo, a compra fica duplicada.`}
              </InlineNotice>
            </div>
          )}

          <div className="receipt-grid">
            <FormField label="Supermercado" htmlFor="receipt-store">
              <select
                id="receipt-store"
                className="field-control"
                value={storeChoice}
                onChange={(event) => setStoreChoice(event.target.value)}
              >
                {activeStores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
                <option value="new">Cadastrar novo supermercado…</option>
              </select>
            </FormField>
            {storeChoice === 'new' && (
              <FormField label="Nome do novo supermercado" htmlFor="receipt-new-store">
                <input
                  id="receipt-new-store"
                  className="field-control"
                  value={newStoreName}
                  onChange={(event) => setNewStoreName(event.target.value)}
                  placeholder="Ex.: Mercado do Bairro"
                />
              </FormField>
            )}
            <FormField label="Data e hora da compra" htmlFor="receipt-date">
              <input
                id="receipt-date"
                type="datetime-local"
                className="field-control"
                value={purchasedAt}
                onChange={(event) => setPurchasedAt(event.target.value)}
              />
            </FormField>
            <FormField label="Forma de pagamento (opcional)" htmlFor="receipt-payment">
              <input
                id="receipt-payment"
                className="field-control"
                value={paymentMethod}
                onChange={(event) => setPaymentMethod(event.target.value)}
                placeholder="Ex.: Cartão de débito"
              />
            </FormField>
          </div>

          {rows.length > 0 && (
            <div className="receipt-products-summary">
              <p>
                {matchedRows.length === 0
                  ? 'Nenhum item casou com produtos da sua base'
                  : matchedRows.length === 1
                    ? '1 item casou com um produto da sua base'
                    : `${matchedRows.length} itens casaram com produtos da sua base`}
                {' · '}
                {newRows.length === 0
                  ? 'nenhum produto novo'
                  : newRows.length === 1
                    ? '1 é novo'
                    : `${newRows.length} são novos`}
                .
              </p>
              {newRows.length > 0 && (
                <>
                  <p className="receipt-hint">
                    Produtos novos são cadastrados na sua base ao confirmar, já com o
                    preço deste mercado. Item repetido na nota vira um produto só.
                    Você pode ajustar item a item abaixo.
                  </p>
                  <div className="receipt-actions">
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => setNewRowsChoice('new')}
                      disabled={allNewRegistered}
                    >
                      Cadastrar todos os produtos novos
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => setNewRowsChoice('none')}
                      disabled={allNewSkipped}
                    >
                      Não cadastrar os novos
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="receipt-rows">
            {rows.map((row) => (
              <div key={row.key} className="receipt-row">
                <div className="receipt-row-main">
                  <input
                    className="field-control"
                    aria-label="Nome do item"
                    value={row.description}
                    onChange={(event) => updateRow(row.key, { description: event.target.value })}
                  />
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
                </div>
                {row.needsReview && (
                  <p className="receipt-review-flag">
                    Confira quantidade e preço deste item — a leitura não fechou.
                  </p>
                )}
                <div className="receipt-row-fields">
                  <label>
                    <span>Qtd.</span>
                    <input
                      className="field-control"
                      inputMode="decimal"
                      aria-label={`Quantidade de ${row.description}`}
                      value={row.quantity}
                      onChange={(event) => updateRow(row.key, { quantity: event.target.value })}
                    />
                  </label>
                  <label>
                    <span>Unidade</span>
                    <select
                      className="field-control"
                      aria-label={`Unidade de ${row.description}`}
                      value={row.unit}
                      onChange={(event) =>
                        updateRow(row.key, { unit: event.target.value as PlannedUnit })
                      }
                    >
                      {unitOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Preço {row.unit === 'kg' ? 'do kg' : 'unitário'}</span>
                    <input
                      className="field-control"
                      inputMode="decimal"
                      aria-label={`Preço de ${row.description}`}
                      value={row.unitPrice}
                      onChange={(event) =>
                        updateRow(row.key, { unitPrice: event.target.value, needsReview: false })
                      }
                      placeholder="0,00"
                    />
                  </label>
                  <div className="receipt-row-total">
                    <span>Total</span>
                    <strong>{formatMoney(rowTotalCents(row))}</strong>
                  </div>
                </div>
                <label className="receipt-row-product">
                  <span>Produto cadastrado</span>
                  <select
                    className="field-control"
                    aria-label={`Produto de ${row.description}`}
                    value={row.productChoice}
                    onChange={(event) =>
                      updateRow(row.key, { productChoice: event.target.value })
                    }
                  >
                    {activeProducts.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name}
                        {product.brand ? ` — ${product.brand}` : ''}
                      </option>
                    ))}
                    <option value="new">Cadastrar como produto novo</option>
                    <option value="none">Não cadastrar (só nesta compra)</option>
                  </select>
                  {row.productChoice === 'new' && (
                    <small className="receipt-product-note">
                      Novo na sua base — será cadastrado ao confirmar.
                    </small>
                  )}
                  {row.productChoice === 'none' && (
                    <small className="receipt-product-note">
                      Só nesta compra — não entra na sua base.
                    </small>
                  )}
                </label>
              </div>
            ))}
          </div>

          <button type="button" className="secondary-button" onClick={addRow}>
            <Plus size={16} aria-hidden="true" />
            Adicionar item que faltou
          </button>

          <div className="receipt-grid">
            <FormField label="Desconto da nota (R$)" htmlFor="receipt-discount">
              <input
                id="receipt-discount"
                className="field-control"
                inputMode="decimal"
                value={discount}
                onChange={(event) => setDiscount(event.target.value)}
                placeholder="0,00"
              />
            </FormField>
            <FormField label="Total impresso na nota (R$)" htmlFor="receipt-total">
              <input
                id="receipt-total"
                className="field-control"
                inputMode="decimal"
                value={receiptTotal}
                onChange={(event) => setReceiptTotal(event.target.value)}
                placeholder="Confira na nota"
              />
            </FormField>
          </div>

          {divergenceCents !== undefined && divergenceCents !== 0 && (
            <InlineNotice kind="error">
              {`A soma dos itens (${formatMoney(finalTotalCents)}) não bate com o total da nota (${formatMoney(receiptTotalCents ?? 0)}): diferença de ${formatMoney(Math.abs(divergenceCents))}. Provavelmente faltou item ou algum valor foi lido errado — confira antes de salvar.`}
            </InlineNotice>
          )}
          {divergenceCents === 0 && (
            <InlineNotice kind="success">
              A soma dos itens bate com o total da nota. 
            </InlineNotice>
          )}

          <label className="purchase-option">
            <input
              type="checkbox"
              checked={recordPrices}
              onChange={(event) => setRecordPrices(event.target.checked)}
            />
            <span>
              <strong>Salvar preços como observação</strong>
              <small>
                Os preços pagos entram no comparador para este supermercado. Observação de
                preço não é gasto — o gasto é esta compra.
              </small>
            </span>
          </label>

          <div className="purchase-footer">
            <div className="purchase-total-bar">
              <span>
                {rows.length} {rows.length === 1 ? 'item' : 'itens'}
                {discountCents > 0 ? ` · desconto de ${formatMoney(discountCents)}` : ''}
              </span>
              <strong>Total: {formatMoney(finalTotalCents)}</strong>
            </div>
            <div className="modal-actions">
              <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>
                Cancelar
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => void confirm()}
                disabled={saving}
              >
                {saving ? 'Salvando...' : `Confirmar compra · ${formatMoney(finalTotalCents)}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}

export default ReceiptImport
