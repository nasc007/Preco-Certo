/**
 * Leitura do QR code da NFC-e no aparelho.
 *
 * - BarcodeDetector nativo quando o navegador oferece (Chrome Android).
 * - jsQR como fallback (carregado sob demanda, sem CDN): a foto é
 *   tentada em várias escalas, porque QR de cupom fotografado de perto
 *   costuma decodificar melhor reduzido do que na resolução cheia.
 * - Câmera ao vivo (getUserMedia) quando disponível: HTTPS + permissão
 *   da pessoa. Sem suporte/permissão, a tela cai para foto do QR.
 *
 * Nada é enviado para servidor: a imagem é lida em memória e descartada.
 */

interface BarcodeDetectorLike {
  detect(source: ImageBitmap | HTMLVideoElement): Promise<Array<{ rawValue?: string }>>
}

function barcodeDetector(): BarcodeDetectorLike | undefined {
  const Detector = (
    window as unknown as {
      BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike
    }
  ).BarcodeDetector
  if (!Detector) return undefined
  try {
    return new Detector({ formats: ['qr_code'] })
  } catch {
    return undefined
  }
}

async function decodeWithJsQr(bitmap: ImageBitmap): Promise<string | undefined> {
  const { default: jsQR } = await import('jsqr')
  const scales = [1, 0.66, 0.5, 0.33, 0.25]
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return undefined
  for (const scale of scales) {
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    if (width < 120 || height < 120) continue
    canvas.width = width
    canvas.height = height
    context.drawImage(bitmap, 0, 0, width, height)
    const imageData = context.getImageData(0, 0, width, height)
    const code = jsQR(imageData.data, width, height, {
      inversionAttempts: 'attemptBoth',
    })
    if (code?.data) return code.data
  }
  return undefined
}

/** Lê o conteúdo do QR code de uma foto escolhida/tirada. */
export async function decodeQrFromPhoto(file: File): Promise<string | undefined> {
  const bitmap = await createImageBitmap(file)
  try {
    const detector = barcodeDetector()
    if (detector) {
      try {
        const codes = await detector.detect(bitmap)
        const value = codes.find((code) => code.rawValue)?.rawValue
        if (value) return value
      } catch {
        // Cai para o jsQR.
      }
    }
    return await decodeWithJsQr(bitmap)
  } finally {
    bitmap.close()
  }
}

export interface QrCameraSession {
  stop: () => void
}

/**
 * Escaneia o QR code ao vivo pela câmera traseira, desenhando o vídeo
 * no elemento dado. Chama `onCode` uma única vez ao decodificar.
 * Lança erro se a câmera não estiver disponível/sem permissão.
 */
export async function startQrCameraScan(
  video: HTMLVideoElement,
  onCode: (content: string) => void,
): Promise<QrCameraSession> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Câmera ao vivo não disponível neste aparelho.')
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'environment' },
    audio: false,
  })
  video.srcObject = stream
  video.setAttribute('playsinline', 'true')
  await video.play()

  const detector = barcodeDetector()
  let stopped = false
  let timer: number | undefined

  const stop = () => {
    stopped = true
    if (timer !== undefined) window.clearInterval(timer)
    stream.getTracks().forEach((track) => track.stop())
    video.srcObject = null
  }

  const tick = async () => {
    if (stopped || video.readyState < 2 || video.videoWidth === 0) return
    try {
      if (detector) {
        const codes = await detector.detect(video)
        const value = codes.find((code) => code.rawValue)?.rawValue
        if (value && !stopped) {
          stop()
          onCode(value)
          return
        }
      }
      // jsQR no quadro atual, reduzido (mais rápido e lê melhor).
      const bitmap = await createImageBitmap(video)
      try {
        const value = await decodeWithJsQr(bitmap)
        if (value && !stopped) {
          stop()
          onCode(value)
        }
      } finally {
        bitmap.close()
      }
    } catch {
      // Quadro ilegível: tenta o próximo.
    }
  }

  timer = window.setInterval(() => void tick(), 350)
  return { stop }
}
