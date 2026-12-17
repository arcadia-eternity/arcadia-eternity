import { emblemReward } from './standard/emblem'
import { bossPolicies, king, underworld } from './standard/bosses'
import { extendBosses, bossEffects, bossEffectId } from './standard/bossEffects'
import type { WorldDefinition } from './world/registry'
import { createContentIndex, type ContentPrototypeData, type ContentIndex } from '@arcadia-eternity/battle/engine'
import type { HostCatalogExtension } from '@arcadia-eternity/battle/sandbox/effects'
import { registerExpedition } from './content'
import { defineSkillGems, gemMark } from './gems'
import { standardPartnerGems } from './standard/partnerGems'
import { standardGems } from './standard/gems'
import { registerRewards, type RewardCatalog } from './rewards/catalog'
import { standardEconomy } from './rewards/standard'
import { captureExtension } from './run/combatCapture'

export const internalPetMarks = Object.freeze([king, underworld, gemMark])
const gems = defineSkillGems(standardGems, standardPartnerGems)

// Compose once at build time. Both the read-only index and the battle host see the same additions.
export const expeditionExtension: HostCatalogExtension = {
  revision: 'expedition.capture.1',
  actions: captureExtension.actions,
  policies: bossPolicies,
  extend: base => extendBosses(captureExtension.extend(gems.extend(base))),
  effects: parent => bossEffects(captureExtension.effects(gems.effects(parent))),
}

export interface ExpeditionPack {
  trials?: ReadonlyMap<string, import('./profile/trials').SkillTrial>
  companions?: readonly import('./run/companions').Companion[]
  events?: readonly import('./world/events').RoadEvent[]
  world?: WorldDefinition
  nameOf?: (species: string) => string
  groups: unknown
  config: unknown
  rewards?: RewardCatalog
}

export type ExpeditionSource = ExpeditionPack | ((index: ContentIndex) => ExpeditionPack)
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
      effectIds: [...(effectIds ?? []), ...gems.effectIds, ...captureExtension.effectIds, bossEffectId],
    },
  )
  const pack = typeof source === 'function' ? source(index) : source
  const rewards =
    pack.rewards ??
    registerRewards({
      ...standardEconomy,
      revision: standardEconomy.revision + '-journey-8',
      // 6% overall target among gems; only rare, epic and legendary support partner effects.
      partnerShare: 6 / (27 + 10 + 2.5),
      preview: (member, skill) => gems.preview(index, member, skill),
      weights: { ...standardEconomy.weights, emblem: 8 },
      compatibleRevisions: [
        'standard-1-gems',
        'standard-1-gems-2',
        'standard-1-journey-3',
        'standard-1-journey-4',
        'standard-1-journey-5',
        'standard-1-journey-6',
        'standard-1-journey-7',
      ],
      items: [...standardEconomy.items, ...gems.rewards(index, relations), emblemReward(index)],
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
  )
}
