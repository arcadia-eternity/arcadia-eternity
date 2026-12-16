import { BattleMessageType, type BattleState } from '@arcadia-eternity/const'
import { diff } from 'jsondiffpatch'
import { toRaw } from 'vue'
import type { TimestampedBattleMessage } from '@/symbol/battlelog'
import type { BattleRecord } from '@/types/localBattleRecord'
import { applyBattleStateDelta } from './battleStateDelta'

export function buildLocalBattleRecord(
  log: readonly TimestampedBattleMessage[],
  finalState: BattleState | null,
  source: 'local' | 'online' | 'spectator',
  viewerId?: string,
): BattleRecord | null {
  const first = log[0]
  const end = log.at(-1)
  if (!first?.battleId || end?.type !== BattleMessageType.BattleEnd || finalState?.players?.length !== 2) return null

  const replayState = {} as BattleState
  for (const [index, message] of log.entries()) {
    if (message.battleId !== first.battleId || message.sequenceId !== index) return null
    try {
      applyBattleStateDelta(replayState, message.stateDelta)
    } catch {
      return null
    }
    if (!replayState.status || replayState.players?.length !== 2) return null
  }
  if (diff(replayState, finalState)) return null

  // The replay page uses player A as the viewer, including for a recording from seat B.
  const [a, b] =
    finalState.players[1].id === viewerId ? [finalState.players[1], finalState.players[0]] : finalState.players
  const { winner, reason } = end.data
  if (winner !== null && winner !== a.id && winner !== b.id) return null
  const endedAt = new Date(end.receivedAt).toISOString()
  return {
    id: first.battleId,
    player_a_id: a.id,
    player_a_name: a.name,
    player_b_id: b.id,
    player_b_name: b.name,
    started_at: new Date(first.receivedAt).toISOString(),
    ended_at: endedAt,
    duration_seconds: Math.max(0, Math.floor((end.receivedAt - first.receivedAt) / 1000)),
    winner_id: winner,
    battle_result: winner === null ? 'draw' : winner === a.id ? 'player_a_wins' : 'player_b_wins',
    end_reason: reason === 'total_time_timeout' ? 'timeout' : reason,
    battle_messages: log.map(entry => {
      const { receivedAt: _receivedAt, ...message } = toRaw(entry)
      return message
    }),
    final_state: finalState,
    metadata: { source },
    created_at: endedAt,
  }
}
