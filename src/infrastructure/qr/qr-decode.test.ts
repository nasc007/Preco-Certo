// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { rankQrCameras, startQrCameraScan } from './qr-decode'

// Aparelhos fictícios, no formato dos labels que o Chrome Android expõe.
const DEVICES = [
  { deviceId: 'frontal', kind: 'videoinput', label: 'Front Camera' },
  { deviceId: 'ultra', kind: 'videoinput', label: 'Back Ultra Wide Camera' },
  { deviceId: 'principal', kind: 'videoinput', label: 'Back Main Camera' },
  { deviceId: 'tele', kind: 'videoinput', label: 'Back Telephoto Camera' },
  { deviceId: 'microfone', kind: 'audioinput', label: 'Microphone' },
] as MediaDeviceInfo[]

function fakeStream(deviceId: string) {
  const track = {
    stop: vi.fn(),
    getSettings: () => ({ deviceId, width: 1920, height: 1080, zoom: 2 }),
    getCapabilities: () => ({
      focusMode: ['continuous', 'manual'],
      pointsOfInterest: true,
      zoom: { min: 1, max: 10 },
    }),
    applyConstraints: vi.fn(async () => undefined),
  }
  return {
    stream: { getTracks: () => [track], getVideoTracks: () => [track] },
    track,
  }
}

function fakeVideo() {
  return {
    srcObject: null,
    readyState: 0,
    videoWidth: 0,
    videoHeight: 0,
    setAttribute: vi.fn(),
    play: vi.fn(async () => undefined),
  } as unknown as HTMLVideoElement
}

describe('rankQrCameras', () => {
  it('prefere a traseira principal; ultrawide/tele/frontal vão para o fim, sem esconder nenhuma', () => {
    expect(rankQrCameras(DEVICES).map((camera) => camera.deviceId)).toEqual([
      'principal',
      'tele',
      'ultra',
      'frontal',
    ])
  })

  it('labels genéricos: menor índice entre as traseiras primeiro ("camera 0" na frente)', () => {
    // Formato real do Galaxy do Alessandro (teste de 30/12/2026): a
    // "camera 0, facing back" foi a de imagem mais nítida, mesmo
    // enumerada depois das outras traseiras.
    const devices = [
      { deviceId: 'cam3', kind: 'videoinput', label: 'camera 3, facing back' },
      { deviceId: 'frontal', kind: 'videoinput', label: 'camera 1, facing front' },
      { deviceId: 'cam2', kind: 'videoinput', label: 'camera2 2, facing back' },
      { deviceId: 'cam0', kind: 'videoinput', label: 'camera 0, facing back' },
    ] as MediaDeviceInfo[]
    expect(rankQrCameras(devices).map((camera) => camera.deviceId)).toEqual([
      'cam0',
      'cam2',
      'cam3',
      'frontal',
    ])
  })

  it('ultrawide identificável continua no fim, mesmo com índice menor', () => {
    const devices = [
      { deviceId: 'ultra0', kind: 'videoinput', label: 'camera 0, facing back, ultra wide' },
      { deviceId: 'cam2', kind: 'videoinput', label: 'camera 2, facing back' },
    ] as MediaDeviceInfo[]
    expect(rankQrCameras(devices).map((camera) => camera.deviceId)).toEqual([
      'cam2',
      'ultra0',
    ])
  })

  it('sem label reconhecível, mantém a ordem do aparelho', () => {
    const devices = [
      { deviceId: 'a', kind: 'videoinput', label: 'camera2 0, facing back' },
      { deviceId: 'b', kind: 'videoinput', label: 'camera2 2, facing back' },
      { deviceId: 'c', kind: 'videoinput', label: 'camera2 1, facing front' },
    ] as MediaDeviceInfo[]
    // Labels genéricos do Chrome Android: nenhuma câmera é escondida
    // da alternância, a frontal só vai para o fim.
    expect(rankQrCameras(devices).map((camera) => camera.deviceId)).toEqual(['a', 'b', 'c'])
  })
})

describe('startQrCameraScan (seleção de câmera)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('se o navegador abrir a ultrawide, troca para a principal; Trocar câmera alterna o deviceId', async () => {
    const streams = new Map<string, ReturnType<typeof fakeStream>>()
    const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
      const video = constraints.video as MediaTrackConstraints
      // Sem deviceId exato, o navegador fictício cai na ultrawide —
      // exatamente o problema relatado no Galaxy.
      const deviceId =
        typeof video.deviceId === 'object' && video.deviceId !== null
          ? (video.deviceId as { exact: string }).exact
          : 'ultra'
      const fake = fakeStream(deviceId)
      streams.set(deviceId, fake)
      return fake.stream as unknown as MediaStream
    })
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia,
        enumerateDevices: vi.fn(async () => DEVICES),
      },
    })

    const session = await startQrCameraScan(fakeVideo(), vi.fn())

    // Abriu na principal, não na ultrawide que o navegador escolheu.
    expect(session.activeCamera?.deviceId).toBe('principal')
    expect(session.cameras.map((camera) => camera.deviceId)).toEqual([
      'principal',
      'tele',
      'ultra',
      'frontal',
    ])
    // Diagnóstico para a tela mostrar o que abriu de verdade.
    expect(session.activeSettings).toEqual({ width: 1920, height: 1080, zoom: 2 })
    expect(streams.get('ultra')?.track.stop).toHaveBeenCalled()
    // Foco contínuo, ponto central e zoom 2x aplicados na câmera em uso.
    const tuning = streams
      .get('principal')
      ?.track.applyConstraints.mock.calls.map(
        (call) =>
          (call as unknown as Array<{ advanced?: object[] }>)[0]?.advanced?.[0],
      )
    expect(tuning).toContainEqual(expect.objectContaining({ focusMode: 'continuous' }))
    expect(tuning).toContainEqual(
      expect.objectContaining({ pointsOfInterest: [{ x: 0.5, y: 0.5 }] }),
    )
    expect(tuning).toContainEqual(expect.objectContaining({ zoom: 2 }))

    // Trocar câmera alterna entre as traseiras, em ciclo.
    expect((await session.switchCamera())?.deviceId).toBe('tele')
    expect(session.activeCamera?.deviceId).toBe('tele')
    expect((await session.switchCamera())?.deviceId).toBe('ultra')
    expect((await session.switchCamera())?.deviceId).toBe('frontal')
    expect((await session.switchCamera())?.deviceId).toBe('principal')

    const exactIds = getUserMedia.mock.calls
      .map((call) => (call[0].video as MediaTrackConstraints).deviceId)
      .filter((deviceId) => typeof deviceId === 'object' && deviceId !== null)
      .map((deviceId) => (deviceId as { exact: string }).exact)
    expect(exactIds).toEqual(['principal', 'tele', 'ultra', 'frontal', 'principal'])

    session.stop()
  })

  it('labels genéricos do Galaxy: abre já na "camera 0" e pede 1280×720 ideal', async () => {
    const devices = [
      { deviceId: 'cam3', kind: 'videoinput', label: 'camera 3, facing back' },
      { deviceId: 'cam2', kind: 'videoinput', label: 'camera 2, facing back' },
      { deviceId: 'cam0', kind: 'videoinput', label: 'camera 0, facing back' },
      { deviceId: 'frontal', kind: 'videoinput', label: 'camera 1, facing front' },
    ] as MediaDeviceInfo[]
    const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
      const video = constraints.video as MediaTrackConstraints
      // Sem deviceId exato, o navegador fictício cai na camera 2 —
      // a lente borrada relatada; a nítida é a camera 0.
      const deviceId =
        typeof video.deviceId === 'object' && video.deviceId !== null
          ? (video.deviceId as { exact: string }).exact
          : 'cam2'
      return fakeStream(deviceId).stream as unknown as MediaStream
    })
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia,
        enumerateDevices: vi.fn(async () => devices),
      },
    })

    const session = await startQrCameraScan(fakeVideo(), vi.fn())

    // Abriu já na camera 0, a mais nítida no teste real dele.
    expect(session.activeCamera?.deviceId).toBe('cam0')
    expect(session.activeCamera?.label).toBe('camera 0, facing back')
    expect(session.cameras.map((camera) => camera.deviceId)).toEqual([
      'cam0',
      'cam2',
      'cam3',
      'frontal',
    ])
    // Resolução moderada ideal, sem exact: pedir 1920×1080 pode
    // fazer o Chrome trocar de lente/recortar.
    for (const call of getUserMedia.mock.calls) {
      const video = call[0].video as MediaTrackConstraints
      expect(video.width).toEqual({ ideal: 1280 })
      expect(video.height).toEqual({ ideal: 720 })
    }

    // Trocar câmera continua alternando entre todas, em ciclo.
    expect((await session.switchCamera())?.deviceId).toBe('cam2')
    expect((await session.switchCamera())?.deviceId).toBe('cam3')
    expect((await session.switchCamera())?.deviceId).toBe('frontal')
    expect((await session.switchCamera())?.deviceId).toBe('cam0')

    session.stop()
  })
})
