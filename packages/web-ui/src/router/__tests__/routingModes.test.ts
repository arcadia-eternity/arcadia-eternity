import { afterEach, expect, it, vi } from 'vitest'

vi.mock('../guards', () => ({ battleGuard: vi.fn() }))
vi.mock('@/services/serverSession', () => ({ captureOAuthCallbackAtBoot: vi.fn() }))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it.each([true, false])('registers the correct routes for static mode = %s', async isStatic => {
  vi.stubEnv('VITE_STATIC_MODE', isStatic ? '1' : '0')
  const { default: router } = await import('../index')
  try {
    expect(router.resolve('/local-battle').matched[0]?.path).toBe('/local-battle')
    for (const name of ['Lobby', 'PrivateRoom', 'Account']) expect(router.hasRoute(name)).toBe(!isStatic)
    if (isStatic) {
      expect(router.resolve('/').matched[0]?.redirect).toBe('/local-battle')
      expect(router.resolve('/matchmaking').matched[0]?.redirect).toBe('/')
    } else {
      expect(router.resolve('/').name).toBe('Lobby')
      expect(router.resolve('/lobby').name).toBe('Lobby')
      expect(router.resolve('/matchmaking').matched[0]?.redirect).toEqual({ name: 'Lobby' })
      expect(router.resolve('/room/1234').name).toBe('PrivateRoom')
      expect(router.resolve('/account').name).toBe('Account')
    }
  } finally {
    router.options.history.destroy()
  }
})
