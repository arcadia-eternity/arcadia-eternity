import type { Integer, Tagged } from 'type-fest'
import { requireBattleInteger } from './numericDomain'

/** An integer produced by a compatible battle RNG. Ordinary arithmetic widens back to number. */
export type RolledHitCount = Tagged<number, 'RolledHitCount'>

export type Multihit = number | [number, number]

export type IntegerHitCounts<N extends number> = [N] extends [Integer<N> | RolledHitCount] ? unknown : never

type Endpoints<H extends Multihit> = H extends [infer Low extends number, infer High extends number] ? Low | High : H

/** Check every scalar or endpoint without imposing bounds or range ordering. */
export type AuthoredMultihit<H extends Multihit> = H & NoInfer<IntegerHitCounts<Extract<Endpoints<H>, number>>>

export function validateMultihit(hit: Multihit, label = 'Multihit'): void {
  if (!Array.isArray(hit)) {
    requireBattleInteger(hit, label)
    return
  }
  if (hit.length !== 2) throw new RangeError(`${label} range must have two endpoints`)
  const low = requireBattleInteger(hit[0], `${label} lower endpoint`)
  const high = requireBattleInteger(hit[1], `${label} upper endpoint`)
  if (low > high || !Number.isSafeInteger(high - low + 1)) throw new RangeError(`${label} range is invalid`)
}

export function copyMultihit(hit: Multihit): Multihit {
  validateMultihit(hit)
  if (!Array.isArray(hit)) return hit
  const range: Multihit = [...hit]
  Object.freeze(range)
  return range
}
