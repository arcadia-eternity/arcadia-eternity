import { z } from 'zod'
import { ContentPresentationSchema } from './presentation'
import { StackStrategy } from '@arcadia-eternity/const'
import { NativeEnum, parseWithErrors } from './utils'
import { integer } from './constraints'

export const StackStrategySchema = NativeEnum(StackStrategy)

export const MarkConfigSchema = z.object({
  duration: z.number().default(-1),
  persistent: z.boolean().default(true),
  maxStacks: integer().default(1),
  stackable: z.boolean().default(false),
  stackStrategy: z.enum(StackStrategy).default(StackStrategy.extend),
  destroyable: z.boolean().default(true),
  isShield: z.boolean().default(false),
  keepOnSwitchOut: z.boolean().default(false),
  transferOnSwitch: z.boolean().default(false),
  inheritOnFaint: z.boolean().default(false),
  mutexGroup: z.string().optional(),
})

export const MarkSchema = z.object({
  presentation: ContentPresentationSchema.optional(),
  id: z.string().min(1),
  config: MarkConfigSchema.optional(),
  tags: z.array(z.string()).default([]).optional(),
  effect: z.array(z.string()).default([]).optional(),
})

export type MarkSchemaType = z.output<typeof MarkSchema>

export function validateMark(data: unknown): MarkSchemaType {
  return parseWithErrors(MarkSchema, data)
}

/** Editable rules exclude display metadata; runtime UI schemas above accept the resolved view. */
export const MarkDefinitionSchema = MarkSchema.omit({ presentation: true })
export const MarkDataSetSchema = z.array(MarkDefinitionSchema)

export type MarkDataSet = z.output<typeof MarkDataSetSchema>
