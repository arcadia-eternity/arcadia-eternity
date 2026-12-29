import { afterEach, expect, it, vi } from 'vitest'

vi.mock('../guards', () => ({ battleGuard: vi.fn() }))
vi.mock('@/services/serverSession', () => ({ captureOAuthCallbackAtBoot: vi.fn() }))
vi.mock('@/features/expedition/ExpeditionPage.vue', () => ({ default: { template: '<main />' } }))
vi.mock('@/features/authoring/AuthorPreviewPage.vue', () => ({ default: { template: '<main />' } }))

afterEach(() => {
  window.history.replaceState({}, '', '/')
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
})

it.each(['play', 'preview', 'browser', 'desktop'])(
  'keeps normal navigation for %s without using entry as a restriction',
  async mode => {
    const supplied = { schemaVersion: 1, backendOrigin: 'https://paired.example', autoConnect: false }
    vi.stubGlobal('scrollTo', vi.fn())
    if (mode === 'play')
      vi.stubGlobal('arcadiaRemotePlay', { getBootConfig: async () => ({ ...supplied, purpose: 'play' }) })
    if (mode === 'preview') {
      vi.stubGlobal('arcadiaRemotePlay', { getBootConfig: async () => supplied })
      vi.stubGlobal('arcadiaAuthorPreview', {})
    }
    if (mode === 'desktop') vi.stubGlobal('arcadiaDesktop', { getBackendConfig: async () => supplied })
    if (mode === 'browser') vi.stubGlobal('fetch', async () => Response.json({ ...supplied, purpose: 'management' }))
    window.history.replaceState({}, '', '/?entry=management')
    const deployment = await import('@/bootstrap/deployment')
    await deployment.loadDeploymentConfig()
    const { default: router } = await import('../index')
    try {
      expect(deployment.isManagementWindow()).toBe(false)
      await router.push(mode === 'preview' ? '/creation/preview' : '/expedition')
      expect(router.currentRoute.value.name).toBe(mode === 'preview' ? 'AuthorPreview' : 'Expedition')
    } finally {
      router.options.history.destroy()
    }
  },
)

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
