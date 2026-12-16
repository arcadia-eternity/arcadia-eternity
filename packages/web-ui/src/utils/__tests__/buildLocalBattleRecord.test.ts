import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { diff } from 'jsondiffpatch'
import { BattleMessageType, BattlePhase, BattleStatus, type BattleState, type playerId } from '@arcadia-eternity/const'
import { useBattleStore } from '@/stores/battle'
import type { TimestampedBattleMessage } from '@/symbol/battlelog'
import { buildLocalBattleRecord } from '../buildLocalBattleRecord'
import { LocalBattleReportManager } from '../localBattleReport'

vi.mock('element-plus', () => ({ ElMessage: { success: vi.fn() } }))
beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
})

const alice = 'alice' as playerId
const bob = 'bob' as playerId
const start = Date.UTC(2026, 0, 1)

function fixture(winner: playerId | null = bob) {
  const frames: BattleState[] = [0, 1, 2, 2].map((currentTurn, i) => ({
    sequenceId: i,
    status: i === 3 ? BattleStatus.Ended : BattleStatus.OnBattle,
    currentPhase: i === 3 ? BattlePhase.Ended : BattlePhase.SelectionPhase,
    currentTurn,
    marks: [],
    players: [alice, bob].map((id, index) => ({
      id,
      name: index ? 'Bob' : 'Alice',
      rage: i * 10,
      maxRage: 100,
      team: [],
      teamAlives: 1,
      activePet: (id + '-pet') as BattleState['players'][number]['activePet'],
    })),
  }))
  const events = [
    { type: BattleMessageType.BattleStart, data: {} },
    { type: BattleMessageType.TurnStart, data: { turn: 1 } },
    { type: BattleMessageType.TurnStart, data: { turn: 2 } },
    { type: BattleMessageType.BattleEnd, data: { winner, reason: 'total_time_timeout' } },
  ] as const
  const log: TimestampedBattleMessage[] = events.map((event, i) => ({
    ...event,
    battleId: 'battle-123',
    receivedAt: start + 5_000 * i,
    sequenceId: i,
    stateDelta: diff(frames[i - 1] ?? {}, frames[i]),
  }))
  return { frames, log, final: frames[3] }
}

it('saves one report for the battle and replays the original state at each turn and the result', async () => {
  const { frames, log } = fixture()
  const store = useBattleStore()
  for (const message of log) await store.applyStateDelta(message)
  const record = buildLocalBattleRecord(store.log, store.battleState, 'online', bob)!
  expect(record).toMatchObject({
    id: 'battle-123',
    player_a_id: bob,
    player_a_name: 'Bob',
    player_b_id: alice,
    player_b_name: 'Alice',
    winner_id: bob,
    battle_result: 'player_a_wins',
    end_reason: 'timeout',
    metadata: { source: 'online' },
    started_at: new Date(start).toISOString(),
    ended_at: new Date(start + 15_000).toISOString(),
    duration_seconds: 15,
    final_state: frames[3],
  })
  expect(record.battle_messages.every(message => !('receivedAt' in message))).toBe(true)
  expect(LocalBattleReportManager.saveReport(record)).toBe(true)
  expect(
    LocalBattleReportManager.saveReport(buildLocalBattleRecord(store.log, store.battleState, 'online', bob)!),
  ).toBe(true)
  const reports = LocalBattleReportManager.getLocalReports()
  expect(reports).toHaveLength(1)
  const saved = reports[0].battleRecord
  store.initReplayMode(saved.battle_messages, saved.final_state as BattleState, saved.player_a_id)
  expect(store.replaySnapshots.map(snapshot => snapshot.state)).toEqual(frames.slice(1))
  // Seeking and replaying again must not mutate nested values in the stored deltas.
  store.generateReplaySnapshots()
  expect(store.replaySnapshots.map(snapshot => snapshot.state)).toEqual(frames.slice(1))
  store.setReplaySnapshot(2)
  expect(store.victor).toBe(bob)
})

it('records and replays a direct win while both teams still have active pets', async () => {
  const { log, final } = fixture(alice)
  const end = log.at(-1)!
  if (end.type !== BattleMessageType.BattleEnd) throw new Error('Missing battle result')
  end.data.reason = 'direct_win'
  const store = useBattleStore()
  for (const message of log) await store.applyStateDelta(message)
  expect(store.isBattleEnd).toBe(true)
  expect(store.victor).toBe(alice)
  const record = buildLocalBattleRecord(store.log, store.battleState, 'online', bob)!
  expect(record).toMatchObject({ end_reason: 'direct_win', winner_id: alice, battle_result: 'player_b_wins' })
  store.initReplayMode(record.battle_messages, final, bob)
  store.setReplaySnapshot(store.replaySnapshots.length - 1)
  expect(store.victor).toBe(alice)
})

it.each([
  [alice, 'player_a_wins'],
  [bob, 'player_b_wins'],
  [null, 'draw'],
] as const)('records the BattleEnd winner %s from the spectator view', (winner, result) => {
  const { log, final } = fixture(winner)
  expect(buildLocalBattleRecord(log, final, 'spectator')).toMatchObject({
    winner_id: winner,
    battle_result: result,
    metadata: { source: 'spectator' },
  })
})

it('rejects a late join, a snapshot-covered gap, a missing BattleEnd and a divergent final state', () => {
  const { log, final } = fixture()
  expect(buildLocalBattleRecord(log.slice(1), final, 'spectator')).toBeNull()
  expect(buildLocalBattleRecord([log[0], ...log.slice(2)], final, 'online')).toBeNull()
  expect(buildLocalBattleRecord(log.slice(0, -1), final, 'local')).toBeNull()
  expect(buildLocalBattleRecord(log, { ...final, currentTurn: 99 }, 'online')).toBeNull()
})
