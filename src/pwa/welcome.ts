/**
 * Aviso de boas-vindas / primeiro uso.
 *
 * Quem abre o Preço Certo pela primeira vez numa aba do navegador precisa
 * saber que o caminho certo é instalar e abrir pelo ícone na tela inicial:
 * os dados ficam salvos neste aparelho/navegador, e usar sempre pelo ícone
 * evita a sensação de "perdi minhas listas" ao trocar de navegador — além
 * de funcionar offline depois de instalado.
 *
 * Regras de exibição (decisão pura, testável):
 * - rodando como app instalado (standalone): nunca mostra;
 * - pessoa já dispensou neste navegador: não mostra de novo;
 * - primeira abertura no navegador: mostra uma única vez.
 * As instruções de instalação continuam disponíveis em Configurações.
 */
export const WELCOME_DISMISSED_KEY = 'preco-certo:welcome-dismissed'

export type InstallPlatform = 'android' | 'ios' | 'desktop' | 'generic'

export interface WelcomeDecisionInput {
  /** True quando já roda como app instalado (display-mode standalone). */
  installed: boolean
  /** True quando a pessoa já dispensou o aviso neste navegador. */
  dismissed: boolean
}

export function shouldShowWelcome({ installed, dismissed }: WelcomeDecisionInput): boolean {
  return !installed && !dismissed
}

/**
 * Detecta a plataforma só para mostrar os passos de instalação certos.
 * iPad moderno se apresenta como Macintosh; o toque múltiplo o diferencia
 * de um Mac de verdade.
 */
export function detectInstallPlatform(
  userAgent: string,
  maxTouchPoints = 0,
): InstallPlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios'
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  if (/Windows|Macintosh|Mac OS X|Linux|CrOS/i.test(userAgent)) return 'desktop'
  return 'generic'
}

interface KeyValueStorage {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

function defaultStorage(): KeyValueStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function isWelcomeDismissed(storage: KeyValueStorage | null = defaultStorage()): boolean {
  try {
    return storage?.getItem(WELCOME_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

export function dismissWelcome(storage: KeyValueStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(WELCOME_DISMISSED_KEY, '1')
  } catch {
    // Sem armazenamento (ex.: modo privado restrito), o aviso pode voltar
    // na próxima abertura — nunca quebrar o app por causa disso.
  }
}
