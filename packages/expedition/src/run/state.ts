import { auditStatistics, statistics, writtenStatistics } from '../run/statistics'
import { defaultEditorSkillSlots, maxEquippedSkills, trainingLimits } from '@arcadia-eternity/const'
import { z } from 'zod'
import { contract, savedContract, writtenContract } from '../world/contractSchema'
import { nectars, savedNectars } from './nectar'
import { capacity, count, id, savedCounts, voucher } from '../profile/eggs'
import { auditTeam, auditMember, team, member, writtenMember, writtenTeam, standardLength, type Member } from './member'
export { member, standardLength, type Member } from './member'
import { profileSchema, auditProfileSchema, writtenProfileSchema } from '../profile/profile'

import { capsule } from '@arcadia-eternity/expedition-assets/battle/run/capsules'
export { capsule, type Capsule } from '@arcadia-eternity/expedition-assets/battle/run/capsules'
export const stock = z.record(capsule, count.max(99))
export const trainerRoles = ['novice', 'collector', 'finalist', 'local'] as const
// Stored data describes the encounter already in progress. The generation rules
// below apply to new encounters and developer audits.
const savedEncounter = z.object({
  id,
  location: id.optional(),
  region: id.optional(),
  invitation: z.boolean().optional(),
  trainer: z.enum(trainerRoles).optional(),
  kind: z.enum(['wild', 'trainer', 'leader', 'champion', 'final']),
  loaners: team.optional(),
  ally: member.optional(),
  // Escort guests must survive. Support and player-controlled partners may faint.
  allyRole: z.enum(['support', 'partner']).optional(),
  escortTurns: count.optional(),
  lineup: z.array(z.nanoid()).optional(),
  enemies: team,
  capture: z.object({ baseChance: z.number(), hidden: id.optional(), secondHidden: id.optional() }).optional(),
})

export const encounter = savedEncounter
  .strict()
  .extend({
    escortTurns: z.int().min(1).max(100).optional(),
    loaners: auditTeam.optional(),
    ally: auditMember.optional(),
    lineup: z
      .array(z.nanoid())
      .min(1)
      .max(6)
      .refine(ids => new Set(ids).size === ids.length)
      .optional(),
    enemies: auditTeam.refine(s => s.every(m => m.hp > 0)),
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
const encounterSchemas = {
  read: savedEncounter.loose().extend({ capture: savedEncounter.shape.capture.unwrap().loose().optional() }),
  write: savedEncounter.extend({
    enemies: writtenTeam,
    loaners: writtenTeam.optional(),
    ally: writtenMember.optional(),
  }),
  audit: encounter,
}
const objects = { read: z.looseObject, write: z.object, audit: z.strictObject }
type SaveMode = keyof typeof objects
function phaseSchema(mode: SaveMode) {
  const object = objects[mode]
  const audit = mode === 'audit'
  const target = { read: member, write: writtenMember, audit: auditMember }[mode]
  return z.discriminatedUnion('kind', [
    object({ kind: z.literal('road') }),
    object({ kind: z.literal('battle'), encounter: encounterSchemas[mode] }),
    object({
      kind: z.literal('capture'),
      target,
      baseChance: audit ? z.number().positive().max(1) : z.number(),
      hidden: id.optional(),
      attempt: count,
    }),
    object({
      kind: z.literal('recruit'),
      wildPair: z.literal(true).optional(),
      target,
      attempt: count,
      hidden: id.optional(),
      gift: object({ region: id, location: id }).optional(),
    }),
    object({
      kind: z.literal('reward'),
      round: count,
      extraPick: z.literal(true).optional(),
      redrawUsed: z.literal(true).optional(),
      merchant: z.literal(true).optional(),
      counter: z.enum(['gem', 'emblem', 'relic', 'training']).optional(),
      sequence: count,
      offers: object({
        free: z.array(id),
        resolvedFree: z
          .array(
            object({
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
      }).optional(),
    }),
    object({ kind: z.literal('failed') }),
    object({ kind: z.literal('cleared') }),
  ])
}
// Facts from the most recent victory, including newly learned moves eligible for replacement.
function victoryReport(mode: SaveMode) {
  const object = objects[mode]
  const audit = mode === 'audit'
  function list<T extends z.ZodType>(entry: T, limit: number) {
    return audit ? z.array(entry).max(limit) : z.array(entry)
  }
  return object({
    income: count,
    relics: z.array(id).optional(),
    items: z.record(id, z.int().positive()).optional(),
    tickets: audit
      ? z.partialRecord(voucher, count.positive())
      : savedCounts(voucher.options, count.positive()).partial(),
    trainerEgg: id.optional(),
    candyPerMember: count.positive().optional(),
    eventCandy: z.record(id, count.positive()).optional(),
    hatched: list(object({ family: id, hidden: id.optional() }), capacity),
    growth: list(
      object({
        species: id,
        member: z.nanoid(),
        from: id.optional(),
        level: audit ? z.int().positive().max(trainingLimits.level) : count,
        experienceGain: count.optional(),
        moves: z.array(id),
        equipped: list(id, maxEquippedSkills),
      }),
      6,
    ),
  })
}
const savedFusion = z.object({
  species: id,
  members: z.tuple([z.nanoid(), z.nanoid()]),
  active: z.boolean(),
  moves: z.array(z.object({ member: z.nanoid(), skill: id })),
})
export const fusionSetup = savedFusion.strict().extend({
  moves: z
    .array(savedFusion.shape.moves.element.strict())
    .min(1)
    .max(defaultEditorSkillSlots.normalMax)
    .refine(moves => new Set(moves.map(m => m.skill)).size === moves.length),
})
const readFusion = savedFusion.loose().extend({ moves: z.array(savedFusion.shape.moves.element.loose()) })
function runFields(mode: SaveMode) {
  const object = objects[mode]
  const audit = mode === 'audit'
  const booking = { read: savedContract, write: writtenContract, audit: contract }[mode]
  const wins = (limit: number) => (audit ? count.max(limit) : count)
  const trialUnlock = object({ wins: wins(standardLength), family: id, skill: id })
  const unique = z.array(id).refine(keys => keys.length === new Set(keys).size)
  const eventHistory = z.array(z.enum(['story', 'guest', 'challenge', 'service']))
  const flags = audit ? unique.max(56) : z.array(id)
  return {
    seed: id,
    statistics: { read: statistics, write: writtenStatistics, audit: auditStatistics }[mode].optional(),
    serial: count,
    story: id,
    path: (audit ? z.array(id).max(6) : z.array(id)).optional(),
    recruited: (audit ? unique : z.array(id)).optional(),
    starters: audit ? z.array(id).min(1).max(6) : z.array(id),
    wins: wins(standardLength), // Completed itinerary slots, including peaceful events.
    peacefulStops: (audit ? count.positive().max(56) : count).optional(),
    wildDoubles: z.literal(1).optional(),
    nectars: (audit ? nectars : savedNectars).optional(),
    openingPool: z.literal(1).optional(),
    themedTrainers: z.literal(2).optional(),
    wildNatures: z.literal(1).optional(),
    // Already present in released saves. All journeys now use these rules.
    wildMoves: z.literal(1).optional(),
    slotRules: z.literal(1).optional(),
    recall: object({
      transfer: z.literal(true).optional(),
      pending: z.union([z.enum(['free', 'shop', 'supply']), object({ event: id, choice: id })]).optional(),
      member: z.nanoid(),
      remaining: audit ? z.int().min(1).max(3) : count,
    }).optional(),
    contracts: z.literal(1).optional(),
    contract: booking.optional(),
    trialPlan: object({ id, at: wins(55), battle: wins(55) }).optional(),
    trialBooking: booking.optional(),
    storyFlags: flags.optional(),
    eventPage: object({
      id,
      weightedGuests: z.literal(true).optional(),
      guest: object({ species: id, draws: count }).optional(),
      campDreams: z.literal(true).optional(),
      wins: wins(55),
      path: audit ? z.array(id).min(1).max(4) : z.array(id),
    }).optional(),
    eventPace: object({
      gap: wins(58),
      history: audit ? eventHistory.max(56) : eventHistory,
    }).optional(),
    seenEvents: flags.optional(),
    spentInvites: flags.optional(),
    treasureWin: (audit ? count.positive().max(56) : count).optional(),
    forfeitPick: wins(55).optional(),
    nextRageCost: z.literal(15).optional(),
    tailwind: z.literal(true).optional(),
    scoutedUntil: wins(56).optional(),
    routeErrand: object({
      kind: z.enum(['ice', 'traveller', 'prophecy']),
      chapter: audit ? z.int().min(1).max(3) : count,
    }).optional(),
    friendship: object({ at: audit ? count.min(2).max(54) : count, member: z.nanoid() }).optional(),
    report: victoryReport(mode).optional(),
    unlock: trialUnlock.optional(),
    otherUnlocks: z.array(trialUnlock).min(1).optional(),
    trialProgress: z.record(z.nanoid(), z.record(id, z.int().positive())).optional(),
    merchantVisitedAt: wins(56).optional(),
    visit: object({ wins: wins(56), id, choice: id, result: z.enum(['won', 'lost']).optional() }).optional(),
    missed: object({ wins: wins(56), species: id }).optional(),
    dream: object({ wins: wins(48), species: id, source: z.union([wins(48), z.literal('camp')]) }).optional(),
    team: { read: team, write: writtenTeam, audit: auditTeam }[mode],
    fusion: { read: readFusion, write: savedFusion, audit: fusionSetup }[mode].optional(),
    lead: z.nanoid(),
    coins: count,
    previousLead: z.nanoid().optional(),
    regionalReroll: object({
      since: wins(55),
      usedAt: (audit ? count.positive().max(59) : count).optional(),
    }).optional(),
    savedPick: object({ wins: wins(59), used: z.boolean() }).optional(),
    ragePotionBattles: count.min(1).max(3).optional(),
    nextRage: z.literal(30).optional(),
    relics: z.record(id, z.int().positive()),
    capsules: audit ? stock : savedCounts(capsule.options),
    phase: phaseSchema(mode),
  }
}

export const runSchema = z.looseObject(runFields('read')).transform(run => ({ ...run, lead: run.team[0].id }))
export const writtenRunSchema = z.object(runFields('write')).transform(run => ({ ...run, lead: run.team[0].id }))
export const auditRunSchema = z
  .strictObject(runFields('audit'))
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
export const campaignSchema = z.looseObject({ profile: profileSchema, attempts: count, run: runSchema.nullable() })
export const writtenCampaignSchema = campaignSchema.strip().extend({
  profile: writtenProfileSchema,
  run: writtenRunSchema.nullable(),
})
export const auditCampaignSchema = campaignSchema.strict().extend({
  profile: auditProfileSchema,
  run: auditRunSchema.nullable(),
})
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
