import { z } from 'zod'
import { ElementSchema } from './element'
import { Category, IgnoreStageStrategy, AttackTargetOpinion } from '@arcadia-eternity/const'
import { StringEnum } from './utils'
import { ContentPresentationSchema } from './presentation'
import { integer } from './constraints'

export const CategorySchema = StringEnum(Object.values(Category))

export const AttackTargetOpinionSchema = StringEnum(Object.values(AttackTargetOpinion))

export const ignoreStageStrategySchema = StringEnum(Object.values(IgnoreStageStrategy))

export const SkillSchema = z.object({
  presentation: ContentPresentationSchema.optional(),
  id: z.string().min(1),
  element: ElementSchema,
  category: CategorySchema.default(Category.Physical),
  power: integer(z.number().min(0)).default(0),
  rage: integer(z.number().min(0)).default(0),
  accuracy: z.number().min(0).max(100).default(100),
  priority: integer().default(0).optional(),
  target: AttackTargetOpinionSchema.default(AttackTargetOpinion.opponent).optional(),
  multihit: z.union([z.number(), z.tuple([z.number(), z.number()])]).optional(),
  sureHit: z.boolean().default(false),
  sureCrit: z.boolean().default(false),
  ignoreShield: z.boolean().default(false),
  ignoreOpponentStageStrategy: ignoreStageStrategySchema.default(IgnoreStageStrategy.none),
  tags: z.array(z.string()).default([]),
  effect: z.array(z.string()).default([]).optional(),
})

export type SkillSchemaType = z.output<typeof SkillSchema>

/** Editable rules exclude display metadata; runtime UI schemas above accept the resolved view. */
export const SkillDefinitionSchema = SkillSchema.omit({ presentation: true })
export const SkillDataSetSchema = z.array(SkillDefinitionSchema)

export type SkillDataSet = z.output<typeof SkillDataSetSchema>
