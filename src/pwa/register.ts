/**
 * Registro do service worker (somente produção — no dev server ele não
 * é registrado, para não atrapalhar o desenvolvimento).
 *
 * Atualização segura: quando uma nova versão termina de instalar e fica
 * aguardando, `onUpdateAvailable` é chamado e a interface mostra o aviso
 * "Nova versão disponível". Só ao tocar em Atualizar enviamos
 * SKIP_WAITING e recarregamos — a sessão aberta nunca é quebrada.
 */
export type ApplyUpdate = () => void

export function registerServiceWorker(
  onUpdateAvailable: (applyUpdate: ApplyUpdate) => void,
): void {
  if (!import.meta.env.PROD) return
  if (!('serviceWorker' in navigator)) return

  const base = import.meta.env.BASE_URL || '/'
  let reloading = false

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return
    reloading = true
    window.location.reload()
  })

  const announce = (worker: ServiceWorker) => {
    onUpdateAvailable(() => worker.postMessage({ type: 'SKIP_WAITING' }))
  }

  const start = () => {
    navigator.serviceWorker
      .register(`${base}sw.js`, { scope: base })
      .then((registration) => {
        // Já havia uma versão aguardando de uma visita anterior.
        if (registration.waiting && navigator.serviceWorker.controller) {
          announce(registration.waiting)
        }
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing
          if (!installing) return
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              announce(installing)
            }
          })
        })
      })
      .catch(() => {
        // Sem service worker o app continua funcionando online;
        // offline/instalação apenas ficam indisponíveis.
      })
  }

  // O efeito do React pode rodar depois do evento load (assets rápidos/
  // em cache); nesse caso registra já, sem esperar um load que não vem.
  if (document.readyState === 'complete') {
    start()
  } else {
    window.addEventListener('load', start, { once: true })
  }
}
