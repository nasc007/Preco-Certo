import type { LucideIcon } from 'lucide-react'

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  className?: string
  /** Botão com o próximo passo, para a pessoa não ficar sem saber o que fazer. */
  action?: { label: string; onClick: () => void }
}

function EmptyState({ icon: Icon, title, description, className = '', action }: EmptyStateProps) {
  return (
    <section
      className={`empty-state-card ${className}`}
      aria-label="Nenhum registro disponível"
    >
      <div className="empty-art" aria-hidden="true">
        <span className="empty-art-orbit empty-art-orbit-one" />
        <span className="empty-art-orbit empty-art-orbit-two" />
        <span className="empty-art-icon">
          <Icon size={28} strokeWidth={1.7} />
        </span>
        <span className="empty-art-spark empty-art-spark-one" />
        <span className="empty-art-spark empty-art-spark-two" />
      </div>
      <div className="max-w-md">
        <h2 className="text-base font-bold tracking-[-0.02em] text-ink">{title}</h2>
        <p className="mt-2 text-sm leading-6 text-muted">{description}</p>
        {action && (
          <button type="button" className="primary-button mt-4" onClick={action.onClick}>
            {action.label}
          </button>
        )}
      </div>
    </section>
  )
}

export default EmptyState
