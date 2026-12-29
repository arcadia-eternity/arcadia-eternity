vi.mock('@/bootstrap/deployment', () => ({
  getBackendOrigin: () => 'http://localhost:8102',
  canSelectBackend: () => true,
  checkBackendSelection: () => {},
}))
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'

interface FakeOptions {
  serverUrl: string
  auth: { getToken(): string | null }
}
interface FakeClient {
  options: FakeOptions
  currentState: { status: string }
  emit(event: string, ...args: unknown[]): void
  handlers: Map<string, ((...args: unknown[]) => void)[]>
}

const mocks = vi.hoisted(() => ({
  auth: {
    hasSelectedServer: true,
    serverUrl: 'https://a.test',
    serverGeneration: 0,
    session: { seatId: 'seat-a', sessionId: 'session-a' },
    token: 'token-a',
    ensureSession: vi.fn(),
    getAccessToken: vi.fn(),
  },
  instances: [] as FakeClient[],
}))
vi.mock('@arcadia-eternity/client', () => ({
  BattleClient: class {
    serverUrl: string
    options: FakeOptions
    currentState = { status: 'disconnected', matchmaking: 'idle', battle: 'idle' }
    handlers = new Map<string, ((...args: unknown[]) => void)[]>()
    stateHandler: (() => void) | undefined
    constructor(options: FakeOptions) {
      this.options = options
      this.serverUrl = options.serverUrl
      mocks.instances.push(this)
    }
    onStateChange(handler: () => void) {
      this.stateHandler = handler
    }
    on(event: string, handler: (...args: unknown[]) => void) {
      this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler])
      return () => {}
    }
    off() {}
    disconnect() {
      this.currentState.status = 'disconnected'
      this.stateHandler?.()
      this.handlers.clear()
      this.stateHandler = undefined
    }
    async connect() {
      this.currentState.status = 'connected'
      this.stateHandler?.()
    }
    emit(event: string, ...args: unknown[]) {
      this.handlers.get(event)?.forEach(handler => handler(...args))
    }
  },
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => reactive(mocks.auth) }))
vi.mock('@/stores/player', () => ({ usePlayerStore: () => ({ id: 'profile', name: 'Player' }) }))
import { ClientUpdateRequiredError } from '@/services/serverProtocol'
import { useBattleClientStore } from '../battleClient'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.instances.length = 0
  Object.assign(reactive(mocks.auth), {
    serverGeneration: 0,
    serverUrl: 'https://a.test',
    hasSelectedServer: true,
    token: 'token-a',
  })
  mocks.auth.getAccessToken.mockImplementation(() => mocks.auth.token)
  mocks.auth.ensureSession.mockResolvedValue(undefined)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 200 })),
  )
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function stalledHealth(signal: AbortSignal) {
  return new Response(
    new ReadableStream({
      start(stream) {
        stream.enqueue(new TextEncoder().encode('{'))
        signal.addEventListener('abort', () => stream.error(signal.reason))
      },
    }),
    { status: 503 },
  )
}

it.each(['headers', 'body'])(
  'limits health checks with stalled %s to the warmup budget and allows retry',
  async phase => {
    vi.useFakeTimers()
    const request = vi.fn(async (_url: string, { signal }: { signal: AbortSignal }) => {
      if (phase === 'headers')
        return new Promise<Response>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
      return stalledHealth(signal)
    })
    vi.stubGlobal('fetch', request)
    const store = useBattleClientStore()
    store.initialize()
    const failure = expect(store.connect()).rejects.toThrow('服务器唤醒超时')
    await vi.advanceTimersByTimeAsync(3000)
    expect(request.mock.calls[0][1].signal.aborted).toBe(true)
    await vi.advanceTimersByTimeAsync(6999)
    expect(request).toHaveBeenCalledTimes(3)
    expect(store.isConnecting).toBe(true)
    expect(store.isServerWaking).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    await failure
    expect(request.mock.calls[2][1].signal.aborted).toBe(true)
    expect(mocks.auth.ensureSession).not.toHaveBeenCalled()
    expect(store.isConnecting).toBe(false)
    expect(store.isServerWaking).toBe(false)
    request.mockResolvedValueOnce(new Response(null, { status: 200 }))
    await store.connect()
    expect(store.isConnected).toBe(true)
    expect(store.connectionError).toBe('')
  },
)

it('aborts an incomplete health body immediately when switching servers', async () => {
  vi.useFakeTimers()
  const request = vi.fn(async (_url: string, { signal }: { signal: AbortSignal }) => stalledHealth(signal))
  vi.stubGlobal('fetch', request)
  const store = useBattleClientStore()
  store.initialize()
  const first = store.connect()
  await vi.advanceTimersByTimeAsync(1)
  store.replaceServer('https://b.test')
  expect(request.mock.calls[0][1].signal.aborted).toBe(true)
  await expect(first).rejects.toThrow('连接已取消')
  expect(store.connectionError).toBe('')
  expect(store.serverWarmupState).toBe('idle')
  expect(mocks.auth.ensureSession).not.toHaveBeenCalled()
})

it('retries a starting server and stops immediately for a complete draining response', async () => {
  vi.useFakeTimers()
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ state: 'starting' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ state: 'draining' }, { status: 503 }))
  vi.stubGlobal('fetch', request)
  const store = useBattleClientStore()
  store.initialize()
  const failure = expect(store.connect()).rejects.toThrow('服务器正在重启中')
  await vi.advanceTimersByTimeAsync(1000)
  await failure
  expect(request).toHaveBeenCalledTimes(2)
  expect(store.isConnecting).toBe(false)
  expect(store.isServerWaking).toBe(false)
  expect(mocks.auth.ensureSession).not.toHaveBeenCalled()
})

it('clips the final retry delay when a complete 503 arrives near the deadline', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', async () => {
    await new Promise(resolve => setTimeout(resolve, 500))
    return Response.json({ state: 'starting' }, { status: 503 })
  })
  const store = useBattleClientStore()
  store.initialize()
  const failure = expect(store.connect()).rejects.toThrow('服务器唤醒超时')
  await vi.advanceTimersByTimeAsync(9500)
  expect(store.isServerWaking).toBe(true)
  await vi.advanceTimersByTimeAsync(500)
  expect(store.isConnecting).toBe(false)
  await failure
})

it('cancels the old retry delay on a server switch without waiting for the next poll', async () => {
  vi.useFakeTimers()
  const request = vi.fn(async () => Response.json({ state: 'starting' }, { status: 503 }))
  vi.stubGlobal('fetch', request)
  const store = useBattleClientStore()
  store.initialize()
  const first = store.connect()
  await vi.advanceTimersByTimeAsync(1)
  store.replaceServer('https://b.test')
  await expect(first).rejects.toThrow('连接已取消')
  expect(request).toHaveBeenCalledTimes(1)
  expect(store.isConnecting).toBe(false)
  expect(store.serverWarmupState).toBe('idle')
})

it('scopes socket credentials and preserves room subscriptions when replacing a connection', async () => {
  const store = useBattleClientStore()
  const handler = vi.fn()
  store.on('privateRoomEvent', handler)
  store.initialize()
  const first = mocks.instances[0]
  first.emit('privateRoomEvent', 'from-a')
  const oldHandler = first.handlers.get('privateRoomEvent')![0]
  expect(handler).toHaveBeenCalledWith('from-a')
  expect(first.options.auth.getToken()).toBe('token-a')
  reactive(mocks.auth).serverGeneration++
  reactive(mocks.auth).token = 'token-b'
  store.replaceServer('https://b.test')
  expect(first.options.auth.getToken()).toBeNull()
  const second = mocks.instances[1]
  expect(second.options.auth.getToken()).toBe('token-b')
  second.emit('privateRoomEvent', 'from-b')
  oldHandler('late-from-a')
  expect(handler).toHaveBeenCalledWith('from-b')
  expect(handler).toHaveBeenCalledTimes(2)
})

it('restores state and room listeners after disconnecting and reconnecting the same client', async () => {
  const store = useBattleClientStore()
  const handler = vi.fn()
  store.on('privateRoomEvent', handler)
  store.initialize()
  store.disconnect()
  await store.connect()
  mocks.instances[0].emit('privateRoomEvent', 'after-reconnect')
  expect(handler).toHaveBeenCalledWith('after-reconnect')
  expect(store.currentState.status).toBe('connected')
})

it('cannot connect the replacement socket when the former health request resolves late', async () => {
  let finish!: (value: Response) => void
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>(resolve => {
          finish = resolve
        }),
    ),
  )
  const store = useBattleClientStore()
  store.initialize()
  const first = store.connect()
  reactive(mocks.auth).serverGeneration++
  store.replaceServer('https://b.test')
  finish(new Response('{}', { status: 200 }))
  await expect(first).rejects.toThrow('连接已取消')
  expect(mocks.auth.ensureSession).not.toHaveBeenCalled()
  expect(mocks.instances[1].currentState.status).toBe('disconnected')
})

it('does not connect a replacement socket after a former session request resolves late', async () => {
  let finish!: () => void
  mocks.auth.ensureSession.mockImplementationOnce(
    () =>
      new Promise<void>(resolve => {
        finish = resolve
      }),
  )
  const store = useBattleClientStore()
  store.initialize()
  const first = store.connect()
  await vi.waitFor(() => expect(mocks.auth.ensureSession).toHaveBeenCalledOnce())
  reactive(mocks.auth).serverGeneration++
  store.replaceServer('https://b.test')
  finish()
  await expect(first).rejects.toThrow('连接已取消')
  expect(mocks.instances[1].currentState.status).toBe('disconnected')
})

it('shares an in-flight connection across manual and automatic requests', async () => {
  const store = useBattleClientStore()
  store.initialize()
  let finish!: () => void
  mocks.auth.ensureSession.mockImplementation(
    () =>
      new Promise<void>(resolve => {
        finish = resolve
      }),
  )
  const first = store.connect()
  const second = store.connect()
  expect(store.isConnecting).toBe(true)
  await vi.waitFor(() => expect(finish).toBeDefined())
  finish()
  await Promise.all([first, second])
  expect(mocks.auth.ensureSession).toHaveBeenCalledTimes(1)
  expect(store.isConnecting).toBe(false)
})

it('clears the client update prompt when retrying with a compatible server', async () => {
  const store = useBattleClientStore()
  store.initialize()
  mocks.auth.ensureSession.mockRejectedValueOnce(new ClientUpdateRequiredError('请更新客户端'))
  await expect(store.connect()).rejects.toThrow('请更新客户端')
  expect(store.clientUpdateRequired).toBe(true)
  expect(store.connectionError).toBe('请更新客户端')
  await store.connect()
  expect(store.clientUpdateRequired).toBe(false)
  expect(store.connectionError).toBe('')
})
