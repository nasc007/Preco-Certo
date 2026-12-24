/**
 * Aparência do aplicativo: tema claro, escuro ou automático.
 *
 * A pessoa escolhe em Configurações → Aparência; a escolha fica salva neste
 * aparelho (localStorage) e o padrão de quem nunca escolheu é "Automático",
 * que segue o tema do aparelho (prefers-color-scheme) e reage à troca do
 * sistema sem recarregar.
 *
 * Para não piscar tela clara ao abrir no escuro, um script mínimo no
 * index.html aplica o tema antes da primeira pintura; este módulo mantém a
 * mesma regra em tempo de execução e atualiza o meta theme-color.
 */
export const THEME_PREFERENCE_KEY = 'preco-certo:theme'

export type ThemePreference = 'light' | 'dark' | 'auto'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: '#174438',
  dark: '#0f1512',
}

/** Decisão pura: qual tema mostrar dada a preferência e o tema do aparelho. */
export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (preference === 'light') return 'light'
  if (preference === 'dark') return 'dark'
  return systemPrefersDark ? 'dark' : 'light'
}

export function parseThemePreference(value: string | null | undefined): ThemePreference {
  return value === 'light' || value === 'dark' || value === 'auto' ? value : 'auto'
}

interface KeyValueStorage {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem?: (key: string) => void
}

function defaultStorage(): KeyValueStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function loadThemePreference(
  storage: KeyValueStorage | null = defaultStorage(),
): ThemePreference {
  try {
    return parseThemePreference(storage?.getItem(THEME_PREFERENCE_KEY))
  } catch {
    return 'auto'
  }
}

export function saveThemePreference(
  preference: ThemePreference,
  storage: KeyValueStorage | null = defaultStorage(),
): void {
  try {
    storage?.setItem(THEME_PREFERENCE_KEY, preference)
  } catch {
    // Armazenamento bloqueado (modo privado etc.): o tema vale nesta sessão.
  }
}

export function systemPrefersDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  )
}

/** Aplica o tema resolvido no documento e no meta theme-color. */
export function applyTheme(preference: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(preference, systemPrefersDark())
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved
    document.documentElement.style.colorScheme = resolved
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (meta) meta.content = THEME_COLORS[resolved]
  }
  return resolved
}

let currentPreference: ThemePreference = 'auto'
let listening = false

/**
 * Liga o tema na abertura do app: aplica a preferência salva e, no modo
 * automático, acompanha a troca de tema do aparelho sem recarregar.
 */
export function initTheme(): ThemePreference {
  currentPreference = loadThemePreference()
  applyTheme(currentPreference)
  if (!listening && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    listening = true
    window
      .matchMedia('(prefers-color-scheme: dark)')
      .addEventListener('change', () => applyTheme(currentPreference))
  }
  return currentPreference
}

/** Troca a preferência (Configurações → Aparência), salva e aplica na hora. */
export function setThemePreference(preference: ThemePreference): ResolvedTheme {
  currentPreference = preference
  saveThemePreference(preference)
  return applyTheme(preference)
}

/** Remove a preferência salva e volta ao padrão Automático. */
export function resetThemePreference(
  storage: KeyValueStorage | null = defaultStorage(),
): ResolvedTheme {
  currentPreference = 'auto'
  try {
    storage?.removeItem?.(THEME_PREFERENCE_KEY)
  } catch {
    // Armazenamento bloqueado: o padrão vale nesta sessão.
  }
  return applyTheme('auto')
}
