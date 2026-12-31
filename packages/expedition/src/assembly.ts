import { arenaExtension, arenaForms } from '@arcadia-eternity/expedition-assets/battle/standard/arena'
import { arenaPolicies } from './standard/arenaFighters'
import { challengePolicies } from './standard/challengePolicies'
import { thunderDuel, thunderExtension } from '@arcadia-eternity/expedition-assets/battle/standard/thunderDuel'
import { fusionExtension, type FusionRule } from '@arcadia-eternity/expedition-assets/battle/run/fusions'
import { standardFusions } from '@arcadia-eternity/expedition-assets/battle/standard/fusions'
import { guardianBreak, breakEffectId } from '@arcadia-eternity/expedition-assets/battle/standard/guardianBreaks'
import { readNatureCatalog, trainingLimits } from '@arcadia-eternity/const'
import { combatRelics, relicMark } from '@arcadia-eternity/expedition-assets/battle/standard/combatRelics'
import { chipRewards, type ChipLevels } from './standard/chips'
import {
  extendObjectives,
  objectiveEffects,
  objectiveEffectId,
  tailwindMark,
  tailwindEffectId,
} from '@arcadia-eternity/expedition-assets/battle/world/objectives'
import { chapterFor, scheduledLevel } from './world/schedule'
import { breaks } from './world/registry'
import { specialtyItems } from './rewards/counters'
import { memoryRewards } from './standard/memory'
import { trialCounters } from './standard/trialCounters'
import { thunderPolicy } from './standard/thunderDuel'
import { trainerPolicies } from './standard/trainers'
import { emblemReward } from './standard/emblem'
import {
  guardian,
  guardianEffectId,
  guardianTraits,
} from '@arcadia-eternity/expedition-assets/battle/standard/guardians'
import {
  awakening,
  liberation,
  underworld,
  plannerId,
  finaleEffectId,
} from '@arcadia-eternity/expedition-assets/battle/standard/finale'
import { starPolicies } from './standard/starPolicies'
import { bossPolicies } from './standard/bosses'
import {
  extendBosses,
  bossEffects,
  bossEffectId,
  starBleed,
} from '@arcadia-eternity/expedition-assets/battle/standard/bossEffects'
import type { WorldDefinition } from './world/registry'
import { createContentIndex, type ContentPrototypeData, type ContentIndex } from '@arcadia-eternity/battle/engine'
import type { HostCatalogExtension } from '@arcadia-eternity/battle/sandbox/effects'
import { registerExpedition } from './content'
import { defineSkillGems, gemMark } from '@arcadia-eternity/expedition-assets/battle/gems'
import { standardPartnerGems } from '@arcadia-eternity/expedition-assets/battle/standard/partnerGems'
import { standardGems } from '@arcadia-eternity/expedition-assets/battle/standard/gems'
import { registerRewards, type RewardCatalog } from './rewards/catalog'
import { medicineWeight, standardEconomy } from './rewards/standard'
import { captureExtension } from '@arcadia-eternity/expedition-assets/battle/run/combatCapture'

const forms = fusionExtension(standardFusions)
export const internalPetMarks = Object.freeze([
  awakening,
  liberation,
  underworld,
  ...arenaForms.map(([mark]) => mark),
  gemMark,
  guardian,
  guardianBreak,
  ...guardianTraits,
  relicMark,
  tailwindMark,
  thunderDuel,
  ...trialCounters.markIds,
])
const gemsFor = (marks: readonly unknown[], nameOf?: (id: string) => string) =>
  defineSkillGems(standardGems(marks, nameOf), standardPartnerGems)

const layers = [
  arenaExtension,
  forms,
  captureExtension,
  combatRelics,
  trialCounters,
  thunderExtension,
  {
    extend: extendObjectives,
    effects: objectiveEffects,
    effectIds: [objectiveEffectId, tailwindEffectId],
  },
  {
    extend: extendBosses,
    effects: bossEffects,
    effectIds: [plannerId, finaleEffectId, starBleed, bossEffectId, guardianEffectId, breakEffectId],
  },
]

// Compose once at build time. Both the read-only index and the battle host see the same additions.
export const expeditionExtension: HostCatalogExtension = {
  revision: 'expedition.gems.10',
  actions: captureExtension.actions,
  policies: {
    ...arenaPolicies,
    ...bossPolicies,
    ...starPolicies,
    ...trainerPolicies,
    ...challengePolicies,
    [thunderDuel]: thunderPolicy,
  },
  extend: base => layers.reduce((data, layer) => layer.extend(data), gemsFor(base.marks).extend(base)),
  effects: parent => marks =>
    layers.reduce((factory, layer) => layer.effects(factory), gemsFor([...marks.values()]).effects(parent))(marks),
}

export interface ExpeditionPack {
  fusions?: readonly FusionRule[]
  experienceYields?: ReadonlyMap<string, number>
  trials?: ReadonlyMap<string, import('./profile/trials').SkillTrial>
  companions?: readonly import('./run/companions').Companion[]
  events?: readonly import('./world/events').RoadEvent[]
  world?: WorldDefinition
  chipLevels?: ChipLevels
  nameOf?: (species: string) => string
  markNameOf?: (mark: string) => string
  groups: unknown
  config: unknown
  rewards?: RewardCatalog
}

export type ExpeditionSource = ExpeditionPack | ((index: ContentIndex) => ExpeditionPack)
function experienceWeight(wins: number, team: readonly { level: number }[], world?: WorldDefinition) {
  if (!team.some(m => m.level < trainingLimits.level)) return 0
  const phase = [0.8, 1, 1.2, 1.3, 1.5, 1, 0.5][chapterFor(Math.max(0, wins - 1))]
  const nearCap = team.filter(m => m.level >= trainingLimits.level - 2).length
  if (nearCap * 3 >= team.length * 2) return phase * 0.5
  if (!world || !wins) return phase
  const baseline = scheduledLevel(world, wins)
  const behind = team.filter(m => baseline - m.level >= 5).length
  return phase * (behind >= 3 ? 1.5 : behind === 2 ? 1.25 : 1)
}

export function prepareExpedition(
  source: ExpeditionSource,
  base: ContentPrototypeData,
  revision: string,
  effectIds?: readonly string[],
  relations?: import('@arcadia-eternity/const').EffectMarkRelations,
  dualElements = false,
) {
  const index = createContentIndex(
    expeditionExtension.extend(base),
    JSON.stringify([revision, expeditionExtension.revision]),
    {
      dualElements,
      effectIds: [...(effectIds ?? []), ...gemsFor(base.marks).effectIds, ...layers.flatMap(layer => layer.effectIds)],
    },
  )
  const pack = typeof source === 'function' ? source(index) : source
  const gems = gemsFor(base.marks, pack.markNameOf)
  const rewards: RewardCatalog =
    pack.rewards ??
    registerRewards({
      ...standardEconomy,
      revision: standardEconomy.revision + '-journey-12',
      partnerShare: 0.55,
      legendaryPartnerShare: 1 / 3,
      drawWeight(item, wins, team) {
        if (item.category === 'experience') return experienceWeight(wins, team, pack.world)
        if (item.category === 'medicine') return medicineWeight(index, item, team)
        if (item.category !== 'gem') return 1
        if (wins <= breaks[item.partnerGem ? 3 : 2]) return 0
        return wins > breaks[5] && ['legendary', 'mythic'].includes(item.rarity) ? 1.25 : 1
      },
      preview: (member, skill) => gems.preview(index, member, skill),
      weights: { ...standardEconomy.weights, emblem: 8, memory: 10, chip: 10, nature: 10 },
      items: [
        ...standardEconomy.items,
        ...gems.rewards(index, relations, run => rewards.benefits(run)),
        emblemReward(index),
        ...specialtyItems(readNatureCatalog(base.natures), emblemReward(index)),
        ...memoryRewards(index),
        ...(pack.world && pack.chipLevels ? chipRewards(index, pack.nameOf ?? (k => k), pack.chipLevels) : []),
      ],
    })
  return registerExpedition(
    index,
    pack.groups,
    pack.config,
    rewards,
    pack.world,
    pack.nameOf,
    pack.events,
    pack.companions,
    pack.trials,
    pack.experienceYields,
    pack.fusions,
  )
}
