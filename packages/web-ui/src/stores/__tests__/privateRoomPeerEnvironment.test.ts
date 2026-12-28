import { PROTOCOL_VERSION, type ServerEnvironmentDescriptor } from '@arcadia-eternity/protocol'
import { DEFAULT_TIMER_CONFIG } from '@arcadia-eternity/const'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'
import { roomFixture } from './fixtures/rooms'

const mocks = vi.hoisted(() => ({
  prepare: vi.fn(),
  catalog: vi.fn(),
  content: { species: [], skills: [], marks: [] },
  apply: vi.fn(),
  client: {
    playerId: 'host',
    serverUrl: 'https://peer.test',
    currentState: { matchmaking: 'idle' },
    _instance: { finishPrivateRoomBattle: vi.fn() },
    on: vi.fn(),
    getCurrentPrivateRoom: vi.fn(),
    getPrivateRoomInfo: vi.fn(),
    sendPrivateRoomPeerSignal: vi.fn(),
    toggleRoomReady: vi.fn(),
    startRoomBattle: vi.fn(),
  },
}))
vi.mock('vue-router', () => ({
  useRouter: () => ({ currentRoute: { value: { path: '/', query: {} } }, push: vi.fn() }),
}))
vi.mock('@/stores/battleClient', () => ({ useBattleClientStore: () => reactive(mocks.client) }))
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ serverGeneration: 0, serverInfo: { serverId: 'a', bootId: 'b' } }),
}))
vi.mock('@/stores/player', () => ({ usePlayerStore: () => ({ player: { name: 'Host' } }) }))
vi.mock('@/stores/petStorage', () => ({ usePetStorageStore: () => ({ getCurrentTeam: () => [{ id: 'pet' }] }) }))
vi.mock('@/stores/gameData', () => ({
  useGameDataStore: () => ({ loaded: true, applyServerEnvironment: mocks.apply, clearServerEnvironment: vi.fn() }),
}))
vi.mock('@/stores/serverState', () => ({ useServerStateStore: () => ({ updateServerState: vi.fn() }) }))
vi.mock('@/services/serverEnvironment', () => ({
  listServerEnvironments: vi.fn(),
  prepareServerEnvironment: mocks.catalog,
}))
vi.mock('@/services/peerEnvironment', () => ({ preparePeerEnvironment: mocks.prepare }))

import { usePrivateRoomStore } from '../privateRoom'
import { useBattleStore } from '../battle'

const descriptor = {
  id: 'a'.repeat(64),
  protocolVersion: PROTOCOL_VERSION,
  resourceRevision: 'b'.repeat(64),
  peerRevision: 'captured-effects',
  executionPolicy: 'peer',
  resources: [],
  packages: [],
  runtime: {
    kind: 'native-v4',
    contentRevision: 'fixed-content',
    coreBuildId: 'core',
    registryBuildId: 'registry',
  },
} satisfies ServerEnvironmentDescriptor
const environment = { revision: descriptor.peerRevision, data: { species: [], skills: [], marks: [] }, modules: [] }
const prepared = () => ({
  content: mocks.content,
  environment,
  acceptance: {
    environmentId: descriptor.id,
    protocolVersion: PROTOCOL_VERSION,
    resourceRevision: descriptor.resourceRevision,
    peerRevision: descriptor.peerRevision,
    resourcesReady: true,
  },
})
let store: ReturnType<typeof usePrivateRoomStore>
beforeEach(() => {
  vi.clearAllMocks()
  mocks.prepare.mockReset().mockResolvedValue(prepared())
  reactive(mocks.client).serverUrl = 'https://peer.test'
  reactive(mocks.client).playerId = 'host'
  setActivePinia(createPinia())
  store = usePrivateRoomStore()
  store.selectedTeam = [{ id: 'pet' }] as typeof store.selectedTeam
  store.currentRoom = roomFixture({
    config: { roomCode: 'ABC123', battleMode: 'p2p', hostPlayerId: 'host' },
    environment: descriptor,
    status: 'waiting',
    players: [{ playerId: 'host', isReady: false }],
    spectators: [],
  })
})
afterEach(() => store.cleanup())

it('restores a Relay guest and carries each decision window through Vue, including copied doubles inputs', async () => {
  reactive(mocks.client).playerId = 'peer'
  const battle = useBattleStore()
  const room = roomFixture({
    config: { battleMode: 'p2p', p2pTransport: 'relay' },
    environment: descriptor,
    status: 'started',
    battleRoomId: 'round-a',
    players: [{ playerId: 'host' }, { playerId: 'peer', sessionId: 'peer-session' }],
  })
  store.currentRoom = room
  mocks.client.getPrivateRoomInfo.mockResolvedValue(room)
  const receive = mocks.client.on.mock.calls.find(([name]) => name === 'privateRoomPeerSignal')![1]
  const offer = (type: string, payload: object) =>
    receive({
      battleRoomId: room.battleRoomId,
      roomCode: room.config.roomCode,
      signal: { transport: 'relay', kind: 'custom', payload: { type, payload: { viewerId: 'peer', ...payload } } },
    })
  const submissions: unknown[] = []
  const first = { player: 'peer', type: 'do-nothing', actor: 'first' }
  const second = { ...first, actor: 'second' }
  mocks.client.sendPrivateRoomPeerSignal.mockImplementation(async ({ signal }) => {
    if (signal.payload.type === 'p2p-battle-sync-request') {
      offer('p2p-battle-init', {
        battleState: { status: 'On', currentTurn: 3, players: [], sequenceId: 18 },
        availableSelections: [first],
        window: 'turn-3',
        timer: { config: DEFAULT_TIMER_CONFIG, states: [] },
      })
    }
    if (signal.payload.type === 'p2p-battle-submit-action') submissions.push(structuredClone(signal.payload.payload))
  })
  try {
    await store.resumeActiveBattle()
    expect(battle.lastProcessedSequenceId).toBe(18)
    expect(mocks.client._instance.finishPrivateRoomBattle).not.toHaveBeenCalled()
    const previous = battle.availableActions[0]
    await battle.sendplayerSelection(previous)
    offer('p2p-battle-selection-update', { availableSelections: [second], window: 'turn-3' })
    await vi.waitFor(() => expect(battle.availableActions).toEqual([second]))
    await battle.sendplayerSelection({ ...battle.availableActions[0] })
    expect(submissions).toEqual([
      { selection: first, expectedWindow: 'turn-3' },
      { selection: second, expectedWindow: 'turn-3' },
    ])

    offer('p2p-battle-timer-event', { eventType: 'timerTimeout', data: { player: 'peer', type: 'turn' } })
    offer('p2p-battle-selection-update', { availableSelections: [{ ...first }], window: 'turn-4' })
    await vi.waitFor(() => expect(battle.availableActions).toEqual([first]))
    await battle.sendplayerSelection(previous)
    expect(battle.errorMessage).toBe('Stale battle decision')
    expect(submissions).toHaveLength(2)
    await battle.sendplayerSelection(battle.availableActions[0])
    expect(submissions.at(-1)).toEqual({ selection: first, expectedWindow: 'turn-4' })

    // A host without the optional window can still offer actions.
    const surrender = { player: 'peer', type: 'surrender' }
    offer('p2p-battle-selection-update', { availableSelections: [surrender] })
    await vi.waitFor(() => expect(battle.availableActions).toEqual([surrender]))
    await battle.sendplayerSelection(battle.availableActions[0])
    expect(submissions.at(-1)).toEqual({ selection: surrender })
  } finally {
    await battle.resetBattleWithoutSurrender()
  }
})

it('does not acknowledge ready until exact peer materials are acquired', async () => {
  let resolve!: (value: ReturnType<typeof prepared>) => void
  mocks.prepare.mockImplementationOnce(
    () =>
      new Promise(done => {
        resolve = done
      }),
  )
  const pending = store.toggleReady()
  expect(mocks.prepare).toHaveBeenCalledWith(
    'https://peer.test',
    descriptor,
    expect.any(Function),
    expect.any(AbortSignal),
  )
  expect(mocks.client.toggleRoomReady).not.toHaveBeenCalled()
  expect(mocks.apply).not.toHaveBeenCalled()
  resolve(prepared())
  await pending
  expect(mocks.client.toggleRoomReady).toHaveBeenCalledWith([{ id: 'pet' }], prepared().acceptance)
  expect(mocks.apply).toHaveBeenCalledWith(mocks.content, { environmentId: descriptor.id, rules: undefined })
})

it('does not acknowledge mismatched or unavailable peer materials', async () => {
  mocks.prepare.mockRejectedValueOnce(new Error('对战环境材料版本不一致'))
  await expect(store.toggleReady()).rejects.toThrow('版本不一致')
  expect(mocks.client.toggleRoomReady).not.toHaveBeenCalled()
  expect(mocks.apply).not.toHaveBeenCalled()
})

it('pins preparation to the room even when the next room selects the same environment', async () => {
  let resolve!: (value: ReturnType<typeof prepared>) => void
  mocks.prepare.mockImplementationOnce(
    () =>
      new Promise(done => {
        resolve = done
      }),
  )
  const pending = store.toggleReady()
  store.currentRoom = { ...store.currentRoom!, config: { ...store.currentRoom!.config, roomCode: 'DEF456' } }
  resolve(prepared())
  await expect(pending).rejects.toThrow('房间环境已变化')
  expect(mocks.client.toggleRoomReady).not.toHaveBeenCalled()
  expect(mocks.apply).not.toHaveBeenCalled()
})

it('reuses the fixed prepared recipe when starting and sends its execution revision', async () => {
  await store.toggleReady()
  await store.startBattle()
  expect(mocks.prepare).toHaveBeenCalledOnce()
  expect(mocks.client.startRoomBattle).toHaveBeenCalledWith([{ id: 'pet' }], prepared().acceptance)
})

it('allows ready cancellation without reacquiring any code', async () => {
  store.currentRoom!.players[0].isReady = true
  await store.toggleReady()
  expect(mocks.prepare).not.toHaveBeenCalled()
  expect(mocks.client.toggleRoomReady).toHaveBeenCalledWith(undefined, undefined)
})

it('cannot start or acknowledge a metadata-only legacy peer room', async () => {
  store.currentRoom!.environment = undefined
  await expect(store.toggleReady()).rejects.toThrow('尚未准备完成')
  await expect(store.startBattle()).rejects.toThrow('尚未准备完成')
  expect(mocks.client.toggleRoomReady).not.toHaveBeenCalled()
  expect(mocks.client.startRoomBattle).not.toHaveBeenCalled()
})

it('edits with the locked public catalog while peer execution materials are missing', async () => {
  const room = { ...store.currentRoom!, id: 'room-a' }
  mocks.client.getCurrentPrivateRoom.mockResolvedValue(room)
  mocks.catalog.mockResolvedValueOnce({ content: mocks.content })
  mocks.prepare.mockRejectedValueOnce(new Error('执行材料缺失'))
  await store.openRoomTeamEditor('ABC123', () => true)
  expect(mocks.catalog).toHaveBeenCalledWith(
    'https://peer.test',
    descriptor,
    expect.any(Function),
    expect.any(AbortSignal),
  )
  await store.openRoomTeamEditor('ABC123', () => true)
  expect(mocks.catalog).toHaveBeenCalledOnce()
  expect(mocks.prepare).not.toHaveBeenCalled()
  expect(mocks.apply).toHaveBeenCalledWith(mocks.content, { environmentId: descriptor.id, rules: undefined })
  await expect(store.toggleReady()).rejects.toThrow('执行材料缺失')
  expect(store.roomTeamDraft?.pets).toHaveLength(1)
  expect(mocks.client.toggleRoomReady).not.toHaveBeenCalled()
})

it('discards a late public catalog after entering another room with the same environment', async () => {
  const first = { ...store.currentRoom!, id: 'first' }
  mocks.client.getCurrentPrivateRoom.mockResolvedValue(first)
  let finish!: (catalog: { content: typeof mocks.content }) => void
  mocks.catalog.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve
      }),
  )
  const opening = store.openRoomTeamEditor('ABC123', () => true)
  await vi.waitFor(() => expect(mocks.catalog).toHaveBeenCalledOnce())
  store.currentRoom = { ...first, id: 'second' }
  finish({ content: mocks.content })
  await expect(opening).rejects.toThrow(/closed/)
  expect(mocks.apply).not.toHaveBeenCalled()
  expect(store.roomTeamDraft).toBeUndefined()
})
