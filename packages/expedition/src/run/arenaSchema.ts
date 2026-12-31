import { z } from 'zod'
import { count, id } from '../profile/eggs'

export const arenaProps = [
  'close',
  'quick',
  'fifth',
  'pair',
  'comeback',
  'solo',
  'heavy',
  'threePointer',
  'firstRelay',
  'thirdLetter',
  'unison',
] as const
export type ArenaProp = (typeof arenaProps)[number]
const pick = z.enum(['red', 'blue', 'prop'])
const holes = z.union([z.literal(1), z.literal(2), z.literal(4)])
const price = z.int().min(100).max(300)
const match = z.object({
  id: z.string().regex(/^(n[1-4]|s([1-9]|1[1-9]|20))$/),
  seed: z.nanoid(),
  flipped: z.boolean(),
  red: price,
  blue: price,
  prop: z.object({ key: z.enum(arenaProps), price }).optional(),
})
export type ArenaMatch = z.infer<typeof match>
export const arenaSchema = z.object({
  version: count.positive(),
  premiere: z.literal(true).optional(),
  matches: z.array(match).length(3),
  index: count.max(2),
  unit: count.positive(),
  remaining: count.max(6),
  watched: count.max(3).default(0),
  streak: count,
  lastWinner: z.enum(['red', 'blue']).optional(),
  net: z.int(),
  tickets: count.max(2),
  ticket: z.object({ pick, holes, paid: count }).optional(),
  result: z
    .object({
      winner: z.enum(['red', 'blue', 'draw']),
      turns: count.positive().max(8),
      outcome: z.enum(['won', 'lost', 'void', 'watched']),
      pick: pick.optional(),
      paid: count,
      returned: count,
      tickets: count.max(2),
      propHit: z.boolean(),
      heavyWin: z.boolean().optional(),
      form: id.optional(),
      line: z.string(),
    })
    .optional(),
})
export type Arena = z.infer<typeof arenaSchema>
