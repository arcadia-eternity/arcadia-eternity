import { resourceGems } from './resourceGems'
import { MAX_RAGE } from '@arcadia-eternity/const'
import { EffectTrigger as At, UseSkillContext } from '@arcadia-eternity/battle/engine'
import { probabilityGems } from './probability'
import { advancedGems, attack, bound, multi, canAmplify } from './skillEffects'
import type { SkillGem } from '../gems'
import { gemEffect } from '../gemEffects'

export { attack } from './skillEffects'
const ordinaryGems: readonly SkillGem[] = [
  ...advancedGems,
  {
    id: 'heavy',
    name: '重击',
    detail: '威力 +50% · 先制 −1',
    exclusive: 'initiative',
    rarity: 'rare',
    accepts: s => attack(s) && !s.priority,
    offerWhen: canAmplify,
    adjustments: [
      { attribute: 'power', mode: 'percent', value: 50 },
      { attribute: 'priority', mode: 'delta', value: -1 },
    ],
  },
  {
    id: 'haste',
    name: '极速',
    detail: '先制 +1 · 怒耗 +15',
    exclusive: 'initiative',
    rarity: 'epic',
    accepts: s => attack(s) && !s.priority && s.rage + 15 <= MAX_RAGE,
    adjustments: [
      { attribute: 'priority', mode: 'delta', value: 1 },
      { attribute: 'rage', mode: 'delta', value: 15 },
    ],
  },
  {
    id: 'steady',
    name: '定数',
    detail: '随机段数取上限',
    rarity: 'epic',
    accepts: s => attack(s) && Array.isArray(s.multihit),
    // The engine already rolled and advanced its RNG. Replace only that
    // interval roll, before native bonuses, penalties and appended hits.
    effects: gemEffect<At.BeforeMultiHit>('steady', binding => ({
      triggers: [At.BeforeMultiHit],
      priority: 100,
      when: bound(binding),
      apply({ parent }) {
        if (parent instanceof UseSkillContext && Array.isArray(parent.multihit))
          parent.multihitResult = parent.multihit[1]
      },
    })),
  },
  {
    id: 'salvo',
    name: '连发',
    detail: '打出至少两段时再加一段',
    rarity: 'epic',
    accepts: multi,
    offerWhen: canAmplify,
    order: 20,
    beforeMultiHit: ({ parent }) => {
      if (parent.multihitResult >= 2) parent.multihitResult++
    },
  },
]

export function standardGems(...args: Parameters<typeof resourceGems>): readonly SkillGem[] {
  return [...resourceGems(...args), ...probabilityGems(...args), ...ordinaryGems]
}
