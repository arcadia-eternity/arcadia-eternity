import { getMarkDurationRemaining, type MarkDurationClock } from '@arcadia-eternity/const'

function actionActor(clock: Exclude<MarkDurationClock, { kind: 'globalRound' }>, replay = false): string {
  if (clock.kind === 'petAction' && clock.bind === 'owner') return '初始目标精灵'
  if (clock.kind === 'petAction' && replay) return '施加方'
  return clock.bind === 'owner' ? '初始目标方玩家' : '施加方玩家'
}

export function formatMarkDuration(
  duration: number,
  clock?: MarkDurationClock,
  persistent?: boolean,
  replay = false,
): string | undefined {
  const remaining = getMarkDurationRemaining(duration, persistent, clock)
  if (remaining === undefined) return undefined
  if (!clock || clock.kind === 'globalRound') return `${remaining} 回合`
  return `${actionActor(clock, replay)}${replay ? '行动' : '行动机会'} ${remaining} 次`
}

export function describeMarkExpiry(
  duration: number,
  clock?: MarkDurationClock,
  persistent?: boolean,
  owner?: 'pet' | 'battle',
  replay = false,
): string | undefined {
  if (owner === 'battle' || getMarkDurationRemaining(duration, persistent, clock) === undefined) return undefined
  if (replay && clock && clock.kind !== 'globalRound') return undefined
  if (clock?.kind === 'playerAction') {
    return owner === 'pet' ? '下场后仍计时' : '精灵印记在持有者下场后仍计时'
  }
  return owner === 'pet' ? '持有者在场时计时' : '精灵印记仅在持有者在场时计时'
}
