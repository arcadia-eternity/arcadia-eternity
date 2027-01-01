import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { ElMessage } from 'element-plus'
import AccountPage from '../accountPage.vue'

vi.mock('vue-router', () => ({ useRouter: () => ({}), useRoute: () => ({ query: {} }) }))
vi.mock('element-plus', async importOriginal => ({
  ...(await importOriginal<typeof import('element-plus')>()),
  ElMessage: { error: vi.fn() },
}))
vi.mock('@/stores/player', () => ({
  usePlayerStore: () => ({ id: 'profile', name: 'Player', initializePlayer: async () => {} }),
}))
vi.mock('@/bootstrap/deployment', () => ({
  getBackendOrigin: () => 'https://game.example',
  canSelectBackend: () => false,
}))

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it('cancels only the departing page’s GitHub authorization and preserves a fresh authorization on return', async () => {
  const pinia = createPinia()
  const assign = vi.fn()
  vi.stubGlobal('location', { origin: 'https://game.example', protocol: 'https:', assign })
  const pending = Promise.withResolvers<Response>()
  const authorization = (state: string) =>
    Response.json({
      state,
      authorizationUrl: '/authorize/' + state,
      browserSecret: 'secret-' + state,
      expiresAt: Date.now() + 60_000,
    })
  const signals: AbortSignal[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input, init) => {
      if (String(input).endsWith('/server-info'))
        return Response.json({
          serverId: 'server',
          bootId: 'boot',
          protocolVersion: PROTOCOL_VERSION,
          authModes: ['account'],
          accountProviders: ['github'],
        })
      if (String(input).endsWith('/auth/github/authorizations')) {
        signals.push(init!.signal!)
        return signals.length === 1 ? pending.promise : authorization('current')
      }
      throw new Error('Unexpected request ' + input)
    }),
  )
  async function startAuthorization() {
    const wrapper = mount(AccountPage, {
      global: {
        plugins: [pinia],
        stubs: {
          RouterLink: true,
          ElCard: { template: '<section><slot /></section>' },
          ElButton: { template: '<button><slot /></button>' },
          ElTag: true,
          ElInput: true,
          ElIcon: true,
          ElAlert: true,
          ElDivider: true,
          ElEmpty: true,
        },
      },
    })
    await flushPromises()
    await wrapper
      .findAll('button')
      .find(button => button.text() === '使用 GitHub 登录')!
      .trigger('click')
    await flushPromises()
    return wrapper
  }
  const old = await startAuthorization()
  expect(signals[0].aborted).toBe(false)
  old.unmount()
  expect(signals[0].aborted).toBe(true)
  const current = await startAuthorization()
  expect(assign).toHaveBeenCalledWith('/authorize/current')
  pending.resolve(authorization('old'))
  await flushPromises()
  expect(assign).toHaveBeenCalledOnce()
  expect(ElMessage.error).not.toHaveBeenCalled()
  const key = 'server-github:' + encodeURIComponent('https://game.example/api/v1') + ':server'
  expect(JSON.parse(sessionStorage.getItem(key)!)).toMatchObject({ state: 'current', browserSecret: 'secret-current' })
  current.unmount()
})
