import { maxEquippedSkills } from '@arcadia-eternity/const'
import { z } from 'zod'
import { count, id } from '../profile/eggs'

const turns = z.int().min(1).max(100)
const skills = z
  .array(id)
  .min(1)
  .max(maxEquippedSkills)
  .refine(keys => keys.length === new Set(keys).size)
export const stage = z.strictObject({
  // The route cursor is the number of victories BEFORE this encounter.
  at: count.max(55),
  title: id,
  detail: id,
  location: id,
  roster: z.array(id).min(1).max(6),
  moves: skills.optional(),
  recruit: id.optional(),
  recruitMoves: skills.optional(),
  recruitHidden: id.optional(),
  wild: z.boolean().optional(),
  optional: z.boolean().optional(),
  challenge: z.boolean().optional(),
  objective: z
    .discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('limit'), turns }),
      z.strictObject({ kind: z.literal('retreat'), turns }),
      z.strictObject({ kind: z.literal('protect'), member: z.nanoid() }),
      z.strictObject({ kind: z.literal('elements'), elements: z.array(id).min(1).max(6) }),
    ])
    .optional(),
})
export type Stage = z.infer<typeof stage>
export const plan = z.strictObject({
  id,
  choice: id,
  since: count.max(55),
  stages: z.array(stage).min(1).max(8),
})
export const contract = plan.extend({ digest: id })
export type Booking = { stages: Stage[]; once?: string }
