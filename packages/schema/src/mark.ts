import { z } from 'zod'
import { ContentPresentationSchema } from './presentation'
import { StackStrategy } from '@arcadia-eternity/const'
import { NativeEnum, parseWithErrors } from './utils'
import { integer } from './constraints'

export const StackStrategySchema = NativeEnum(StackStrategy)

export const MarkDurationClockSchema = z.union([
  z.strictObject({ kind: z.literal('globalRound'), start: z.literal('nextRound').optional() }),
  z
    .strictObject({ kind: z.enum(['petAction', 'playerAction']), bind: z.enum(['owner', 'source']) })
    .describe(
      'Counts eligible scheduled normal action windows, including waits, failures and cancellations. petAction with owner follows the initial target pet. Both source clocks and playerAction with owner follow a side across switches. A benched holder pauses petAction, while playerAction can still tick. Forced switches and nested casts add no windows.',
    ),
])

export const MarkConfigSchema = z.object({
  duration: z.number().default(-1),
  durationClock: MarkDurationClockSchema.optional(),
  persistent: z.boolean().default(true),
  defaultStacks: z.number().int().nonnegative().optional(),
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
  scope: z.enum(['pet', 'player', 'battle']).optional(),
  presentation: ContentPresentationSchema.optional(),
  id: z.string().min(1),
  config: MarkConfigSchema.optional(),
  tags: z.array(z.string()).default([]).optional(),
  effect: z.array(z.string()).default([]).optional(),
})

export type MarkSchemaType = z.output<typeof MarkSchema>

export function validateMark(data: unknown): MarkSchemaType {
  const clock = (data as { config?: { durationClock?: unknown } } | null | undefined)?.config?.durationClock
  const result = MarkDurationClockSchema.optional().safeParse(clock)
  if (!result.success) {
    const messages = result.error.issues.map(issue => issue.message)
    throw new Error(`Validation failed: /config/durationClock: ${messages.join('; ')}`)
  }
  return parseWithErrors(MarkSchema, data)
}

/** Editable rules exclude display metadata; runtime UI schemas above accept the resolved view. */
export const MarkDefinitionSchema = MarkSchema.omit({ presentation: true })
export const MarkDataSetSchema = z.array(MarkDefinitionSchema)

export type MarkDataSet = z.output<typeof MarkDataSetSchema>
