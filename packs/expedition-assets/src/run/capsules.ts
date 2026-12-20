import { z } from 'zod'

export const capsule = z.enum(['regular', 'great', 'ultra', 'rogue', 'master'])
export type Capsule = z.infer<typeof capsule>
export const capsuleSupply = {
  regular: { amount: 5, weight: 6, multiplier: 1 },
  great: { amount: 5, weight: 6, multiplier: 1.5 },
  ultra: { amount: 5, weight: 15, multiplier: 2 },
  rogue: { amount: 5, weight: 16, multiplier: 3 },
  master: { amount: 1, weight: 24, multiplier: null },
} as const
