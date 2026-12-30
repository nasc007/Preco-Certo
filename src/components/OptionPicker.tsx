import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'

export interface PickerOption {
  value: string
  title: string
  subtitle?: string
}

export interface PickerGroup {
  label: string
  options: PickerOption[]
}

interface OptionPickerProps {
  label: string
  value: string
  placeholder: string
  groups: PickerGroup[]
  onChange: (value: string) => void
  disabled?: boolean
  /** Rótulo da opção de limpar a seleção; sem ele, não dá para limpar. */
  clearLabel?: string
}

/**
 * Seletor próprio do app (bottom sheet), no lugar do <select> nativo do
 * Android — que destoa do visual, com texto enorme e grupos sem estilo.
 * Grupos viram seções com título; cada opção é um cartão tocável com título,
 * linha secundária e marca clara do selecionado.
 */
function OptionPicker({
  label,
  value,
  placeholder,
  groups,
  onChange,
  disabled = false,
  clearLabel,
}: OptionPickerProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const titleId = useId()

  const allOptions = groups.flatMap((group) => group.options)
  const selected = allOptions.find((option) => option.value === value)
  const hasOptions = allOptions.length > 0

  const close = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  const choose = (nextValue: string) => {
    onChange(nextValue)
    close()
  }

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Foco vai para a opção selecionada (ou a primeira), para teclado/leitor.
    const panel = panelRef.current
    const target =
      panel?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') ??
      panel?.querySelector<HTMLElement>('[role="option"]') ??
      panel?.querySelector<HTMLElement>('.option-picker-close')
    target?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const handleListKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const options = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [],
    )
    const current = options.indexOf(document.activeElement as HTMLElement)
    if (current < 0) return
    event.preventDefault()
    const next =
      event.key === 'ArrowDown'
        ? options[Math.min(current + 1, options.length - 1)]
        : options[Math.max(current - 1, 0)]
    next?.focus()
  }

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className="option-picker-trigger"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${selected ? selected.title : placeholder}`}
        onClick={() => setOpen(true)}
      >
        <span className="option-picker-trigger-text">
          <strong className={selected ? '' : 'option-picker-placeholder'}>
            {selected ? selected.title : placeholder}
          </strong>
          {selected?.subtitle && <small>{selected.subtitle}</small>}
        </span>
        <ChevronDown size={18} aria-hidden="true" />
      </button>

      {open && (
        <div className="option-picker-backdrop" role="presentation">
          <button
            type="button"
            className="option-picker-dismiss"
            aria-label="Fechar seletor tocando fora"
            onClick={close}
          />
          <section
            ref={panelRef}
            className="option-picker-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
          >
            <header className="option-picker-header">
              <h2 id={titleId}>{label}</h2>
              <button
                type="button"
                className="icon-button option-picker-close"
                aria-label="Fechar seletor"
                onClick={close}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div className="option-picker-list" onKeyDown={handleListKeyDown}>
              {clearLabel && value && (
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="option-picker-option option-picker-clear"
                  onClick={() => choose('')}
                >
                  <span className="option-picker-option-text">
                    <strong>{clearLabel}</strong>
                  </span>
                </button>
              )}
              {!hasOptions ? (
                <p className="option-picker-empty">Nenhuma opção disponível ainda.</p>
              ) : (
                groups
                  .filter((group) => group.options.length > 0)
                  .map((group) => (
                    <div
                      key={group.label}
                      role="group"
                      aria-label={group.label}
                      className="option-picker-group"
                    >
                      {groups.filter((candidate) => candidate.options.length > 0).length > 1 && (
                        <h3>{group.label}</h3>
                      )}
                      {group.options.map((option) => {
                        const isSelected = option.value === value
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            className={`option-picker-option${isSelected ? ' option-picker-option-selected' : ''}`}
                            onClick={() => choose(option.value)}
                          >
                            <span className="option-picker-option-text">
                              <strong>{option.title}</strong>
                              {option.subtitle && <small>{option.subtitle}</small>}
                            </span>
                            {isSelected && (
                              <span className="option-picker-check" aria-hidden="true">
                                <Check size={15} />
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  ))
              )}
            </div>
          </section>
        </div>
      )}
    </>
  )
}

export default OptionPicker
