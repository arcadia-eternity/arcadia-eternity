import type { WorldDefinition } from './world/registry'
import { createContentIndex, type ContentPrototypeData, type ContentIndex } from '@arcadia-eternity/battle/engine'
import type { HostCatalogExtension } from '@arcadia-eternity/battle/sandbox/effects'
import { registerExpedition } from './content'
import { defineSkillGems } from './gems'
import { standardGems } from './standard/gems'
import { registerRewards, type RewardCatalog } from './rewards/catalog'
import { standardEconomy } from './rewards/standard'
import { captureExtension } from './run/combatCapture'

const gems = defineSkillGems(standardGems)

// Compose once at build time. Both the read-only index and the battle host see the same additions.
export const expeditionExtension: HostCatalogExtension = {
  revision: 'expedition.capture.1',
  actions: captureExtension.actions,
  extend: base => captureExtension.extend(gems.extend(base)),
  effects: parent => captureExtension.effects(gems.effects(parent)),
}

export interface ExpeditionPack {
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
) {
  const index = createContentIndex(
    expeditionExtension.extend(base),
    JSON.stringify([revision, expeditionExtension.revision]),
    {
      effectIds: [...(effectIds ?? []), ...gems.effectIds, ...captureExtension.effectIds],
    },
  )
  const pack = typeof source === 'function' ? source(index) : source
  const rewards =
    pack.rewards ??
    registerRewards({
      ...standardEconomy,
      revision: standardEconomy.revision + '-gems-2',
      compatibleRevisions: ['standard-1-gems'],
      items: [...standardEconomy.items, ...gems.rewards(index)],
    })
  return registerExpedition(index, pack.groups, pack.config, rewards, pack.world, pack.nameOf)
}
