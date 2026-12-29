import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import ManagementWindow from '@/features/management/ManagementWindow.vue'
import { loadDeploymentConfig } from '@/bootstrap/deployment'

const auth = reactive({
  serverUrl: 'https://paired.example',
  serverInfo: { authModes: ['account'], accountProviders: ['email'] },
  session: null,
  isAccount: false,
  restoreAccountProof: vi.fn(),
  refreshAccountContext: vi.fn(),
  completeGitHub: vi.fn(),
})
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('../guards', () => ({ battleGuard: vi.fn() }))

// Keep Vite compilation of the three lazy pages separate from the navigation lifecycle.
beforeAll(async () => {
  await Promise.all([
    import('@/pages/accountPage.vue'),
    import('@/features/management/ManagementPage.vue'),
    import('@/features/content/EnvironmentManagerPage.vue'),
  ])
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  localStorage.clear()
  sessionStorage.clear()
  window.history.replaceState({}, '', '/')
})

it('limits a management window to server administration and preserves login callbacks across redirects', async () => {
  vi.stubEnv('VITE_STATIC_MODE', '0')
  vi.stubGlobal('scrollTo', vi.fn())
  const close = vi.fn()
  vi.stubGlobal('arcadiaRemotePlay', {
    getBootConfig: async () => ({
      schemaVersion: 1,
      purpose: 'management',
      backendOrigin: auth.serverUrl,
      autoConnect: false,
    }),
    close,
  })
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/capabilities')) return Response.json({ supportedFeatures: ['accounts'] })
    return Response.json({ error: { code: 'MANAGEMENT_UNAUTHENTICATED' } }, { status: 401 })
  })
  window.history.replaceState({}, '', '/account?code=once&state=expected')
  await loadDeploymentConfig()
  const { default: router } = await import('../index')
  const page = mount(ManagementWindow, { global: { plugins: [router, createPinia(), ElementPlus] } })
  try {
    await router.isReady()
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/account?returnTo=management')
    expect(auth.completeGitHub).toHaveBeenCalledWith(
      'expected',
      'once',
      expect.objectContaining({ id: expect.any(String) }),
    )
    expect(page.text()).toContain('发送登录验证码')
    expect(page.text()).not.toContain('本地档案')
    auth.isAccount = true
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/management?target=server'))
    await flushPromises()
    expect(page.text()).toContain('登录管理后台')
    expect(page.text()).not.toContain('记住此设备')
    expect(page.text()).not.toMatch(/远征|返回游戏|返回服务器页|打开导航/)
    for (const path of [
      '/',
      '/expedition',
      '/profile',
      '/team-builder',
      '/battle',
      '/creation/preview',
      '/packages',
      '/environments?target=local',
    ]) {
      await router.push(path)
      expect(router.currentRoute.value.fullPath).toBe('/management?target=server')
    }
    await router.push('/environments?target=server')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('Environments')
    expect(page.text()).toContain('返回管理后台')
    expect(page.text()).not.toContain('浏览器包库')
    router.back()
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('Management'))
    await page.get('nav[aria-label="远程管理"] button').trigger('click')
    expect(close).toHaveBeenCalledOnce()
    expect(auth.completeGitHub).toHaveBeenCalledOnce()
  } finally {
    page.unmount()
    router.options.history.destroy()
  }
})
