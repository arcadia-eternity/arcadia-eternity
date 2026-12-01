import type { NonNegativeInteger, Tagged } from 'type-fest'

/** A nonnegative safe integer verified by the damagePoints constructor. */
export type DamagePoints = Tagged<number, 'DamagePoints'>

/** Accepts an input type only when every member is a nonnegative integer literal or checked damage points. */
export type DamagePointsInput<N extends number> = [N] extends [NonNegativeInteger<N> | DamagePoints] ? N : never

/** Checks runtime values, including integer literals outside the safe range. */
export function damagePoints(raw: number): DamagePoints {
  if (!Number.isSafeInteger(raw) || raw < 0) {
    throw new RangeError('Expected nonnegative safe integer damage points')
  }
  return raw as DamagePoints
}
