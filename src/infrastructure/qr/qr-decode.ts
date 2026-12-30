/**
 * Leitura do QR code da NFC-e no aparelho.
 *
 * - BarcodeDetector nativo quando o navegador oferece (Chrome Android):
 *   é o leitor mais rápido e tolerante, sempre tentado primeiro.
 * - jsQR como fallback (carregado sob demanda, sem CDN): a imagem é
 *   tentada em várias escalas e também com recortes centrais (zoom
 *   digital), porque o QR do cupom é pequeno, costuma ficar no centro
 *   do enquadramento e decodifica melhor reduzido/recortado do que na
 *   resolução cheia com o cupom inteiro ao redor.
 * - Câmera ao vivo (getUserMedia) em resolução alta quando disponível,
 *   com foco contínuo: HTTPS + permissão da pessoa. Sem
 *   suporte/permissão, a tela cai para foto do QR.
 *
 * Nada é enviado para servidor: a imagem é lida em memória e descartada.
 */

interface BarcodeDetectorLike {
  detect(
    source: ImageBitmap | HTMLVideoElement,
  ): Promise<Array<{ rawValue?: string }>>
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

type QrImageSource = ImageBitmap | HTMLVideoElement

function sourceSize(source: QrImageSource): { width: number; height: number } {
  return source instanceof HTMLVideoElement
    ? { width: source.videoWidth, height: source.videoHeight }
    : { width: source.width, height: source.height }
}

/**
 * Tenta decodificar com jsQR variando escala e recorte central.
 * Recorte central = zoom digital: o QR passa a ocupar mais da imagem
 * analisada, o que ajuda muito quando ele é pequeno no quadro.
 */
async function decodeWithJsQr(source: QrImageSource): Promise<string | undefined> {
  const { default: jsQR } = await import('jsqr')
  const { width: sourceWidth, height: sourceHeight } = sourceSize(source)
  if (sourceWidth === 0 || sourceHeight === 0) return undefined

  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return undefined

  // (fração central da imagem, escalas tentadas nessa fração)
  const attempts: Array<{ crop: number; scales: number[] }> = [
    { crop: 1, scales: [1, 0.66, 0.5, 0.33] },
    { crop: 0.7, scales: [1, 0.66, 0.5] },
    { crop: 0.45, scales: [1, 0.75] },
  ]
  // Teto de resolução da análise: acima disso o jsQR fica lento sem
  // ganhar leitura (o QR de cupom decodifica melhor reduzido).
  const maxSide = 1600

  for (const { crop, scales } of attempts) {
    const cropWidth = Math.round(sourceWidth * crop)
    const cropHeight = Math.round(sourceHeight * crop)
    const cropX = Math.round((sourceWidth - cropWidth) / 2)
    const cropY = Math.round((sourceHeight - cropHeight) / 2)
    for (const scale of scales) {
      let width = Math.round(cropWidth * scale)
      let height = Math.round(cropHeight * scale)
      const longest = Math.max(width, height)
      if (longest > maxSide) {
        width = Math.round((width * maxSide) / longest)
        height = Math.round((height * maxSide) / longest)
      }
      if (width < 120 || height < 120) continue
      canvas.width = width
      canvas.height = height
      context.drawImage(
        source,
        cropX,
        cropY,
        cropWidth,
        cropHeight,
        0,
        0,
        width,
        height,
      )
      const imageData = context.getImageData(0, 0, width, height)
      const code = jsQR(imageData.data, width, height, {
        inversionAttempts: 'attemptBoth',
      })
      if (code?.data) return code.data
    }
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
    video: {
      facingMode: 'environment',
      // Resolução alta ajuda o QR pequeno do cupom a ter pixels
      // suficientes; "ideal" não falha em aparelho que não alcança.
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
    audio: false,
  })

  // Foco contínuo, quando o aparelho expõe o controle: sem ele, o QR
  // de perto costuma ficar borrado e nunca decodifica.
  const [track] = stream.getVideoTracks()
  try {
    const capabilities = track?.getCapabilities?.() as
      | { focusMode?: string[] }
      | undefined
    if (track && capabilities?.focusMode?.includes('continuous')) {
      await track.applyConstraints({
        advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
      })
    }
  } catch {
    // Sem foco contínuo, segue com o foco padrão do aparelho.
  }

  video.srcObject = stream
  video.setAttribute('playsinline', 'true')
  await video.play()

  const detector = barcodeDetector()
  let stopped = false
  let decoding = false
  let timer: number | undefined

  const stop = () => {
    stopped = true
    if (timer !== undefined) window.clearInterval(timer)
    stream.getTracks().forEach((item) => item.stop())
    video.srcObject = null
  }

  const tick = async () => {
    // Uma decodificação por vez: as tentativas em várias escalas e
    // recortes levam um tempo, e empilhar quadros só atrasa a leitura.
    if (stopped || decoding || video.readyState < 2 || video.videoWidth === 0) return
    decoding = true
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
      const value = await decodeWithJsQr(video)
      if (value && !stopped) {
        stop()
        onCode(value)
      }
    } catch {
      // Quadro ilegível: tenta o próximo.
    } finally {
      decoding = false
    }
  }

  timer = window.setInterval(() => void tick(), 250)
  return { stop }
}
