import { statistics } from '../run/statistics'
import { defaultEditorSkillSlots, maxEquippedSkills, trainingLimits } from '@arcadia-eternity/const'
import { z } from 'zod'
import { contract } from '../world/contractSchema'
import { evidence } from './evidence'
import { nectars } from './nectar'
import { capacity, count, id, voucher } from '../profile/eggs'
import { team, member, standardLength, type Member } from './member'
export { member, standardLength, type Member } from './member'
import { profileSchema } from '../profile/profile'

import { capsule } from '@arcadia-eternity/expedition-assets/battle/run/capsules'
export { capsule, type Capsule } from '@arcadia-eternity/expedition-assets/battle/run/capsules'
export const stock = z.record(capsule, count.max(99))
export const trainerRoles = ['novice', 'collector', 'finalist', 'local'] as const
export const encounter = z
  .strictObject({
    id,
    location: id.optional(),
    region: id.optional(),
    invitation: z.boolean().optional(),
    trainer: z.enum(trainerRoles).optional(),
    kind: z.enum(['wild', 'trainer', 'leader', 'champion', 'final']),
    loaners: team.optional(),
    ally: member.optional(),
    // Older allied encounters always require the guest to survive.
    allyRole: z.enum(['support', 'partner']).optional(),
    escortTurns: z.int().min(1).max(100).optional(),
    lineup: z
      .array(z.nanoid())
      .min(1)
      .max(6)
      .refine(ids => new Set(ids).size === ids.length)
      .optional(),
    enemies: team.refine(s => s.every(m => m.hp > 0)),
    capture: z
      .strictObject({ baseChance: z.number().positive().max(1), hidden: id.optional(), secondHidden: id.optional() })
      .optional(),
  })
  .refine(e => !e.loaners || (e.kind === 'trainer' && e.loaners.every(m => m.hp === 1)))
  .refine(e => !e.ally || (e.kind === 'trainer' && !e.loaners && e.ally.hp === 1 && e.enemies.length >= 2))
  .refine(e => !e.allyRole || (!!e.ally && !e.escortTurns))
  .refine(e => e.allyRole !== 'partner' || !e.lineup)
  .refine(e => !e.escortTurns || !!e.ally)
  .refine(
    e => !e.lineup || !!e.ally || (e.kind === 'trainer' && !e.loaners && e.lineup.length >= 2 && e.enemies.length >= 2),
  )
  .refine(e => !e.trainer || e.kind === 'trainer')
  .refine(e => !e.invitation || (!e.capture && e.kind === 'leader' && e.enemies.length === 1))
  .refine(
    e =>
      !e.capture ||
      (e.kind !== 'trainer' &&
        e.kind !== 'champion' &&
        ((e.enemies.length === 1 && !e.capture.secondHidden) || (e.kind === 'wild' && e.enemies.length === 2))),
  )
export type Encounter = z.infer<typeof encounter>
const phase = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('road') }),
  z.strictObject({ kind: z.literal('battle'), encounter, evidence: evidence.optional() }),
  z.strictObject({
    kind: z.literal('capture'),
    target: member,
    baseChance: z.number().positive().max(1),
    hidden: id.optional(),
    attempt: count,
  }),
  z.strictObject({
    kind: z.literal('recruit'),
    wildPair: z.literal(true).optional(),
    target: member,
    attempt: count,
    hidden: id.optional(),
    gift: z.strictObject({ region: id, location: id }).optional(),
  }),
  z.strictObject({
    kind: z.literal('reward'),
    round: count,
    extraPick: z.literal(true).optional(),
    redrawUsed: z.literal(true).optional(),
    merchant: z.literal(true).optional(),
    counter: z.enum(['gem', 'emblem', 'relic', 'training']).optional(),
    sequence: count,
    offers: z
      .strictObject({
        free: z.array(id),
        resolvedFree: z
          .array(
            z.strictObject({
              key: id,
              target: z.string().min(1).max(512).optional(),
              claimed: z.literal(true).optional(),
            }),
          )
          .min(1)
          .optional(),
        treasure: id.optional(),
        refined: z.array(id).optional(),
        shelf: z.array(id),
        sold: z.array(id),
        bound: z.record(id, z.string().min(1).max(512)),
        choices: z.record(id, z.array(z.string().min(1).max(512)).min(1)).optional(),
      })
      .optional(),
  }),
  z.strictObject({ kind: z.literal('failed') }),
  z.strictObject({ kind: z.literal('cleared') }),
])
// Facts from the most recent victory, including newly learned moves eligible for replacement.
const victoryReport = z.strictObject({
  income: count,
  relics: z.array(id).optional(),
  items: z.record(id, z.int().positive()).optional(),
  tickets: z.partialRecord(voucher, z.int().positive()),
  trainerEgg: id.optional(),
  candyPerMember: count.positive().optional(),
  eventCandy: z.record(id, count.positive()).optional(),
  hatched: z.array(z.strictObject({ family: id, hidden: id.optional() })).max(capacity),
  growth: z
    .array(
      z.strictObject({
        species: id,
        member: z.nanoid().optional(),
        from: id.optional(),
        level: z.int().positive().max(trainingLimits.level),
        experienceGain: count.optional(),
        moves: z.array(id),
        equipped: z.array(id).max(maxEquippedSkills),
      }),
    )
    .max(6),
})
const trialUnlock = z.strictObject({ wins: count.max(standardLength), family: id, skill: id })
export const fusionSetup = z.strictObject({
  species: id,
  members: z.tuple([z.nanoid(), z.nanoid()]),
  active: z.boolean(),
  moves: z
    .array(z.strictObject({ member: z.nanoid(), skill: id }))
    .min(1)
    .max(defaultEditorSkillSlots.normalMax)
    .refine(moves => new Set(moves.map(m => m.skill)).size === moves.length),
})
export const runSchema = z
  .strictObject({
    seed: id,
    statistics: statistics.optional(),
    serial: count,
    story: id,
    path: z.array(id).max(6).optional(),
    recruited: z
      .array(id)
      .refine(ids => new Set(ids).size === ids.length)
      .optional(),
    starters: z.array(id).min(1).max(6),
    wins: count.max(standardLength), // Completed itinerary slots, including peaceful events.
    peacefulStops: count.positive().max(56).optional(),
    wildMoves: z.literal(1).optional(),
    wildDoubles: z.literal(1).optional(),
    nectars: nectars.optional(),
    openingPool: z.literal(1).optional(),
    themedTrainers: z.literal([1, 2]).optional(),
    wildNatures: z.literal(1).optional(),
    slotRules: z.literal(1).optional(),
    recall: z
      .strictObject({
        transfer: z.literal(true).optional(),
        pending: z.union([z.enum(['free', 'shop', 'supply']), z.strictObject({ event: id, choice: id })]).optional(),
        member: z.nanoid(),
        remaining: z.int().min(1).max(3),
      })
      .optional(),
    contracts: z.literal(1).optional(),
    contract: contract.optional(),
    trialPlan: z.strictObject({ id, at: count.max(55), battle: count.max(55) }).optional(),
    trialBooking: contract.optional(),
    storyFlags: z
      .array(id)
      .max(56)
      .refine(keys => new Set(keys).size === keys.length)
      .optional(),
    eventPage: z
      .strictObject({
        id,
        weightedGuests: z.literal(true).optional(),
        campDreams: z.literal(true).optional(),
        wins: count.max(55),
        path: z.array(id).min(1).max(4),
      })
      .optional(),
    eventPace: z
      .strictObject({
        gap: count.max(58),
        history: z.array(z.enum(['story', 'guest', 'challenge', 'service'])).max(56),
      })
      .optional(),
    seenEvents: z
      .array(id)
      .max(56)
      .refine(keys => keys.length === new Set(keys).size)
      .optional(),
    spentInvites: z
      .array(id)
      .max(56)
      .refine(keys => keys.length === new Set(keys).size)
      .optional(),
    treasureWin: count.positive().max(56).optional(),
    forfeitPick: count.max(55).optional(),
    nextRageCost: z.literal(15).optional(),
    tailwind: z.literal(true).optional(),
    scoutedUntil: count.max(56).optional(),
    routeErrand: z
      .strictObject({ kind: z.enum(['ice', 'traveller', 'prophecy']), chapter: z.int().min(1).max(3) })
      .optional(),
    friendship: z.strictObject({ at: count.min(2).max(54), member: z.nanoid() }).optional(),
    report: victoryReport.optional(),
    unlock: trialUnlock.optional(),
    otherUnlocks: z.array(trialUnlock).min(1).optional(),
    trialProgress: z.record(z.nanoid(), z.record(id, z.int().positive())).optional(),
    merchantVisitedAt: count.max(56).optional(),
    visit: z
      .strictObject({ wins: count.max(56), id, choice: id, result: z.enum(['won', 'lost']).optional() })
      .optional(),
    missed: z.strictObject({ wins: count.max(56), species: id }).optional(),
    dream: z
      .strictObject({ wins: count.max(48), species: id, source: z.union([count.max(48), z.literal('camp')]) })
      .optional(),
    team,
    fusion: fusionSetup.optional(),
    lead: z.nanoid(),
    coins: count,
    previousLead: z.nanoid().optional(),
    regionalReroll: z.strictObject({ since: count.max(55), usedAt: count.positive().max(59).optional() }).optional(),
    savedPick: z.strictObject({ wins: count.max(59), used: z.boolean() }).optional(),
    nextRage: z.literal(30).optional(),
    relics: z.record(id, z.int().positive()),
    capsules: stock,
    phase,
  })
  .refine(r => {
    const k = r.phase.kind
    if (r.nectars && !r.wildDoubles) return false
    if (r.peacefulStops && r.peacefulStops > r.wins) return false
    if (r.friendship && r.friendship.at > r.wins + 2) return false
    const roll = r.regionalReroll
    if (
      roll &&
      (roll.since > r.wins || (roll.usedAt !== undefined && (roll.usedAt <= roll.since || roll.usedAt > r.wins)))
    )
      return false
    if (r.savedPick && r.savedPick.wins > r.wins) return false
    if (r.phase.kind === 'battle' && r.phase.evidence?.some(row => !r.team.some(m => m.id === row.member))) return false
    if (!r.team.some(m => m.id === r.lead) || (k !== 'failed' && !r.team.some(m => m.hp > 0))) return false
    if (r.wins === standardLength && !['capture', 'recruit', 'cleared'].includes(k)) return false
    if (!r.wins && ['capture', 'recruit', 'reward'].includes(k)) return false
    if (r.phase.kind === 'capture' && (!Object.values(r.capsules).some(Boolean) || r.phase.target.hp === 0))
      return false
    if (k === 'cleared' && r.wins !== standardLength) return false
    if (r.phase.kind === 'battle' && (r.phase.encounter.kind === 'final') !== (r.wins === standardLength - 1))
      return false
    return true
  })
  .transform(run => ({ ...run, lead: run.team[0].id }))
export type Run = z.infer<typeof runSchema>
// Keep lead in saved runs for compatibility. Team order determines the opener.
export function moveMember(run: Run, id: string, position = 0): Run {
  const team = [...run.team]
  const from = team.findIndex(m => m.id === id)
  if (from < 0 || position < 0 || position >= team.length) throw Error('Invalid team position')
  const [member] = team.splice(from, 1)
  team.splice(position, 0, member)
  return { ...run, team, lead: team[0].id }
}

// Checkpoints made before the extra ally slot have five participants at most.
export const legacyEscortLimit = 5
export const escortLineup = { limit: 6, starters: 1 } as const

export function lineupOrder(run: Run, fixedLead?: string) {
  const ids = run.team.filter(m => m.hp > 0).map(m => m.id)
  if (!fixedLead) return ids
  if (!ids.includes(fixedLead)) throw Error('Missing required starter')
  return [fixedLead, ...ids.filter(id => id !== fixedLead)]
}

export function validLineup(run: Run, ids: string[], limit: number, fixedLead?: string) {
  const living = run.team.filter(m => m.hp > 0)
  return (
    ids.length > 0 &&
    (!fixedLead || ids[0] === fixedLead) &&
    ids.length === Math.min(limit, living.length) &&
    new Set(ids).size === ids.length &&
    ids.every(id => living.some(m => m.id === id))
  )
}

export function openingMember(run: Run): Member | undefined {
  return run.team.find(m => m.hp > 0)
}
export function isWildDouble(encounter: Encounter) {
  return encounter.kind === 'wild' && encounter.enemies.length === 2
}
export const campaignSchema = z.strictObject({ profile: profileSchema, attempts: count, run: runSchema.nullable() })
export type Campaign = z.infer<typeof campaignSchema>
export type Journey = Campaign & { run: Run }
export function enterBattle(c: Journey, input: Encounter): Journey {
  const e = encounter.parse(input)
  if (c.run.phase.kind !== 'road' || (e.kind === 'final') !== (c.run.wins === standardLength - 1))
    throw Error('Unexpected encounter')
  if (e.capture?.hidden && !e.enemies[0].skills.includes(e.capture.hidden)) throw Error('Capture move is not equipped')
  if (e.capture?.secondHidden && !e.enemies[1].skills.includes(e.capture.secondHidden))
    throw Error('Capture move is not equipped')
  if (isWildDouble(e) && c.run.team.filter(m => m.hp > 0).length < 2) throw Error('Missing doubles partner')
  const participants = [...c.run.team, ...e.enemies, ...(e.loaners ?? []), ...(e.ally ? [e.ally] : [])]
  if (new Set(participants.map(m => m.id)).size !== participants.length) throw Error('Duplicate participant')
  const { report: _report, unlock: _unlock, otherUnlocks: _otherUnlocks, ...run } = c.run
  return { ...c, run: { ...run, phase: { kind: 'battle', encounter: e } } }
}
export function journey(c: Campaign): Journey {
  if (!c.run) throw Error('No current expedition')
  return { ...c, run: c.run }
}
export function afterCapture(r: Run): Run['phase'] {
  return r.wins === standardLength ? { kind: 'cleared' } : { kind: 'reward', round: 0, sequence: 0 }
}
