import { statistics } from '../run/statistics'
import type { ExpeditionContent } from '../content'
import { Gender, individualValueSpread, StatType } from '@arcadia-eternity/const'
import { z } from 'zod'
import { capacity, count, egg, id, pity, voucher, zeroPity } from './eggs'

import { ivs, team, standardLength } from '../run/member'
export { ivs } from '../run/member'
const unique = (values: string[]) => new Set(values).size === values.length
const entry = z.strictObject({
  origin: id.optional(),
  // Reserve the collection flag without accepting a shiny acquisition or rolling odds.
  shiny: z.literal(false).optional(),
  lastStarter: z.strictObject({ nature: id, gender: z.enum(Gender).optional(), skills: z.array(id) }).optional(),
  genders: z.array(z.enum(Gender)).min(1).refine(unique).optional(),
  best: ivs,
  natures: z.array(id).min(1).refine(unique),
  hidden: z.array(id).refine(unique),
  candy: count,
  discounts: count,
  hatched: count,
  captured: count,
})
export const historyRecord = z
  .strictObject({
    statistics: statistics.optional(),
    serial: count,
    seed: id,
    story: id,
    path: z.array(id).max(6),
    wins: count.max(standardLength),
    peacefulStops: count.positive().max(56).optional(),
    cleared: z.boolean(),
    team,
    starters: z.array(id).min(1).max(6).refine(unique),
    relics: z.record(id, z.int().positive()),
  })
  .refine(record => (record.peacefulStops ?? 0) <= record.wins && record.cleared === (record.wins === standardLength))

export const profileSchema = z
  .strictObject({
    seed: id,
    playMs: count.optional(),
    abandoned: count.optional(),
    history: z
      .array(historyRecord)
      .refine(rows => rows.every((r, i) => !i || r.serial < rows[i - 1].serial))
      .default([]),
    collection: z.record(id, entry),
    itemDiscoveries: z.array(id).refine(unique).optional(),
    unlockedFusions: z.array(id).refine(unique).optional(),
    yiteBrawlWins: count.optional(),
    originalTrialProgress: z.record(id, z.record(id, z.int().positive())).optional(),
    discoveries: z
      .array(z.strictObject({ species: id, source: id }))
      .refine(rows => unique(rows.map(r => JSON.stringify([r.species, r.source]))))
      .optional(),
    tickets: z.record(voucher, count),
    eggs: z.array(egg).max(capacity),
    serial: count,
    misses: pity,
    duplicates: pity,
    wins: count,
    clears: count,
    defeated: z.array(id).refine(unique),
    ribbons: z.array(id).refine(unique),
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
    origin: previous
      ? previous.origin
      : (origin ?? { starter: '初始伙伴', capture: '捕捉', hatch: '精元孵化' }[source]),
    ...(previous?.lastStarter && { lastStarter: previous.lastStarter }),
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
