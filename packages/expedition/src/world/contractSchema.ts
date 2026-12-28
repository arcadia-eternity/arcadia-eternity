import { maxEquippedSkills } from '@arcadia-eternity/const'
import { z } from 'zod'
import { count, id } from '../profile/eggs'

import { objectiveSchema } from '@arcadia-eternity/expedition-assets/battle/world/objectiveSchema'

const savedSkills = z.array(id)
const savedPair = z.tuple([z.nanoid(), z.nanoid()])
const twinGate = z.strictObject({ pair: savedPair, secondRecruit: id })
const savedStage = z.strictObject({
  // The route cursor is the number of victories BEFORE this encounter.
  at: count,
  title: id,
  detail: id,
  acceptDetail: id.optional(),
  location: id,
  roster: z.array(id).min(1),
  form: z.enum(['natural', 'fixed']).optional(),
  moves: savedSkills.optional(),
  recruit: id.optional(),
  pair: savedPair.optional(),
  twinGate: twinGate.optional(),
  recruitMoves: savedSkills.optional(),
  recruitHidden: id.optional(),
  wild: z.boolean().optional(),
  optional: z.boolean().optional(),
  challenge: z.boolean().optional(),
  objective: objectiveSchema.optional(),
})
const savedPlan = z.strictObject({
  id,
  choice: id,
  since: count,
  stages: z.array(savedStage).min(1),
})
export const savedContract = savedPlan.extend({ digest: id })

const skills = savedSkills
  .min(1)
  .max(maxEquippedSkills)
  .refine(keys => keys.length === new Set(keys).size)
const pair = savedPair.refine(([first, second]) => first !== second)
export const stage = savedStage.extend({
  at: count.max(55),
  roster: savedStage.shape.roster.max(6),
  moves: skills.optional(),
  pair: pair.optional(),
  twinGate: twinGate.extend({ pair }).optional(),
  recruitMoves: skills.optional(),
})
export type Stage = z.infer<typeof stage>
export const plan = savedPlan.extend({
  since: count.max(55),
  stages: z.array(stage).min(1).max(8),
})
export const contract = plan.extend({ digest: id })
export type Booking = { stages: Stage[]; once?: string }
