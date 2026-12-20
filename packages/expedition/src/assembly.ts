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
import { trainerPolicies } from './standard/trainers'
import { emblemReward } from './standard/emblem'
import { guardian, guardianEffectId } from '@arcadia-eternity/expedition-assets/battle/standard/guardians'
import { bossPolicies, king, underworld } from './standard/bosses'
import {
  extendBosses,
  bossEffects,
  bossEffectId,
} from '@arcadia-eternity/expedition-assets/battle/standard/bossEffects'
import type { WorldDefinition } from './world/registry'
import { createContentIndex, type ContentPrototypeData, type ContentIndex } from '@arcadia-eternity/battle/engine'
import type { HostCatalogExtension } from '@arcadia-eternity/battle/sandbox/effects'
import { registerExpedition } from './content'
import { defineSkillGems, gemMark } from '@arcadia-eternity/expedition-assets/battle/gems'
import { standardPartnerGems } from '@arcadia-eternity/expedition-assets/battle/standard/partnerGems'
import { standardGems } from '@arcadia-eternity/expedition-assets/battle/standard/gems'
import { registerRewards, type RewardCatalog } from './rewards/catalog'
import { standardEconomy } from './rewards/standard'
import { captureExtension } from '@arcadia-eternity/expedition-assets/battle/run/combatCapture'

export const internalPetMarks = Object.freeze([
  king,
  underworld,
  gemMark,
  guardian,
  relicMark,
  tailwindMark,
  ...trialCounters.markIds,
])
const gemsFor = (marks: readonly unknown[], nameOf?: (id: string) => string) =>
  defineSkillGems(standardGems(marks, nameOf), standardPartnerGems)

const layers = [
  captureExtension,
  combatRelics,
  trialCounters,
  { extend: extendObjectives, effects: objectiveEffects, effectIds: [objectiveEffectId, tailwindEffectId] },
  { extend: extendBosses, effects: bossEffects, effectIds: [bossEffectId, guardianEffectId] },
]

// Compose once at build time. Both the read-only index and the battle host see the same additions.
export const expeditionExtension: HostCatalogExtension = {
  revision: 'expedition.gems.3',
  actions: captureExtension.actions,
  policies: { ...bossPolicies, ...trainerPolicies },
  extend: base => layers.reduce((data, layer) => layer.extend(data), gemsFor(base.marks).extend(base)),
  effects: parent => marks =>
    layers.reduce((factory, layer) => layer.effects(factory), gemsFor([...marks.values()]).effects(parent))(marks),
}

export interface ExpeditionPack {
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
) {
  const index = createContentIndex(
    expeditionExtension.extend(base),
    JSON.stringify([revision, expeditionExtension.revision]),
    {
      effectIds: [...(effectIds ?? []), ...gemsFor(base.marks).effectIds, ...layers.flatMap(layer => layer.effectIds)],
    },
  )
  const pack = typeof source === 'function' ? source(index) : source
  const gems = gemsFor(base.marks, pack.markNameOf)
  const rewards =
    pack.rewards ??
    registerRewards({
      ...standardEconomy,
      revision: standardEconomy.revision + '-journey-11',
      partnerShare: 0.55,
      drawWeight(item, wins, team) {
        if (item.category === 'experience') return experienceWeight(wins, team, pack.world)
        if (item.drawPool === 'revive') {
          const fainted = Math.min(3, team.filter(m => m.hp === 0).length)
          if (item.id === 'revive') return fainted * (wins <= breaks[2] ? 1.5 : wins <= breaks[4] ? 1 : 0.6)
          return fainted * (wins <= breaks[2] ? 0.75 : wins <= breaks[4] ? 1.5 : 2.5)
        }
        if (item.id === 'potion') {
          if (wins > breaks[4]) return 0.15
          if (wins > breaks[3]) return 0.4
          if (wins > breaks[2]) return 1
          const wounded = Math.min(3, team.filter(m => m.hp > 0 && m.hp <= 0.875).length)
          return 0.5 + wounded * (wins <= breaks[1] ? 1 : 0.75)
        }
        if (item.category !== 'gem') return 1
        if (wins <= breaks[item.partnerGem ? 3 : 2]) return 0
        if (wins <= breaks[3]) return 0.5
        if (wins <= breaks[4]) return 0.75
        return wins > breaks[5] && ['legendary', 'mythic'].includes(item.rarity) ? 2 : 1
      },
      preview: (member, skill) => gems.preview(index, member, skill),
      weights: { ...standardEconomy.weights, emblem: 8, memory: 10, chip: 10, nature: 10 },
      items: [
        ...standardEconomy.items,
        ...gems.rewards(index, relations),
        emblemReward(index),
        ...specialtyItems(
          readNatureCatalog(base.natures).map(n => n.id),
          emblemReward(index),
        ),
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
  )
}
