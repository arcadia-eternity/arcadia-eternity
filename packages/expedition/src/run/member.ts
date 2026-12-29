import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import { Category, Gender, maxEquippedSkills, StatType, trainingLimits, trainingStat } from '@arcadia-eternity/const'
import { z } from 'zod'
import { experienceAt } from './experience'
import { count, id, savedCounts } from '../profile/eggs'

export const climaxLevel = 60
export function meetsMoveLevel(index: ContentIndex, level: number, move: string) {
  return level >= climaxLevel || index.getSkill(move).category !== Category.Climax
}

export const ivs = z.record(z.enum(StatType), z.int().min(0).max(31))
export const savedStats = savedCounts(Object.values(StatType))
export const standardLength = 60
export const member = z.looseObject({
  id: z.nanoid(),
  name: id,
  species: id,
  level: z.int().positive(),
  experience: count.optional(),
  nature: id,
  gender: z.enum(Gender),
  height: z.number().positive(),
  weight: z.number().positive(),
  ivs: savedStats,
  evs: savedStats,
  skills: z.array(id),
  reservedClimax: id.optional(),
  taught: z.array(id).optional(),
  forgotten: z.array(id).optional(),
  unequipped: z.array(id).optional(),
  ability: id.optional(),
  emblem: id.optional(),
  blessing: z.literal('revival').optional(),
  partnerGems: z.record(id, count).optional(),
  gems: z.record(id, z.array(id)).default({}),
  hp: z.number(),
})
export const team = z.array(member).min(1)
export const writtenMember = member.strip()
export const writtenTeam = z.array(writtenMember).min(1)

const unique = (ids: string[]) => new Set(ids).size === ids.length
const moveHistory = z.array(id).refine(unique).optional()
export const auditMember = member.strict().extend({
  level: member.shape.level.max(trainingLimits.level),
  ivs,
  evs: z
    .record(z.enum(StatType), count.max(trainingLimits.effort))
    .refine(v => Object.values(v).reduce((n, x) => n + x, 0) <= trainingLimits.effortTotal),
  skills: member.shape.skills.min(1).max(maxEquippedSkills).refine(unique),
  taught: moveHistory,
  forgotten: moveHistory,
  unequipped: moveHistory,
  partnerGems: z.record(id, z.int().positive()).optional(),
  gems: z.record(id, z.array(id).min(1).refine(unique)).default({}),
  hp: z.number().min(0).max(1),
})
export type Member = z.infer<typeof member>
export function memberMaxHp(index: ContentIndex, m: Member) {
  const base = index.getSpecies(m.species).baseStats.hp
  return trainingStat('hp', base, m.level, m.ivs.hp, m.evs.hp, index.getNature(m.nature).multipliers.hp)
}

export const auditTeam = z
  .array(
    auditMember.refine(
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
