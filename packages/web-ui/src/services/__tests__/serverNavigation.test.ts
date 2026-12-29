import { beforeEach, expect, it, vi } from 'vitest'
import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
const mocks = vi.hoisted(() => ({
  client: { serverUrl: 'https://official.test', isConnected: true, connect: vi.fn() },
  rooms: { currentRoom: null as null | { status: string }, switchServer: vi.fn() },
  auth: { isAccount: false },
  matchmaking: { waiting: false },
  confirm: vi.fn(),
}))
vi.mock('@/stores/battleClient', () => ({ useBattleClientStore: () => mocks.client }))
vi.mock('@/stores/privateRoom', () => ({ usePrivateRoomStore: () => mocks.rooms }))
vi.mock('@/bootstrap/deployment', () => ({ checkBackendSelection: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('@/stores/matchmaking', () => ({ useMatchmakingStore: () => mocks.matchmaking }))
vi.mock('element-plus', () => ({ ElMessageBox: { confirm: mocks.confirm } }))
import { enterLocalServer, enterServer, serverOrigin } from '../serverNavigation'
beforeEach(() => {
  vi.clearAllMocks()
  mocks.rooms.currentRoom = null
  mocks.auth.isAccount = false
  mocks.matchmaking.waiting = false
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ serverId: 'test', protocolVersion: PROTOCOL_VERSION })),
  )
  mocks.client.serverUrl = 'https://official.test'
  mocks.client.isConnected = true
  vi.stubGlobal('arcadiaDesktop', {
    getLocalBattleStatus: async () => ({ status: 'running', url: 'http://127.0.0.1:8102' }),
  })
})
it('uses the actual main-process host when the user enters its lobby', async () => {
  expect(await enterLocalServer()).toBe(true)
  expect(mocks.rooms.switchServer).toHaveBeenCalledWith('http://127.0.0.1:8102')
})
it('cancelling a switch preserves the current room and play connection', async () => {
  mocks.rooms.currentRoom = { status: 'started' }
  mocks.confirm.mockRejectedValueOnce('cancel')
  expect(await enterLocalServer()).toBe(false)
  expect(mocks.rooms.switchServer).not.toHaveBeenCalled()
})
it('checks the target without credentials and warns before leaving a queue and account', async () => {
  mocks.auth.isAccount = true
  mocks.matchmaking.waiting = true
  mocks.confirm.mockRejectedValueOnce('cancel')
  expect(await enterServer('https://friends.test')).toBe(false)
  expect(fetch).toHaveBeenCalledWith(
    'https://friends.test/api/v1/server-info',
    expect.objectContaining({
      credentials: 'omit',
      redirect: 'error',
    }),
  )
  expect(mocks.confirm.mock.calls[0][0]).toMatch(/friends.test.*取消当前匹配.*当前账号/)
  expect(mocks.rooms.switchServer).not.toHaveBeenCalled()
})
it('requests a client update without leaving the current server for a newer target', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ serverId: 'test', protocolVersion: PROTOCOL_VERSION + 1 }))
  await expect(enterServer('https://friends.test')).rejects.toThrow('请更新客户端')
  expect(mocks.rooms.switchServer).not.toHaveBeenCalled()
})
it('keeps the current connection when the target is incompatible', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ serverId: 'test', protocolVersion: -1 }))
  await expect(enterServer('https://friends.test')).rejects.toThrow('不兼容')
  expect(mocks.rooms.switchServer).not.toHaveBeenCalled()
})
it('reentering the same server does not leave its room', async () => {
  mocks.client.serverUrl = 'http://127.0.0.1:8102'
  mocks.rooms.currentRoom = { status: 'waiting' }
  expect(await enterLocalServer()).toBe(true)
  expect(mocks.confirm).not.toHaveBeenCalled()
  expect(mocks.rooms.switchServer).not.toHaveBeenCalled()
})
it('accepts only server origins, never credentials or routes', () => {
  expect(serverOrigin(' https://example.com/ ')).toBe('https://example.com')
  for (const value of [
    'file:///tmp',
    'https://u:p@example.com',
    'https://example.com/path',
    'https://example.com?token=x',
  ])
    expect(() => serverOrigin(value)).toThrow()
})
