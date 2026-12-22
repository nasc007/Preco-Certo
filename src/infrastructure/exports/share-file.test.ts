// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  canShareText,
  copyText,
  shareOrCopyText,
  shareOrDownloadFile,
  whatsAppShareUrl,
} from './share-file'

/**
 * Fallbacks de compartilhamento em contexto inseguro (http://IP-da-rede):
 * navigator.share e navigator.clipboard não existem fora de HTTPS/localhost.
 */

function setNavigatorProp(name: string, value: unknown) {
  Object.defineProperty(window.navigator, name, {
    value,
    configurable: true,
    writable: true,
  })
}

afterEach(() => {
  setNavigatorProp('share', undefined)
  setNavigatorProp('canShare', undefined)
  setNavigatorProp('clipboard', undefined)
  document.body.innerHTML = ''
})

describe('whatsAppShareUrl', () => {
  it('codifica acentos, quebras de linha e caracteres especiais', () => {
    const text = 'Lista “Teste 2”\n• Água — 2 pacotes & pão francês\nTotal: R$ 7,00'
    const url = whatsAppShareUrl(text)
    expect(url.startsWith('https://wa.me/?text=')).toBe(true)
    expect(decodeURIComponent(url.slice('https://wa.me/?text='.length))).toBe(text)
    expect(url).not.toContain('\n')
    expect(url).not.toContain('Á')
  })
})

describe('canShareText', () => {
  it('é falso sem navigator.share (contexto inseguro) e verdadeiro com ele', () => {
    setNavigatorProp('share', undefined)
    expect(canShareText()).toBe(false)
    setNavigatorProp('share', vi.fn())
    expect(canShareText()).toBe(true)
  })
})

describe('copyText', () => {
  it('usa navigator.clipboard quando disponível', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    setNavigatorProp('clipboard', { writeText })
    const execCommand = vi.fn()
    document.execCommand = execCommand

    await copyText('Água — 2 pacotes')

    expect(writeText).toHaveBeenCalledWith('Água — 2 pacotes')
    expect(execCommand).not.toHaveBeenCalled()
  })

  it('sem clipboard, copia pelo caminho legado (textarea + execCommand)', async () => {
    setNavigatorProp('clipboard', undefined)
    let copiedValue = ''
    document.execCommand = vi.fn((command: string) => {
      if (command === 'copy') {
        copiedValue = (document.querySelector('textarea') as HTMLTextAreaElement).value
      }
      return true
    })

    await copyText('Pão francês — 1 kg')

    expect(copiedValue).toBe('Pão francês — 1 kg')
    // O textarea temporário é removido depois.
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('se o clipboard rejeitar, cai para o caminho legado', async () => {
    setNavigatorProp('clipboard', {
      writeText: vi.fn().mockRejectedValue(new Error('NotAllowedError')),
    })
    document.execCommand = vi.fn(() => true)

    await expect(copyText('Leite')).resolves.toBeUndefined()
    expect(document.execCommand).toHaveBeenCalledWith('copy')
  })

  it('só falha quando clipboard e caminho legado falham', async () => {
    setNavigatorProp('clipboard', undefined)
    document.execCommand = vi.fn(() => false)

    await expect(copyText('Leite')).rejects.toThrow(/copiar automaticamente/)
    expect(document.querySelector('textarea')).toBeNull()
  })
})

describe('shareOrCopyText', () => {
  it('sem Web Share, copia o texto pelo fallback em vez de dar erro', async () => {
    setNavigatorProp('share', undefined)
    setNavigatorProp('clipboard', undefined)
    document.execCommand = vi.fn(() => true)

    await expect(shareOrCopyText('Lista', 'Lista Teste')).resolves.toBe('copied')
  })

  it('com Web Share, usa o seletor nativo', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    setNavigatorProp('share', share)

    await expect(shareOrCopyText('Lista', 'Lista Teste')).resolves.toBe('shared')
    expect(share).toHaveBeenCalledWith({ title: 'Lista Teste', text: 'Lista' })
  })
})

describe('shareOrDownloadFile', () => {
  it('sem Web Share de arquivos, baixa o arquivo', async () => {
    setNavigatorProp('share', undefined)
    setNavigatorProp('canShare', undefined)
    const createObjectURL = vi.fn(() => 'blob:fake')
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = vi.fn()
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined)

    const outcome = await shareOrDownloadFile(
      new Blob(['pdf'], { type: 'application/pdf' }),
      'lista-teste.pdf',
      'Lista Teste',
    )

    expect(outcome).toBe('downloaded')
    expect(createObjectURL).toHaveBeenCalled()
    expect(click).toHaveBeenCalled()
  })
})
