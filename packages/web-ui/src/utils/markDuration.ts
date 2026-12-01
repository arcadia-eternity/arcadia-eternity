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
): string {
  if (getMarkDurationRemaining(duration, persistent, clock) === undefined) return '不会因回合或行动次数到期。'
  if (clock && clock.kind !== 'globalRound') {
    if (replay) return '扣至 0 时进行到期结算。'
    const eligibility =
      clock.kind === 'petAction' && clock.bind === 'owner' ? '该精灵下场时暂停。' : '换场后仍按同一方计时。'
    const holder =
      clock.kind === 'petAction' && clock.bind === 'source' && owner !== 'battle'
        ? owner === 'pet'
          ? '持有者下场时暂停。'
          : '精灵印记的持有者下场时暂停。'
        : clock.kind === 'playerAction' && owner !== 'battle'
          ? owner === 'pet'
            ? '持有者下场也可扣时。'
            : '精灵持有者下场也可扣时。'
          : ''
    return `施加或刷新当次行动不计。之后${actionActor(clock)}每次正常行动机会结束时扣时，等待、受阻或取消也计入。${eligibility}${holder}扣至 0 时进行到期结算。`
  }
  const countdown =
    clock?.start === 'nextRound' ? '从施加或刷新后的下一回合末起扣。' : '回合末扣时，施加或刷新当回合也可计入。'
  const onField = owner === 'pet' ? '持有者在场才扣减。' : owner === undefined ? '精灵印记仅在持有者在场时扣减。' : ''
  return `${countdown}${onField}扣至 0 时进行到期结算。`
}
