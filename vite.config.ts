import { createHash } from 'node:crypto'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { buildServiceWorker } from './src/pwa/sw-template'

/** Arquivos de public/ que entram no precache (app shell). */
const PUBLIC_PRECACHE = [
  'manifest.webmanifest',
  'favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
]

/**
 * Gera dist/sw.js com a lista real de arquivos do build (JS/CSS com hash)
 * e uma versão de cache derivada do conteúdo — qualquer mudança no app
 * gera cache novo e dispara o aviso de atualização. Sem dependência nova
 * (ver decisão em src/pwa/sw-template.ts).
 */
function serviceWorkerPlugin(): Plugin {
  return {
    name: 'preco-certo-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const bundleFiles = Object.values(bundle)
        .map((item) => item.fileName)
        .filter((fileName) => /\.(?:html|js|css)$/.test(fileName))
        .sort()
      const precacheUrls = ['./', 'index.html', ...bundleFiles, ...PUBLIC_PRECACHE]
      const hash = createHash('sha256')
      for (const item of Object.values(bundle)) {
        hash.update(item.fileName)
        hash.update(item.type === 'chunk' ? item.code : String(item.source))
      }
      const version = hash.digest('hex').slice(0, 12)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: buildServiceWorker(precacheUrls, version),
      })
    },
  }
}

export default defineConfig(({ command }) => ({
  // Dev continua na raiz. O build usa base relativa por padrão (funciona
  // servido de qualquer subcaminho) e aceita VITE_BASE_PATH para a
  // publicação no GitHub Pages (/Preco-Certo/).
  base: command === 'serve' ? '/' : process.env.VITE_BASE_PATH || './',
  plugins: [react(), tailwindcss(), serviceWorkerPlugin()],
}))
