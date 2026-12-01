import type { GreaterThan, LessThan, Tagged } from 'type-fest'

/** A finite ratio in [0, 1] verified by the damageFraction constructor. */
export type DamageFraction = Tagged<number, 'DamageFraction'>

// The comparison types unwrap brands and compare numeric enums by their printed values.
type ValidDamageFraction<N extends number> = N extends DamageFraction
  ? N
  : N extends object
    ? never
    : number extends N
      ? never
      : GreaterThan<N, 1> | LessThan<N, 0> extends false
        ? N
        : never

/** Accepts checked fractions and numeric literals whose every member is in [0, 1]. */
export type DamageFractionInput<N extends number> = [N] extends [ValidDamageFraction<N>] ? N : never

export function damageFraction(raw: number): DamageFraction {
  if (!Number.isFinite(raw) || raw < 0 || raw > 1) {
    throw new RangeError('Expected a damage fraction in [0, 1]')
  }
  return raw as DamageFraction
}
