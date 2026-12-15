import { z } from 'zod'
import { BehaviorUseSchema } from './behaviorUse'
import { StackStrategy } from '@arcadia-eternity/const'

const StackStrategySchema = z.nativeEnum(StackStrategy)

export const MarkDurationClockSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('globalRound'), start: z.literal('nextRound').optional() }),
  z.strictObject({ kind: z.literal('petAction'), bind: z.enum(['owner', 'source']) }),
  z.strictObject({ kind: z.literal('playerAction'), bind: z.enum(['owner', 'source']) }),
])

const MarkConfigSchema = z
  .object({
    duration: z.number().optional().default(-1),
    durationClock: MarkDurationClockSchema.optional(),
    persistent: z.boolean().optional().default(true),
    defaultStacks: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
    maxStacks: z.number().int().optional().default(1),
    stackable: z.boolean().optional().default(false),
    stackStrategy: StackStrategySchema.optional().default(StackStrategy.extend),
    destroyable: z.boolean().optional().default(true),
    isShield: z.boolean().optional().default(false),
    keepOnSwitchOut: z.boolean().optional().default(false),
    transferOnSwitch: z.boolean().optional().default(false),
    inheritOnFaint: z.boolean().optional().default(false),
    mutexGroup: z.string().optional(),
  })
  .catchall(z.any())

export const MarkSchema = z.object({
  scope: z.enum(['pet', 'player', 'battle']).optional(),
  id: z.string().min(1),
  config: MarkConfigSchema.optional(),
  tags: z.array(z.string()).optional(),
  effect: z.array(z.string()).optional(),
  behaviors: z.array(BehaviorUseSchema).optional(),
})
