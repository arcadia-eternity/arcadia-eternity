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
function experimentNameParts(name: string) {
  const match = /^((?:[^·]{1,3}·){10})远古[\s\S]{1,256}·([^·]+)·([^·]+)·超$/.exec(name)
  if (!match) return
  const [, prefix, first, second] = match
  const title = first === '觉醒' ? second : second === '觉醒' ? first : ''
  if (!['创世之帝', '混沌之皇', '万劫之尊', '永恒之主'].includes(title)) return
  const parts = prefix.slice(0, -1).split('·').reverse()
  const ordered = (...chain: string[]) =>
    chain.every((part, i) => parts.indexOf(part) > (i ? parts.indexOf(chain[i - 1]) : -1))
  const valid =
    ordered('星光', '星耀', '星魂') &&
    ordered('完全体', '王') &&
    (ordered('神化', '圣化') || ordered('魔化', '冥化')) &&
    (parts.includes('神迹') || parts.includes('神遁')) &&
    parts.includes('圣甲') &&
    parts.includes('圣灵')
  return valid ? { prefix, suffix: '·' + first + '·' + second + '·超' } : undefined
}

export function evolvedName(member: Member, speciesName: string) {
  if (!member.evolutionLimit) return speciesName
  const parts = experimentNameParts(member.name)
  return parts ? parts.prefix + '远古' + speciesName + parts.suffix : member.name
}

export const member = z.looseObject({
  id: z.nanoid(),
  // Only a completed experiment may wrap a full-length original name.
  name: id.or(z.string().refine(name => !!experimentNameParts(name))),
  evolutionLimit: z.literal(true).optional(),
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
// Keep collection and fruit values on the ordinary 0–31 scale.
export function effectiveIvs(m: Pick<Member, 'ivs' | 'evolutionLimit'>) {
  if (!m.evolutionLimit) return m.ivs
  const values = { ...m.ivs }
  for (const stat of Object.values(StatType)) values[stat]++
  return values
}

export function memberMaxHp(index: ContentIndex, m: Member) {
  const base = index.getSpecies(m.species).baseStats.hp
  return trainingStat('hp', base, m.level, effectiveIvs(m).hp, m.evs.hp, index.getNature(m.nature).multipliers.hp)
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
