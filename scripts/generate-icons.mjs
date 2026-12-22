/**
 * Gera os ícones PNG do PWA a partir do mesmo desenho do favicon.svg
 * (cesta branca com linhas verde-limão sobre verde escuro #174438).
 *
 * Sem dependências: escreve PNG com zlib do próprio Node e desenha por
 * distância a segmentos (supersampling 2x para suavizar as bordas).
 * Uso: npm run icons   (também roda no workflow de publicação, para os
 * ícones existirem mesmo se os binários não forem versionados).
 */
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')

const GREEN = [0x17, 0x44, 0x38, 255]
const WHITE = [255, 255, 255, 255]
const LIME = [0xd7, 0xf0, 0x6a, 255]
const TRANSPARENT = [0, 0, 0, 0]

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1
  const dy = y2 - y1
  const lengthSq = dx * dx + dy * dy
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSq))
  const cx = x1 + t * dx
  const cy = y1 + t * dy
  return Math.hypot(px - cx, py - cy)
}

function insideRoundedRect(x, y, size, radius) {
  const cx = Math.max(radius, Math.min(size - radius, x))
  const cy = Math.max(radius, Math.min(size - radius, y))
  return Math.hypot(x - cx, y - cy) <= radius
}

/**
 * Desenha o ícone em coordenadas do viewBox 64x64 do favicon.
 * `bleed`: fundo ocupa todo o quadrado (maskable/apple); senão, cantos
 * arredondados com transparência. `basketScale`: encolhe a cesta para a
 * zona segura do ícone maskable.
 */
function pixelAt(u, v, { bleed, basketScale }) {
  // u,v em 0..64
  if (!bleed && !insideRoundedRect(u, v, 64, 20)) return TRANSPARENT
  const scale = basketScale
  const x = 32 + (u - 32) / scale
  const y = 32 + (v - 32) / scale
  const half = 1.75 // metade da espessura do traço (3.5 no favicon)
  // Contorno da cesta (trapézio) em branco
  const basket = [
    [17, 25, 47, 25],
    [47, 25, 43.8, 47],
    [43.8, 47, 20.2, 47],
    [20.2, 47, 17, 25],
  ]
  for (const [x1, y1, x2, y2] of basket) {
    if (distToSegment(x, y, x1, y1, x2, y2) <= half) return WHITE
  }
  // Alças e linhas internas em verde-limão
  const lime = [
    [24, 25, 28, 16],
    [40, 25, 36, 16],
    [23, 33, 41, 33],
    [25, 40, 39, 40],
  ]
  for (const [x1, y1, x2, y2] of lime) {
    if (distToSegment(x, y, x1, y1, x2, y2) <= half) return LIME
  }
  return GREEN
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
})()

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function renderPng(size, options) {
  const supersample = 2
  const raw = Buffer.alloc(size * (1 + size * 4))
  for (let row = 0; row < size; row += 1) {
    const rowStart = row * (1 + size * 4)
    raw[rowStart] = 0 // filtro: nenhum
    for (let col = 0; col < size; col += 1) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < supersample; sy += 1) {
        for (let sx = 0; sx < supersample; sx += 1) {
          const u = ((col + (sx + 0.5) / supersample) / size) * 64
          const v = ((row + (sy + 0.5) / supersample) / size) * 64
          const [pr, pg, pb, pa] = pixelAt(u, v, options)
          // Pré-multiplica para a média não escurecer bordas transparentes.
          r += (pr * pa) / 255
          g += (pg * pa) / 255
          b += (pb * pa) / 255
          a += pa
        }
      }
      const samples = supersample * supersample
      const alpha = a / samples
      const offset = rowStart + 1 + col * 4
      raw[offset] = alpha === 0 ? 0 : Math.round(r / samples / (alpha / 255))
      raw[offset + 1] = alpha === 0 ? 0 : Math.round(g / samples / (alpha / 255))
      raw[offset + 2] = alpha === 0 ? 0 : Math.round(b / samples / (alpha / 255))
      raw[offset + 3] = Math.round(alpha)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bits por canal
  ihdr[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

const icons = [
  { file: 'icon-192.png', size: 192, bleed: false, basketScale: 1 },
  { file: 'icon-512.png', size: 512, bleed: false, basketScale: 1 },
  { file: 'icon-maskable-512.png', size: 512, bleed: true, basketScale: 0.72 },
  { file: 'apple-touch-icon.png', size: 180, bleed: true, basketScale: 0.88 },
]

mkdirSync(OUT_DIR, { recursive: true })
for (const icon of icons) {
  const png = renderPng(icon.size, icon)
  writeFileSync(join(OUT_DIR, icon.file), png)
  console.log(`${icon.file}: ${icon.size}x${icon.size}, ${png.length} bytes`)
}
