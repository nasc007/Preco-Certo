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
    getSettings: () => ({ deviceId }),
    getCapabilities: () => ({ focusMode: ['continuous', 'manual'] }),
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
  it('prefere a traseira principal e joga ultrawide/tele para o fim, sem a frontal', () => {
    expect(rankQrCameras(DEVICES).map((camera) => camera.deviceId)).toEqual([
      'principal',
      'tele',
      'ultra',
    ])
  })

  it('sem label reconhecível, mantém a ordem do aparelho', () => {
    const devices = [
      { deviceId: 'a', kind: 'videoinput', label: 'camera2 0, facing back' },
      { deviceId: 'b', kind: 'videoinput', label: 'camera2 2, facing back' },
      { deviceId: 'c', kind: 'videoinput', label: 'camera2 1, facing front' },
    ] as MediaDeviceInfo[]
    expect(rankQrCameras(devices).map((camera) => camera.deviceId)).toEqual(['a', 'b'])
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
    ])
    expect(streams.get('ultra')?.track.stop).toHaveBeenCalled()
    // Foco contínuo aplicado na câmera em uso.
    expect(streams.get('principal')?.track.applyConstraints).toHaveBeenCalledWith(
      expect.objectContaining({
        advanced: [expect.objectContaining({ focusMode: 'continuous' })],
      }),
    )

    // Trocar câmera alterna entre as traseiras, em ciclo.
    expect((await session.switchCamera())?.deviceId).toBe('tele')
    expect(session.activeCamera?.deviceId).toBe('tele')
    expect((await session.switchCamera())?.deviceId).toBe('ultra')
    expect((await session.switchCamera())?.deviceId).toBe('principal')

    const exactIds = getUserMedia.mock.calls
      .map((call) => (call[0].video as MediaTrackConstraints).deviceId)
      .filter((deviceId) => typeof deviceId === 'object' && deviceId !== null)
      .map((deviceId) => (deviceId as { exact: string }).exact)
    expect(exactIds).toEqual(['principal', 'tele', 'ultra', 'principal'])

    session.stop()
  })
})
