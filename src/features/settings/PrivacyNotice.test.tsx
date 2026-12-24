// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import PrivacyNotice, { PRIVACY_CONTACT_URL } from './PrivacyNotice'

afterEach(() => cleanup())

describe('PrivacyNotice', () => {
  it('explica LGPD sem prometer coleta ou rastreamento inexistentes', () => {
    render(<PrivacyNotice />)

    expect(screen.getByText(/Atualizado em 24 de dezembro de 2026/)).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Quais informações ficam no aparelho' })).toBeTruthy()
    expect(screen.getByText(/não há banner de cookies/i)).toBeTruthy()
    expect(screen.getByText(/desenvolvedor não recebe/i)).toBeTruthy()
    expect(screen.getByText(/GitHub pode registrar tecnicamente o endereço IP/i)).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Seus direitos e como exercê-los' })).toBeTruthy()
    expect(screen.getByText(/Apagar todos os dados deste aparelho/)).toBeTruthy()

    const contact = screen.getByRole('link', { name: /canal do projeto no GitHub/i })
    expect(contact.getAttribute('href')).toBe(PRIVACY_CONTACT_URL)
    expect(screen.getByText(/Esse canal é público/i)).toBeTruthy()
  })
})
