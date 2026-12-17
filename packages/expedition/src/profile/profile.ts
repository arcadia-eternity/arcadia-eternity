import type { ExpeditionContent } from '../content'
import { individualValueSpread, StatType } from '@arcadia-eternity/const'
import { z } from 'zod'
import { capacity, count, egg, id, pity, voucher, zeroPity } from './eggs'

export const ivs = z.record(z.enum(StatType), z.int().min(0).max(31))
const unique = (values: string[]) => new Set(values).size === values.length
const entry = z.strictObject({
  best: ivs,
  natures: z.array(id).min(1).refine(unique),
  hidden: z.array(id).refine(unique),
  candy: count,
  discounts: count,
  hatched: count,
  captured: count,
})
export const profileSchema = z
  .strictObject({
    seed: id,
    collection: z.record(id, entry),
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
  hidden?: string
}

export function collect(
  content: ExpeditionContent,
  p: Profile,
  pet: Acquisition,
  source: 'starter' | 'capture' | 'hatch',
): Profile {
  const f = content.family(pet.family)
  if (f.finale && (source !== 'capture' || !content.canCapture(f, p, 'final'))) throw Error('Finale partner locked')
  ivs.parse(pet.ivs)
  if (
    !content.natures.includes(pet.nature) ||
    (pet.hidden !== undefined && !f.common.includes(pet.hidden) && !f.rare.includes(pet.hidden))
  )
    throw Error('Invalid acquisition')
  if (source === 'hatch' && !f.egg) throw Error('Family outside egg pools')
  const previous = p.collection[pet.family]
  const best = { ...(previous?.best ?? individualValueSpread(0)) }
  for (const stat of Object.values(StatType)) best[stat] = Math.max(best[stat], pet.ivs[stat])
  const current = entry.parse({
    best,
    natures: [...new Set([...(previous?.natures ?? []), pet.nature])],
    hidden: [...new Set([...(previous?.hidden ?? []), ...(pet.hidden ? [pet.hidden] : [])])],
    candy: (previous?.candy ?? 0) + (source === 'starter' ? 0 : source === 'hatch' ? 2 : 1),
    discounts: previous?.discounts ?? 0,
    hatched: (previous?.hatched ?? 0) + Number(source === 'hatch'),
    captured: (previous?.captured ?? 0) + Number(source === 'capture'),
  })
  return { ...p, collection: { ...p.collection, [pet.family]: current } }
}
