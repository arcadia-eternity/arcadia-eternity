import { z } from 'zod'
import { AttackTargetOpinionSchema } from './skill'

const RuntimeEntityIdSchema = z
  .string()
  .min(1)
  .regex(/^[A-Za-z0-9_-]+$/)

export const UseSkillSelectionSchema = z.strictObject({
  type: z.literal('use-skill'),
  actor: RuntimeEntityIdSchema.optional(),
  player: RuntimeEntityIdSchema,
  skill: z.string(),
  target: AttackTargetOpinionSchema,
})

export const SwitchPetSelectionSchema = z.strictObject({
  type: z.literal('switch-pet'),
  actor: RuntimeEntityIdSchema.optional(),
  player: RuntimeEntityIdSchema,
  pet: RuntimeEntityIdSchema,
})

export const DoNothingSelectionSchema = z.strictObject({
  type: z.literal('do-nothing'),
  actor: RuntimeEntityIdSchema.optional(),
  player: RuntimeEntityIdSchema,
})

export const SurrenderSelectionSchema = z.strictObject({
  type: z.literal('surrender'),
  player: RuntimeEntityIdSchema,
})

export const TeamSelectionSchema = z.strictObject({
  type: z.literal('team-selection'),
  player: RuntimeEntityIdSchema,
  selectedPets: z.array(RuntimeEntityIdSchema),
  starterPetId: RuntimeEntityIdSchema,
})

export const PlayerSelectionSchema = z.union([
  UseSkillSelectionSchema,
  z.strictObject({
    type: z.literal('switch-skill'),
    player: RuntimeEntityIdSchema,
    pet: RuntimeEntityIdSchema,
    skill: z.string().nullable(),
    rage: z.number().int().nonnegative().optional(),
  }),
  SwitchPetSelectionSchema,
  DoNothingSelectionSchema,
  SurrenderSelectionSchema,
  TeamSelectionSchema,
])

export type PlayerSelectionSchemaType = z.output<typeof PlayerSelectionSchema>

// 最终命令结构
export const PlayerSelectionsSchema = z.object({
  playerId: RuntimeEntityIdSchema,
  selections: PlayerSelectionSchema,
})
