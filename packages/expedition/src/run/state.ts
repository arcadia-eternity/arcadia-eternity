import { Gender, maxEquippedSkills, StatType, trainingLimits } from '@arcadia-eternity/const'
import { z } from 'zod'
import { capacity, count, id, voucher } from '../profile/eggs'
import { ivs, profileSchema } from '../profile/profile'

export const capsule = z.enum(['regular', 'great', 'ultra', 'rogue', 'master'])
export type Capsule = z.infer<typeof capsule>
export const stock = z.record(capsule, count.max(99))
export const standardLength = 60
export const member = z.strictObject({
  id: z.nanoid(),
  name: id,
  species: id,
  level: z.int().positive().max(trainingLimits.level),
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
  ability: id.optional(),
  emblem: id.optional(),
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
const team = z
  .array(member)
  .min(1)
  .max(6)
  .refine(s => new Set(s.map(m => m.id)).size === s.length)
export const encounter = z
  .strictObject({
    id,
    location: id.optional(),
    region: id.optional(),
    invitation: z.boolean().optional(),
    kind: z.enum(['wild', 'trainer', 'leader', 'champion', 'final']),
    enemies: team.refine(s => s.every(m => m.hp > 0)),
    capture: z.strictObject({ baseChance: z.number().positive().max(1), hidden: id.optional() }).optional(),
  })
  .refine(e => !e.invitation || (!e.capture && e.kind === 'leader' && e.enemies.length === 1))
  .refine(e => !e.capture || (e.enemies.length === 1 && e.kind !== 'trainer' && e.kind !== 'champion'))
export type Encounter = z.infer<typeof encounter>
const phase = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('road') }),
  z.strictObject({ kind: z.literal('battle'), encounter }),
  z.strictObject({
    kind: z.literal('capture'),
    target: member,
    baseChance: z.number().positive().max(1),
    hidden: id.optional(),
    attempt: count,
  }),
  z.strictObject({ kind: z.literal('recruit'), target: member, attempt: count, hidden: id.optional() }),
  z.strictObject({
    kind: z.literal('reward'),
    round: count,
    sequence: count,
    offers: z
      .strictObject({
        free: z.array(id),
        shelf: z.array(id),
        sold: z.array(id),
        bound: z.record(id, z.string().min(1).max(512)),
        choices: z.record(id, z.array(z.string().min(1).max(512)).min(2)).optional(),
      })
      .optional(),
  }),
  z.strictObject({ kind: z.literal('failed') }),
  z.strictObject({ kind: z.literal('cleared') }),
])
// Display-only facts from the most recent victory. They never grant progress on load.
const victoryReport = z.strictObject({
  income: count,
  tickets: z.partialRecord(voucher, z.int().positive()),
  hatched: z.array(z.strictObject({ family: id, hidden: id.optional() })).max(capacity),
  growth: z
    .array(
      z.strictObject({
        species: id,
        from: id.optional(),
        level: z.int().positive().max(trainingLimits.level),
        moves: z.array(id),
        equipped: z.array(id).max(maxEquippedSkills),
      }),
    )
    .max(6),
})
export const runSchema = z
  .strictObject({
    seed: id,
    serial: count,
    story: id,
    path: z
      .array(id)
      .max(6)
      .refine(s => new Set(s).size === s.length)
      .optional(),
    starters: z.array(id).min(1).max(6),
    wins: count.max(standardLength),
    wildMoves: z.literal(1).optional(),
    report: victoryReport.optional(),
    unlock: z.strictObject({ wins: count.max(standardLength), family: id, skill: id }).optional(),
    visit: z.strictObject({ wins: count.max(56), id, choice: id }).optional(),
    missed: z.strictObject({ wins: count.max(56), species: id }).optional(),
    dream: z.strictObject({ wins: count.max(48), species: id, source: count.max(48) }).optional(),
    team,
    lead: z.nanoid(),
    coins: count,
    relics: z.record(id, z.int().positive()),
    capsules: stock,
    phase,
  })
  .refine(r => {
    const k = r.phase.kind
    if (!r.team.some(m => m.id === r.lead && (m.hp > 0 || k === 'failed'))) return false
    if (r.wins === standardLength && !['capture', 'recruit', 'cleared'].includes(k)) return false
    if (!r.wins && ['capture', 'recruit', 'reward'].includes(k)) return false
    if (r.phase.kind === 'capture' && (!Object.values(r.capsules).some(Boolean) || r.phase.target.hp === 0))
      return false
    if (k === 'cleared' && r.wins !== standardLength) return false
    if (r.phase.kind === 'battle' && (r.phase.encounter.kind === 'final') !== (r.wins === standardLength - 1))
      return false
    return true
  })
export type Run = z.infer<typeof runSchema>
export const campaignSchema = z.strictObject({ profile: profileSchema, attempts: count, run: runSchema.nullable() })
export type Campaign = z.infer<typeof campaignSchema>
export type Journey = Campaign & { run: Run }
export function journey(c: Campaign): Journey {
  if (!c.run) throw Error('No current expedition')
  return { ...c, run: c.run }
}
export function afterCapture(r: Run): Run['phase'] {
  return r.wins === standardLength ? { kind: 'cleared' } : { kind: 'reward', round: 0, sequence: 0 }
}
