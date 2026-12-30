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
 *   suporte/permissão, a tela cai para foto do QR. Em celular com várias
 *   traseiras, `facingMode: environment` sozinho pode cair na ultrawide
 *   (sem foco de perto, não lê QR pequeno de cupom): depois da permissão
 *   as câmeras são enumeradas, a traseira principal é preferida e a tela
 *   oferece "Trocar câmera" para alternar entre as traseiras.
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

export interface QrCameraOption {
  deviceId: string
  label: string
}

function normalizeCameraLabel(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

/**
 * Ordena as câmeras traseiras da mais indicada para a menos indicada
 * para ler QR pequeno de cupom. A principal (wide comum, com foco de
 * perto) vem primeiro; ultrawide, macro, tele e profundidade vão para
 * o fim, porque costumam não focar de perto ou enquadrar mal o QR.
 * Frontal é descartada. Sem label reconhecível, mantém a ordem do
 * aparelho — e o botão "Trocar câmera" deixa a pessoa alternar.
 */
export function rankQrCameras(
  devices: Array<Pick<MediaDeviceInfo, 'deviceId' | 'kind' | 'label'>>,
): QrCameraOption[] {
  const score = (label: string): number => {
    const text = normalizeCameraLabel(label)
    let points = 0
    if (/\b(main|principal|primary)\b/.test(text)) points += 40
    if (/\b(back|rear|environment|traseira|tras)\b/.test(text)) points += 10
    // "wide" sozinho costuma ser a principal; só penaliza as variantes.
    if (/ultra[\s-]?wide|super[\s-]?wide|wide[\s-]?angle|grande[\s-]?angular/.test(text)) {
      points -= 60
    }
    if (/\b(macro|tele(photo)?|zoom|depth|profundidade|tof)\b/.test(text)) points -= 50
    return points
  }
  return devices
    .filter((device) => device.kind === 'videoinput' && device.deviceId)
    .filter(
      (device) =>
        !/\b(front|user|selfie|frontal|face)\b/.test(normalizeCameraLabel(device.label)),
    )
    .map((device, index) => ({
      deviceId: device.deviceId,
      label: device.label || `Câmera ${index + 1}`,
      points: score(device.label),
      index,
    }))
    .sort((a, b) => b.points - a.points || a.index - b.index)
    .map(({ deviceId, label }) => ({ deviceId, label }))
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
  /** Câmeras traseiras disponíveis, da mais indicada para a menos. */
  cameras: QrCameraOption[]
  /** Câmera em uso agora (undefined se o aparelho não identificar). */
  activeCamera: QrCameraOption | undefined
  /**
   * Alterna para a próxima câmera traseira e devolve a que entrou em
   * uso. Devolve undefined quando só há uma câmera.
   */
  switchCamera: () => Promise<QrCameraOption | undefined>
}

const QR_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  // Resolução alta ajuda o QR pequeno do cupom a ter pixels
  // suficientes; "ideal" não falha em aparelho que não alcança.
  width: { ideal: 1920 },
  height: { ideal: 1080 },
}

/** Foco contínuo, quando o aparelho expõe o controle. */
async function applyContinuousFocus(stream: MediaStream): Promise<void> {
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
}

/**
 * Escaneia o QR code ao vivo pela câmera traseira principal,
 * desenhando o vídeo no elemento dado. Chama `onCode` uma única vez
 * ao decodificar. Lança erro se a câmera não estiver disponível/sem
 * permissão.
 */
export async function startQrCameraScan(
  video: HTMLVideoElement,
  onCode: (content: string) => void,
): Promise<QrCameraSession> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Câmera ao vivo não disponível neste aparelho.')
  }
  // Primeira abertura só para obter permissão e os labels das câmeras:
  // antes da permissão, enumerateDevices devolve labels vazios.
  let stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, ...QR_VIDEO_CONSTRAINTS },
    audio: false,
  })

  let cameras: QrCameraOption[] = []
  try {
    cameras = rankQrCameras(await navigator.mediaDevices.enumerateDevices())
  } catch {
    // Sem enumerar, segue com a câmera que o navegador escolheu.
  }
  const currentDeviceId = stream.getVideoTracks()[0]?.getSettings?.().deviceId
  let activeCamera =
    cameras.find((camera) => camera.deviceId === currentDeviceId) ?? cameras[0]

  // Se o navegador caiu numa traseira ruim para QR (ex.: ultrawide) e
  // há uma principal identificável, troca já na abertura.
  const preferred = cameras[0]
  if (preferred && currentDeviceId && preferred.deviceId !== currentDeviceId) {
    try {
      const preferredStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: preferred.deviceId }, ...QR_VIDEO_CONSTRAINTS },
        audio: false,
      })
      stream.getTracks().forEach((item) => item.stop())
      stream = preferredStream
      activeCamera = preferred
    } catch {
      // Mantém a câmera já aberta; "Trocar câmera" continua disponível.
    }
  }

  await applyContinuousFocus(stream)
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

  const switchCamera = async (): Promise<QrCameraOption | undefined> => {
    if (stopped || cameras.length < 2) return undefined
    const currentIndex = cameras.findIndex(
      (camera) => camera.deviceId === activeCamera?.deviceId,
    )
    const next = cameras[(currentIndex + 1) % cameras.length]
    const nextStream = await navigator.mediaDevices.getUserMedia({
      video: { deviceId: { exact: next.deviceId }, ...QR_VIDEO_CONSTRAINTS },
      audio: false,
    })
    stream.getTracks().forEach((item) => item.stop())
    stream = nextStream
    activeCamera = next
    await applyContinuousFocus(stream)
    video.srcObject = stream
    await video.play()
    return next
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
  return {
    stop,
    cameras,
    get activeCamera() {
      return activeCamera
    },
    switchCamera,
  }
}
