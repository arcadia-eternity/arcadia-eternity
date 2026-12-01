import type { Integer, Tagged } from 'type-fest'

/** An integer produced by a compatible battle RNG. Ordinary arithmetic widens back to number. */
export type RolledHitCount = Tagged<number, 'RolledHitCount'>

/** Runtime skill data can carry legacy fractional counts from content and snapshots. */
export type Multihit = number | [number, number]

export type IntegerHitCounts<N extends number> = [N] extends [Integer<N> | RolledHitCount] ? unknown : never

type Endpoints<H extends Multihit> = H extends [infer Low extends number, infer High extends number] ? Low | High : H

/** Check every scalar or endpoint without imposing bounds or range ordering. */
export type AuthoredMultihit<H extends Multihit> = H & NoInfer<IntegerHitCounts<Extract<Endpoints<H>, number>>>
