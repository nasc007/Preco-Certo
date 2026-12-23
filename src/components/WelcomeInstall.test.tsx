// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WELCOME_DISMISSED_KEY } from '../pwa/welcome'

const installed = vi.fn(() => false)
const installAvailable = vi.fn(() => false)
const promptInstall = vi.fn(async () => true)

vi.mock('../pwa/install-prompt', () => ({
  canInstall: () => installAvailable(),
  isInstalledApp: () => installed(),
  promptInstall: () => promptInstall(),
  subscribeInstallPrompt: () => () => {},
}))

import WelcomeInstall from './WelcomeInstall'

afterEach(() => cleanup())

beforeEach(() => {
  window.localStorage.clear()
  installed.mockReturnValue(false)
  installAvailable.mockReturnValue(false)
  promptInstall.mockResolvedValue(true)
})

describe('WelcomeInstall', () => {
  it('mostra o aviso na primeira abertura no navegador, com os passos da plataforma', () => {
    render(<WelcomeInstall />)
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByText(/Instale o Preço Certo e abra pelo ícone/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /continuar no navegador/ })).toBeTruthy()
    // Sem prompt nativo, não há botão "Instalar agora".
    expect(screen.queryByRole('button', { name: /Instalar agora/ })).toBeNull()
  })

  it('dispensar grava a preferência e não mostra de novo', () => {
    const { unmount } = render(<WelcomeInstall />)
    fireEvent.click(screen.getByRole('button', { name: /continuar no navegador/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(window.localStorage.getItem(WELCOME_DISMISSED_KEY)).toBe('1')
    unmount()
    render(<WelcomeInstall />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('não mostra rodando como app instalado (standalone)', () => {
    installed.mockReturnValue(true)
    render(<WelcomeInstall />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('com prompt nativo, "Instalar agora" instala e orienta a abrir pelo ícone', async () => {
    installAvailable.mockReturnValue(true)
    render(<WelcomeInstall />)
    fireEvent.click(screen.getByRole('button', { name: /Instalar agora/ }))
    expect(promptInstall).toHaveBeenCalledTimes(1)
    expect(await screen.findByText(/Aplicativo instalado!/)).toBeTruthy()
    expect(screen.getByText(/abra o/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Entendi' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(window.localStorage.getItem(WELCOME_DISMISSED_KEY)).toBe('1')
  })
})
