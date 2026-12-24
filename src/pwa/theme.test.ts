import { describe, expect, it } from 'vitest'
import {
  THEME_PREFERENCE_KEY,
  loadThemePreference,
  parseThemePreference,
  resetThemePreference,
  resolveTheme,
  saveThemePreference,
} from './theme'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
    removeItem: (key: string) => {
      data.delete(key)
    },
    data,
  }
}

describe('resolveTheme', () => {
  it('claro e escuro vencem o tema do aparelho', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('light', false)).toBe('light')
    expect(resolveTheme('dark', true)).toBe('dark')
    expect(resolveTheme('dark', false)).toBe('dark')
  })

  it('automático segue o aparelho e reage à troca do sistema', () => {
    expect(resolveTheme('auto', true)).toBe('dark')
    expect(resolveTheme('auto', false)).toBe('light')
  })
})

describe('preferência salva', () => {
  it('padrão de quem nunca escolheu é automático', () => {
    expect(loadThemePreference(memoryStorage())).toBe('auto')
    expect(parseThemePreference(null)).toBe('auto')
    expect(parseThemePreference('qualquer-coisa')).toBe('auto')
  })

  it('salva e relê a escolha neste aparelho', () => {
    const storage = memoryStorage()
    saveThemePreference('dark', storage)
    expect(storage.data.get(THEME_PREFERENCE_KEY)).toBe('dark')
    expect(loadThemePreference(storage)).toBe('dark')
    saveThemePreference('light', storage)
    expect(loadThemePreference(storage)).toBe('light')
  })

  it('apagar os dados remove a preferência e volta ao automático', () => {
    const storage = memoryStorage({ [THEME_PREFERENCE_KEY]: 'dark' })
    resetThemePreference(storage)
    expect(storage.data.has(THEME_PREFERENCE_KEY)).toBe(false)
    expect(loadThemePreference(storage)).toBe('auto')
  })

  it('armazenamento bloqueado não quebra: cai para automático', () => {
    const broken = {
      getItem: () => {
        throw new Error('bloqueado')
      },
      setItem: () => {
        throw new Error('bloqueado')
      },
    }
    expect(loadThemePreference(broken)).toBe('auto')
    expect(() => saveThemePreference('dark', broken)).not.toThrow()
    expect(loadThemePreference(null)).toBe('auto')
  })
})
