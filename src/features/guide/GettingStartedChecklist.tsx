import { useState } from 'react'
import { ArrowRight, Check, CircleHelp, X } from 'lucide-react'
import type { PageId } from '../../app/navigation'
import {
  dismissChecklist,
  gettingStartedSteps,
  isChecklistDismissed,
  shouldShowChecklist,
  type GettingStartedData,
} from './getting-started'
import GettingStartedGuide from './GettingStartedGuide'

interface GettingStartedChecklistProps {
  data: GettingStartedData
  onNavigate: (page: PageId) => void
}

function GettingStartedChecklist({ data, onNavigate }: GettingStartedChecklistProps) {
  const [dismissed, setDismissed] = useState(() => isChecklistDismissed())
  const [showGuide, setShowGuide] = useState(false)

  if (!shouldShowChecklist(data, dismissed)) return null
  const steps = gettingStartedSteps(data)
  const doneCount = steps.filter((step) => step.done).length

  return (
    <section className="checklist-card" aria-labelledby="checklist-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="section-kicker">PRIMEIROS PASSOS</p>
          <h2 id="checklist-title" className="mt-1 text-lg font-extrabold tracking-[-0.035em] text-ink">
            Vamos começar? ({doneCount} de {steps.length})
          </h2>
          <p className="mt-1 text-sm leading-6 text-muted">
            Faça um passo de cada vez. Este cartão some quando você terminar.
          </p>
        </div>
        <button
          type="button"
          className="icon-button shrink-0"
          aria-label="Esconder primeiros passos"
          onClick={() => {
            dismissChecklist()
            setDismissed(true)
          }}
        >
          <X size={17} aria-hidden="true" />
        </button>
      </div>

      <ul className="checklist-steps">
        {steps.map((step) => (
          <li key={step.id} className={step.done ? 'checklist-step-done' : ''}>
            <span className="checklist-step-check" aria-hidden="true">
              {step.done ? <Check size={15} /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <strong>{step.title}</strong>
              <small>{step.done ? 'Feito!' : step.description}</small>
            </span>
            {!step.done && (
              <button
                type="button"
                className="secondary-button checklist-step-action"
                onClick={() => onNavigate(step.page)}
              >
                {step.actionLabel}
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>

      <button
        type="button"
        className="checklist-guide-link"
        onClick={() => setShowGuide(true)}
      >
        <CircleHelp size={16} aria-hidden="true" />
        Ver o guia “Como começar”, passo a passo
      </button>

      {showGuide && (
        <GettingStartedGuide onClose={() => setShowGuide(false)} onNavigate={onNavigate} />
      )}
    </section>
  )
}

export default GettingStartedChecklist
