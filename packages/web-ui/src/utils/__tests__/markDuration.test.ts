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

it('only describes the holder presence condition for round-based pet marks', () => {
  expect(describeMarkExpiry(1, undefined, undefined, 'battle')).toBeUndefined()
  expect(describeMarkExpiry(1, undefined, undefined, 'pet', true)).toBe('持有者在场时计时')
  expect(describeMarkExpiry(1, { kind: 'globalRound', start: 'nextRound' }, false, 'pet')).toBe('持有者在场时计时')
  expect(describeMarkExpiry(1, { kind: 'globalRound' }, false)).toBe('精灵印记仅在持有者在场时计时')
})

it('distinguishes pet and player action clocks and omits unknown historical rules', () => {
  const ownerPet = { kind: 'petAction', bind: 'owner' } as const
  const sourcePet = { kind: 'petAction', bind: 'source' } as const
  const sourcePlayer = { kind: 'playerAction', bind: 'source' } as const
  expect(describeMarkExpiry(1, ownerPet)).toBe('精灵印记仅在持有者在场时计时')
  expect(describeMarkExpiry(1, sourcePlayer, false, 'pet')).toBe('下场后仍计时')
  expect(describeMarkExpiry(1, sourcePlayer)).toBe('精灵印记在持有者下场后仍计时')
  expect(formatMarkDuration(2, sourcePlayer, false, true)).toBe('施加方玩家行动 2 次')
  expect(describeMarkExpiry(2, sourcePlayer, false, 'pet', true)).toBeUndefined()
  expect(describeMarkExpiry(2, sourcePet, false, 'pet', true)).toBeUndefined()
  expect(formatMarkDuration(2, sourcePet)).toBe('施加方玩家行动机会 2 次')
  expect(formatMarkDuration(2, sourcePet, false, true)).toBe('施加方行动 2 次')
  expect(describeMarkExpiry(2, sourcePet, false, 'pet')).toBe('持有者在场时计时')
  expect(describeMarkExpiry(2, sourcePet, false, 'battle')).toBeUndefined()
  expect(describeMarkExpiry(1, { kind: 'globalRound', start: 'nextRound' }, true)).toBeUndefined()
  expect(describeMarkExpiry(-1)).toBeUndefined()
})
