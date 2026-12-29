import { EncounterPetSchema, PetSchema } from './pet'
import { nanoid } from 'nanoid'
import { z } from 'zod'

const playerSchema = (pet: typeof PetSchema, limit = 6) =>
  z.object({
    name: z.string().min(1),
    id: z
      .string()
      .nanoid()
      .default(() => nanoid()),
    team: z.array(pet).min(1).max(limit), //约定：位于第一位的为首发
  })

export const PlayerSchema = playerSchema(PetSchema)
const encounterPlayerSchema = playerSchema(EncounterPetSchema)
const alliedPlayerSchema = playerSchema(PetSchema, 7)
export function playerSchemaFor(policy?: import('../../controller').BattlePolicy, alliedPet?: string) {
  if (policy) return policy.skillSlots === 'encounter' ? encounterPlayerSchema : PlayerSchema
  if (!alliedPet) return PlayerSchema
  // Only the human side containing the designated ally gets an extra slot.
  return alliedPlayerSchema.refine(({ team }) => team.length <= 6 || team.some(pet => pet.id === alliedPet))
}

export type PlayerSchemaType = z.infer<typeof PlayerSchema>
