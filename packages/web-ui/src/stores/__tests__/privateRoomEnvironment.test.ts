import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { roomFixture, environmentFixture } from './fixtures/rooms'
import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { reactive, nextTick } from 'vue'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  route: { path: '/', query: {} as Record<string, string>, name: 'Lobby' },
  battle: {
    initBattle: vi.fn(),
    initBattleWithState: vi.fn(),
    resetBattleWithoutSurrender: vi.fn(),
    isOfflineBattle: false,
    battleInterface: null as unknown,
    _initializationGeneration: 0,
    playerId: 'host',
    fetchAvailableSelection: vi.fn(),
    battleState: null as unknown,
    availableActions: [] as unknown[],
    installBattleSnapshot: vi.fn(() => true),
    lastProcessedSequenceId: -1,
    waitingForResponse: false,
    errorMessage: null as string | null,
  },
  client: {
    _instance: { adoptPrivateRoomBattle: vi.fn() },
    currentState: { matchmaking: 'idle' },
    isConnected: true,
    cancelMatchmaking: vi.fn(),
    joinMatchmaking: vi.fn(),
    createPrivateRoom: vi.fn(),
    playerId: 'host',
    serverUrl: 'https://server-a.test',
    on: vi.fn(),
    joinPrivateRoom: vi.fn(),
    joinPrivateRoomAsSpectator: vi.fn(),
    getPrivateRoomInfo: vi.fn(),
    leavePrivateRoom: vi.fn(),
    toggleRoomReady: vi.fn(),
    startRoomBattle: vi.fn(),
    disconnect: vi.fn(),
    replaceServer: vi.fn(),
    connect: vi.fn(),
  },
  auth: {
    serverGeneration: 0,
    serverUrl: 'https://server-a.test',
    hasSelectedServer: true,
    setServerUrl: vi.fn(),
    checkServerUrl: vi.fn(),
    serverInfo: {
      serverId: 'server-a',
      bootId: 'boot-a',
      runtime: { kind: 'native-v4', contentRevision: 'r', coreBuildId: 'incorrect', registryBuildId: 'incorrect' },
    },
  },
  gameData: { applyServerEnvironment: vi.fn(), clearServerEnvironment: vi.fn() },
  list: vi.fn(),
  prepare: vi.fn(),
  preparePeer: vi.fn(),
}))
vi.mock('vue-router', () => ({
  useRouter: () => ({ currentRoute: { value: mocks.route }, push: mocks.push }),
}))
vi.mock('@/stores/battleClient', async () => {
  const { reactive } = await import('vue')
  return { useBattleClientStore: () => reactive(mocks.client) }
})
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('@/stores/battle', () => ({ useBattleStore: () => mocks.battle }))
vi.mock('@/stores/player', () => ({ usePlayerStore: () => ({}) }))
vi.mock('@/stores/petStorage', () => ({ usePetStorageStore: () => ({ getCurrentTeam: () => [] }) }))
vi.mock('@/stores/gameData', () => ({ useGameDataStore: () => mocks.gameData }))
vi.mock('@/stores/serverState', () => ({ useServerStateStore: () => ({ updateServerState: vi.fn() }) }))
vi.mock('@/services/serverEnvironment', () => ({
  listServerEnvironments: mocks.list,
  prepareServerEnvironment: mocks.prepare,
}))
vi.mock('@/services/peerEnvironment', () => ({ preparePeerEnvironment: mocks.preparePeer }))

import { usePrivateRoomStore } from '../privateRoom'

beforeEach(() => {
  vi.clearAllMocks()
  setActivePinia(createPinia())
  Object.assign(mocks.route, { path: '/', query: {}, name: 'Lobby' })
  mocks.battle.isOfflineBattle = false
  mocks.battle.battleInterface = null
  mocks.battle.battleState = null
  mocks.battle.initBattle.mockImplementation(async system => {
    mocks.battle.battleInterface = system
    mocks.battle.battleState = { status: 'On' }
  })
  mocks.battle.initBattleWithState.mockImplementation(async (system, _player, state) => {
    mocks.battle.battleInterface = system
    mocks.battle.battleState = state
  })
  mocks.battle._initializationGeneration = 0
  mocks.battle.fetchAvailableSelection.mockReset().mockResolvedValue([])
  reactive(mocks.client).isConnected = true
  reactive(mocks.client).serverUrl = 'https://server-a.test'
  mocks.auth.serverUrl = 'https://server-a.test'
  mocks.auth.serverGeneration = 0
  mocks.auth.serverInfo.runtime.kind = 'native-v4'
  mocks.auth.checkServerUrl.mockImplementation((value: string) => value)
  mocks.auth.setServerUrl.mockImplementation((value: string) => {
    mocks.auth.serverUrl = value
    mocks.auth.serverGeneration++
  })
  mocks.client.replaceServer.mockImplementation((value: string) => {
    reactive(mocks.client).serverUrl = value
  })
  mocks.client.connect.mockResolvedValue(undefined)
  mocks.client.createPrivateRoom.mockResolvedValue('ABC123')
  mocks.client.joinPrivateRoom.mockResolvedValue(undefined)
  mocks.client.joinPrivateRoomAsSpectator.mockResolvedValue(undefined)
  mocks.client.leavePrivateRoom.mockResolvedValue(undefined)
  mocks.client.getPrivateRoomInfo.mockResolvedValue({
    config: { roomCode: 'ABC123', hostPlayerId: 'host', battleMode: 'p2p' },
    players: [{ playerId: 'host', isReady: false }],
    spectators: [],
    status: 'waiting',
  })
})

it('rejects a peer-only published environment before sending a server-authority room request', async () => {
  const store = usePrivateRoomStore()
  store.environments = [environmentFixture({ id: 'peer-environment', executionPolicy: 'peer' })]
  await expect(store.createRoom({ battleMode: 'server' }, 'peer-environment')).rejects.toThrow('仅允许玩家主机运行')
  expect(mocks.client.createPrivateRoom).not.toHaveBeenCalled()
  expect(mocks.preparePeer).not.toHaveBeenCalled()
})

it.each(['peer', 'server', undefined] as const)(
  'prepares peer materials for a %s listing before creating a P2P room',
  async executionPolicy => {
    const store = usePrivateRoomStore()
    const runtime = {
      kind: 'native-v4' as const,
      contentRevision: 'peer-r',
      coreBuildId: 'peer-c',
      registryBuildId: 'peer-g',
    }
    store.environments = [
      environmentFixture({ id: 'peer-environment', executionPolicy, peerRevision: 'peer-materials', runtime }),
    ] as typeof store.environments
    let finish!: (value: unknown) => void
    mocks.preparePeer.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve
        }),
    )
    const creating = store.createRoom({ battleMode: 'p2p' }, 'peer-environment')
    await vi.waitFor(() => expect(mocks.preparePeer).toHaveBeenCalledOnce())
    expect(mocks.client.createPrivateRoom).not.toHaveBeenCalled()
    finish({ environment: { revision: 'peer-materials' }, acceptance: {} })
    await creating
    expect(mocks.client.createPrivateRoom).toHaveBeenCalledWith({
      config: { battleMode: 'p2p' },
      environmentId: 'peer-environment',
      expectedRuntime: runtime,
    })
    store.cleanup()
  },
)

it('starts as a spectating host without sending a team', async () => {
  const store = usePrivateRoomStore()
  store.currentRoom = roomFixture({
    status: 'ready',
    players: [
      { playerId: 'a', isReady: true },
      { playerId: 'b', isReady: true },
    ],
  })
  store.currentRoom.spectators.push({ ...store.currentRoom.players[0], playerId: 'host' })
  expect(store.canStartBattle).toBe(true)
  await store.startBattle()
  expect(mocks.client.startRoomBattle).toHaveBeenCalledWith(undefined, undefined)
})

it('prepares peer execution materials for peer matchmaking instead of accepting display metadata alone', async () => {
  const store = usePrivateRoomStore()
  const descriptor = environmentFixture({ id: 'peer-environment', executionPolicy: 'peer' })
  store.environments = [descriptor] as typeof store.environments
  mocks.preparePeer.mockResolvedValueOnce({
    environment: { revision: 'peer-materials' },
    content: { species: [], skills: [], marks: [] },
    acceptance: { environmentId: descriptor.id, peerRevision: 'peer-materials', resourcesReady: true },
  })
  const result = await store.prepareMatchmakingEnvironment(descriptor.id)
  expect(mocks.preparePeer).toHaveBeenCalledOnce()
  expect(mocks.prepare).not.toHaveBeenCalled()
  expect(result.acceptance).toMatchObject({ peerRevision: 'peer-materials' })
  expect(mocks.gameData.applyServerEnvironment).not.toHaveBeenCalled()
})

it('uses the server-selected default for matchmaking when it lists an explicit content package', async () => {
  const store = usePrivateRoomStore()
  const descriptor = {
    id: 'default-environment',
    isDefault: true,
    packages: [{ name: '@arcadia-eternity/data-pack-base', version: '1.0.0', projectId: 'base', namespace: 'base' }],
  }
  store.environments = [{ id: 'other-environment', packages: [] }, descriptor] as typeof store.environments
  mocks.prepare.mockResolvedValueOnce({ content: { species: [], skills: [], marks: [] }, acceptance: {} })
  const result = await store.prepareMatchmakingEnvironment()
  expect(result.descriptor.id).toBe(descriptor.id)
})

it('leaves the old room before replacing its authentication and connection', async () => {
  const store = usePrivateRoomStore()
  store.currentRoom = roomFixture({ config: { roomCode: 'ABC123' }, status: 'waiting' })
  await store.switchServer('https://server-b.test')
  expect(mocks.client.leavePrivateRoom).toHaveBeenCalledOnce()
  expect(mocks.client.leavePrivateRoom.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.client.disconnect.mock.invocationCallOrder[0],
  )
  expect(mocks.client.disconnect.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.auth.setServerUrl.mock.invocationCallOrder[0],
  )
  expect(mocks.auth.setServerUrl).toHaveBeenCalledWith('https://server-b.test')
  expect(mocks.client.replaceServer).toHaveBeenCalledWith('https://server-b.test')
  expect(mocks.client.connect).toHaveBeenCalledOnce()
  expect(store.currentRoom).toBeNull()
  expect(store.isSwitchingServer).toBe(false)
})

it('keeps the old authority when leaving its room fails', async () => {
  const store = usePrivateRoomStore()
  store.currentRoom = roomFixture({ config: { roomCode: 'ABC123' }, status: 'waiting' })
  mocks.client.leavePrivateRoom.mockRejectedValueOnce(new Error('leave failed'))
  await expect(store.switchServer('https://server-b.test')).rejects.toThrow('leave failed')
  expect(store.currentRoom?.config.roomCode).toBe('ABC123')
  expect(mocks.auth.setServerUrl).not.toHaveBeenCalled()
  expect(mocks.client.disconnect).not.toHaveBeenCalled()
})

it('does not leave a room if server selection storage cannot be prepared', async () => {
  const store = usePrivateRoomStore()
  store.currentRoom = roomFixture({ config: { roomCode: 'ABC123' }, status: 'waiting' })
  mocks.auth.checkServerUrl.mockImplementationOnce(() => {
    throw new Error('storage unavailable')
  })
  await expect(store.switchServer('https://server-b.test')).rejects.toThrow('storage unavailable')
  expect(mocks.client.leavePrivateRoom).not.toHaveBeenCalled()
  expect(mocks.client.disconnect).not.toHaveBeenCalled()
  expect(store.currentRoom?.config.roomCode).toBe('ABC123')
})

it('reconnects the old authority if persisting selection fails before authentication changes', async () => {
  const store = usePrivateRoomStore()
  mocks.auth.setServerUrl.mockImplementationOnce(() => {
    throw new Error('storage unavailable')
  })
  await expect(store.switchServer('https://server-b.test')).rejects.toThrow('storage unavailable')
  expect(mocks.client.replaceServer).toHaveBeenCalledWith('https://server-a.test')
  expect(mocks.client.connect).toHaveBeenCalledOnce()
  expect(mocks.auth.serverUrl).toBe('https://server-a.test')
})

it('explains when the old connection was stopped and the new server is unavailable', async () => {
  const store = usePrivateRoomStore()
  mocks.client.connect.mockRejectedValueOnce(new Error('timeout'))
  await expect(store.switchServer('https://server-b.test')).rejects.toThrow(
    '旧服务器连接已终止，无法连接新服务器：timeout',
  )
  expect(mocks.auth.serverUrl).toBe('https://server-b.test')
  expect(store.isSwitchingServer).toBe(false)
})

it('waits for an in-flight join and then leaves that room before switching', async () => {
  let resolveJoin!: () => void
  mocks.client.joinPrivateRoom.mockImplementationOnce(
    () =>
      new Promise<void>(resolve => {
        resolveJoin = resolve
      }),
  )
  mocks.client.getPrivateRoomInfo.mockResolvedValueOnce({
    config: { roomCode: 'ABC123', hostPlayerId: 'host', battleMode: 'server' },
    players: [{ playerId: 'host', isReady: false }],
    spectators: [],
    status: 'waiting',
  })
  const store = usePrivateRoomStore()
  const joining = store.joinRoom('ABC123')
  const switching = store.switchServer('https://server-b.test')
  expect(mocks.auth.setServerUrl).not.toHaveBeenCalled()
  resolveJoin()
  await joining
  await switching
  expect(mocks.client.leavePrivateRoom).toHaveBeenCalledOnce()
  expect(mocks.auth.setServerUrl).toHaveBeenCalledWith('https://server-b.test')
})

it('allows the newest switch to win when an older connection finishes late', async () => {
  const store = usePrivateRoomStore()
  let finishFirst!: () => void
  mocks.client.connect.mockImplementationOnce(
    () =>
      new Promise<void>(resolve => {
        finishFirst = resolve
      }),
  )
  const first = store.switchServer('https://server-b.test')
  await vi.waitFor(() => expect(mocks.client.connect).toHaveBeenCalledOnce())
  await store.switchServer('https://server-c.test')
  finishFirst()
  await first
  expect(mocks.auth.serverUrl).toBe('https://server-c.test')
  expect(mocks.client.serverUrl).toBe('https://server-c.test')
  expect(store.isSwitchingServer).toBe(false)
})

it('discards an old catalog response after the active connection changes', async () => {
  const store = usePrivateRoomStore()
  let resolveA!: (value: unknown[]) => void
  mocks.list
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveA = resolve
        }),
    )
    .mockResolvedValueOnce([{ id: 'server-b', packages: [] }])
  const first = store.refreshEnvironments()
  reactive(mocks.client).serverUrl = 'https://server-b.test'
  await nextTick()
  await store.refreshEnvironments()
  resolveA([{ id: 'server-a', packages: [] }])
  await first
  expect(store.environments.map(item => item.id)).toEqual(['server-b'])
  expect(mocks.list).toHaveBeenNthCalledWith(1, 'https://server-a.test', expect.any(Function), expect.any(AbortSignal))
  expect(mocks.list).toHaveBeenNthCalledWith(2, 'https://server-b.test', expect.any(Function), expect.any(AbortSignal))
})

for (const spectator of [false, true])
  it(`releases the seat if a ${spectator ? 'spectator' : 'player'} joins an incompatible P2P room`, async () => {
    mocks.auth.serverInfo.runtime.kind = 'unsupported'
    const store = usePrivateRoomStore()
    const joining = spectator ? store.joinAsSpectator('ABC123') : store.joinRoom('ABC123')
    await expect(joining).rejects.toThrow('服务器没有提供可用的原生对战版本')
    expect(mocks.client.leavePrivateRoom).toHaveBeenCalledOnce()
    expect(store.currentRoom).toBeNull()
  })

it('releases an admitted seat if retrieving room details fails', async () => {
  mocks.client.getPrivateRoomInfo.mockRejectedValueOnce(new Error('network'))
  const store = usePrivateRoomStore()
  await expect(store.joinRoom('ABC123')).rejects.toThrow('network')
  expect(mocks.client.leavePrivateRoom).toHaveBeenCalledOnce()
  expect(store.currentRoom).toBeNull()
})

it.each([true, false])('prepares server content on ready with local UGC packages=%s', async ugc => {
  const descriptor = {
    id: 'a'.repeat(64),
    protocolVersion: PROTOCOL_VERSION,
    resourceRevision: 'b'.repeat(64),
    packages: ugc ? [{ name: 'ugc', version: '1', projectId: 'ugc', namespace: 'ugc' }] : [],
    resources: [],
  }
  const acceptance = {
    environmentId: descriptor.id,
    protocolVersion: PROTOCOL_VERSION,
    resourceRevision: descriptor.resourceRevision,
    resourcesReady: true,
  }
  mocks.client.getPrivateRoomInfo.mockResolvedValue({
    config: { roomCode: 'ABC123', hostPlayerId: 'host', battleMode: 'server' },
    environment: descriptor,
    players: [{ playerId: 'host', isReady: false }],
    spectators: [],
    status: 'waiting',
  })
  mocks.prepare.mockResolvedValue({ content: { species: [], skills: [], marks: [] }, acceptance })
  const store = usePrivateRoomStore()
  await store.joinRoom('ABC123')
  await store.toggleReady()
  expect(mocks.client.joinPrivateRoom).toHaveBeenCalledWith({
    roomCode: 'ABC123',
    password: undefined,
    environmentTransports: { direct: false, relay: true },
  })
  expect(mocks.client.toggleRoomReady).toHaveBeenCalledWith([], acceptance)
  expect(mocks.gameData.applyServerEnvironment).toHaveBeenCalled()
  store.cleanup()
})

it('does not apply a response from an old server even when both servers use the same environment id', async () => {
  const descriptor = {
    id: 'a'.repeat(64),
    protocolVersion: PROTOCOL_VERSION,
    resourceRevision: 'b'.repeat(64),
    packages: [{ name: 'ugc', version: '1', projectId: 'ugc', namespace: 'ugc' }],
    resources: [],
  }
  mocks.client.getPrivateRoomInfo.mockResolvedValue({
    config: { roomCode: 'ABC123', hostPlayerId: 'host', battleMode: 'server' },
    environment: descriptor,
    players: [{ playerId: 'host', isReady: false }],
    spectators: [],
    status: 'waiting',
  })
  let finish!: (value: unknown) => void
  mocks.prepare.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve
      }),
  )
  const store = usePrivateRoomStore()
  const joining = store.joinRoom('ABC123')
  await vi.waitFor(() => expect(mocks.prepare).toHaveBeenCalledOnce())
  reactive(mocks.client).serverUrl = 'https://server-b.test'
  finish({ content: { species: [], skills: [], marks: [] }, acceptance: {} })
  await expect(joining).rejects.toThrow('房间环境已变化')
  expect(mocks.gameData.applyServerEnvironment).not.toHaveBeenCalled()
  expect(mocks.client.leavePrivateRoom).not.toHaveBeenCalled()
})

for (const fails of [false, true]) {
  it(`ignores an old battle initialization after switching servers (${fails ? 'failure' : 'success'})`, async () => {
    let finish!: () => void
    mocks.battle.initBattle.mockImplementationOnce(
      () =>
        new Promise<void>((resolve, reject) => {
          finish = () => (fails ? reject(new Error('old connection failed')) : resolve())
        }),
    )
    const store = usePrivateRoomStore()
    store.currentRoom = roomFixture({
      config: { roomCode: 'AAAAAA', battleMode: 'server', hostPlayerId: 'host' },
      status: 'started',
      players: [{ playerId: 'host' }],
      spectators: [],
      battleRoomId: 'battle-a',
    })
    const handler = mocks.client.on.mock.calls.find(([name]) => name === 'privateRoomEvent')![1]
    const old = handler({ type: 'battleStarted', data: { battleMode: 'server', battleRoomId: 'battle-a' } })
    await vi.waitFor(() => expect(mocks.battle.initBattle).toHaveBeenCalledOnce())
    const isCurrent = mocks.battle.initBattle.mock.calls[0][3]
    expect(isCurrent()).toBe(true)
    await store.switchServer('https://server-b.test')
    expect(isCurrent()).toBe(false)
    finish()
    await old
    expect(mocks.push).not.toHaveBeenCalled()
    expect(store.error).toBeNull()
    expect(store.currentRoom).toBeNull()
  })
}

it('does not initialize a P2P battle after its room lookup finishes on a different server', async () => {
  let finish!: (room: unknown) => void
  mocks.client.getPrivateRoomInfo.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve
      }),
  )
  const store = usePrivateRoomStore()
  const room: Parameters<typeof roomFixture>[0] = {
    config: { roomCode: 'AAAAAA', battleMode: 'p2p', hostPlayerId: 'host' },
    status: 'started',
    players: [{ playerId: 'host' }],
    spectators: [],
    battleRoomId: 'battle-a',
  }
  store.currentRoom = roomFixture(room)
  const handler = mocks.client.on.mock.calls.find(([name]) => name === 'privateRoomEvent')![1]
  const old = handler({ type: 'battleStarted', data: { battleMode: 'p2p', battleRoomId: 'battle-a' } })
  await store.switchServer('https://server-b.test')
  finish(room)
  await old
  expect(store.currentRoom).toBeNull()
  expect(mocks.battle.initBattle).not.toHaveBeenCalled()
  expect(mocks.push).not.toHaveBeenCalled()
})

it('keeps a running battle active if leaving the old server fails', async () => {
  const store = usePrivateRoomStore()
  store.currentRoom = roomFixture({
    config: { roomCode: 'AAAAAA', battleMode: 'server', hostPlayerId: 'host' },
    status: 'started',
    players: [{ playerId: 'host' }],
    spectators: [],
    battleRoomId: 'battle-a',
  })
  mocks.battle.initBattle.mockResolvedValueOnce(undefined)
  const handler = mocks.client.on.mock.calls.find(([name]) => name === 'privateRoomEvent')![1]
  await handler({ type: 'battleStarted', data: { battleMode: 'server', battleRoomId: 'battle-a' } })
  const isCurrent = mocks.battle.initBattle.mock.calls[0][3]
  mocks.client.leavePrivateRoom.mockImplementationOnce(async () => {
    expect(isCurrent()).toBe(true)
    throw new Error('leave failed')
  })
  await expect(store.switchServer('https://server-b.test')).rejects.toThrow('leave failed')
  expect(isCurrent()).toBe(true)
  expect(store.currentRoom?.battleRoomId).toBe('battle-a')
})

it('discards a superseded admission response even on the same server', async () => {
  const store = usePrivateRoomStore()
  const stale = Promise.withResolvers<unknown[]>()
  const current = { id: 'match-environment', packages: [], matchmakingEnabled: false }
  mocks.list.mockReturnValueOnce(stale.promise).mockResolvedValueOnce([current])
  const joining = store.joinMatchmaking([], current.id)
  await store.refreshEnvironments()
  stale.resolve([{ ...current, matchmakingEnabled: true }])
  await expect(joining).rejects.toThrow('对战内容已变化')
  expect(store.environments).toEqual([current])
  expect(mocks.prepare).not.toHaveBeenCalled()
  expect(mocks.client.joinMatchmaking).not.toHaveBeenCalled()
})

it('cancels content preparation before it can apply metadata or enter matchmaking', async () => {
  const store = usePrivateRoomStore()
  const descriptor = { id: 'match-environment', packages: [] }
  mocks.list.mockResolvedValueOnce([descriptor])
  let finish!: (value: unknown) => void
  mocks.prepare.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve
      }),
  )
  const joining = store.joinMatchmaking([], descriptor.id)
  const rejected = expect(joining).rejects.toThrow('对战内容已变化')
  await vi.waitFor(() => expect(mocks.prepare).toHaveBeenCalledOnce())
  await store.cancelMatchmaking()
  finish({ content: { species: [], skills: [], marks: [] }, acceptance: {} })
  await rejected
  expect(mocks.client.joinMatchmaking).not.toHaveBeenCalled()
  expect(mocks.gameData.applyServerEnvironment).not.toHaveBeenCalled()
})

it('cancels the old matchmaking queue before switching servers', async () => {
  const store = usePrivateRoomStore()
  mocks.client.currentState.matchmaking = 'searching'
  mocks.client.cancelMatchmaking.mockResolvedValueOnce(undefined)
  await store.switchServer('https://server-b.test')
  expect(mocks.client.cancelMatchmaking).toHaveBeenCalledOnce()
  expect(mocks.client.cancelMatchmaking.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.client.disconnect.mock.invocationCallOrder[0],
  )
  mocks.client.currentState.matchmaking = 'idle'
})

it('does not initialize or route a recovered server battle before the shared room catalog is accepted', async () => {
  const store = usePrivateRoomStore()
  store.currentRoom = roomFixture({
    config: { roomCode: 'ABC123', battleMode: 'server', hostPlayerId: 'host' },
    status: 'started',
    players: [{ playerId: 'host', sessionId: 'host-session' }],
    spectators: [],
    battleRoomId: 'recovered-battle',
    environment: environmentFixture({ id: 'recovered-env', resourceRevision: 'r', packages: [] }),
  })
  let finish!: (value: unknown) => void
  mocks.prepare.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve
      }),
  )
  const handler = mocks.client.on.mock.calls.find(([name]) => name === 'privateRoomEvent')![1]
  const restoring = handler({ type: 'battleStarted', data: { battleMode: 'server', battleRoomId: 'recovered-battle' } })
  await vi.waitFor(() => expect(mocks.prepare).toHaveBeenCalledOnce())
  expect(mocks.battle.initBattle).not.toHaveBeenCalled()
  expect(mocks.push).not.toHaveBeenCalled()
  finish({ content: { species: [], skills: [], marks: [] }, acceptance: {} })
  await restoring
  expect(mocks.gameData.applyServerEnvironment).toHaveBeenCalledOnce()
  expect(mocks.gameData.applyServerEnvironment.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.battle.initBattle.mock.invocationCallOrder[0],
  )
})

it('keeps the local battle active when a background room resumes and then closes', async () => {
  const rooms = usePrivateRoomStore()
  mocks.battle.isOfflineBattle = true
  mocks.battle.battleInterface = {}
  Object.assign(mocks.route, { name: 'Battle', path: '/battle', query: { dev: 'true' } })
  rooms.currentRoom = roomFixture({
    config: { roomCode: 'ABC123', battleMode: 'server', hostPlayerId: 'host' },
    status: 'started',
    players: [{ playerId: 'host', sessionId: 'host-session' }],
    battleRoomId: 'background-battle',
  })
  const handler = mocks.client.on.mock.calls.find(([name]) => name === 'privateRoomEvent')![1]
  await handler({ type: 'battleStarted', data: { battleMode: 'server', battleRoomId: 'background-battle' } })
  await rooms.resumeActiveBattle()
  await handler({ type: 'roomClosed', data: { reason: 'ADMIN_TERMINATED' } })
  expect(rooms.currentRoom).toBeNull()
  expect(mocks.prepare).not.toHaveBeenCalled()
  expect(mocks.battle.initBattle).not.toHaveBeenCalled()
  expect(mocks.battle.resetBattleWithoutSurrender).not.toHaveBeenCalled()
  expect(mocks.push).not.toHaveBeenCalled()
})

it('restores a reconnect snapshot only after the shared server environment is ready', async () => {
  const store = usePrivateRoomStore()
  store.currentRoom = roomFixture({
    config: { roomCode: 'ABC123', battleMode: 'server', hostPlayerId: 'host' },
    status: 'started',
    players: [{ playerId: 'host', sessionId: 'host-session' }],
    spectators: [],
    battleRoomId: 'recovered-battle',
    environment: environmentFixture({ id: 'recovered-env', resourceRevision: 'r', packages: [] }),
  })
  let finish!: (value: unknown) => void
  mocks.prepare.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve
      }),
  )
  const state = { status: 'On', sequenceId: 5 } as import('@arcadia-eternity/const').BattleState
  const restoring = store.restoreServerBattle('recovered-battle', state, () => true)
  await vi.waitFor(() => expect(mocks.prepare).toHaveBeenCalledOnce())
  expect(mocks.battle.initBattleWithState).not.toHaveBeenCalled()
  finish({ content: { species: [], skills: [], marks: [] }, acceptance: {} })
  await restoring
  expect(mocks.battle.initBattleWithState).toHaveBeenCalledWith(expect.anything(), 'host', state, expect.any(Function))
  expect(mocks.gameData.applyServerEnvironment.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.battle.initBattleWithState.mock.invocationCallOrder[0],
  )
})

it('does not apply a late reconnect catalog or redirect after navigating to a local page', async () => {
  const store = usePrivateRoomStore()
  store.currentRoom = roomFixture({
    config: { roomCode: 'ABC123', battleMode: 'server', hostPlayerId: 'host' },
    status: 'started',
    players: [{ playerId: 'host', sessionId: 'host-session' }],
    spectators: [],
    battleRoomId: 'recovered-battle',
    environment: environmentFixture({ id: 'recovered-env', resourceRevision: 'r', packages: [] }),
  })
  let finish!: (value: unknown) => void
  let online = true
  mocks.prepare.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve
      }),
  )
  const restoring = store.restoreServerBattle(
    'recovered-battle',
    { status: 'On' } as import('@arcadia-eternity/const').BattleState,
    () => online,
  )
  await vi.waitFor(() => expect(mocks.prepare).toHaveBeenCalledOnce())
  online = false
  finish({ content: { species: [], skills: [], marks: [] }, acceptance: {} })
  await restoring
  expect(mocks.gameData.applyServerEnvironment).not.toHaveBeenCalled()
  expect(mocks.battle.initBattleWithState).not.toHaveBeenCalled()
  expect(mocks.push).not.toHaveBeenCalled()
})

it('fences the available-action recovery call against a newer room, interface and local navigation', async () => {
  const store = usePrivateRoomStore()
  store.currentRoom = roomFixture({
    config: { roomCode: 'ABC123', battleMode: 'server', hostPlayerId: 'host' },
    status: 'started',
    players: [{ playerId: 'host', sessionId: 'host-session' }],
    spectators: [],
    battleRoomId: 'recovered-battle',
    environment: environmentFixture({ id: 'recovered-env', resourceRevision: 'r', packages: [] }),
  })
  mocks.route.name = 'Battle'
  mocks.battle.battleInterface = {}
  mocks.battle.battleState = { status: 'On' }
  mocks.prepare.mockResolvedValueOnce({ content: { species: [], skills: [], marks: [] }, acceptance: {} })
  let rejectOld!: (error: Error) => void
  mocks.battle.fetchAvailableSelection.mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        rejectOld = reject
      }),
  )
  let online = true
  const restoring = store.restoreServerBattle(
    'recovered-battle',
    { status: 'On' } as import('@arcadia-eternity/const').BattleState,
    () => online,
  )
  await vi.waitFor(() => expect(mocks.battle.fetchAvailableSelection).toHaveBeenCalledOnce())
  const guard = mocks.battle.fetchAvailableSelection.mock.calls[0][0]
  expect(typeof guard).toBe('function')
  expect(guard()).toBe(true)
  online = false
  mocks.battle.battleInterface = {}
  mocks.battle.waitingForResponse = true
  mocks.battle.errorMessage = 'new scope message'
  rejectOld(new Error('NOT_IN_BATTLE'))
  await restoring
  expect(guard()).toBe(false)
  expect(mocks.battle.waitingForResponse).toBe(true)
  expect(mocks.battle.errorMessage).toBe('new scope message')
})

it('polls an idle room once every 15 seconds and reuses only the matching immutable descriptor', async () => {
  vi.useFakeTimers()
  const store = usePrivateRoomStore()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  try {
    const environment = environmentFixture()
    mocks.prepare.mockResolvedValue({ content: { species: [], skills: [], marks: [] }, acceptance: {} })
    mocks.client.getPrivateRoomInfo
      .mockResolvedValueOnce(roomFixture({ environment }))
      .mockImplementation(async () => roomFixture({ status: 'ready' }))
    await store.joinRoom('ABC123')
    mocks.client.getPrivateRoomInfo.mockClear()
    await vi.advanceTimersByTimeAsync(600_000)
    expect(mocks.client.getPrivateRoomInfo).toHaveBeenCalledTimes(40)
    expect(mocks.client.getPrivateRoomInfo).toHaveBeenLastCalledWith('ABC123', {
      roomId: 'room-fixture',
      environmentId: environment.id,
      resourceRevision: environment.resourceRevision,
    })
    expect(store.currentRoom?.environment).toEqual(environment)
    expect(store.currentRoom?.status).toBe('ready')
    // An older server answers the same poll with a complete snapshot.
    const full = roomFixture({ environment: environmentFixture({ resourceRevision: 'full' }) })
    mocks.client.getPrivateRoomInfo.mockResolvedValueOnce(full)
    hidden.mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(mocks.client.getPrivateRoomInfo).toHaveBeenCalledTimes(40)
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(store.currentRoom?.environment?.resourceRevision).toBe('full')
    expect(mocks.client.getPrivateRoomInfo).toHaveBeenCalledTimes(41)
    reactive(mocks.client).isConnected = false
    await vi.advanceTimersByTimeAsync(60_000)
    expect(mocks.client.getPrivateRoomInfo).toHaveBeenCalledTimes(41)
    reactive(mocks.client).isConnected = true
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.client.getPrivateRoomInfo).toHaveBeenCalledTimes(42)
    store.cleanup()
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(mocks.client.getPrivateRoomInfo).toHaveBeenCalledTimes(42)
  } finally {
    store.cleanup()
    hidden.mockRestore()
    vi.useRealTimers()
  }
})

it('coalesces foreground refreshes during a slow poll and fences late results after a push or server switch', async () => {
  vi.useFakeTimers()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const store = usePrivateRoomStore()
  try {
    let complete!: (value: unknown) => void
    mocks.client.getPrivateRoomInfo
      .mockResolvedValueOnce(roomFixture())
      .mockImplementation(() => new Promise(resolve => (complete = resolve)))
    await store.joinRoom('ABC123')
    mocks.client.getPrivateRoomInfo.mockClear()
    await vi.advanceTimersByTimeAsync(60_000)
    document.dispatchEvent(new Event('visibilitychange'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(mocks.client.getPrivateRoomInfo).toHaveBeenCalledOnce()
    const push = mocks.client.on.mock.calls.find(([name]) => name === 'privateRoomEvent')![1]
    await push({ type: 'roomUpdate', data: roomFixture({ status: 'ready' }) })
    complete(roomFixture())
    await vi.advanceTimersByTimeAsync(0)
    expect(store.currentRoom?.status).toBe('ready')
    expect(mocks.client.getPrivateRoomInfo).toHaveBeenCalledTimes(2)
    await store.switchServer('https://server-b.test')
    store.currentRoom = roomFixture({ status: 'ready' })
    complete(roomFixture())
    await vi.advanceTimersByTimeAsync(60_000)
    expect(store.currentRoom.status).toBe('ready')
    expect(mocks.client.getPrivateRoomInfo).toHaveBeenCalledTimes(2)
  } finally {
    store.cleanup()
    hidden.mockRestore()
    vi.useRealTimers()
  }
})

it('recovers a missed start from a host acknowledgement before the next poll', async () => {
  vi.useFakeTimers()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const store = usePrivateRoomStore()
  try {
    const prepared = roomFixture({ status: 'ready', players: [{ playerId: 'a' }, { playerId: 'b' }] })
    prepared.spectators = [{ playerId: 'host', playerName: 'Host', sessionId: 'host-session', joinedAt: 1 }]
    mocks.client.getPrivateRoomInfo
      .mockResolvedValueOnce(prepared)
      .mockResolvedValueOnce({ ...prepared, status: 'started', battleRoomId: 'battle' })
    mocks.client.startRoomBattle.mockResolvedValueOnce({ battleRoomId: 'battle', battleMode: 'server' })
    await store.joinAsSpectator('ABC123')
    await store.startBattle()
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.client.getPrivateRoomInfo).toHaveBeenCalledTimes(2)
    expect(store.currentRoom?.battleRoomId).toBe('battle')
    expect(mocks.battle.initBattle).toHaveBeenCalledOnce()
    expect(mocks.push).toHaveBeenCalledWith(expect.objectContaining({ path: '/battle' }))
  } finally {
    store.cleanup()
    hidden.mockRestore()
    vi.useRealTimers()
  }
})
