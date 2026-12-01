import { expect, it } from 'vitest'
import type { MarkDurationClock } from '@arcadia-eternity/const'
import { describeMarkExpiry, formatMarkDuration } from '../markDuration'

it('uses persistence and preserves the fallback for old mark reports', () => {
  const ownerClock: MarkDurationClock = { kind: 'petAction', bind: 'owner' }
  expect(formatMarkDuration(3, ownerClock, true)).toBeUndefined()
  expect(formatMarkDuration(-1)).toBeUndefined()
  expect(formatMarkDuration(3)).toBe('3 回合')
  expect(formatMarkDuration(-1, undefined, false)).toBe('0 回合')
  expect(formatMarkDuration(0, { kind: 'globalRound' }, false)).toBe('0 回合')
  expect(formatMarkDuration(1, { kind: 'globalRound', start: 'nextRound' }, false)).toBe('1 回合')
  expect(formatMarkDuration(-1, ownerClock, false)).toBe('初始目标精灵行动机会 0 次')
  expect(formatMarkDuration(0, { kind: 'playerAction', bind: 'source' }, false)).toBe('施加方玩家行动机会 0 次')
})

it('explains both round schedules and limits the on-field condition to pet marks', () => {
  const oldRule = '回合末扣时，施加或刷新当回合也可计入。扣至 0 时进行到期结算。'
  expect(describeMarkExpiry(1, undefined, undefined, 'battle')).toBe(oldRule)
  expect(describeMarkExpiry(1, { kind: 'globalRound' }, false, 'battle')).toBe(oldRule)
  expect(describeMarkExpiry(1, { kind: 'globalRound', start: 'nextRound' }, false, 'pet')).toBe(
    '从施加或刷新后的下一回合末起扣。持有者在场才扣减。扣至 0 时进行到期结算。',
  )
})

it('explains scheduled windows and keeps historical action counts neutral', () => {
  expect(describeMarkExpiry(1, { kind: 'petAction', bind: 'owner' })).toBe(
    '施加或刷新当次行动不计。之后初始目标精灵每次正常行动机会结束时扣时，等待、受阻或取消也计入。该精灵下场时暂停。扣至 0 时进行到期结算。',
  )
  expect(describeMarkExpiry(1, { kind: 'playerAction', bind: 'source' })).toBe(
    '施加或刷新当次行动不计。之后施加方玩家每次正常行动机会结束时扣时，等待、受阻或取消也计入。换场后仍按同一方计时。精灵持有者下场也可扣时。扣至 0 时进行到期结算。',
  )
  const historical = { kind: 'playerAction', bind: 'source' } as const
  expect(formatMarkDuration(2, historical, false, true)).toBe('施加方玩家行动 2 次')
  expect(describeMarkExpiry(2, historical, false, 'battle', true)).toBe('扣至 0 时进行到期结算。')
  const sourcePet = { kind: 'petAction', bind: 'source' } as const
  expect(formatMarkDuration(2, sourcePet)).toBe('施加方玩家行动机会 2 次')
  expect(formatMarkDuration(2, sourcePet, false, true)).toBe('施加方行动 2 次')
  expect(describeMarkExpiry(2, sourcePet, false, 'pet')).toContain('换场后仍按同一方计时。持有者下场时暂停。')
  expect(describeMarkExpiry(2, sourcePet, false, 'battle')).not.toContain('持有者下场时暂停。')
  expect(describeMarkExpiry(1, { kind: 'globalRound', start: 'nextRound' }, true)).toBe('不会因回合或行动次数到期。')
  expect(describeMarkExpiry(-1)).toBe('不会因回合或行动次数到期。')
})
