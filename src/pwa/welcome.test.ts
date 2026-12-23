import { describe, expect, it } from 'vitest'
import {
  WELCOME_DISMISSED_KEY,
  detectInstallPlatform,
  dismissWelcome,
  isWelcomeDismissed,
  shouldShowWelcome,
} from './welcome'

describe('shouldShowWelcome', () => {
  it('mostra na primeira abertura no navegador', () => {
    expect(shouldShowWelcome({ installed: false, dismissed: false })).toBe(true)
  })

  it('não mostra rodando como app instalado (standalone)', () => {
    expect(shouldShowWelcome({ installed: true, dismissed: false })).toBe(false)
    expect(shouldShowWelcome({ installed: true, dismissed: true })).toBe(false)
  })

  it('não mostra de novo depois de dispensado', () => {
    expect(shouldShowWelcome({ installed: false, dismissed: true })).toBe(false)
  })
})

describe('detectInstallPlatform', () => {
  it('detecta Android', () => {
    expect(
      detectInstallPlatform(
        'Mozilla/5.0 (Linux; Android 14; SM-S926B) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36',
      ),
    ).toBe('android')
  })

  it('detecta iPhone e iPad (inclusive iPad que se apresenta como Mac)', () => {
    expect(detectInstallPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe(
      'ios',
    )
    expect(
      detectInstallPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 5),
    ).toBe('ios')
  })

  it('detecta desktop e cai para genérico quando não reconhece', () => {
    expect(detectInstallPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130')).toBe(
      'desktop',
    )
    expect(
      detectInstallPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 0),
    ).toBe('desktop')
    expect(detectInstallPlatform('AlgumNavegadorDesconhecido/1.0')).toBe('generic')
  })
})

describe('dispensa persistente', () => {
  it('grava e lê a dispensa no armazenamento', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    }
    expect(isWelcomeDismissed(storage)).toBe(false)
    dismissWelcome(storage)
    expect(store.get(WELCOME_DISMISSED_KEY)).toBe('1')
    expect(isWelcomeDismissed(storage)).toBe(true)
  })

  it('não quebra sem armazenamento ou com armazenamento que lança erro', () => {
    expect(isWelcomeDismissed(null)).toBe(false)
    expect(() => dismissWelcome(null)).not.toThrow()
    const broken = {
      getItem: () => {
        throw new Error('bloqueado')
      },
      setItem: () => {
        throw new Error('bloqueado')
      },
    }
    expect(isWelcomeDismissed(broken)).toBe(false)
    expect(() => dismissWelcome(broken)).not.toThrow()
  })
})
