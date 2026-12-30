/**
 * Identificador do build em execução, exibido na tela do scanner para
 * diagnosticar versão antiga em cache ("não mudou nada" pode ser o
 * service worker ainda servindo a versão anterior). O valor é
 * injetado no build pelo vite.config.ts; em desenvolvimento/teste,
 * cai no rótulo genérico.
 */
export const BUILD_LABEL: string =
  import.meta.env.VITE_BUILD_LABEL ?? 'desenvolvimento'
