import { individualValueSpread } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import { newProfile, collect, type Profile } from '../profile/profile'
import { departureCost } from '../profile/progression'
import type { Campaign } from '../run/state'
import { selectLoadout } from '../world/slots'
import { ordinaryMoves } from '../world/roster'

export const initialFamilies = ['dilan', 'xiuxiu', 'laao'] as const

export function standardCampaign(content: ExpeditionContent, seed: string): Campaign {
  let profile = newProfile(seed)
  for (const family of initialFamilies)
    profile = collect(content, profile, { family, nature: 'Hardy', ivs: individualValueSpread(24) }, 'starter')
  return { profile, attempts: 0, run: null }
}

export function starterOptions(content: ExpeditionContent, profile: Profile, family: string) {
  const species = content.family(family).starter
  const record = profile.collection[family]
  const world = content.world
  if (!world || !record) throw Error('Unavailable partner')
  const moves = [...new Set([...ordinaryMoves(content.index, species, world.spec.startLevel), ...record.hidden])]
  return {
    species,
    family,
    name: world.name(species),
    moves,
    natures: record.natures,
    cost: departureCost(content, profile, family),
    choice: {
      family,
      name: world.name(species),
      skills: selectLoadout(content.index, moves),
      nature: record.natures[0],
    },
  }
}
