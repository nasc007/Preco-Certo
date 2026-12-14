import { afterEach, describe, expect, it, vi } from 'vitest'
import { createUuidV4 } from './uuid'

const uuidV4Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('createUuidV4', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('uses crypto.randomUUID when it is available', () => {
    const randomUuid = vi.fn(() => '550e8400-e29b-41d4-a716-446655440000')
    vi.stubGlobal('crypto', { randomUUID: randomUuid })

    expect(createUuidV4()).toBe('550e8400-e29b-41d4-a716-446655440000')
    expect(randomUuid).toHaveBeenCalledOnce()
  })

  it('falls back to crypto.getRandomValues and preserves UUID v4 format', () => {
    vi.stubGlobal('crypto', {
      getRandomValues(bytes: Uint8Array) {
        for (let index = 0; index < bytes.length; index += 1) {
          bytes[index] = index
        }
        return bytes
      },
    })

    expect(createUuidV4()).toMatch(uuidV4Pattern)
  })
})
