import { individualValueSpread } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import { newProfile, collect, type Profile } from '../profile/profile'
import { departureCost } from '../profile/progression'
import { meetsMoveLevel } from '../run/member'
import { starterGenders } from '../run/party'
import type { Campaign } from '../run/state'
import { fits, selectLoadout } from '../world/slots'
import { ordinaryMoves } from '../world/roster'

export const initialFamilies = ['dilan', 'xiuxiu', 'laao'] as const

export function standardCampaign(content: ExpeditionContent, seed: string): Campaign {
  let profile = newProfile(seed)
  for (const family of initialFamilies)
    profile = collect(content, profile, { family, nature: 'Hardy', ivs: individualValueSpread(24) }, 'starter')
  return { profile, attempts: 0, run: null }
}

export function starterOptions(content: ExpeditionContent, profile: Profile, family: string) {
  const { starter: species, archived } = content.family(family)
  const record = profile.collection[family]
  const world = content.world
  if (!world || !record || archived) throw Error('Unavailable partner')
  const moves = [
    ...new Set([
      ...ordinaryMoves(content.index, species, world.spec.startLevel),
      ...record.hidden.filter(id => content.canInherit(species, id)),
    ]),
  ]
  const available = (k: string) => meetsMoveLevel(content.index, world.spec.startLevel, k)
  const last = record.lastStarter
  const genders = starterGenders(content.index.getSpecies(species).genderRatio, record.genders)
  const gender = last?.gender && genders.includes(last.gender) ? last.gender : genders[0]
  const skills = last?.skills.filter(skill => moves.includes(skill)) ?? []
  return {
    species,
    family,
    name: world.name(species),
    moves,
    natures: record.natures,
    genders,
    cost: departureCost(content, profile, family),
    choice: {
      family,
      ...(gender && { gender }),
      name: world.name(species),
      skills:
        skills.some(available) && fits(content.index, skills)
          ? skills
          : selectLoadout(content.index, moves.filter(available)),
      nature: last && record.natures.includes(last.nature) ? last.nature : record.natures[0],
    },
  }
}
