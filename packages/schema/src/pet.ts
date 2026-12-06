import { Gender, maxEquippedSkills, trainingLimits, skinIdPattern } from '@arcadia-eternity/const'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { StringEnum, parseWithErrors } from './utils'
import { integer } from './constraints'

const NANOID_PATTERN = /^[A-Za-z0-9_-]{21}$/

const ev = z.int().min(0).max(trainingLimits.effort)
export const StatOutBattleEVSSchema = z.object({ hp: ev, atk: ev, def: ev, spa: ev, spd: ev, spe: ev })

const iv = z.int().min(0).max(120)
export const StatOutBattleIVSSchema = z.object({ hp: iv, atk: iv, def: iv, spa: iv, spd: iv, spe: iv })

export const PetSchema = z.object({
  name: z.string().min(1),
  skinId: z.string().max(257).regex(skinIdPattern).optional().catch(undefined),
  id: z.string().regex(NANOID_PATTERN).default(nanoid()),
  // Official IDs retain their historical prefix; content packs use namespace:local-id.
  species: z.string().regex(/^(?:pet_.*|[a-z0-9][a-z0-9_.-]{0,79}:[a-z0-9][a-z0-9_./-]{0,119})$/),
  level: integer(z.number().min(1)),
  evs: StatOutBattleEVSSchema,
  ivs: StatOutBattleIVSSchema,
  ivMax: StatOutBattleIVSSchema.optional(),
  nature: z.string().min(1).max(256),
  gender: StringEnum(Object.values(Gender)).optional(),
  height: z.number().optional(),
  weight: z.number().optional(),
  enhancement: z.string().min(1).max(256).optional(),
  inheritedSkill: z.string().min(1).max(256).optional(),
  skills: z.array(z.string()).max(maxEquippedSkills),
  maxHp: integer(z.number().positive()).optional(),
  ability: z.string().optional(),
  emblem: z.string().optional(),
})

export type PetSchemaType = z.output<typeof PetSchema>

export const PetSetSchema = z.array(PetSchema)
export type PetSet = z.output<typeof PetSetSchema>

export function validatePet(data: unknown): PetSchemaType {
  return parseWithErrors(PetSchema, data)
}

export function validatePetSet(data: unknown): PetSet {
  return parseWithErrors(PetSetSchema, data)
}
