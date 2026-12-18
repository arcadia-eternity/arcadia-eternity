import { Category, MAX_RAGE } from '@arcadia-eternity/const'
import { changeRage, RageContext, EffectTrigger as At, UseSkillContext } from '@arcadia-eternity/battle/engine'
import { probabilityGems } from './probability'
import { switchGems } from './switch'
import { shieldGems } from './shields'
import { synergyGems } from './synergyGems'
import { advancedGems, attack, bound, multi, canAmplify } from './skillEffects'
import type { SkillGem } from '../gems'
import { gemEffect } from '../gemEffects'

type Move = Parameters<SkillGem['accepts']>[0]

const damagingCategory = (s: Move) => s.category === Category.Physical || s.category === Category.Special
// Keep the original two bindings playable in existing saves, but stop offering
// power changes for non-damaging and fixed-damage attacks.

export { attack } from './skillEffects'
export const standardGems: readonly SkillGem[] = [
  ...advancedGems,
  ...synergyGems,
  ...probabilityGems,
  ...shieldGems,
  ...switchGems,
  {
    id: 'force',
    name: '加力',
    detail: '威力 +15%',
    rarity: 'common',
    accepts: damagingCategory,
    offerWhen: canAmplify,
    adjustments: [{ attribute: 'power', mode: 'percent', value: 15 }],
  },
  {
    id: 'calibrate',
    name: '校准',
    detail: '命中 +10，最高 100',
    rarity: 'common',
    accepts: s => attack(s) && !s.sureHit && s.accuracy < 100,
    adjustments: [{ attribute: 'accuracy', mode: 'delta', value: 10, ceiling: 100 }],
  },
  {
    id: 'heavy',
    name: '重击',
    detail: '威力 +50% · 先制 −1',
    exclusive: 'initiative',
    rarity: 'rare',
    accepts: s => damagingCategory(s) && !s.priority,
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
    id: 'efficient',
    name: '省力',
    detail: '怒耗 −5',
    rarity: 'common',
    accepts: s => s.category !== Category.Climax && s.rage >= 10,
    adjustments: [{ attribute: 'rage', mode: 'delta', value: -5 }],
  },
  {
    id: 'reflux',
    name: '回流',
    detail: '命中后回 20 怒，每招一次',
    rarity: 'common',
    accepts: s => attack(s) && s.power <= 75,
    afterHits: ctx => {
      if (ctx.parent.landedHitCount > 0) changeRage(new RageContext(ctx, ctx.parent.origin, 'effect', 'add', 20))
    },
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
