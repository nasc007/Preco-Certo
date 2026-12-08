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
            Seus dados ficam neste dispositivo
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Produtos, apresentações, categorias e supermercados são salvos localmente no navegador.
            Não há conta, servidor externo ou sincronização entre dispositivos.
          </p>
          <p className="mt-4 rounded-xl bg-[#f5f6f2] px-4 py-3 text-xs leading-5 text-muted">
            Limpar os dados do navegador ou trocar de perfil/dispositivo pode remover esses registros.
            Backup e restauração ainda serão adicionados em uma próxima etapa.
          </p>
        </div>
      </section>
    </>
  )
}

export default SettingsPage
