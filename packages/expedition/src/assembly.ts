import { createContentIndex, type ContentPrototypeData } from '@arcadia-eternity/battle/engine'
import type { HostCatalogExtension } from '@arcadia-eternity/battle/sandbox/effects'
import { registerExpedition } from './content'
import { defineSkillGems, standardGems } from './gems'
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
  groups: unknown
  config: unknown
  rewards?: RewardCatalog
}

export function prepareExpedition(
  pack: ExpeditionPack,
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
  const rewards =
    pack.rewards ??
    registerRewards({
      ...standardEconomy,
      revision: standardEconomy.revision + '-gems',
      items: [...standardEconomy.items, ...gems.rewards(index)],
    })
  return registerExpedition(index, pack.groups, pack.config, rewards)
}
