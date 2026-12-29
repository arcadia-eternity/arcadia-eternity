import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { RouteLocationNormalized } from 'vue-router'
import { battleGuard } from '@/router/guards'
import {
  BattleMessageType,
  BattlePhase,
  BattleStatus,
  type BattleState,
  type petId,
  type playerId,
} from '@arcadia-eternity/const'
import { useBattleStore } from '../battle'
import { useBattleClientStore } from '../battleClient'
import { usePrivateRoomStore } from '../privateRoom'
import { environmentFixture, roomFixture } from './fixtures/rooms'

const mocks = vi.hoisted(() => ({
  route: { name: 'Lobby', path: '/', query: {} as Record<string, string> },
  push: vi.fn(),
  replace: vi.fn(),
  auth: {
    serverGeneration: 0,
    serverUrl: 'http://127.0.0.1:1',
    session: { seatId: 'host', sessionId: 'host-session' },
  },
}))
vi.mock('vue-router', () => ({
  useRouter: () => ({ currentRoute: { value: mocks.route }, push: mocks.push, replace: mocks.replace }),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('@/stores/player', () => ({ usePlayerStore: () => ({ id: 'host' }) }))
vi.mock('@/stores/petStorage', () => ({ usePetStorageStore: () => ({ getCurrentTeam: () => [] }) }))
vi.mock('@/stores/gameData', () => ({
  useGameDataStore: () => ({ applyServerEnvironment: vi.fn(), clearServerEnvironment: vi.fn() }),
}))
vi.mock('@/stores/serverState', () => ({ useServerStateStore: () => ({ updateServerState: vi.fn() }) }))
vi.mock('@/services/serverEnvironment', () => ({
  listServerEnvironments: vi.fn(),
  prepareServerEnvironment: async () => ({ content: { species: [], skills: [], marks: [] }, acceptance: {} }),
}))

const started = (battleRoomId = 'battle') =>
  roomFixture({ status: 'started', battleRoomId, players: [{}], environment: environmentFixture() })
const state: BattleState = {
  status: BattleStatus.OnBattle,
  currentPhase: BattlePhase.SelectionPhase,
  currentTurn: 1,
  sequenceId: 0,
  marks: [],
  players: [{ id: 'host' as playerId, name: 'Host', rage: 10, maxRage: 100, teamAlives: 1, activePet: 'pet' as petId }],
}
const action = { type: 'do-nothing', player: 'host' }
const missing = { status: 'ERROR', code: 'ROOM_NOT_FOUND' }
const success = (data: unknown) => ({ status: 'SUCCESS', data })

type Packet = { id: number; data: [string, unknown?] }
type Transport = {
  io: { _packet(packet: Packet): void }
  onconnect(id: string): void
  onclose(reason: string): void
  onack(packet: { id: number; data: unknown[] }): void
  onevent(packet: { data: unknown[] }): void
}

// Replace only packet delivery. Socket.IO still registers and clears its real acknowledgement
// handlers on transport loss, and BattleClient still notifies the two real Pinia stores.
function setup() {
  const connection = useBattleClientStore()
  connection.initialize()
  const client = connection._instance!
  const rooms = usePrivateRoomStore()
  const battle = useBattleStore()
  const socket = Reflect.get(client, 'socket') as Transport
  const packets: Packet[] = []
  const respond = (packet: Packet, response: unknown) => socket.onack({ id: packet.id, data: [response] })
  const replies = new Map<string, unknown>([
    ['getState', success(structuredClone(state))],
    ['getAvailableSelection', success([action])],
    ['ready', success({ status: 'READY' })],
    ['submitPlayerSelection', success({ status: 'ACTION_ACCEPTED' })],
    ['leavePrivateRoom', success({ status: 'LEFT' })],
  ])
  socket.io._packet = packet => {
    packets.push(packet)
    const event = packet.data[0]
    if (replies.has(event)) respond(packet, replies.get(event))
  }
  const emit = (event: string, data: unknown) => socket.onevent({ data: [event, data] })
  const start = () =>
    emit('privateRoomEvent', { type: 'battleStarted', data: { battleMode: 'server', battleRoomId: 'battle' } })
  socket.onconnect('initial')
  rooms.currentRoom = started()
  return { connection, client, rooms, battle, socket, packets, respond, replies, emit, start }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  vi.useFakeTimers()
  Object.assign(mocks.route, { name: 'Lobby', path: '/', query: {} })
  mocks.replace.mockImplementation(async () => {
    // Vue Router evaluates the guard asynchronously. It must still see a terminated battle.
    await Promise.resolve()
    const to = { name: 'Lobby', path: '/', meta: {}, query: {} } as RouteLocationNormalized
    return battleGuard(to, mocks.route as RouteLocationNormalized)
  })
})

afterEach(() => {
  usePrivateRoomStore().cleanup()
  vi.useRealTimers()
})

it.each(['snapshot', 'event'])(
  'synchronizes both caches once with %s first and retains the same history',
  async first => {
    const { client, connection, rooms, battle, start, emit, packets } = setup()
    expect(connection.currentState.battle).toBe('idle')
    const change = vi.fn()
    client.onStateChange(change)
    if (first === 'event') start()
    await rooms.resumeActiveBattle()
    const history = client.history
    emit('battleEvent', { battleId: 'id', type: BattleMessageType.BattleStart, data: {}, sequenceId: 0 })
    start()
    await rooms.resumeActiveBattle()
    expect(connection.currentState).toEqual(client.currentState)
    expect(connection.currentState).toMatchObject({ battle: 'active', matchmaking: 'matched', roomId: 'battle' })
    expect(change).toHaveBeenCalledOnce()
    expect(history.get(0)?.type).toBe(BattleMessageType.BattleStart)
    expect(battle.battleState?.currentTurn).toBe(1)
    expect(mocks.push).toHaveBeenCalledOnce()
    expect(packets.map(p => p.data[0])).toEqual(['getState', 'getAvailableSelection'])
  },
)

it('restores a spectator without offering actions or changing the viewing seat', async () => {
  const { rooms, battle, packets, replies } = setup()
  const room = started()
  room.spectators.push(room.players[0])
  room.players[0] = { ...room.players[0], playerId: 'player' }
  rooms.currentRoom = room
  replies.set('getState', success({ ...state, players: [{ ...state.players[0], id: 'player' }] }))
  await rooms.resumeActiveBattle()
  expect(rooms.isSpectator).toBe(true)
  expect(battle.playerId).toBe('host')
  expect(battle.availableActions).toEqual([])
  expect(packets.map(p => p.data[0])).toEqual(['getState'])
  expect(mocks.push).toHaveBeenCalledWith(
    expect.objectContaining({ query: expect.objectContaining({ spectate: 'true' }) }),
  )
})

it.each(['Lobby', 'Battle'])(
  'retries a lost first snapshot on %s, sends ready once and processes the next turn',
  async page => {
    const { rooms, socket, battle, replies, packets, emit, respond } = setup()
    if (page === 'Battle') Object.assign(mocks.route, { name: page, path: '/battle', query: { privateRoom: 'true' } })
    replies.delete('getState')
    const first = rooms.resumeActiveBattle()
    await vi.advanceTimersByTimeAsync(0)
    expect(packets[0].data[0]).toBe('getState')
    const initialSubscription = battle._battleSubscriptions
    socket.onclose('transport close')
    socket.onconnect('reconnected')
    replies.set('getState', success(structuredClone(state)))
    let restored!: Promise<boolean>
    window.addEventListener(
      'battleReconnect',
      event => {
        const { roomId, fullBattleState } = (event as CustomEvent).detail
        restored = rooms.restoreServerBattle(roomId, fullBattleState, () => true)
      },
      { once: true },
    )
    emit('battleReconnect', { roomId: 'battle', shouldRedirect: true, fullBattleState: state })
    await expect(restored).resolves.toBe(true)
    await first
    expect(initialSubscription.closed).toBe(true)
    expect(mocks.push).toHaveBeenCalledOnce()
    expect(battle.availableActions).toEqual([action])
    await battle.ready()
    await battle.sendplayerSelection(battle.availableActions[0])
    const receive = vi.fn()
    const subscription = battle._messageSubject.subscribe(message => {
      receive(message)
      void battle.applyStateDelta(message)
    })
    const detach = battle.attachBattlePage()
    emit('battleEvent', {
      battleId: 'id',
      sequenceId: 1,
      type: BattleMessageType.TurnStart,
      data: { turn: 2 },
      stateDelta: { currentTurn: [1, 2] },
    })
    respond(packets[0], success({ ...state, currentTurn: 0 }))
    expect(battle.battleState?.currentTurn).toBe(2)
    expect(receive).toHaveBeenCalledOnce()
    expect(packets.map(p => p.data[0])).toEqual([
      'getState',
      'getState',
      'getAvailableSelection',
      'ready',
      'submitPlayerSelection',
    ])
    detach?.()
    subscription.unsubscribe()
  },
)

it('does not enter the battle page with a timed-out snapshot or retain the failed subscription', async () => {
  const { rooms, replies, battle } = setup()
  replies.delete('getState')
  const first = rooms.resumeActiveBattle()
  await vi.advanceTimersByTimeAsync(10_001)
  await first
  expect(battle._battleSubscriptions.closed).toBe(true)
  expect(battle.battleInterface).toBeNull()
  expect(battle.battleState).toBeNull()
  expect(mocks.push).not.toHaveBeenCalled()
  replies.set('getState', success(structuredClone(state)))
  await rooms.resumeActiveBattle()
  expect(mocks.push).toHaveBeenCalledOnce()
})

it('ignores a replaced room before accepting the snapshot from its environment', async () => {
  const { rooms, client, packets } = setup()
  const old = rooms.resumeActiveBattle()
  rooms.currentRoom = started('next')
  await old
  expect(client.currentState.battle).toBe('idle')
  expect(packets).toEqual([])
  await rooms.resumeActiveBattle()
  expect(client.currentState.roomId).toBe('next')
  expect(mocks.push).toHaveBeenCalledOnce()
})

it('abandons an unread snapshot on manual leave', async () => {
  const { rooms, replies, battle, respond, packets, connection } = setup()
  replies.delete('getState')
  const first = rooms.resumeActiveBattle()
  await vi.advanceTimersByTimeAsync(0)
  await rooms.leaveRoom()
  respond(packets[0], success(state))
  await first
  expect(connection.currentState.battle).toBe('idle')
  expect(battle.battleInterface).toBeNull()
  expect(mocks.push).not.toHaveBeenCalled()
})

it('bounds timer and animation acknowledgements without retrying writes', async () => {
  const { rooms, client, packets } = setup()
  await rooms.resumeActiveBattle()
  const player = 'host' as playerId
  const pending = Promise.allSettled([
    client.getPlayerTimerState(player),
    client.getAllPlayerTimerStates(),
    client.isTimerEnabled(),
    client.getTimerConfig(),
    client.startAnimation('skill', 100, player),
  ])
  await vi.advanceTimersByTimeAsync(10_001)
  expect((await pending).map(r => r.status)).toEqual(Array(5).fill('rejected'))
  expect(packets.filter(p => p.data[0] === 'startAnimation')).toHaveLength(1)
})

it('exits without surrender only after the current seat confirms closure during a disconnect', async () => {
  const { rooms, connection, client, socket, battle, replies, packets, respond } = setup()
  await rooms.resumeActiveBattle()
  Object.assign(mocks.route, { name: 'Battle', path: '/battle', query: { privateRoom: 'true' } })
  socket.onclose('transport close')
  socket.onconnect('reconnected')
  replies.set('getState', missing)
  await expect(client.getBattleState()).rejects.toThrow('ROOM_NOT_FOUND')
  expect(rooms.currentRoom?.battleRoomId).toBe('battle')
  const check = packets.at(-1)!
  expect(check.data[0]).toBe('getCurrentPrivateRoom')
  respond(check, success(null))
  await vi.advanceTimersByTimeAsync(0)
  expect(rooms.currentRoom).toBeNull()
  expect(connection.currentState.battle).toBe('idle')
  expect(battle.availableActions).toEqual([])
  expect(battle.battleInterface).toBeNull()
  expect(mocks.replace).toHaveBeenCalledExactlyOnceWith('/')
  expect(packets.some(packet => packet.data[0] === 'submitPlayerSelection')).toBe(false)
})

it('ignores a timeout, a positive seat lookup and a stale closure while another battle starts', async () => {
  const { rooms, client, battle, replies, packets, respond } = setup()
  await rooms.resumeActiveBattle()
  replies.set('getState', missing)
  await expect(client.getBattleState()).rejects.toThrow('ROOM_NOT_FOUND')
  await vi.advanceTimersByTimeAsync(10_001)
  expect(rooms.currentRoom?.battleRoomId).toBe('battle')
  replies.set('getCurrentPrivateRoom', success(started()))
  await expect(client.getBattleState()).rejects.toThrow('ROOM_NOT_FOUND')
  expect(battle.availableActions).toEqual([action])
  replies.delete('getCurrentPrivateRoom')
  const stale = rooms.checkCurrentRoom()
  const check = packets.at(-1)!
  rooms.currentRoom = started('next')
  replies.set('getState', success(structuredClone(state)))
  await rooms.resumeActiveBattle()
  respond(check, success(null))
  await stale
  expect(rooms.currentRoom?.battleRoomId).toBe('next')
  expect(client.currentState.roomId).toBe('next')
  expect(battle.availableActions).toEqual([action])
  expect(mocks.replace).not.toHaveBeenCalled()
})

it('stops polling a room left by the opponent after an explicit empty seat response', async () => {
  const { rooms, battle, replies, packets } = setup()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  try {
    replies.set('getCurrentPrivateRoom', success(started()))
    await rooms.checkCurrentRoom()
    await rooms.resumeActiveBattle()
    Object.assign(mocks.route, { name: 'Battle', path: '/battle', query: { privateRoom: 'true' } })
    replies.set('getPrivateRoomInfo', missing)
    replies.set('getCurrentPrivateRoom', success(null))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(packets.filter(packet => packet.data[0] === 'getPrivateRoomInfo')).toHaveLength(1)
    expect(packets.at(-1)?.data[0]).toBe('getCurrentPrivateRoom')
    expect(rooms.currentRoom).toBeNull()
    expect(battle.battleInterface).toBeNull()
    expect(mocks.replace).toHaveBeenCalledExactlyOnceWith('/')
  } finally {
    hidden.mockRestore()
  }
})

it('lets the route guard dispose an aborted P2P battle without a second confirmation or surrender', async () => {
  const { rooms, battle, emit, packets } = setup()
  await rooms.resumeActiveBattle()
  const room = rooms.currentRoom!
  room.config.battleMode = 'p2p'
  Object.assign(mocks.route, { name: 'Battle', path: '/battle', query: { privateRoom: 'true', p2p: 'true' } })
  const reset = vi.spyOn(battle, 'resetBattle')
  mocks.push.mockImplementationOnce(async () => {
    const to = { name: 'PrivateRoom', meta: {}, query: {} } as RouteLocationNormalized
    return battleGuard(to, mocks.route as RouteLocationNormalized)
  })
  emit('privateRoomEvent', {
    type: 'battleFinished',
    data: { battleResult: { battleRoomId: room.battleRoomId, winner: null, reason: 'environment_runtime_failed' } },
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(mocks.push).toHaveBeenLastCalledWith('/room/' + room.config.roomCode)
  expect(reset).toHaveBeenCalledOnce()
  expect(battle.battleInterface).toBeNull()
  expect(packets.some(packet => packet.data[0] === 'submitPlayerSelection')).toBe(false)
})

it('retains the delivered result if the seat is released on normal settlement', async () => {
  const { rooms, battle, replies, emit } = setup()
  await rooms.resumeActiveBattle()
  mocks.route.name = 'Battle'
  emit('battleEvent', { type: BattleMessageType.BattleEnd, battleId: 'id', sequenceId: 1, data: { winner: 'host' } })
  replies.set('getCurrentPrivateRoom', success(null))
  await rooms.checkCurrentRoom()
  expect(rooms.currentRoom).toBeNull()
  expect(battle.battleEndReceived).toBe(true)
  expect(battle.victor).toBe('host')
  expect(mocks.replace).not.toHaveBeenCalled()
})
