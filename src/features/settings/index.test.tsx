// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const eraseAllData = vi.fn(async () => {})
const exportBackup = vi.fn(async () => ({
  format: 'preco-certo.backup',
  version: 1,
  schemaVersion: 5,
  exportedAt: '2026-12-24T13:00:00.000Z',
  data: {},
}))

vi.mock('../../app/container', () => ({
  backupService: {
    eraseAllData: () => eraseAllData(),
    exportBackup: () => exportBackup(),
    restoreBackup: vi.fn(),
  },
}))

vi.mock('../../pwa/install-prompt', () => ({
  canInstall: () => false,
  isInstalledApp: () => true,
  promptInstall: vi.fn(async () => false),
  subscribeInstallPrompt: () => () => {},
}))

import SettingsPage from './index'

afterEach(() => cleanup())

beforeEach(() => {
  eraseAllData.mockClear()
  exportBackup.mockClear()
  window.localStorage.clear()
})

describe('SettingsPage — privacidade e LGPD', () => {
  it('abre o aviso completo e só apaga tudo depois da confirmação', async () => {
    window.localStorage.setItem('preco-certo:theme', 'dark')
    window.localStorage.setItem('preco-certo:tip-dismissed:test', '1')
    window.localStorage.setItem('outro-app:preferencia', 'manter')

    render(<SettingsPage onNavigate={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /Ler privacidade e LGPD/ }))
    expect(screen.getByRole('heading', { name: 'Seus direitos e como exercê-los' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Baixar meus dados \(backup\)/ })).toBeTruthy()

    fireEvent.click(
      screen.getByRole('button', { name: /Apagar todos os dados deste aparelho/ }),
    )
    expect(eraseAllData).not.toHaveBeenCalled()
    expect(screen.getByText(/Essa ação não pode ser desfeita/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Sim, apagar tudo/ }))

    expect(await screen.findByText(/Todos os dados deste aparelho foram apagados/)).toBeTruthy()
    expect(eraseAllData).toHaveBeenCalledTimes(1)
    expect(window.localStorage.getItem('preco-certo:theme')).toBeNull()
    expect(window.localStorage.getItem('preco-certo:tip-dismissed:test')).toBeNull()
    expect(window.localStorage.getItem('outro-app:preferencia')).toBe('manter')
  })
})
