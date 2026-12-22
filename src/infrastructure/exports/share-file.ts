import { normalizeSearchText } from '../../domain/validation/catalog'

/**
 * Compartilhamento e download de arquivos gerados localmente (Etapa 5).
 * Usa a Web Share API quando o aparelho suporta compartilhar arquivos
 * (Android/Chrome: WhatsApp, e-mail etc. aparecem no seletor nativo) e cai
 * para download quando não suporta. Nada é enviado sem ação do usuário.
 */

export type ShareOutcome = 'shared' | 'downloaded' | 'copied' | 'cancelled'

export function listFileName(listName: string, extension: string, date = new Date()): string {
  const slug =
    normalizeSearchText(listName)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'lista'
  const day = date.toISOString().slice(0, 10)
  return `lista-${slug}-${day}.${extension}`
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function canShareFiles(file: File): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  )
}

export async function shareOrDownloadFile(
  blob: Blob,
  fileName: string,
  title: string,
): Promise<ShareOutcome> {
  const file = new File([blob], fileName, { type: blob.type })
  if (canShareFiles(file)) {
    try {
      await navigator.share({ title, files: [file] })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
      // Qualquer outra falha do compartilhamento cai para o download.
    }
  }
  downloadBlob(blob, fileName)
  return 'downloaded'
}

export async function shareOrCopyText(text: string, title: string): Promise<ShareOutcome> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return 'copied'
  }
  throw new Error('Compartilhamento não disponível neste navegador.')
}

export async function copyText(text: string): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    throw new Error('Não foi possível copiar neste navegador.')
  }
  await navigator.clipboard.writeText(text)
}
