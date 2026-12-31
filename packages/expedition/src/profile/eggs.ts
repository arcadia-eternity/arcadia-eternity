import { GameRng } from '@arcadia-eternity/battle/engine'
import { z } from 'zod'

export const tier = z.enum(['common', 'rare', 'epic', 'legendary', 'special'])
export type Tier = z.infer<typeof tier>
export const voucher = z.enum(['regular', 'plus', 'premium', 'gold'])
export const machine = z.enum(['moves', 'legendary'])
export type Machine = z.infer<typeof machine>
export const count = z.int().nonnegative()
// A finite z.record rejects extra keys. Only read the counters the game uses.
export function savedCounts<K extends string>(keys: readonly K[], value = count) {
  const shape = Object.fromEntries(keys.map(key => [key, value])) as Record<K, typeof value>
  return z.object(shape)
}
export const id = z.string().trim().min(1).max(256)
export const pulls = { regular: 1, plus: 5, premium: 10, gold: 25 } as const
export const hatchWins = { common: 10, rare: 25, epic: 50, legendary: 100, special: 50 } as const
export const eggIvFloor = { common: 20, rare: 25, epic: 30, legendary: 31, special: 30 } satisfies Record<Tier, number>
export const capacity = 99
export const trainerEggDenominator = 5
export const moveDenominator = {
  normal: { common: 36, rare: 24, epic: 12, legendary: 6, special: 12 },
  boosted: { common: 12, rare: 8, epic: 6, legendary: 4, special: 6 },
}
export const pity = z.looseObject({ rare: count, epic: count, legendary: count })
export type Pity = z.infer<typeof pity>
export const zeroPity = () => ({ rare: 0, epic: 0, legendary: 0 })
export const eggFocus = z.enum(['atk', 'def', 'spa', 'spd', 'spe'])
export type EggFocus = z.infer<typeof eggFocus>
export const egg = z.looseObject({
  serial: count,
  tier,
  remaining: count,
  source: z.union([machine, z.literal('candy'), z.literal('trainer')]),
  target: id.optional(),
  focus: eggFocus.optional(),
})
export const auditEgg = egg
  .strict()
  .extend({ remaining: count.positive() })
  .refine(
    e =>
      (!e.focus || e.source === 'candy') &&
      e.remaining <= hatchWins[e.tier] &&
      (e.source === 'candy' || e.source === 'trainer'
        ? !!e.target
        : !e.target || (e.source === 'legendary' && e.tier === 'legendary')),
  )
export type Egg = z.infer<typeof egg>

// Extra featured slot comes out of the common pool. Keep the ordinary legendary slot independent.
export function slot(roll: number, machine: Machine): Tier | 'featured' {
  if (!Number.isInteger(roll) || roll < 0 || roll >= 256) throw Error('Invalid egg roll')
  if (roll === 0) return 'special'
  if (roll === 1) return 'legendary'
  if (roll < 9) return 'epic'
  if (roll < 53) return 'rare'
  if (roll === 53 && machine === 'legendary') return 'featured'
  return 'common'
}
export function resolveRoll(roll: number, machine: Machine, misses: Pity, guaranteeEpic = false) {
  const raw = guaranteeEpic ? 'epic' : slot(roll, machine)
  let tier: Tier = raw === 'featured' ? 'legendary' : raw
  if (tier === 'common') {
    if (misses.legendary >= 412) tier = 'legendary'
    else if (misses.epic >= 59) tier = 'epic'
    else if (misses.rare >= 9) tier = 'rare'
  }
  return {
    tier,
    featured: raw === 'featured',
    misses: {
      rare: tier === 'rare' ? 0 : misses.rare + 1,
      epic: tier === 'epic' ? 0 : misses.epic + 1,
      legendary: tier === 'legendary' ? 0 : misses.legendary + (machine === 'legendary' ? 2 : 1),
    },
  }
}

// UTC day is a host input recorded with the purchase. The date never changes an existing egg.
export function rotatedTarget(revision: string, legendary: readonly string[], utcDay: number) {
  if (!Number.isSafeInteger(utcDay) || utcDay < 0 || !legendary.length) throw Error('Invalid rotation')
  const cycle = Math.floor(utcDay / legendary.length)
  const rng = new GameRng(JSON.stringify(['banner', revision, cycle]))
  return rng.shuffle([...legendary].sort())[utcDay % legendary.length]
}
