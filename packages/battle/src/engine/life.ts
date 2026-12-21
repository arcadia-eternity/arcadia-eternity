import { z } from 'zod'

const index = z.int().positive().max(9999)
export const lifeRules = z
  .strictObject({
    // Explicit boundaries use the same denominator as equal divisions.
    divisions: z.int().positive().max(10000),
    points: z.array(index).max(128).optional(),
    stops: z.array(index).max(128).optional(),
    carryPercent: z.int().min(0).max(100).optional(),
    minimum: z.int().nonnegative().optional(),
    limit: z.int().nonnegative().optional(),
    protectAssignments: z.boolean().optional(),
  })
  .refine(
    r =>
      (r.points || r.divisions <= 129) &&
      !r.points?.some(p => p >= r.divisions) &&
      !r.stops?.some(p => p >= r.divisions || (r.points && !r.points.includes(p))),
  )
export const lifeState = z
  .strictObject({ rules: lifeRules, broken: z.array(index).max(128) })
  .refine(
    ({ rules, broken }) =>
      new Set(broken).size === broken.length &&
      broken.every(id => id < rules.divisions && (!rules.points || rules.points.includes(id))),
  )
export type LifeState = z.infer<typeof lifeState>

export function boundaries({ rules: r, broken }: LifeState, max: number) {
  const ids = r.points ?? Array.from({ length: r.divisions - 1 }, (_, i) => i + 1)
  return [...new Set(ids)]
    .sort((a, b) => b - a)
    .map(id => ({
      id,
      hp: Number((BigInt(max) * BigInt(id)) / BigInt(r.divisions)),
      broken: broken.includes(id),
      stop: r.stops?.includes(id) ?? false,
    }))
    .filter(p => p.hp > 0 && p.hp < max)
}

export function resolveLife(state: LifeState, max: number, hp: number, amount: number) {
  const { rules: r } = state
  let remaining = amount
  let cursor = hp
  const floor = Math.max(r.minimum ?? 0, hp - (r.limit ?? hp))
  const breaks = []
  for (const point of boundaries(state, max)) {
    if (point.broken || point.hp >= hp || point.hp < floor || cursor - point.hp > remaining) continue
    remaining -= cursor - point.hp
    cursor = point.hp
    const before = remaining
    remaining = point.stop ? 0 : Number((BigInt(remaining) * BigInt(r.carryPercent ?? 50)) / 100n)
    breaks.push(Object.freeze({ id: point.id, hp: cursor, before, after: remaining }))
  }
  const loss = hp - Math.max(Math.min(hp, floor), cursor - remaining)
  const overkill = floor === 0 ? Math.max(0, remaining - cursor) : 0
  return { loss, overkill, limited: amount - loss - overkill, breaks: Object.freeze(breaks) }
}
