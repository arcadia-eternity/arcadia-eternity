import { EncounterPetSchema, PetSchema } from './pet'
import { nanoid } from 'nanoid'
import { z } from 'zod'

const playerSchema = (pet: typeof PetSchema) => z.object({
  name: z.string().min(1),
  id: z
    .string()
    .nanoid()
    .default(() => nanoid()),
  team: z.array(pet).min(1).max(6), //约定：位于第一位的为首发
})

export const PlayerSchema = playerSchema(PetSchema)
const encounterPlayerSchema = playerSchema(EncounterPetSchema)
export const playerSchemaFor = (policy?: import('../../controller').BattlePolicy) =>
  policy?.skillSlots === 'encounter' ? encounterPlayerSchema : PlayerSchema

export type PlayerSchemaType = z.infer<typeof PlayerSchema>
