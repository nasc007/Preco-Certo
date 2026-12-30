import { extractNfceKey } from '../../domain/services/receipt-parser'

/**
 * OCR da foto da nota, 100% no aparelho (Tesseract.js + português).
 *
 * - A biblioteca só é carregada quando a pessoa usa o recurso
 *   (import dinâmico) e os arquivos do OCR (worker, núcleo WASM e
 *   idioma) são servidos pelo próprio site em `ocr/` — gerados no
 *   build a partir das dependências, sem CDN e sem API paga.
 * - A foto nunca sai do aparelho e não é guardada: ela é lida em
 *   memória e descartada ao fechar a tela.
 * - Na primeira leitura é preciso internet para baixar os arquivos do
 *   OCR (cerca de 5 MB); depois o service worker os mantém em cache e
 *   a leitura funciona offline.
 */

export interface ReceiptOcrProgress {
  /** 0 a 1. */
  progress: number
  label: string
}

export interface ReceiptOcrResult {
  text: string
  confidence: number
  nfceKey?: string
}

function ocrAssetUrl(path: string): string {
  return new URL(`ocr/${path}`, document.baseURI).href
}

/**
 * Prepara a foto para o OCR. Sem rotação, usa o arquivo original:
 * testes com cupom real mostraram que filtrar (cinza/contraste) no
 * canvas piora a leitura do Tesseract em vez de ajudar. Com rotação,
 * só gira, sem filtro.
 */
async function preprocessImage(file: File, rotation: number): Promise<Blob> {
  if (rotation % 360 === 0) return file
  const bitmap = await createImageBitmap(file)
  const rotated = rotation % 180 !== 0
  const width = rotated ? bitmap.height : bitmap.width
  const height = rotated ? bitmap.width : bitmap.height
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Não foi possível preparar a foto neste aparelho.')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.translate(width / 2, height / 2)
  context.rotate((rotation * Math.PI) / 180)
  context.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2)
  bitmap.close()
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Não foi possível preparar a foto.'))),
      'image/jpeg',
      0.92,
    )
  })
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmap): Promise<Array<{ rawValue?: string }>>
}

/** Lê o QR code da NFC-e quando o aparelho oferece BarcodeDetector. */
async function readQrNfceKey(file: File): Promise<string | undefined> {
  const Detector = (
    window as unknown as {
      BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike
    }
  ).BarcodeDetector
  if (!Detector) return undefined
  try {
    const bitmap = await createImageBitmap(file)
    try {
      const codes = await new Detector({ formats: ['qr_code'] }).detect(bitmap)
      for (const code of codes) {
        const key = code.rawValue ? extractNfceKey(code.rawValue) : undefined
        if (key) return key
      }
      return undefined
    } finally {
      bitmap.close()
    }
  } catch {
    return undefined
  }
}

const STATUS_LABELS: Record<string, string> = {
  'loading tesseract core': 'Carregando o leitor de notas…',
  'initializing tesseract': 'Preparando o leitor…',
  'loading language traineddata': 'Baixando o idioma português (só na primeira vez)…',
  'initializing api': 'Preparando a leitura…',
  'recognizing text': 'Lendo a nota…',
}

export async function recognizeReceiptPhoto(
  file: File,
  rotation: number,
  onProgress: (progress: ReceiptOcrProgress) => void,
): Promise<ReceiptOcrResult> {
  onProgress({ progress: 0.02, label: 'Preparando a foto…' })
  const [image, nfceKey] = await Promise.all([
    preprocessImage(file, rotation),
    readQrNfceKey(file),
  ])

  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('por', 1, {
    workerPath: ocrAssetUrl('worker.min.js'),
    corePath: ocrAssetUrl('core'),
    langPath: ocrAssetUrl('lang'),
    gzip: true,
    cacheMethod: 'none',
    logger: (message) => {
      const label = STATUS_LABELS[message.status] ?? 'Lendo a nota…'
      const progress =
        message.status === 'recognizing text'
          ? 0.35 + message.progress * 0.65
          : Math.min(0.35, 0.05 + message.progress * 0.3)
      onProgress({ progress, label })
    },
  })
  try {
    await worker.setParameters({
      // Coluna única: o cupom é uma coluna estreita de texto.
      tessedit_pageseg_mode: '4' as never,
      user_defined_dpi: '300',
    })
    const { data } = await worker.recognize(image)
    onProgress({ progress: 1, label: 'Leitura concluída.' })
    return {
      text: data.text,
      confidence: data.confidence,
      ...(nfceKey ?? extractNfceKey(data.text)
        ? { nfceKey: nfceKey ?? extractNfceKey(data.text) }
        : {}),
    }
  } finally {
    await worker.terminate().catch(() => undefined)
  }
}
