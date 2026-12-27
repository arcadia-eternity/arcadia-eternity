import { maxEquippedSkills } from '@arcadia-eternity/const'
import { z } from 'zod'
import { count, id } from '../profile/eggs'

import { objectiveSchema } from '@arcadia-eternity/expedition-assets/battle/world/objectiveSchema'

const skills = z
  .array(id)
  .min(1)
  .max(maxEquippedSkills)
  .refine(keys => keys.length === new Set(keys).size)
const pair = z.tuple([z.nanoid(), z.nanoid()]).refine(([first, second]) => first !== second)
export const stage = z.strictObject({
  // The route cursor is the number of victories BEFORE this encounter.
  at: count.max(55),
  title: id,
  detail: id,
  acceptDetail: id.optional(),
  location: id,
  roster: z.array(id).min(1).max(6),
  form: z.enum(['natural', 'fixed']).optional(),
  moves: skills.optional(),
  recruit: id.optional(),
  pair: pair.optional(),
  twinGate: z
    .strictObject({
      pair,
      secondRecruit: id,
    })
    .optional(),
  recruitMoves: skills.optional(),
  recruitHidden: id.optional(),
  wild: z.boolean().optional(),
  optional: z.boolean().optional(),
  challenge: z.boolean().optional(),
  objective: objectiveSchema.optional(),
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
