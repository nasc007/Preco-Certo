import { normalizeSearchText } from '../../domain/validation/catalog'

/**
 * Compartilhamento e download de arquivos gerados localmente (Etapa 5).
 * Usa a Web Share API quando o aparelho suporta compartilhar arquivos
 * (Android/Chrome: WhatsApp, e-mail etc. aparecem no seletor nativo) e cai
 * para download quando não suporta. Nada é enviado sem ação do usuário.
 *
 * navigator.share e navigator.clipboard só existem em contexto seguro
 * (HTTPS ou localhost). Acessando o app por http://IP-da-rede (ex.: dev
 * server no celular) eles somem, então texto tem fallbacks reais: cópia
 * legada via textarea + execCommand e link direto do WhatsApp (wa.me).
 * Com o app publicado em HTTPS (Etapa 6), o seletor nativo volta a ser
 * o caminho preferido automaticamente.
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

/** True quando o seletor nativo de compartilhamento está disponível. */
export function canShareText(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function'
}

/**
 * Link direto do WhatsApp com o texto já preenchido: abre o app (ou o
 * WhatsApp Web) para a pessoa escolher o contato. Funciona sem Web Share,
 * inclusive em contexto inseguro.
 */
export function whatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

/**
 * Cópia legada com textarea temporário + execCommand('copy'). É o caminho
 * que funciona em contexto inseguro (http://IP-da-rede) no Android/Chrome,
 * onde navigator.clipboard não existe.
 */
function copyTextLegacy(text: string): boolean {
  if (typeof document === 'undefined' || typeof document.execCommand !== 'function') {
    return false
  }
  const previouslyFocused = document.activeElement as HTMLElement | null
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.readOnly = true
  textarea.setAttribute('aria-hidden', 'true')
  // Fora da tela, mas ainda selecionável (display:none quebraria a seleção).
  textarea.style.position = 'fixed'
  textarea.style.top = '0'
  textarea.style.left = '0'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  try {
    textarea.focus()
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    textarea.remove()
    previouslyFocused?.focus?.()
  }
}

export async function copyText(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch {
      // Sem permissão/contexto seguro: tenta o caminho legado abaixo.
    }
  }
  if (copyTextLegacy(text)) return
  throw new Error('Não foi possível copiar automaticamente neste navegador.')
}

export async function shareOrCopyText(text: string, title: string): Promise<ShareOutcome> {
  if (canShareText()) {
    try {
      await navigator.share({ title, text })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
    }
  }
  await copyText(text)
  return 'copied'
}
