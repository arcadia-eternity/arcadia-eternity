import { Value } from '@sinclair/typebox/value'
import { describe, expect, it } from 'vitest'
import { MarkDurationClockSchema, validateMark } from '../src/mark'
import published from '../schema/mark.schema.json'

describe('mark duration clock contract', () => {
  it('publishes the runtime shape without requiring a clock for legacy definitions', () => {
    expect(published.items.properties.config.properties.durationClock).toEqual(
      JSON.parse(JSON.stringify(MarkDurationClockSchema)),
    )
    expect(validateMark({ id: 'legacy', config: { duration: 3 } }).config).not.toHaveProperty('durationClock')
  })

  it.each([
    { kind: 'globalRound' },
    { kind: 'globalRound', start: 'nextRound' },
    { kind: 'petAction', bind: 'owner' },
    { kind: 'petAction', bind: 'source' },
    { kind: 'playerAction', bind: 'owner' },
    { kind: 'playerAction', bind: 'source' },
  ])('retains %j', clock => {
    expect(validateMark({ id: 'timed', config: { duration: 2, durationClock: clock } }).config?.durationClock).toEqual(
      clock,
    )
  })

  it.each([
    null,
    'globalRound',
    { kind: 'turn' },
    { kind: 'globalRound', bind: 'owner' },
    { kind: 'globalRound', start: 'currentRound' },
    { kind: 'globalRound', start: null },
    { kind: 'petAction' },
    { kind: 'playerAction', bind: 'target' },
    { kind: 'playerAction', bind: 'source', actorId: 'private' },
    { kind: 'playerAction', bind: 'source', start: 'nextRound' },
  ])('rejects a malformed clock %j', clock => {
    expect(Value.Check(MarkDurationClockSchema, clock)).toBe(false)
    expect(() => validateMark({ id: 'bad', config: { durationClock: clock } })).toThrow('/config/durationClock')
  })
})
