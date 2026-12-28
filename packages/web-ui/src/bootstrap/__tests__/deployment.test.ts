import { afterEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetModules()
  document.body.replaceChildren()
  delete window.arcadiaDesktop
  delete (window as typeof window & { arcadiaRemotePlay?: unknown }).arcadiaRemotePlay
  sessionStorage.clear()
})

it('binds all browser endpoints before stores initialize and ignores historical selection and URL parameters', async () => {
  const request = vi.fn(
    async () => new Response(JSON.stringify({ schemaVersion: 1, backendOrigin: 'https://paired.test' })),
  )
  vi.stubGlobal('fetch', request)
  sessionStorage.setItem('arcadia-selected-server', 'https://attacker.test')
  window.history.replaceState({}, '', '/?server=https://attacker.test')
  const deployment = await import('../deployment')
  await deployment.loadDeploymentConfig()
  setActivePinia(createPinia())
  const { useAuthStore } = await import('@/stores/auth')
  const auth = useAuthStore()
  expect(auth.serverUrl).toBe('https://paired.test')
  expect(deployment.canSelectBackend()).toBe(false)
  expect(() => auth.checkServerUrl('https://attacker.test')).toThrow('配对')
  expect(() => auth.setServerUrl('https://attacker.test')).toThrow('配对')
  expect(request).toHaveBeenCalledWith('/arcadia-client.json', {
    cache: 'no-store',
    redirect: 'error',
    signal: expect.any(AbortSignal),
  })
})

it.each(['headers', 'body'])('offers a reload if deployment %s stall and never guesses a backend', async phase => {
  vi.useFakeTimers()
  vi.stubEnv('VITE_BROWSER_ONLY', '1')
  vi.stubEnv('VITE_STATIC_MODE', '0')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  document.body.innerHTML = '<div id="app"></div>'
  vi.stubGlobal('fetch', async (_url: string, { signal }: { signal: AbortSignal }) => {
    if (phase === 'headers')
      return new Promise<Response>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
    return new Response(
      new ReadableStream({
        start(stream) {
          stream.enqueue(new TextEncoder().encode('{'))
          signal.addEventListener('abort', () => stream.error(signal.reason))
        },
      }),
    )
  })
  await import('../entry')
  await vi.advanceTimersByTimeAsync(14_999)
  expect(document.querySelector('[role="alert"]')).toBeNull()
  await vi.advanceTimersByTimeAsync(1)
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('读取客户端部署配置超时')
  expect(document.querySelector('[role="alert"] button')?.textContent).toBe('重新加载')
  const deployment = await import('../deployment')
  expect(() => deployment.getBackendOrigin()).toThrow('尚未加载')
  vi.stubGlobal('fetch', async () => Response.json({ schemaVersion: 1, backendOrigin: 'https://paired.test' }))
  await deployment.loadDeploymentConfig()
  expect(deployment.getBackendOrigin()).toBe('https://paired.test')
})

it('rejects missing, invalid, mixed-content and credentialed configuration', async () => {
  const { parseDeploymentConfig } = await import('../deployment')
  for (const backendOrigin of ['', 'ftp://host', 'https://name:secret@host', 'https://host/api', 'http://host']) {
    expect(() => parseDeploymentConfig({ schemaVersion: 1, backendOrigin }, 'https://site.test')).toThrow()
  }
  expect(() => parseDeploymentConfig({ schemaVersion: 2, backendOrigin: '/' }, 'https://site.test')).toThrow()
  expect(parseDeploymentConfig({ schemaVersion: 1, backendOrigin: '/' }, 'https://site.test').backendOrigin).toBe(
    'https://site.test',
  )
})
it('uses only host supplied remote window configuration without permitting switches', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  Object.assign(window, {
    arcadiaRemotePlay: {
      getBootConfig: async () => ({
        schemaVersion: 1,
        backendOrigin: 'http://remote.test',
        mode: 'remote-play',
        sessionId: 'window',
      }),
    },
  })
  const deployment = await import('../deployment')
  await deployment.loadDeploymentConfig()
  expect(deployment.getBackendOrigin()).toBe('http://remote.test')
  expect(deployment.canSelectBackend()).toBe(false)
  expect(() => deployment.checkBackendSelection('http://other.test')).toThrow()
  expect(request).not.toHaveBeenCalled()
})
it('fails closed on a missing configuration response', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('', { status: 404 })),
  )
  const deployment = await import('../deployment')
  await expect(deployment.loadDeploymentConfig()).rejects.toThrow('404')
  expect(() => deployment.getBackendOrigin()).toThrow('尚未加载')
})

it('lets a standalone browser switch and restore an explicit server within this tab', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        schemaVersion: 1,
        backendOrigin: 'https://default.test',
        allowServerSelection: true,
      }),
    ),
  )
  const deployment = await import('../deployment')
  await deployment.loadDeploymentConfig()
  const { useAuthStore } = await import('@/stores/auth')
  setActivePinia(createPinia())
  const auth = useAuthStore()
  expect(auth.serverUrl).toBe('https://default.test')
  auth.setServerUrl('https://other.test')
  setActivePinia(createPinia())
  expect(useAuthStore().serverUrl).toBe('https://other.test')
  expect(deployment.getBackendOrigin()).toBe('https://default.test')
  expect(() => deployment.checkBackendSelection('https://other.test/api')).toThrow()
  expect(() =>
    deployment.parseDeploymentConfig(
      {
        schemaVersion: 1,
        backendOrigin: '/',
        allowServerSelection: 'true',
      },
      'https://site.test',
    ),
  ).toThrow('布尔值')
})

it('allows desktop play on HTTP(S) game servers without granting local host access', async () => {
  Object.assign(window, {
    arcadiaDesktop: {
      getBackendConfig: async () => ({ schemaVersion: 1, backendOrigin: 'https://official.test' }),
      getLocalBattleStatus: async () => ({
        status: 'running',
        url: 'http://127.0.0.1:9999',
        serverId: 'local',
        projectName: 'demo',
      }),
    },
  })
  const deployment = await import('../deployment')
  await deployment.loadDeploymentConfig()
  expect(deployment.canSelectBackend()).toBe(true)
  expect(() => deployment.checkBackendSelection('http://127.0.0.1:9999')).not.toThrow()
  expect(() => deployment.checkBackendSelection('http://localhost:9999')).not.toThrow()
  expect(() => deployment.checkBackendSelection('https://community.test')).not.toThrow()
  expect(() => deployment.checkBackendSelection('file:///etc')).toThrow()
  expect(() => deployment.checkBackendSelection('https://community.test/login')).toThrow()
})

it.each([undefined, true, false])('loads the deployment automatic connection default: %s', async autoConnect => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            schemaVersion: 1,
            backendOrigin: '/',
            autoConnect,
          }),
        ),
    ),
  )
  const deployment = await import('../deployment')
  await deployment.loadDeploymentConfig()
  expect(deployment.getDefaultAutoConnect()).toBe(autoConnect ?? true)
})

it.each(['false', 0, null])('rejects an invalid automatic connection default: %s', async autoConnect => {
  const { parseDeploymentConfig } = await import('../deployment')
  expect(() =>
    parseDeploymentConfig({ schemaVersion: 1, backendOrigin: '/', autoConnect }, 'https://site.test'),
  ).toThrow('布尔值')
})

it.each([
  ['https://api.battle.yuuinih.com', 'https://test-battle.fly.dev', null],
  ['https://api.battle.yuuinih.com', 'https://community.test', 'https://community.test'],
  ['https://community.test', 'https://test-battle.fly.dev', 'https://test-battle.fly.dev'],
])('restores a saved server for %s with previous selection %s', async (backendOrigin, saved, expected) => {
  vi.stubGlobal('fetch', async () => Response.json({ schemaVersion: 1, backendOrigin, allowServerSelection: true }))
  const key = 'arcadia-selected-server'
  sessionStorage.setItem(key, saved)
  const deployment = await import('../deployment')
  await deployment.loadDeploymentConfig()
  setActivePinia(createPinia())
  const { useAuthStore } = await import('@/stores/auth')
  expect(useAuthStore().serverUrl).toBe(expected ?? backendOrigin)
  expect(sessionStorage.getItem(key)).toBe(expected)
})
