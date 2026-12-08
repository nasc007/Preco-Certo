import { ShieldCheck } from 'lucide-react'
import PageHeader from '../../components/PageHeader'

function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Configurações"
        description="Preferências do aplicativo e informações importantes sobre seus dados."
      />
      <section className="settings-card">
        <span className="settings-icon">
          <ShieldCheck size={21} aria-hidden="true" />
        </span>
        <div className="max-w-2xl">
          <p className="section-kicker">PRIVACIDADE E DADOS</p>
          <h2 className="mt-2 text-lg font-extrabold tracking-[-0.035em] text-ink">
            Sem cadastro ou sincronização
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            A primeira versão está sendo planejada para manter os dados no dispositivo. Banco local,
            backup e lembretes serão implementados nas etapas correspondentes.
          </p>
          <p className="mt-4 rounded-xl bg-[#f5f6f2] px-4 py-3 text-xs leading-5 text-muted">
            Até esses recursos estarem prontos, esta tela é apenas informativa. Nenhuma preferência
            ou dado de compra é salvo nesta etapa visual.
          </p>
        </div>
      </section>
    </>
  )
}

export default SettingsPage
