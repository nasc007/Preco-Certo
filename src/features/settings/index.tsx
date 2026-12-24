import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, CircleHelp, Contrast, Download, FileText, HardDriveDownload, Moon, Share2, ShieldCheck, Smartphone, Sun, Trash2, Upload, X } from 'lucide-react'
import type { PageId } from '../../app/navigation'
import GettingStartedGuide from '../guide/GettingStartedGuide'
import PageHeader from '../../components/PageHeader'
import InlineNotice from '../../components/InlineNotice'
import { backupService } from '../../app/container'
import {
  BACKUP_MAX_BYTES,
  BACKUP_TABLES,
  BACKUP_TABLE_LABELS,
  backupFileName,
  parseBackup,
  summarizeBackup,
  type BackupFile,
  type BackupSummary,
} from '../../application/services/backup-service'
import { downloadBlob, shareOrDownloadFile } from '../../infrastructure/exports/share-file'
import {
  canInstall,
  isInstalledApp,
  promptInstall,
  subscribeInstallPrompt,
} from '../../pwa/install-prompt'
import {
  loadThemePreference,
  resetThemePreference,
  setThemePreference,
  type ThemePreference,
} from '../../pwa/theme'
import PrivacyNotice from './PrivacyNotice'

const THEME_OPTIONS: { value: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Claro', Icon: Sun },
  { value: 'dark', label: 'Escuro', Icon: Moon },
  { value: 'auto', label: 'Automático', Icon: Contrast },
]

const INSTALL_HINT_DISMISSED_KEY = 'preco-certo:install-hint-dismissed'

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso))
}

interface SettingsPageProps {
  onNavigate: (page: PageId) => void
}

function SettingsPage({ onNavigate }: SettingsPageProps) {
  const [showGuide, setShowGuide] = useState(false)
  const [showPrivacy, setShowPrivacy] = useState(false)
  const [confirmErase, setConfirmErase] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(
    null,
  )
  const [busy, setBusy] = useState(false)
  const [pendingRestore, setPendingRestore] = useState<{
    backup: BackupFile
    summary: BackupSummary
    fileName: string
  } | null>(null)
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(() =>
    loadThemePreference(),
  )
  const [installAvailable, setInstallAvailable] = useState(canInstall())
  const [installed, setInstalled] = useState(isInstalledApp())
  const [hintDismissed, setHintDismissed] = useState(
    () => window.localStorage.getItem(INSTALL_HINT_DISMISSED_KEY) === '1',
  )
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(
    () =>
      subscribeInstallPrompt(() => {
        setInstallAvailable(canInstall())
        setInstalled(isInstalledApp())
      }),
    [],
  )

  async function makeBackupBlob(): Promise<{ blob: Blob; fileName: string }> {
    const backup = await backupService.exportBackup()
    return {
      blob: new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
      fileName: backupFileName(new Date(backup.exportedAt)),
    }
  }

  async function handleShareBackup() {
    setBusy(true)
    setNotice(null)
    try {
      const { blob, fileName } = await makeBackupBlob()
      const outcome = await shareOrDownloadFile(blob, fileName, 'Backup do Preço Certo')
      if (outcome === 'shared') {
        setNotice({ kind: 'success', text: 'Backup compartilhado. Guarde o arquivo em lugar seguro.' })
      } else if (outcome === 'downloaded') {
        setNotice({
          kind: 'info',
          text: 'Compartilhamento direto indisponível aqui, então o backup foi baixado para o aparelho. Guarde o arquivo em lugar seguro.',
        })
      }
    } catch {
      setNotice({ kind: 'error', text: 'Não foi possível gerar o backup. Tente de novo.' })
    } finally {
      setBusy(false)
    }
  }

  async function handleDownloadBackup() {
    setBusy(true)
    setNotice(null)
    try {
      const { blob, fileName } = await makeBackupBlob()
      downloadBlob(blob, fileName)
      setNotice({ kind: 'success', text: `Backup baixado (${fileName}). Guarde o arquivo em lugar seguro.` })
    } catch {
      setNotice({ kind: 'error', text: 'Não foi possível gerar o backup. Tente de novo.' })
    } finally {
      setBusy(false)
    }
  }

  async function handleRestoreFile(file: File) {
    setNotice(null)
    setPendingRestore(null)
    if (file.size > BACKUP_MAX_BYTES) {
      setNotice({ kind: 'error', text: 'Este arquivo é grande demais para ser um backup do Preço Certo.' })
      return
    }
    try {
      const text = await file.text()
      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        setNotice({ kind: 'error', text: 'Este arquivo não é um backup válido (conteúdo ilegível).' })
        return
      }
      const backup = parseBackup(parsed)
      setPendingRestore({ backup, summary: summarizeBackup(backup), fileName: file.name })
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Não foi possível ler este backup.',
      })
    }
  }

  async function handleConfirmRestore() {
    if (!pendingRestore) return
    setBusy(true)
    try {
      const summary = await backupService.restoreBackup(pendingRestore.backup)
      setPendingRestore(null)
      setNotice({
        kind: 'success',
        text: `Backup de ${formatDateTime(summary.exportedAt)} restaurado: ${summary.totalRecords} registros. Seus dados agora são os do backup.`,
      })
    } catch {
      setNotice({
        kind: 'error',
        text: 'A restauração falhou e nada foi alterado: seus dados atuais continuam intactos.',
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleEraseAllData() {
    setBusy(true)
    setNotice(null)
    try {
      await backupService.eraseAllData()

      // Preferências simples também são dados locais: tema, dicas e avisos
      // dispensados voltam ao padrão. Só removemos chaves do Preço Certo.
      try {
        const keys = Array.from({ length: window.localStorage.length }, (_, index) =>
          window.localStorage.key(index),
        ).filter((key): key is string => key?.startsWith('preco-certo:') ?? false)
        for (const key of keys) window.localStorage.removeItem(key)
      } catch {
        // Se o navegador bloquear o acesso, os registros já foram apagados;
        // as preferências podem ser removidas limpando os dados do site.
      }

      resetThemePreference()
      setThemePreferenceState('auto')
      setHintDismissed(false)
      setPendingRestore(null)
      setConfirmErase(false)
      setNotice({
        kind: 'success',
        text: 'Todos os dados deste aparelho foram apagados. Backups ou arquivos que você já baixou ou enviou continuam onde foram guardados.',
      })
    } catch {
      setNotice({
        kind: 'error',
        text: 'Não foi possível apagar os dados. Nada foi confirmado como apagado; tente de novo.',
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleInstall() {
    const accepted = await promptInstall()
    if (accepted) {
      setInstalled(true)
      setNotice({ kind: 'success', text: 'Aplicativo instalado. Procure o Preço Certo na tela inicial.' })
    }
  }

  function dismissHint() {
    window.localStorage.setItem(INSTALL_HINT_DISMISSED_KEY, '1')
    setHintDismissed(true)
  }

  return (
    <>
      <PageHeader
        title="Configurações"
        description="Preferências do aplicativo e informações importantes sobre seus dados."
      />
      {notice && (
        <div className="mb-4">
          <InlineNotice kind={notice.kind}>{notice.text}</InlineNotice>
        </div>
      )}


      <section className="settings-card">
        <span className="settings-icon">
          <Moon size={21} aria-hidden="true" />
        </span>
        <div className="max-w-2xl flex-1">
          <p className="section-kicker">APARÊNCIA</p>
          <h2 className="mt-2 text-lg font-extrabold tracking-[-0.035em] text-ink">
            Tema do aplicativo
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Escolha o tema claro ou escuro, ou deixe no automático para seguir o tema do seu
            aparelho. A escolha fica salva neste aparelho.
          </p>
          <div className="theme-options" role="group" aria-label="Tema do aplicativo">
            {THEME_OPTIONS.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                aria-pressed={themePreference === value}
                className={themePreference === value ? 'theme-option-active' : undefined}
                onClick={() => {
                  setThemePreference(value)
                  setThemePreferenceState(value)
                }}
              >
                <Icon size={16} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="settings-card mt-4">
        <span className="settings-icon">
          <CircleHelp size={21} aria-hidden="true" />
        </span>
        <div className="max-w-2xl flex-1">
          <p className="section-kicker">AJUDA</p>
          <h2 className="mt-2 text-lg font-extrabold tracking-[-0.035em] text-ink">
            Como começar
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Um guia rápido, passo a passo e sem complicação: cadastrar o mercado, montar a
            lista, marcar a compra e comparar preços.
          </p>
          <div className="settings-actions">
            <button type="button" className="primary-button" onClick={() => setShowGuide(true)}>
              <CircleHelp size={16} aria-hidden="true" /> Ver o guia passo a passo
            </button>
          </div>
        </div>
      </section>

      <section className="settings-card mt-4">
        <span className="settings-icon">
          <ShieldCheck size={21} aria-hidden="true" />
        </span>
        <div className="max-w-2xl flex-1">
          <p className="section-kicker">PRIVACIDADE E LGPD</p>
          <h2 className="mt-2 text-lg font-extrabold tracking-[-0.035em] text-ink">
            Seus dados ficam neste dispositivo
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Produtos, listas, preços anotados e compras são salvos neste aparelho, no navegador.
            Não há conta, servidor do aplicativo, anúncios, rastreamento ou sincronização entre
            dispositivos. Nada sai daqui automaticamente: compartilhar ou baixar um arquivo é
            sempre uma escolha sua.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className="primary-button"
              aria-expanded={showPrivacy}
              onClick={() => setShowPrivacy((current) => !current)}
            >
              <FileText size={16} aria-hidden="true" />
              {showPrivacy ? 'Ocultar aviso de privacidade' : 'Ler privacidade e LGPD'}
              {showPrivacy ? (
                <ChevronUp size={16} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={busy}
              onClick={handleDownloadBackup}
            >
              <Download size={16} aria-hidden="true" /> Baixar meus dados (backup)
            </button>
            <button
              type="button"
              className="danger-button"
              disabled={busy}
              aria-expanded={confirmErase}
              onClick={() => setConfirmErase((current) => !current)}
            >
              <Trash2 size={16} aria-hidden="true" /> Apagar todos os dados deste aparelho
            </button>
          </div>

          {showPrivacy && <PrivacyNotice />}

          {confirmErase && (
            <div className="erase-preview" role="alert">
              <h3 className="text-sm font-extrabold text-ink">
                Apagar todos os dados deste aparelho?
              </h3>
              <p className="mt-1 text-xs leading-5 text-muted">
                Serão apagados produtos, categorias, supermercados, listas, preços anotados,
                compras, gastos e preferências guardados aqui. O aplicativo ficará vazio, sem as
                categorias e os produtos prontos. Essa ação não pode ser desfeita.
              </p>
              <p className="mt-2 text-xs font-bold leading-5 text-[var(--pc-a34130)]">
                Se quiser guardar uma cópia, baixe o backup antes. Arquivos já baixados ou enviados
                não serão apagados por esta ação.
              </p>
              <div className="settings-actions">
                <button
                  type="button"
                  className="danger-button"
                  disabled={busy}
                  onClick={handleEraseAllData}
                >
                  <Trash2 size={16} aria-hidden="true" /> Sim, apagar tudo
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => setConfirmErase(false)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="settings-card mt-4">
        <span className="settings-icon">
          <HardDriveDownload size={21} aria-hidden="true" />
        </span>
        <div className="max-w-2xl flex-1">
          <p className="section-kicker">BACKUP COMPLETO</p>
          <h2 className="mt-2 text-lg font-extrabold tracking-[-0.035em] text-ink">
            Backup e restauração
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            O backup guarda <strong>tudo</strong>: produtos, mercados, listas, preços anotados,
            compras e gastos. É um arquivo <strong>privado</strong> — guarde em lugar seguro e não
            compartilhe com outras pessoas. Para enviar só uma lista para alguém, use o arquivo{' '}
            <strong>.mercado</strong> no botão Compartilhar da lista, que não leva compras nem gastos.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className="primary-button"
              disabled={busy}
              onClick={handleShareBackup}
            >
              <Share2 size={16} aria-hidden="true" /> Compartilhar backup
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={busy}
              onClick={handleDownloadBackup}
            >
              <Download size={16} aria-hidden="true" /> Baixar backup
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={16} aria-hidden="true" /> Restaurar backup
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              aria-label="Selecionar arquivo de backup"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void handleRestoreFile(file)
              }}
            />
          </div>

          {pendingRestore && (
            <div className="restore-preview">
              <h3 className="text-sm font-extrabold text-ink">
                Restaurar o backup de {formatDateTime(pendingRestore.summary.exportedAt)}?
              </h3>
              <p className="mt-1 text-xs leading-5 text-muted">
                Arquivo {pendingRestore.fileName} · {pendingRestore.summary.totalRecords} registros
                no total:
              </p>
              <ul className="restore-counts">
                {BACKUP_TABLES.filter((table) => pendingRestore.summary.counts[table] > 0).map(
                  (table) => (
                    <li key={table}>
                      {BACKUP_TABLE_LABELS[table]}: {pendingRestore.summary.counts[table]}
                    </li>
                  ),
                )}
              </ul>
              <p className="mt-2 text-xs font-bold leading-5 text-[var(--pc-a34130)]">
                Atenção: restaurar substitui todos os dados atuais pelos do backup. Se quiser
                guardar o estado de agora, baixe um backup antes.
              </p>
              <div className="settings-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={busy}
                  onClick={handleConfirmRestore}
                >
                  Substituir meus dados
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => setPendingRestore(null)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="settings-card mt-4">
        <span className="settings-icon">
          <Smartphone size={21} aria-hidden="true" />
        </span>
        <div className="max-w-2xl flex-1">
          <p className="section-kicker">APLICATIVO</p>
          <h2 className="mt-2 text-lg font-extrabold tracking-[-0.035em] text-ink">
            Instalar na tela inicial
          </h2>
          {installed ? (
            <p className="mt-2 text-sm leading-6 text-muted">
              Você já está usando o Preço Certo como aplicativo instalado. Ele funciona sem
              internet depois da primeira abertura.
            </p>
          ) : (
            <>
              <p className="mt-2 text-sm leading-6 text-muted">
                Instalado, o Preço Certo abre como aplicativo, com ícone próprio, e funciona sem
                internet. Os dados continuam neste aparelho.
              </p>
              {installAvailable && (
                <div className="settings-actions">
                  <button type="button" className="primary-button" onClick={handleInstall}>
                    <Download size={16} aria-hidden="true" /> Instalar aplicativo
                  </button>
                </div>
              )}
              {!hintDismissed && (
                <div className="install-hint">
                  <button
                    type="button"
                    className="install-hint-dismiss"
                    aria-label="Dispensar instruções de instalação"
                    onClick={dismissHint}
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                  <p>
                    <strong>Android (Chrome):</strong> toque no menu ⋮ do navegador e em
                    “Instalar aplicativo” ou “Adicionar à tela inicial”.
                  </p>
                  <p>
                    <strong>iPhone/iPad (Safari):</strong> toque em Compartilhar e depois em
                    “Adicionar à Tela de Início”.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </section>
      {showGuide && (
        <GettingStartedGuide onClose={() => setShowGuide(false)} onNavigate={onNavigate} />
      )}
    </>
  )
}

export default SettingsPage
