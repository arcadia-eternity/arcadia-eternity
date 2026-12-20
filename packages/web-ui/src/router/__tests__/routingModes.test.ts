import { afterEach, expect, it, vi } from 'vitest'

vi.mock('../guards', () => ({ battleGuard: vi.fn() }))
vi.mock('@/services/serverSession', () => ({ captureOAuthCallbackAtBoot: vi.fn() }))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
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

it.each([
  { browserOnly: true, bridge: true, editor: false },
  { browserOnly: false, bridge: false, editor: false },
  { browserOnly: false, bridge: true, editor: true },
])('gates authoring by build and bridge ($browserOnly, $bridge)', async ({ browserOnly, bridge, editor }) => {
  vi.stubEnv('VITE_BROWSER_ONLY', browserOnly ? '1' : '0')
  vi.stubGlobal('arcadiaDesktop', bridge ? {} : undefined)
  const { default: router } = await import('../index')
  try {
    const component = (path: string) => router.resolve(path).matched[0]!.components!.default
    const author = component('/creation/edit')
    expect(author).toBeDefined()
    expect(component('/settings/local-service') === author).toBe(!editor)
    expect(component('/creation/development') === author).toBe(!editor)
  } finally {
    router.options.history.destroy()
  }
})
