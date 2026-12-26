import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createApp, reactive, ref } from 'vue'
import {
  BattleMessageType,
  type BattleMessage,
  type BattleState,
  type MarkMessage,
  type PlayerSelection,
  type playerId,
  type petId,
} from '@arcadia-eternity/const'
import { battleLogPlayerName, useBattleLogFormatter } from '@/composition/useBattleLogFormatter'
import { diff } from 'jsondiffpatch'
import type { IBattleSystem } from '@arcadia-eternity/interface'
import { useBattleStore } from '../battle'
import { formatMarkDuration } from '@/utils/markDuration'

beforeEach(() => setActivePinia(createPinia()))
const state = (sequenceId: number) => ({ status: 'On', sequenceId, players: [] }) as unknown as BattleState
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => {
    resolve = done
  })
  return { promise, resolve }
}
function system(snapshot = state(2)) {
  return {
    getState: vi.fn(async () => snapshot),
    getAvailableSelection: vi.fn(async () => [] as PlayerSelection[]),
    BattleEvent: vi.fn(() => vi.fn()),
    cleanup: vi.fn(async () => {}),
  } as unknown as IBattleSystem
}

it('a late snapshot cannot restore a reset battle or overwrite a newer battle', async () => {
  const store = useBattleStore()
  const pending = deferred<BattleState>()
  const old = system()
  vi.mocked(old.getState).mockReturnValue(pending.promise)
  const initializing = store.initBattle(old, 'old', 'online')
  await store.resetBattleWithoutSurrender()
  const fresh = system()
  await store.initBattle(fresh, 'new', 'local')
  pending.resolve(state(1))
  await initializing
  expect(store.battleInterface).toBe(fresh)
  expect(store.playerId).toBe('new')
  expect(store.battleState?.sequenceId).toBe(2)
  expect(old.BattleEvent).toHaveBeenCalledOnce()
  expect(vi.mocked(old.BattleEvent).mock.results[0].value).toHaveBeenCalledOnce()
})

it('a late action response cannot overwrite a newer initialization', async () => {
  const store = useBattleStore()
  const pending = deferred<PlayerSelection[]>()
  const old = system(state(1))
  vi.mocked(old.getAvailableSelection).mockReturnValue(pending.promise)
  const initializing = store.initBattle(old, 'old', 'online')
  await vi.waitFor(() => expect(old.getAvailableSelection).toHaveBeenCalled())
  await store.initBattleWithState(system(), 'new', state(2))
  pending.resolve([{ type: 'surrender', player: 'old' }] as PlayerSelection[])
  await initializing
  expect(store.availableActions).toEqual([])
  expect(store.battleState?.sequenceId).toBe(2)
})

it('a late cleanup cannot clear a new battle', async () => {
  const store = useBattleStore()
  const pending = deferred<void>()
  const old = system()
  await store.initBattle(old, 'old', 'online')
  vi.mocked(old.cleanup).mockReturnValue(pending.promise)
  const cleaning = store.resetBattleWithoutSurrender()
  const fresh = system()
  await store.initBattle(fresh, 'new', 'local')
  pending.resolve()
  await cleaning
  expect(store.battleInterface).toBe(fresh)
  expect(store.playerId).toBe('new')
})

it('a rejected action from a disposed battle cannot read or alter the next battle', async () => {
  const store = useBattleStore()
  let reject!: (reason: Error) => void
  const pending = new Promise<void>((_, fail) => {
    reject = fail
  })
  const old = system()
  old.submitAction = vi.fn(() => pending)
  await store.initBattle(old, 'old', 'online')
  const action = store.sendplayerSelection({ type: 'surrender', player: 'old' } as PlayerSelection)
  expect(store.waitingForResponse).toBe(true)
  await store.resetBattleWithoutSurrender()
  const fresh = system()
  await store.initBattle(fresh, 'new', 'local')
  expect(store.waitingForResponse).toBe(false)
  store.waitingForResponse = true
  store.errorMessage = 'new battle message'
  const calls = vi.mocked(old.getAvailableSelection).mock.calls.length
  reject(new Error('Native battle system is disposed'))
  await action
  expect(old.getAvailableSelection).toHaveBeenCalledTimes(calls)
  expect(store.battleInterface).toBe(fresh)
  expect(store.waitingForResponse).toBe(true)
  expect(store.errorMessage).toBe('new battle message')
})

it('a reconnect snapshot action rejection cannot mutate a battle after its room scope is cancelled', async () => {
  const store = useBattleStore(),
    old = system()
  let reject!: (error: Error) => void
  vi.mocked(old.getAvailableSelection).mockReturnValue(
    new Promise((_resolve, fail) => {
      reject = fail
    }),
  )
  let current = true
  const restoring = store.initBattleWithState(old, 'old', state(1), () => current)
  await vi.waitFor(() => expect(old.getAvailableSelection).toHaveBeenCalledOnce())
  current = false
  store.waitingForResponse = true
  store.errorMessage = 'current scope message'
  reject(new Error('NOT_IN_BATTLE'))
  await restoring
  expect(store.isBattleEnd).toBe(false)
  expect(store.waitingForResponse).toBe(true)
  expect(store.errorMessage).toBe('current scope message')
})

function liveView(sequence: number) {
  let emit!: (message: BattleMessage) => void
  const host = system(state(sequence))
  vi.mocked(host.BattleEvent).mockImplementation(handler => {
    emit = handler
    return vi.fn()
  })
  const event = (id: number, delta: BattleMessage['stateDelta'] = { currentTurn: [id - 1, id] }) =>
    emit({ type: BattleMessageType.Info, data: {}, sequenceId: id, stateDelta: delta } as BattleMessage)
  return { host, event }
}

it('records the local player view once before animations attach and clears it on cleanup', async () => {
  const store = useBattleStore()
  const host = system(state(-1))
  await store.initBattle(host, 'player', 'local')
  const handlers = vi.mocked(host.BattleEvent).mock
  const emit = (message: BattleMessage) => handlers.calls.forEach(([callback]) => callback(message))
  const seen = vi.fn()
  store.on(BattleMessageType.TurnStart, seen)
  expect(host.BattleEvent).toHaveBeenLastCalledWith(expect.any(Function), { viewerId: 'player', showHidden: false })
  expect(store._messageHistory).toBeNull()
  const history = store.history
  const turn: BattleMessage = {
    battleId: 'local',
    sequenceId: 0,
    type: BattleMessageType.TurnStart,
    data: { turn: 1 },
    stateDelta: undefined,
  }
  emit(turn)
  emit(turn)
  expect(history.query(BattleMessageType.TurnStart).count()).toBe(1)
  expect(seen).toHaveBeenCalledOnce()
  await store.resetBattleWithoutSurrender()
  expect(handlers.results[1].value).toHaveBeenCalledOnce()
  expect(history.read().messages).toHaveLength(0)
  expect(store.history.read().messages).toHaveLength(0)
})

it('uses the current expedition nickname only for the local player, including cached messages', () => {
  const store = useBattleStore()
  store.playerId = 'local'
  const name = ref('本体昵称')
  const app = createApp({}).provide(battleLogPlayerName, name)
  const { format } = app.runWithContext(() => useBattleLogFormatter())
  const message = {
    battleId: 'fixture',
    receivedAt: 0,
    stateDelta: undefined,
    type: BattleMessageType.ForcedSwitch,
    data: { player: ['local', 'rival'] as playerId[] },
  } as const
  expect(format(message).content).toContain('本体昵称,rival')
  name.value = '新昵称'
  expect(format(message).content).toContain('新昵称,rival')
  expect(useBattleLogFormatter().format(message).content).toContain('local,rival')
})

it('reads legacy field messages and resolves side mark identities without a pet target', () => {
  const store = useBattleStore()
  const { format } = useBattleLogFormatter()
  const id = 'player-a' as playerId
  const player = { id, name: '甲', activePet: 'lead' as petId, rage: 20, maxRage: 100, teamAlives: 1 }
  const field: MarkMessage = {
    id: 'field-instance' as MarkMessage['id'],
    baseId: 'weather' as MarkMessage['baseId'],
    stack: 1,
    duration: 2,
    config: {},
    isActive: true,
  }
  const side = { ...field, id: 'side-instance' as MarkMessage['id'], baseId: 'banner' as MarkMessage['baseId'] }
  store.installBattleSnapshot({ ...state(1), players: [player], marks: [field] })
  const legacy = {
    battleId: 'fixture',
    receivedAt: 0,
    stateDelta: undefined,
    type: BattleMessageType.MarkUpdate,
    data: { target: 'battle', mark: field },
  } as const
  expect(format(legacy).content).toContain('战场')
  expect(format(legacy).content).toContain('1 层')
  const stored = { ...field, counters: { storedDamage: 0 } }
  const update = format({ ...legacy, data: { ...legacy.data, mark: stored } }).content
  expect(update).toContain('已储存伤害 0 点')
  expect(update).not.toContain('1 层')
  const pending = { ...side, counters: { pendingDamage: 120, pendingSpeedDrop: 3 } }
  const applied = format({
    ...legacy,
    type: BattleMessageType.MarkApply,
    data: { target: 'battle', targetPlayerId: id, baseMarkId: side.baseId, mark: pending },
  })
  expect(applied.content).toContain('下次入场承受 120 点伤害')
  expect(applied.content).toContain('下次入场速度弱化 3 级')
  expect(store.getMarkInfo(field.id)).toEqual(field)
  store.installBattleSnapshot({ ...state(2), players: [{ ...player, marks: [side] }], marks: [field] })
  expect(store.getMarkInfo(side.id)).toEqual(side)
  expect(format({ ...legacy, data: { target: 'battle', targetPlayerId: id, mark: side } }).content).toContain(
    '甲的队伍',
  )
})

it('replays duration-clock additions and countdowns alongside legacy round-based marks', async () => {
  const store = useBattleStore()
  const legacy: MarkMessage = {
    id: 'legacy-instance' as MarkMessage['id'],
    baseId: 'legacy' as MarkMessage['baseId'],
    stack: 1,
    duration: 3,
    isActive: true,
    config: {},
  }
  const action: MarkMessage = {
    ...legacy,
    id: 'timed-instance' as MarkMessage['id'],
    baseId: 'timed' as MarkMessage['baseId'],
    duration: 2,
    durationClock: { kind: 'playerAction', bind: 'source' },
  }
  const first = { ...state(1), currentTurn: 1, marks: [legacy] }
  const second = { ...state(2), currentTurn: 2, marks: [{ ...legacy, duration: 2 }, action] }
  const third = {
    ...state(3),
    currentTurn: 3,
    marks: [
      { ...legacy, duration: 1 },
      { ...action, duration: 1 },
    ],
  }
  const messages: BattleMessage[] = [first, second, third].map((frame, index, frames) => ({
    battleId: 'clock-replay',
    type: BattleMessageType.TurnStart,
    data: { turn: frame.currentTurn },
    sequenceId: frame.sequenceId,
    stateDelta: diff(frames[index - 1] ?? {}, frame),
  }))
  store.initReplayMode(reactive(JSON.parse(JSON.stringify(messages))), third)
  const seen = vi.fn()
  const stop = store.on(BattleMessageType.TurnStart, seen)
  expect(store.replaySnapshots.map(snapshot => snapshot.state.marks)).toEqual([first.marks, second.marks, third.marks])
  store.setReplaySnapshot(2)
  expect(store._messageHistory).toBeNull()
  expect(
    store.battleState?.marks.map(mark => formatMarkDuration(mark.duration, mark.durationClock, undefined, true)),
  ).toEqual(['1 回合', '施加方玩家行动 1 次'])
  expect(store.history.query(BattleMessageType.TurnStart).count()).toBe(3)
  store.setReplaySnapshot(0)
  expect(store.history.query(BattleMessageType.TurnStart).count()).toBe(1)
  expect(seen).not.toHaveBeenCalled()
  const animations = store._messageSubject.subscribe(message => void store.applyStateDelta(message))
  await store.playSnapshotAnimations(0)
  await store.playSnapshotAnimations(0)
  expect(seen.mock.calls.map(([message]) => message.data.turn)).toEqual([2, 2])
  expect(store.history.query(BattleMessageType.TurnStart).count()).toBe(2)
  stop()
  await store.playSnapshotAnimations(1)
  expect(seen).toHaveBeenCalledTimes(2)
  animations.unsubscribe()
})

function mountBattlePage(store: ReturnType<typeof useBattleStore>) {
  const received: number[] = []
  const subscription = store._messageSubject.subscribe(msg => {
    received.push(msg.sequenceId!)
    void store.applyStateDelta(msg)
  })
  const detach = store.attachBattlePage()
  return {
    received,
    leave: () => {
      detach?.()
      subscription.unsubscribe()
    },
  }
}

it('hands a late spectator the continuous suffix after the snapshot, including events received during the read', async () => {
  const store = useBattleStore()
  const { host, event } = liveView(40)
  const reading = deferred<BattleState>()
  vi.mocked(host.getState).mockReturnValueOnce(reading.promise)
  const opening = store.initBattle(host, 'spectator', 'online')
  event(40)
  event(41)
  reading.resolve(state(40))
  await opening
  event(42)
  const page = mountBattlePage(store)
  event(42)
  event(43)
  expect(page.received).toEqual([41, 42, 43])
  expect(store.lastProcessedSequenceId).toBe(43)
  expect(store.battleState?.currentTurn).toBe(43)
  expect(host.getState).toHaveBeenCalledTimes(1)
  page.leave()
})

it('holds a gap until the authoritative snapshot arrives and discards its covered prefix', async () => {
  const store = useBattleStore()
  const { host, event } = liveView(40)
  await store.initBattle(host, 'spectator', 'online')
  const reading = deferred<BattleState>()
  vi.mocked(host.getState).mockReturnValueOnce(reading.promise)
  const page = mountBattlePage(store)
  event(42)
  event(43)
  expect(page.received).toEqual([])
  expect(store.lastProcessedSequenceId).toBe(40)
  expect(host.getState).toHaveBeenCalledTimes(2)
  reading.resolve(state(42))
  await vi.waitFor(() => expect(page.received).toEqual([43]))
  expect(store.installBattleSnapshot(state(41))).toBe(false)
  expect(store.battleState?.currentTurn).toBe(43)
  page.leave()
})

it('does not acknowledge a failed patch and resumes from a snapshot with the pending suffix', async () => {
  const store = useBattleStore()
  const { host, event } = liveView(40)
  await store.initBattle(host, 'spectator', 'online')
  const reading = deferred<BattleState>()
  vi.mocked(host.getState).mockReturnValueOnce(reading.promise)
  const page = mountBattlePage(store)
  event(41, { status: { _t: 'a', 0: ['new'] } })
  event(42)
  expect(store.log).toHaveLength(0)
  expect(store.lastProcessedSequenceId).toBe(40)
  reading.resolve(state(41))
  await vi.waitFor(() => expect(store.lastProcessedSequenceId).toBe(42))
  expect(store.log.map(msg => msg.sequenceId)).toEqual([42])
  page.leave()
})

it('rechecks a reconnect snapshot after subscribing and keeps events beyond the new baseline', async () => {
  const store = useBattleStore()
  const { host, event } = liveView(40)
  const reading = deferred<BattleState>()
  vi.mocked(host.getState).mockReturnValueOnce(reading.promise)
  const restoring = store.initBattleWithState(host, 'spectator', state(40))
  event(44)
  reading.resolve(state(43))
  await restoring
  const page = mountBattlePage(store)
  expect(page.received).toEqual([44])
  page.leave()
})

it('keeps the current view when a P2P selection update carries an older cached snapshot', async () => {
  const store = useBattleStore()
  const { host, event } = liveView(40)
  Object.assign(host, { battleRuntimeType: 'p2p-peer' })
  await store.initBattle(host, 'peer', 'online')
  const page = mountBattlePage(store)
  event(41)
  const actions = [{ type: 'surrender', player: 'peer' }] as PlayerSelection[]
  store.replaceP2PPeerState(state(40), actions, true)
  expect(store.availableActions).toEqual(actions)
  expect(store.lastProcessedSequenceId).toBe(41)
  expect(store.battleState?.currentTurn).toBe(41)
  page.leave()
})

it('redelivers the unfinished animation suffix when a snapshot covers only its prefix', async () => {
  const store = useBattleStore()
  const { host, event } = liveView(40)
  await store.initBattle(host, 'spectator', 'online')
  const received: number[] = []
  const subscription = store._messageSubject.subscribe(message => received.push(message.sequenceId!))
  const detach = store.attachBattlePage()
  event(41)
  event(42)
  expect(received).toEqual([41, 42])
  expect(store.lastProcessedSequenceId).toBe(40)
  store.installBattleSnapshot(state(41))
  event(43)
  expect(received).toEqual([41, 42, 42, 43])
  detach?.()
  subscription.unsubscribe()
})
