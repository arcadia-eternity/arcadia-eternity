import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { onUnmounted, reactive, ref } from 'vue'
import {
  AttackTargetOpinion,
  BattleMessageType,
  BattlePhase,
  BattleStatus,
  type BattleMessage,
  type BattleState,
  type PlayerSelection,
  type playerId,
  type skillId,
} from '@arcadia-eternity/const'
import type { IBattleSystem } from '@arcadia-eternity/interface'
import { useBattleStore } from '@/stores/battle'
import { roomFixture } from '@/stores/__tests__/fixtures/rooms'
import { recoverBattleSnapshot } from '@/stores/recoverBattleSnapshot'
import { AnimationController } from '@/composition/animationController'
import { AnimationState } from '@/composition/animationStateMachine'
import type { BattleStage } from '../useBattleStage'
import { useBattleConnection } from '../useBattleConnection'
import { useBattleTimeline } from '../useBattleTimeline'
import { useBattleCommands } from '../useBattleCommands'

vi.mock('@/stores/privateRoom', () => ({ usePrivateRoomStore: () => rooms }))
vi.mock('@/stores/battleClient', () => ({ useBattleClientStore: () => client }))
vi.mock('vue-router', () => ({ useRouter: () => ({ currentRoute: ref({ name: 'Battle' }), replace: vi.fn() }) }))
vi.mock('@/stores/gameData', () => ({ useGameDataStore: () => ({}) }))

const rooms = reactive({ currentRoom: roomFixture() })
const client = reactive({
  currentState: { status: 'connected', battle: 'active' },
  get isConnected() {
    return this.currentState.status === 'connected'
  },
  _instance: { refreshTimerSnapshotsFromServer: vi.fn(async () => {}) },
  resetState: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
})

const player = 'player' as playerId
const skill = 'qili' as skillId
const offer: PlayerSelection = { type: 'use-skill', player, skill, target: AttackTargetOpinion.self }
function snapshot(sequenceId: number, status = BattleStatus.OnBattle): BattleState {
  return { status, sequenceId, players: [], marks: [], currentPhase: BattlePhase.SelectionPhase, currentTurn: 1 }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  client.currentState = { status: 'connected', battle: 'active' }
  rooms.currentRoom = roomFixture({ status: 'started', battleRoomId: 'battle' })
})
let unmount: (() => void) | undefined
afterEach(() => {
  unmount?.()
  unmount = undefined
  vi.useRealTimers()
})

async function battlePage() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useBattleStore()
  const getState = vi.fn(async () => snapshot(3))
  const getAvailableSelection = vi.fn(async (): Promise<PlayerSelection[]> => [offer])
  const submitAction = vi.fn(async () => {})
  let receive!: (message: BattleMessage) => void
  const system = {
    getState,
    getAvailableSelection,
    submitAction,
    BattleEvent(callback: typeof receive) {
      receive = callback
      return () => {}
    },
    cleanup: async () => {},
  } as unknown as IBattleSystem
  await store.initBattle(system, player, 'online')
  getState.mockClear()
  getAvailableSelection.mockClear()
  let connection!: ReturnType<typeof useBattleConnection>
  let commands!: ReturnType<typeof useBattleCommands>
  const controller = new AnimationController(store)
  const restore = vi.fn()
  const wrapper = mount(
    {
      setup() {
        const spectator = ref(false)
        const replay = ref(false)
        const animating = ref(false)
        onUnmounted(() => controller.destroy())
        connection = useBattleConnection({
          spectator,
          replay,
          controller: () => controller,
          disconnect: () => controller.onDisconnect(),
          restore,
        })
        connection.setupDisconnectHandlers()
        commands = useBattleCommands({
          selfDisconnected: connection.selfDisconnected,
          isSpectatorMode: spectator,
          isReplayMode: replay,
          battleEntered: ref(true),
          animating,
        })
        // Real subscription, controller and delivery. This scenario only renders a prompt.
        const stage = {
          controller,
          animating,
          media: { spriteTransition: ref(null) },
          restorePetContainers: vi.fn(),
          assertExecution: vi.fn(),
          applyAnimationDelta: (message: BattleMessage) => store.applyStateDelta(message),
        } as unknown as BattleStage
        useBattleTimeline(stage, { replayMode: false }, commands.panelState).setupMessageSubscription()
        return () => null
      },
    },
    { global: { plugins: [pinia] } },
  )
  unmount = () => wrapper.unmount()
  const disconnect = () => (client.currentState.status = 'disconnected')
  const reconnect = () => (client.currentState.status = 'connected')
  const prompt = (sequenceId: number) =>
    receive({
      type: BattleMessageType.TurnAction,
      battleId: 'battle',
      data: { player: [player] },
      sequenceId,
      stateDelta: undefined,
    })
  return {
    store,
    connection,
    commands,
    controller,
    getState,
    getAvailableSelection,
    submitAction,
    restore,
    disconnect,
    reconnect,
    prompt,
  }
}

it('keeps commands locked through a snapshot timeout and plays the next prompt on the same connection', async () => {
  const page = await battlePage()
  const { commands, controller, store, connection } = page
  page.getState.mockImplementationOnce(() => new Promise(() => {}))
  expect(commands.isSkillAvailable(skill)).toBe(true)
  page.disconnect()
  expect(commands.isSkillAvailable(skill)).toBe(false)
  commands.handleSkillClick(skill)
  page.reconnect()
  await vi.advanceTimersByTimeAsync(10_000)
  expect(controller.stateMachine.state).toBe(AnimationState.STUCK)
  expect(connection.selfDisconnected.value).toBe(true)
  commands.handleSkillClick(skill)
  expect(page.submitAction).not.toHaveBeenCalled()
  const ready = controller.waitUntilReady()
  await vi.advanceTimersByTimeAsync(500)
  expect(await ready).toBe(true)
  expect(page.getState).toHaveBeenCalledTimes(2)
  expect(connection.selfDisconnected.value).toBe(false)
  expect(commands.isSkillAvailable(skill)).toBe(true)
  commands.handleSkillClick(skill)
  expect(page.submitAction).toHaveBeenCalledWith(offer)
  page.prompt(4)
  await vi.advanceTimersByTimeAsync(0)
  expect(store.lastProcessedSequenceId).toBe(4)
  expect(store.hasPendingBattleMessages).toBe(false)
  expect(commands.isSkillAvailable(skill)).toBe(true)
})

it('accepts a newer room snapshot and ignores stale actions and a delayed duplicate after submission', async () => {
  const page = await battlePage()
  let late!: (actions: PlayerSelection[]) => void
  page.getState.mockResolvedValueOnce(snapshot(5))
  page.getAvailableSelection.mockImplementationOnce(() => new Promise(resolve => (late = resolve)))
  page.disconnect()
  page.reconnect()
  await vi.advanceTimersByTimeAsync(0)
  const push = (sequence: number) => recoverBattleSnapshot(page.store, snapshot(sequence), () => true, client._instance)
  await push(4)
  expect(page.getAvailableSelection).toHaveBeenCalledTimes(1)
  await push(6)
  expect(page.store.lastProcessedSequenceId).toBe(6)
  late([])
  await vi.advanceTimersByTimeAsync(0)
  expect(page.commands.isSkillAvailable(skill)).toBe(true)
  page.commands.handleSkillClick(skill)
  await push(6)
  expect(page.store.waitingForResponse).toBe(true)
  expect(page.getAvailableSelection).toHaveBeenCalledTimes(2)
  expect(page.restore).toHaveBeenCalledOnce()
})

it('releases the suspended queue when the room snapshot arrives during backoff', async () => {
  const page = await battlePage()
  page.getState.mockRejectedValueOnce(new Error('offline'))
  page.disconnect()
  page.reconnect()
  await vi.advanceTimersByTimeAsync(0)
  const ready = page.controller.waitUntilReady()
  await recoverBattleSnapshot(page.store, snapshot(7), () => true, client._instance)
  expect(await ready).toBe(true)
  await vi.advanceTimersByTimeAsync(2500)
  expect(page.store.lastProcessedSequenceId).toBe(7)
  expect(page.getState).toHaveBeenCalledTimes(1)
})

it('offers a manual retry when action refresh repeatedly fails and stops automatic retries', async () => {
  const page = await battlePage()
  page.getAvailableSelection.mockRejectedValue(new Error('timeout'))
  page.disconnect()
  page.reconnect()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(page.getState).toHaveBeenCalledTimes(3)
  expect(page.connection.synchronizationFailed.value).toBe(true)
  expect(page.commands.isSkillAvailable(skill)).toBe(false)
  page.getAvailableSelection.mockResolvedValue([offer])
  page.connection.retrySynchronization()
  await vi.advanceTimersByTimeAsync(0)
  expect(page.connection.synchronizationFailed.value).toBe(false)
  expect(page.commands.isSkillAvailable(skill)).toBe(true)
})

it('cancels a retry on the next disconnect and accepts an ended snapshot without a prompt', async () => {
  const page = await battlePage()
  page.getState.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(snapshot(9, BattleStatus.Ended))
  page.disconnect()
  page.reconnect()
  await vi.advanceTimersByTimeAsync(0)
  page.disconnect()
  await vi.advanceTimersByTimeAsync(2000)
  expect(page.getState).toHaveBeenCalledTimes(1)
  expect(page.controller.stateMachine.state).toBe(AnimationState.PAUSED)
  page.reconnect()
  await vi.advanceTimersByTimeAsync(0)
  expect(page.store.isBattleEnd).toBe(true)
  expect(page.getAvailableSelection).not.toHaveBeenCalled()
  expect(page.store.availableActions).toEqual([])
  expect(page.connection.selfDisconnected.value).toBe(false)
})

it('disposes retry and opponent timers on unmount', async () => {
  const page = await battlePage()
  page.getState.mockRejectedValue(new Error('offline'))
  page.disconnect()
  page.reconnect()
  client.on.mock.calls[0][1]({ disconnectedPlayerId: 'opponent', graceTimeRemaining: 60 })
  await vi.advanceTimersByTimeAsync(0)
  unmount?.()
  unmount = undefined
  await vi.advanceTimersByTimeAsync(60_000)
  expect(page.getState).toHaveBeenCalledTimes(1)
  expect(page.connection.disconnectGraceTime.value).toBe(60)
  expect(client.off).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('counts the existing seconds payload down to its deadline, including fractional seconds and early return', async () => {
  const { connection } = await battlePage()
  const gone = client.on.mock.calls.find(([name]) => name === 'opponentDisconnected')![1]
  const back = client.on.mock.calls.find(([name]) => name === 'opponentReconnected')![1]
  gone({ disconnectedPlayerId: 'opponent', graceTimeRemaining: 60 })
  expect(connection.disconnectGraceTime.value).toBe(60)
  await vi.advanceTimersByTimeAsync(1000)
  expect(connection.disconnectGraceTime.value).toBe(59)
  back({ reconnectedPlayerId: 'opponent' })
  expect(connection.opponentDisconnected.value).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
  gone({ disconnectedPlayerId: 'opponent', graceTimeRemaining: 1.5 })
  expect(connection.disconnectGraceTime.value).toBe(2)
  await vi.advanceTimersByTimeAsync(500)
  expect(connection.disconnectGraceTime.value).toBe(1)
  await vi.advanceTimersByTimeAsync(1000)
  expect(connection.disconnectGraceTime.value).toBe(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('accepts a legacy online room update only for the disconnected seat in the same battle', async () => {
  const { connection } = await battlePage()
  const gone = client.on.mock.calls.find(([name]) => name === 'opponentDisconnected')![1]
  const back = client.on.mock.calls.find(([name]) => name === 'opponentReconnected')![1]
  const online = async (battleRoomId: string, playerId: string) => {
    rooms.currentRoom = roomFixture({
      config: { battleMode: 'p2p' },
      status: 'started',
      battleRoomId,
      players: [{ playerId, connectionStatus: 'online' }],
    })
    await vi.advanceTimersByTimeAsync(0)
  }
  gone({ disconnectedPlayerId: 'peer', graceTimeRemaining: 60 })
  back({ reconnectedPlayerId: 'other' })
  await online('older', 'peer')
  await online('battle', 'other')
  expect(connection.opponentDisconnected.value).toBe(true)
  await online('battle', 'peer')
  expect(connection.opponentDisconnected.value).toBe(false)
  expect(connection.disconnectGraceTime.value).toBe(0)
  expect(vi.getTimerCount()).toBe(0)
})

it('keeps a spectator informed until the last disconnected player has returned', async () => {
  const { connection } = await battlePage()
  const gone = client.on.mock.calls.find(([name]) => name === 'opponentDisconnected')![1]
  const back = client.on.mock.calls.find(([name]) => name === 'opponentReconnected')![1]
  gone({ disconnectedPlayerId: 'first', graceTimeRemaining: 30 })
  gone({ disconnectedPlayerId: 'second', graceTimeRemaining: 60 })
  back({ reconnectedPlayerId: 'second' })
  expect(connection.opponentDisconnected.value).toBe(true)
  expect(connection.disconnectGraceTime.value).toBe(30)
  back({ reconnectedPlayerId: 'first' })
  expect(connection.opponentDisconnected.value).toBe(false)
})
