import { useState, type ReactNode } from 'react'
import { Lightbulb, X } from 'lucide-react'

/**
 * Dica curta no ponto de dúvida. Dispensável e não repete: ao fechar,
 * grava a dispensa neste navegador e não aparece de novo.
 */
export function tipDismissedKey(id: string): string {
  return `preco-certo:tip-dismissed:${id}`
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

export function isTipDismissed(
  id: string,
  storage: KeyValueStorage | null = defaultStorage(),
): boolean {
  try {
    return storage?.getItem(tipDismissedKey(id)) === '1'
  } catch {
    return false
  }
}

export function dismissTip(id: string, storage: KeyValueStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(tipDismissedKey(id), '1')
  } catch {
    // Sem armazenamento, a dica pode voltar — nunca quebrar o app.
  }
}

interface TipProps {
  id: string
  children: ReactNode
}

function Tip({ id, children }: TipProps) {
  const [dismissed, setDismissed] = useState(() => isTipDismissed(id))
  if (dismissed) return null
  return (
    <div className="tip-card" role="note">
      <Lightbulb size={17} aria-hidden="true" className="tip-icon" />
      <p className="flex-1">{children}</p>
      <button
        type="button"
        className="tip-dismiss"
        aria-label="Fechar dica"
        onClick={() => {
          dismissTip(id)
          setDismissed(true)
        }}
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  )
}

export default Tip
