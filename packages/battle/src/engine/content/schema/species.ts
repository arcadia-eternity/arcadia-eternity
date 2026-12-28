import { dualElementsSchema } from '@arcadia-eternity/const'
import { z } from 'zod'
import { ElementSchema } from './element'

const LearnableSkillSchema = z.object({
  skill_id: z.string(),
  level: z.number(),
  hidden: z.boolean(),
})

export const SpeciesSchema = z
  .object({
    id: z.string().min(1),
    num: z.number(),
    battleOnly: z.boolean().optional(),
    element: ElementSchema.default(''),
    elements: dualElementsSchema.optional(),
    baseStats: z.object({
      hp: z.number(),
      atk: z.number(),
      spa: z.number(),
      def: z.number(),
      spd: z.number(),
      spe: z.number(),
    }),
    genderRatio: z.union([z.tuple([z.number(), z.number()]), z.literal('Fusion')]).nullable(),
    heightRange: z.tuple([z.number(), z.number()]).refine(([min, max]) => min < max, {
      message: '第一个元素必须小于第二个元素',
    }),
    weightRange: z.tuple([z.number(), z.number()]).refine(([min, max]) => min < max, {
      message: '第一个元素必须小于第二个元素',
    }),
    enhancementBranches: z
      .array(z.string().min(1))
      .refine(values => new Set(values).size === values.length, '强化分支不能重复')
      .optional(),
    inheritance: z.object({ skills: z.array(z.string().min(1)) }).optional(),
    learnable_skills: z.array(LearnableSkillSchema),
    ability: z.array(z.string()),
    emblem: z.array(z.string()),
  })
  .refine(row => !!row.element || !!row.elements, 'Missing species element')
  .overwrite(row => ({ ...row, element: row.element || row.elements?.[0] || '' }))
