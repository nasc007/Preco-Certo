import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface ModalProps {
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
  width?: 'medium' | 'large'
}

function Modal({ title, description, onClose, children, width = 'medium' }: ModalProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div className="modal-backdrop" role="presentation">
      <button
        type="button"
        className="modal-dismiss"
        aria-label="Fechar janela"
        onClick={onClose}
      />
      <section
        className={`modal-panel ${width === 'large' ? 'modal-panel-large' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        aria-describedby={description ? 'modal-description' : undefined}
      >
        <header className="modal-header">
          <div className="min-w-0">
            <h2 id="modal-title" className="text-lg font-extrabold tracking-[-0.035em] text-ink">
              {title}
            </h2>
            {description && (
              <p id="modal-description" className="mt-1 text-xs leading-5 text-muted">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            className="icon-button shrink-0"
            aria-label="Fechar janela"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        {children}
      </section>
    </div>
  )
}

export default Modal
