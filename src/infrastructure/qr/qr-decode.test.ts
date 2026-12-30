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
})
