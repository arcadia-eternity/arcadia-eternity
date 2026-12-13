import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { MarkDurationClockSchema, validateMark } from '../src/mark'
import published from '../schema/mark.schema.json'

describe('mark duration clock contract', () => {
  it('publishes the runtime shape without requiring a clock for legacy definitions', () => {
    const { $schema: _schema, ...clockSchema } = z.toJSONSchema(MarkDurationClockSchema, { target: 'draft-2020-12' })
    expect(published.items.properties.config.properties.durationClock).toEqual(clockSchema)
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
    expect(MarkDurationClockSchema.safeParse(clock).success).toBe(false)
    expect(() => validateMark({ id: 'bad', config: { durationClock: clock } })).toThrow('/config/durationClock')
  })
})
