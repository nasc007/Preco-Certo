import { useEffect, useState } from 'react'
import { CheckCircle2, Download } from 'lucide-react'
import Modal from './Modal'
import {
  canInstall,
  isInstalledApp,
  promptInstall,
  subscribeInstallPrompt,
} from '../pwa/install-prompt'
import {
  detectInstallPlatform,
  dismissWelcome,
  isWelcomeDismissed,
  shouldShowWelcome,
  type InstallPlatform,
} from '../pwa/welcome'

const PLATFORM_STEPS: Record<InstallPlatform, string[]> = {
  android: [
    'Toque no menu ⋮ do navegador.',
    'Toque em “Instalar aplicativo” (ou “Adicionar à tela inicial”).',
    'Depois, abra o Preço Certo pelo ícone novo na tela inicial.',
  ],
  ios: [
    'Toque no botão Compartilhar do Safari.',
    'Toque em “Adicionar à Tela de Início”.',
    'Depois, abra o Preço Certo pelo ícone novo na tela inicial.',
  ],
  desktop: [
    'Clique no ícone de instalar na barra de endereço do navegador.',
    'Confirme a instalação.',
    'Depois, abra o Preço Certo pelo ícone criado no computador.',
  ],
  generic: [
    'Procure a opção “Instalar aplicativo” ou “Adicionar à tela inicial” no menu do navegador.',
    'Depois, abra o Preço Certo pelo ícone criado.',
  ],
}

/**
 * Aviso de primeiro uso: aparece uma única vez, só quando o app é aberto
 * numa aba do navegador (não instalado), explicando que é para instalar e
 * abrir pelo ícone. Não bloqueia o uso — dá para continuar no navegador.
 */
function WelcomeInstall() {
  const [visible, setVisible] = useState(() =>
    shouldShowWelcome({ installed: isInstalledApp(), dismissed: isWelcomeDismissed() }),
  )
  const [installAvailable, setInstallAvailable] = useState(canInstall())
  const [justInstalled, setJustInstalled] = useState(false)
  const [platform] = useState<InstallPlatform>(() =>
    detectInstallPlatform(navigator.userAgent, navigator.maxTouchPoints),
  )

  useEffect(() => {
    const unsubscribe = subscribeInstallPrompt(() => setInstallAvailable(canInstall()))
    // Instalou pelo menu do navegador com o aviso aberto: confirma e
    // orienta a abrir pelo ícone, igual ao caminho do botão Instalar.
    const onInstalled = () => setJustInstalled(true)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      unsubscribe()
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (!visible) return null

  function close() {
    dismissWelcome()
    setVisible(false)
  }

  async function handleInstall() {
    const accepted = await promptInstall()
    if (accepted) setJustInstalled(true)
  }

  return (
    <Modal
      title="Bem-vindo ao Preço Certo"
      description="Antes de começar, um passo importante:"
      onClose={close}
    >
      <div className="welcome-body">
        <img
          className="welcome-icon"
          src={`${import.meta.env.BASE_URL}icons/icon-192.png`}
          alt=""
          width={72}
          height={72}
        />
        {justInstalled ? (
          <>
            <p className="welcome-lead">
              <CheckCircle2 size={18} aria-hidden="true" /> Aplicativo instalado!
            </p>
            <p>
              Agora feche esta aba e abra o <strong>Preço Certo pelo ícone na tela inicial</strong>{' '}
              para começar a usar. É por lá que suas listas e compras vão ficar guardadas.
            </p>
          </>
        ) : (
          <>
            <p className="welcome-lead">
              Instale o Preço Certo e abra pelo ícone na tela inicial para começar a usar.
            </p>
            <p>
              Suas listas, preços e compras ficam salvos <strong>neste aparelho</strong>, sem
              conta e sem servidor. Usando sempre pelo ícone, você não corre o risco de abrir em
              outro navegador e achar que perdeu suas listas. Depois de instalado, funciona até{' '}
              <strong>sem internet</strong>. O aviso completo está em{' '}
              <strong>Configurações → Privacidade e LGPD</strong>.
            </p>
            <ol className="welcome-steps">
              {PLATFORM_STEPS[platform].map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </>
        )}
      </div>
      <div className="welcome-footer">
        <div className="modal-actions">
          {!justInstalled && installAvailable && (
            <button type="button" className="primary-button" onClick={handleInstall}>
              <Download size={16} aria-hidden="true" /> Instalar agora
            </button>
          )}
          <button
            type="button"
            className={justInstalled || !installAvailable ? 'primary-button' : 'secondary-button'}
            onClick={close}
          >
            {justInstalled ? 'Entendi' : 'Entendi, continuar no navegador'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

export default WelcomeInstall
