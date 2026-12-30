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
 * - Câmera ao vivo (getUserMedia) com foco contínuo: HTTPS +
 *   permissão da pessoa. Sem suporte/permissão, a tela cai para foto
 *   do QR. Em celular com várias traseiras, `facingMode: environment`
 *   sozinho pode cair na ultrawide (sem foco de perto, não lê QR
 *   pequeno de cupom): depois da permissão as câmeras são enumeradas
 *   e a preferida é a traseira principal — nos labels genéricos do
 *   Chrome Android ("camera 0, facing back", "camera2 2, facing
 *   back"), a de MENOR índice entre as traseiras, que no Galaxy do
 *   Alessandro foi a de imagem mais nítida em teste real (30/12/2026).
 *   A tela oferece "Trocar câmera" para alternar entre TODAS as
 *   câmeras de vídeo (nenhuma é escondida da alternância, a frontal
 *   só vai para o fim da fila). Zoom de ~2x e ponto de foco central
 *   são aplicados quando o aparelho expõe esses controles.
 * - Limite honesto: o navegador não tem o processamento da câmera
 *   nativa (foco/lente automáticos); o caminho recomendado continua
 *   sendo a câmera do celular direto no QR → consulta oficial →
 *   salvar PDF → importar.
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
 * Índice da câmera no label genérico do Chrome Android:
 * "camera 0, facing back" e "camera2 2, facing back" (API camera2,
 * id 2) devolvem 0 e 2. Sem índice reconhecível, undefined.
 */
function cameraLabelIndex(normalizedLabel: string): number | undefined {
  const match = normalizedLabel.match(/\bcamera(?:2)?[\s,]+(\d+)\b/)
  return match ? Number(match[1]) : undefined
}

/**
 * Ordena as câmeras da mais indicada para a menos indicada para ler
 * QR pequeno de cupom. A traseira principal (wide comum, com foco de
 * perto) vem primeiro; ultrawide, macro, tele e profundidade vão para
 * o fim, porque costumam não focar de perto ou enquadrar mal o QR; a
 * frontal vai por último, mas NÃO é descartada: os labels do Chrome
 * Android costumam ser genéricos ("camera 0, facing back") e, sem
 * saber qual lente é qual, esconder câmera da alternância pode deixar
 * a pessoa sem a única que foca. Entre traseiras de label genérico,
 * vale o menor índice: em teste real no Galaxy do Alessandro
 * (30/12/2026), a "camera 0, facing back" foi a de imagem mais
 * nítida. Sem label reconhecível, mantém a ordem do aparelho — e o
 * botão "Trocar câmera" deixa alternar.
 */
export function rankQrCameras(
  devices: Array<Pick<MediaDeviceInfo, 'deviceId' | 'kind' | 'label'>>,
): QrCameraOption[] {
  const score = (label: string): number => {
    const text = normalizeCameraLabel(label)
    let points = 0
    const isFront = /\b(front|user|selfie|frontal|face)\b/.test(text)
    const isBack = /\b(back|rear|environment|traseira|tras)\b/.test(text)
    if (/\b(main|principal|primary)\b/.test(text)) points += 40
    if (isBack) points += 10
    // Menor índice entre as traseiras primeiro ("camera 0" antes de
    // "camera 2/3"): é a principal nos labels genéricos. O bônus é
    // menor que a penalidade de ultrawide/macro/tele, então uma
    // "camera 0" identificável como ultrawide continua no fim.
    const index = cameraLabelIndex(text)
    if (isBack && !isFront && index !== undefined) {
      points += Math.max(0, 30 - index * 10)
    }
    // "wide" sozinho costuma ser a principal; só penaliza as variantes.
    if (/ultra[\s-]?wide|super[\s-]?wide|wide[\s-]?angle|grande[\s-]?angular/.test(text)) {
      points -= 60
    }
    if (/\b(macro|tele(photo)?|zoom|depth|profundidade|tof)\b/.test(text)) points -= 50
    if (isFront) points -= 100
    return points
  }
  return devices
    .filter((device) => device.kind === 'videoinput' && device.deviceId)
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

/** Tentativas de decodificação: (fração central, escala). */
const JSQR_ATTEMPTS: Array<{ crop: number; scale: number }> = [
  // Recorte central primeiro: no scanner ao vivo o QR fica no quadro
  // guia, no centro — e recorte = zoom digital na análise.
  { crop: 0.45, scale: 1 },
  { crop: 0.3, scale: 1 },
  { crop: 0.7, scale: 0.66 },
  { crop: 1, scale: 0.5 },
  { crop: 0.45, scale: 0.75 },
  { crop: 0.3, scale: 0.75 },
  { crop: 0.7, scale: 1 },
  { crop: 1, scale: 0.66 },
  { crop: 1, scale: 0.33 },
  { crop: 0.7, scale: 0.5 },
  { crop: 1, scale: 1 },
]

/**
 * Tenta decodificar com jsQR variando escala e recorte central.
 * Recorte central = zoom digital: o QR passa a ocupar mais da imagem
 * analisada, o que ajuda muito quando ele é pequeno no quadro.
 *
 * No scanner ao vivo, `startAttempt`/`maxAttempts` limitam quantas
 * tentativas rodam por quadro, girando entre elas: rodar as 11 em
 * todo quadro deixava a análise lenta e o quadro velho, com a pessoa
 * já tendo mexido o celular. Na foto, roda todas.
 */
async function decodeWithJsQr(
  source: QrImageSource,
  startAttempt = 0,
  maxAttempts = JSQR_ATTEMPTS.length,
): Promise<string | undefined> {
  const { default: jsQR } = await import('jsqr')
  const { width: sourceWidth, height: sourceHeight } = sourceSize(source)
  if (sourceWidth === 0 || sourceHeight === 0) return undefined

  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return undefined

  // Teto de resolução da análise: acima disso o jsQR fica lento sem
  // ganhar leitura (o QR de cupom decodifica melhor reduzido).
  const maxSide = 1600

  for (let step = 0; step < Math.min(maxAttempts, JSQR_ATTEMPTS.length); step += 1) {
    const { crop, scale } = JSQR_ATTEMPTS[(startAttempt + step) % JSQR_ATTEMPTS.length]
    const cropWidth = Math.round(sourceWidth * crop)
    const cropHeight = Math.round(sourceHeight * crop)
    const cropX = Math.round((sourceWidth - cropWidth) / 2)
    const cropY = Math.round((sourceHeight - cropHeight) / 2)
    {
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
  /** Câmeras de vídeo disponíveis, da mais indicada para a menos. */
  cameras: QrCameraOption[]
  /** Câmera em uso agora (undefined se o aparelho não identificar). */
  activeCamera: QrCameraOption | undefined
  /**
   * Diagnóstico da câmera em uso (resolução real e zoom aplicado),
   * para a tela mostrar e a pessoa confirmar o que abriu.
   */
  activeSettings: { width?: number; height?: number; zoom?: number }
  /**
   * Alterna para a próxima câmera e devolve a que entrou em uso.
   * Devolve undefined quando só há uma câmera.
   */
  switchCamera: () => Promise<QrCameraOption | undefined>
}

const QR_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  // 1280×720 ideal, sem "exact" e sem forçar proporção: pedir
  // 1920×1080 pode fazer o Chrome trocar para outra lente lógica ou
  // recortar o quadro para atender o pedido, justamente saindo da
  // câmera principal que foca de perto. 720p já dá pixels de sobra
  // para o QR do cupom com o zoom/recorte central da decodificação,
  // e "ideal" não falha em aparelho que não alcança.
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 30 },
}

/**
 * Ajustes que ajudam QR pequeno de cupom, quando o aparelho expõe os
 * controles: foco contínuo com ponto de foco no centro do quadro
 * (onde fica o quadro guia) e zoom de ~2x (o QR ocupa mais pixels
 * sem precisar encostar o celular no papel, onde a lente não foca).
 * Cada ajuste é tentado isolado: um que o aparelho recuse não derruba
 * os outros nem o scanner.
 */
async function applyCameraTuning(stream: MediaStream): Promise<void> {
  const [track] = stream.getVideoTracks()
  if (!track) return
  const capabilities = track.getCapabilities?.() as
    | {
        focusMode?: string[]
        pointsOfInterest?: unknown
        zoom?: { min?: number; max?: number }
      }
    | undefined
  const advanced: MediaTrackConstraintSet[] = []
  if (capabilities?.focusMode?.includes('continuous')) {
    advanced.push({ focusMode: 'continuous' } as MediaTrackConstraintSet)
  }
  if (capabilities?.pointsOfInterest) {
    advanced.push({
      pointsOfInterest: [{ x: 0.5, y: 0.5 }],
    } as MediaTrackConstraintSet)
  }
  const zoomMax = capabilities?.zoom?.max
  if (zoomMax !== undefined && zoomMax >= 1.5) {
    const zoomMin = capabilities?.zoom?.min ?? 1
    advanced.push({
      zoom: Math.min(Math.max(2, zoomMin), zoomMax),
    } as MediaTrackConstraintSet)
  }
  for (const constraint of advanced) {
    try {
      await track.applyConstraints({ advanced: [constraint] })
    } catch {
      // Controle recusado pelo aparelho: segue sem ele.
    }
  }
}

function streamSettings(stream: MediaStream): QrCameraSession['activeSettings'] {
  const settings = stream.getVideoTracks()[0]?.getSettings?.() as
    | { width?: number; height?: number; zoom?: number }
    | undefined
  return {
    ...(settings?.width ? { width: settings.width } : {}),
    ...(settings?.height ? { height: settings.height } : {}),
    ...(settings?.zoom ? { zoom: settings.zoom } : {}),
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

  // Se o navegador caiu numa traseira ruim para QR (ex.: ultrawide ou
  // "camera 2") e há uma preferida identificável (principal ou
  // "camera 0"), troca já na abertura.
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

  await applyCameraTuning(stream)
  video.srcObject = stream
  video.setAttribute('playsinline', 'true')
  await video.play()

  const detector = barcodeDetector()
  let stopped = false
  let decoding = false
  let attemptOffset = 0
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
    await applyCameraTuning(stream)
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
      // Poucas tentativas por quadro, girando entre recortes/escalas:
      // analisar o quadro fresco vale mais que esgotar as tentativas
      // num quadro já velho.
      const value = await decodeWithJsQr(video, attemptOffset, 3)
      attemptOffset = (attemptOffset + 3) % JSQR_ATTEMPTS.length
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
    get activeSettings() {
      return streamSettings(stream)
    },
    switchCamera,
  }
}
