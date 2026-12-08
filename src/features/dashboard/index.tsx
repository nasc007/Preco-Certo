import {
  ArrowUpRight,
  ChartColumn,
  ClipboardList,
  Package,
  Scale,
  ShoppingBasket,
  Sparkles,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import type { PageId } from '../../app/navigation'

interface DashboardPageProps {
  onNavigate: (page: PageId) => void
}

const summaryItems = [
  { label: 'Compras realizadas', icon: ShoppingBasket },
  { label: 'Gastos registrados', icon: ChartColumn },
  { label: 'Listas em andamento', icon: ClipboardList },
  { label: 'Preços observados', icon: Scale },
]

const shortcuts: { title: string; description: string; page: PageId; icon: typeof ClipboardList }[] = [
  {
    title: 'Organize uma lista',
    description: 'Planeje o que você quer encontrar na próxima compra.',
    page: 'lists',
    icon: ClipboardList,
  },
  {
    title: 'Conheça seus produtos',
    description: 'Prepare seu catálogo para acompanhar diferentes apresentações.',
    page: 'products',
    icon: Package,
  },
  {
    title: 'Compare mercados',
    description: 'Veja onde a comparação de preços vai ajudar a economizar.',
    page: 'comparator',
    icon: Scale,
  },
]

function DashboardPage({ onNavigate }: DashboardPageProps) {
  return (
    <>
      <PageHeader
        title="Seu painel de compras"
        description="Um lugar para organizar suas listas, observar preços e entender seus gastos."
      />

      <section className="dashboard-hero relative overflow-hidden rounded-[28px] bg-leaf px-5 py-7 text-white sm:px-8 sm:py-7 lg:px-10 lg:py-10">
        <div className="hero-glow hero-glow-one" aria-hidden="true" />
        <div className="hero-glow hero-glow-two" aria-hidden="true" />
        <div className="relative z-10 max-w-[620px]">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#e2f1bd]">
            <Sparkles size={13} aria-hidden="true" />
            Mais clareza a cada compra
          </span>
          <h2 className="mt-5 max-w-lg text-[26px] font-extrabold leading-[1.13] tracking-[-0.045em] sm:text-[34px]">
            Boas escolhas começam com um bom planejamento.
          </h2>
          <p className="mt-3 max-w-md text-sm leading-6 text-white/75">
            Suas listas, preços e compras terão um espaço organizado — sem precisar criar uma conta.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('lists')}
            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-lime px-4 py-2.5 text-sm font-extrabold text-ink transition hover:bg-[#e2f887] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Ver minhas listas
            <ArrowUpRight size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="hero-illustration" aria-hidden="true">
          <div className="hero-illustration-ring" />
          <div className="hero-basket">
            <ShoppingBasket size={78} strokeWidth={1.2} />
            <span className="hero-produce hero-produce-one" />
            <span className="hero-produce hero-produce-two" />
            <span className="hero-produce hero-produce-three" />
          </div>
          <span className="hero-spark hero-spark-one">✦</span>
          <span className="hero-spark hero-spark-two">✳</span>
        </div>
      </section>

      <section className="mt-6" aria-labelledby="overview-title">
        <div className="mb-3 flex items-end justify-between gap-4">
          <div>
            <p className="section-kicker">VISÃO GERAL</p>
            <h2 id="overview-title" className="mt-1 text-lg font-extrabold tracking-[-0.035em] text-ink">
              Seus números, de relance
            </h2>
          </div>
          <span className="hidden text-xs font-medium text-muted sm:block">Aguardando seus registros</span>
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {summaryItems.map(({ label, icon: Icon }, index) => (
            <article key={label} className="summary-card">
              <span className={`summary-icon summary-icon-${index + 1}`}>
                <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
              </span>
              <p className="mt-4 text-[11px] font-semibold leading-4 text-muted sm:text-xs">{label}</p>
              <p className="mt-1 text-lg font-extrabold tracking-[-0.04em] text-ink">Ainda sem registros</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-9" aria-labelledby="shortcuts-title">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <p className="section-kicker">COMECE POR AQUI</p>
            <h2 id="shortcuts-title" className="mt-1 text-lg font-extrabold tracking-[-0.035em] text-ink">
              Explore seu espaço
            </h2>
          </div>
          <span className="hidden items-center gap-1 text-xs font-semibold text-muted sm:inline-flex">
            Escolha uma área <ArrowUpRight size={14} aria-hidden="true" />
          </span>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {shortcuts.map(({ title, description, page, icon: Icon }) => (
            <button
              key={page}
              type="button"
              onClick={() => onNavigate(page)}
              className="shortcut-card group text-left"
            >
              <span className="shortcut-icon">
                <Icon size={20} strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span className="mt-5 flex items-center justify-between gap-2">
                <span className="font-extrabold tracking-[-0.025em] text-ink">{title}</span>
                <ArrowUpRight size={16} className="text-muted transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-leaf" aria-hidden="true" />
              </span>
              <span className="mt-2 block text-xs leading-5 text-muted">{description}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="mt-8 flex items-start gap-3 rounded-2xl border border-[#e5eadc] bg-[#f1f5e9] p-4 sm:items-center">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-leaf">
          <Sparkles size={17} aria-hidden="true" />
        </span>
        <p className="text-xs leading-5 text-[#526258]">
          Esta é a estrutura inicial do aplicativo. As telas estão prontas para receber seus dados nas próximas etapas.
        </p>
      </div>
    </>
  )
}

export default DashboardPage
