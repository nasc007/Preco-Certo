import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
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
 * Arquivos do OCR da nota (Tesseract.js) servidos pelo próprio site em
 * `ocr/`, copiados das dependências no build — sem CDN, sem binário no
 * repositório e sem entrar no precache: só baixam quando a pessoa usa
 * "Lançar da foto da nota" e depois ficam no cache do service worker.
 * Só as variantes LSTM (as usadas) entram, para não pesar o site.
 */
const require = createRequire(import.meta.url)

function ocrAssetFiles(): Array<{ url: string; filePath: string }> {
  const tesseractDir = dirname(require.resolve('tesseract.js/package.json'))
  const coreDir = dirname(require.resolve('tesseract.js-core/package.json'))
  const porDir = dirname(require.resolve('@tesseract.js-data/por/package.json'))
  return [
    { url: 'ocr/worker.min.js', filePath: join(tesseractDir, 'dist/worker.min.js') },
    {
      url: 'ocr/core/tesseract-core-relaxedsimd-lstm.wasm.js',
      filePath: join(coreDir, 'tesseract-core-relaxedsimd-lstm.wasm.js'),
    },
    {
      url: 'ocr/core/tesseract-core-simd-lstm.wasm.js',
      filePath: join(coreDir, 'tesseract-core-simd-lstm.wasm.js'),
    },
    {
      url: 'ocr/core/tesseract-core-lstm.wasm.js',
      filePath: join(coreDir, 'tesseract-core-lstm.wasm.js'),
    },
    {
      url: 'ocr/lang/por.traineddata.gz',
      filePath: join(porDir, '4.0.0_best_int/por.traineddata.gz'),
    },
  ]
}

function pdfAssetFiles(): Array<{ url: string; filePath: string }> {
  const pdfDir = dirname(require.resolve('pdfjs-dist/package.json'))
  return [
    { url: 'pdf/pdf.worker.min.mjs', filePath: join(pdfDir, 'build/pdf.worker.min.mjs') },
  ]
}

function ocrAssetsPlugin(): Plugin {
  return {
    name: 'preco-certo-ocr-assets',
    configureServer(server) {
      const files = new Map(
        [...ocrAssetFiles(), ...pdfAssetFiles()].map((file) => [`/${file.url}`, file.filePath]),
      )
      server.middlewares.use((request, response, next) => {
        const filePath = request.url ? files.get(request.url.split('?')[0]) : undefined
        if (!filePath) return next()
        response.setHeader(
          'Content-Type',
          filePath.endsWith('.gz') ? 'application/gzip' : 'text/javascript',
        )
        response.end(readFileSync(filePath))
      })
    },
    generateBundle() {
      for (const file of [...ocrAssetFiles(), ...pdfAssetFiles()]) {
        this.emitFile({
          type: 'asset',
          fileName: file.url,
          source: readFileSync(file.filePath),
        })
      }
    },
  }
}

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
        // Arquivos do OCR não entram no precache: baixam sob demanda e
        // ficam no cache de runtime depois do primeiro uso.
        .filter(
          (fileName) =>
            !fileName.startsWith('ocr/') &&
            !fileName.startsWith('pdf/') &&
            // Leitor de PDF (pdf.js) baixa sob demanda, como o OCR.
            !/pdfjs/.test(fileName),
        )
        .sort()
      const precacheUrls = ['./', 'index.html', ...bundleFiles, ...PUBLIC_PRECACHE]
      const hash = createHash('sha256')
      for (const item of Object.values(bundle)) {
        if (item.fileName.startsWith('ocr/') || item.fileName.startsWith('pdf/')) continue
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
  // Carimbo do build exibido no scanner (diagnóstico de versão antiga
  // em cache no aparelho).
  define: {
    'import.meta.env.VITE_BUILD_LABEL': JSON.stringify(
      new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'America/Sao_Paulo',
      }).format(new Date()),
    ),
  },
  plugins: [react(), tailwindcss(), ocrAssetsPlugin(), serviceWorkerPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id: string) =>
          id.includes('pdfjs-dist') ? 'pdfjs' : undefined,
      },
    },
  },
}))
