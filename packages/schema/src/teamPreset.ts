import { z } from 'zod'
import { uniqueStrings } from './constraints'
import { PetSchema, StatOutBattleEVSSchema, StatOutBattleIVSSchema } from './pet'

const id = z.string().min(1).max(256)
const optionalChoice = z.union([id, z.null()]).optional()
const requiredContentIds = uniqueStrings(z.array(id)).optional()

const fields = z
  .strictObject({
    nature: id.optional(),
    ivs: z.strictObject(StatOutBattleIVSSchema.partial().shape).optional(),
    evs: z.strictObject(StatOutBattleEVSSchema.partial().shape).optional(),
    skills: PetSchema.shape.skills.optional(),
    inheritedSkill: optionalChoice,
    ability: optionalChoice,
    emblem: optionalChoice,
    enhancement: optionalChoice,
  })
  .refine(value => Object.keys(value).length > 0, 'Expected object to have at least 1 properties')
  .meta({ minProperties: 1 })

export const TeamPetPresetSchema = z.strictObject({
  format: z.literal('arcadia.pet-preset'),
  version: z.literal(1),
  name: id,
  species: id,
  requiredContent: z
    .strictObject({
      species: requiredContentIds,
      skills: requiredContentIds,
      marks: requiredContentIds,
      natures: requiredContentIds,
      enhancements: requiredContentIds,
    })
    .optional(),
  capabilities: uniqueStrings(z.array(id).max(64)).optional(),
  fields,
})

export type TeamPetPreset = z.output<typeof TeamPetPresetSchema>

export const PublishedPetPresetSchema = TeamPetPresetSchema.extend({
  id,
  role: id.optional(),
  tags: uniqueStrings(z.array(id).max(32)).optional(),
})
export type PublishedPetPreset = z.output<typeof PublishedPetPresetSchema>

export function applyPetPreset(pet: z.output<typeof PetSchema>, fields: TeamPetPreset['fields']) {
  const candidate = {
    ...pet,
    ...(fields.nature && { nature: fields.nature }),
    ...(fields.skills && { skills: [...fields.skills] }),
    evs: { ...pet.evs, ...fields.evs },
    ivs: { ...pet.ivs, ...fields.ivs },
  }
  for (const field of ['inheritedSkill', 'ability', 'emblem', 'enhancement'] as const) {
    const selected = fields[field]
    if (selected === null) delete candidate[field]
    else if (selected !== undefined) candidate[field] = selected
  }
  return candidate
}
