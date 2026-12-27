import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import { Gender, maxEquippedSkills, StatType, trainingLimits, trainingStat } from '@arcadia-eternity/const'
import { z } from 'zod'
import { experienceAt } from './experience'
import { count, id } from '../profile/eggs'

export const ivs = z.record(z.enum(StatType), z.int().min(0).max(31))
export const standardLength = 60
export const member = z.strictObject({
  id: z.nanoid(),
  name: id,
  species: id,
  level: z.int().positive().max(trainingLimits.level),
  experience: count.optional(),
  nature: id,
  gender: z.enum(Gender),
  height: z.number().positive(),
  weight: z.number().positive(),
  ivs,
  evs: z
    .record(z.enum(StatType), count.max(trainingLimits.effort))
    .refine(v => Object.values(v).reduce((n, x) => n + x, 0) <= trainingLimits.effortTotal),
  skills: z
    .array(id)
    .min(1)
    .max(maxEquippedSkills)
    .refine(s => new Set(s).size === s.length),
  // Legacy checkpoints can still carry this setting. Growth ignores it.
  autoLearn: z.literal(false).optional(),
  taught: z
    .array(id)
    .refine(m => new Set(m).size === m.length)
    .optional(),
  forgotten: z
    .array(id)
    .refine(m => new Set(m).size === m.length)
    .optional(),
  unequipped: z
    .array(id)
    .refine(m => new Set(m).size === m.length)
    .optional(),
  ability: id.optional(),
  emblem: id.optional(),
  blessing: z.literal('revival').optional(),
  partnerGems: z.record(id, z.int().positive()).optional(),
  gems: z
    .record(
      id,
      z
        .array(id)
        .min(1)
        .refine(s => new Set(s).size === s.length),
    )
    .default({}),
  hp: z.number().min(0).max(1),
})
export type Member = z.infer<typeof member>
export function memberMaxHp(index: ContentIndex, m: Member) {
  const base = index.getSpecies(m.species).baseStats.hp
  return trainingStat('hp', base, m.level, m.ivs.hp, m.evs.hp, index.getNature(m.nature).multipliers.hp)
}

export const team = z
  .array(
    member.refine(
      m =>
        m.experience === undefined ||
        (m.experience >= experienceAt(m.level) &&
          (m.level === trainingLimits.level
            ? m.experience === experienceAt(m.level)
            : m.experience < experienceAt(m.level + 1))),
      'Experience does not match level',
    ),
  )
  .min(1)
  .max(6)
  .refine(s => new Set(s.map(m => m.id)).size === s.length)
