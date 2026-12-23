import { ArrowRight } from 'lucide-react'
import Modal from '../../components/Modal'
import type { PageId } from '../../app/navigation'

interface GuideStep {
  title: string
  description: string
  actionLabel: string
  page: PageId
}

const steps: GuideStep[] = [
  {
    title: 'Cadastre um supermercado',
    description:
      'Comece pelo mercado onde você costuma comprar. É só o nome — por exemplo, “Mercado do bairro”.',
    actionLabel: 'Cadastrar supermercado',
    page: 'stores',
  },
  {
    title: 'Monte sua lista',
    description:
      'Crie uma lista e adicione o que precisa comprar. Já deixamos produtos comuns prontos (arroz, leite, ovos…); se faltar algum, você pode escrever o item na hora, sem cadastrar antes.',
    actionLabel: 'Criar minha lista',
    page: 'lists',
  },
  {
    title: 'No mercado, marque o que pegou',
    description:
      'Abra a lista e toque em “Iniciar compra”. Para cada item, toque em “Comprei” e coloque o preço que está na prateleira. O que não encontrar, marque “Não achei”. No fim, toque em “Finalizar compra”.',
    actionLabel: 'Ver minhas listas',
    page: 'lists',
  },
  {
    title: 'Veja quanto gastou',
    description:
      'O painel mostra quanto você gastou no mês e o histórico guarda cada compra. Só entra como gasto o que você realmente comprou.',
    actionLabel: 'Ver o histórico',
    page: 'history',
  },
  {
    title: 'Compare preços entre mercados',
    description:
      'Quando anotar o preço de um produto em mercados diferentes, o comparador mostra onde ele sai mais barato. Anotar um preço não é gasto — é só uma anotação para comparar depois.',
    actionLabel: 'Comparar preços',
    page: 'comparator',
  },
]

interface GettingStartedGuideProps {
  onClose: () => void
  onNavigate: (page: PageId) => void
}

function GettingStartedGuide({ onClose, onNavigate }: GettingStartedGuideProps) {
  return (
    <Modal
      title="Como começar"
      description="Cinco passos simples, na ordem. Você pode fazer um de cada vez, sem pressa."
      onClose={onClose}
      width="large"
    >
      <ol className="guide-steps">
        {steps.map((step, index) => (
          <li key={step.title} className="guide-step">
            <span className="guide-step-number" aria-hidden="true">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <h3>{step.title}</h3>
              <p>{step.description}</p>
              <button
                type="button"
                className="secondary-button guide-step-action"
                onClick={() => {
                  onClose()
                  onNavigate(step.page)
                }}
              >
                {step.actionLabel}
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ol>
      <div className="modal-actions">
        <button type="button" className="primary-button" onClick={onClose}>
          Entendi
        </button>
      </div>
    </Modal>
  )
}

export default GettingStartedGuide
