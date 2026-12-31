import { auditStatistics, statistics, writtenStatistics } from '../run/statistics'
import type { ExpeditionContent } from '../content'
import { Gender, individualValueSpread, StatType } from '@arcadia-eternity/const'
import { z } from 'zod'
import { auditEgg, capacity, count, egg, id, pity, savedCounts, voucher, zeroPity } from './eggs'

import { auditTeam, ivs, savedStats, team, standardLength, writtenTeam } from '../run/member'
export { ivs } from '../run/member'
const unique = (values: string[]) => new Set(values).size === values.length
const lastStarter = z.looseObject({ nature: id, gender: z.enum(Gender).optional(), skills: z.array(id) })
// Stable ruleset IDs, independent of story, medal art and display order.
const starterClears = z.record(id, z.object({ count: count.positive(), incomplete: z.literal(true).optional() }))
const entry = z.looseObject({
  origin: id.optional(),
  lastStarter: lastStarter.optional(),
  starterClears: starterClears.optional(),
  genders: z.array(z.enum(Gender)).optional(),
  best: savedStats,
  natures: z.array(id),
  hidden: z.array(id),
  candy: count,
  friendship: count.optional(),
  discounts: count,
  hatched: count,
  captured: count,
})
const auditEntry = entry.strict().extend({
  lastStarter: lastStarter.strict().optional(),
  genders: z.array(z.enum(Gender)).min(1).refine(unique).optional(),
  best: ivs,
  natures: entry.shape.natures.min(1).refine(unique),
  hidden: entry.shape.hidden.refine(unique),
})
export const historyRecord = z.looseObject({
  statistics: statistics.optional(),
  serial: count,
  seed: id,
  story: id,
  path: z.array(id),
  wins: count,
  peacefulStops: count.optional(),
  cleared: z.boolean(),
  team,
  starters: z.array(id),
  relics: z.record(id, count),
})
// Devices can depart independently at the same attempt count.
export function journeyKey({ serial, seed }: Pick<z.infer<typeof historyRecord>, 'serial' | 'seed'>) {
  return `${serial}:${seed}`
}
const auditHistory = historyRecord
  .strict()
  .extend({
    statistics: auditStatistics.optional(),
    path: historyRecord.shape.path.max(6),
    wins: count.max(standardLength),
    peacefulStops: count.positive().max(56).optional(),
    team: auditTeam,
    starters: historyRecord.shape.starters.min(1).max(6).refine(unique),
    relics: z.record(id, z.int().positive()),
  })
  .refine(record => (record.peacefulStops ?? 0) <= record.wins && record.cleared === (record.wins === standardLength))

const discovery = z.looseObject({ species: id, source: id })
export const profileSchema = z.looseObject({
  seed: id,
  playMs: count.optional(),
  abandoned: count.optional(),
  lastStarters: z.array(id).optional(),
  history: z.array(historyRecord).default([]),
  collection: z.record(id, entry),
  itemDiscoveries: z.array(id).optional(),
  unlockedFusions: z.array(id).optional(),
  yiteBrawlWins: count.optional(),
  sandArenaInvited: z.literal(true).optional(),
  originalTrialProgress: z.record(id, z.record(id, count)).optional(),
  discoveries: z.array(discovery).optional(),
  tickets: savedCounts(voucher.options),
  eggs: z.array(egg),
  serial: count,
  misses: pity,
  duplicates: pity,
  wins: count,
  clears: count,
  defeated: z.array(id),
  ribbons: z.array(id),
})
export const writtenProfileSchema = profileSchema.strip().extend({
  history: z
    .array(historyRecord.strip().extend({ statistics: writtenStatistics.optional(), team: writtenTeam }))
    .default([]),
  collection: z.record(id, entry.strip().extend({ lastStarter: lastStarter.strip().optional() })),
  discoveries: z.array(discovery.strip()).optional(),
  eggs: z.array(egg.strip()),
  misses: pity.strip(),
  duplicates: pity.strip(),
})
export const auditProfileSchema = profileSchema
  .strict()
  .extend({
    tickets: z.record(voucher, count),
    lastStarters: auditHistory.shape.starters.optional(),
    history: z
      .array(auditHistory)
      .refine(rows => unique(rows.map(journeyKey)) && rows.every((r, i) => !i || r.serial <= rows[i - 1].serial))
      .default([]),
    collection: z.record(id, auditEntry),
    itemDiscoveries: z.array(id).refine(unique).optional(),
    unlockedFusions: z.array(id).refine(unique).optional(),
    originalTrialProgress: z.record(id, z.record(id, z.int().positive())).optional(),
    discoveries: z
      .array(discovery.strict())
      .refine(rows => unique(rows.map(r => JSON.stringify([r.species, r.source]))))
      .optional(),
    eggs: z.array(auditEgg).max(capacity),
    misses: pity.strict(),
    duplicates: pity.strict(),
    defeated: profileSchema.shape.defeated.refine(unique),
    ribbons: profileSchema.shape.ribbons.refine(unique),
  })
  .refine(p => p.eggs.every((e, i) => e.serial < p.serial && (!i || p.eggs[i - 1].serial < e.serial)))
export type Profile = z.infer<typeof profileSchema>
export function newProfile(seed: string): Profile {
  return profileSchema.parse({
    seed,
    collection: {},
    tickets: { regular: 0, plus: 0, premium: 0, gold: 0 },
    eggs: [],
    serial: 0,
    misses: zeroPity(),
    duplicates: zeroPity(),
    wins: 0,
    clears: 0,
    defeated: [],
    ribbons: [],
  })
}

export interface Acquisition {
  family: string
  ivs: z.infer<typeof ivs>
  nature: string
  gender?: Gender
  hidden?: string
}

export const acquisitionCandy = { starter: 0, capture: 1, hatch: 2 } as const

export function collect(
  content: ExpeditionContent,
  p: Profile,
  pet: Acquisition,
  source: 'starter' | 'capture' | 'hatch',
  origin?: string,
): Profile {
  const f = content.family(pet.family)
  if (f.archived) throw Error('Unavailable partner')
  if (f.finale && source !== 'hatch' && (source !== 'capture' || !content.canCapture(f, p, 'final')))
    throw Error('Finale partner locked')
  ivs.parse(pet.ivs)
  if (
    !content.natures.includes(pet.nature) ||
    (pet.hidden !== undefined &&
      (content.trial(pet.hidden)?.exclusive || (!f.common.includes(pet.hidden) && !f.rare.includes(pet.hidden))))
  )
    throw Error('Invalid acquisition')
  if (source === 'hatch' && (!f.egg || (f.egg.requiresCollection && !p.collection[f.id])))
    throw Error('Family outside egg pools')
  const previous = p.collection[pet.family]
  const genders = new Set(previous?.genders)
  if (source === 'capture' && pet.gender !== undefined) genders.add(pet.gender)
  const best = { ...(previous?.best ?? individualValueSpread(0)) }
  for (const stat of Object.values(StatType)) best[stat] = Math.max(best[stat], pet.ivs[stat])
  const current = entry.parse({
    ...previous,
    origin: previous
      ? previous.origin
      : (origin ?? { starter: '初始伙伴', capture: '捕捉', hatch: '精元孵化' }[source]),
    best,
    ...(genders.size && { genders: [...genders] }),
    natures: [...new Set([...(previous?.natures ?? []), pet.nature])],
    hidden: [...new Set([...(previous?.hidden ?? []), ...(pet.hidden ? [pet.hidden] : [])])],
    candy: (previous?.candy ?? 0) + acquisitionCandy[source],
    discounts: previous?.discounts ?? 0,
    hatched: (previous?.hatched ?? 0) + Number(source === 'hatch'),
    captured: (previous?.captured ?? 0) + Number(source === 'capture'),
  })
  return { ...p, collection: { ...p.collection, [pet.family]: current } }
}
