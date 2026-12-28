import { resourceGems } from './resourceGems'
import { AttackTargetOpinion, Category, MAX_RAGE } from '@arcadia-eternity/const'
import { changeRage, RageContext, EffectTrigger as At, UseSkillContext } from '@arcadia-eternity/battle/engine'
import { probabilityGems } from './probability'
import { advancedGems, attack, bound, multi, canAmplify } from './skillEffects'
import type { SkillGem } from '../gems'
import { gemEffect } from '../gemEffects'

export { attack } from './skillEffects'
const ordinaryGems: readonly SkillGem[] = [
  ...advancedGems,
  {
    id: 'force',
    name: '加力',
    detail: '威力 +15%',
    rarity: 'common',
    accepts: attack,
    offerWhen: canAmplify,
    adjustments: [{ attribute: 'power', mode: 'percent', value: 15 }],
  },
  {
    id: 'calibrate',
    name: '校准',
    detail: '基础命中率 +10 个百分点，最高 100%',
    rarity: 'common',
    accepts: s => s.category !== Category.Climax && s.target !== AttackTargetOpinion.self,
    socketWhen: s => !s.sureHit && s.accuracy < 100,
    adjustments: [{ attribute: 'accuracy', mode: 'delta', value: 10, ceiling: 100 }],
  },
  {
    id: 'efficient',
    name: '省力',
    detail: '怒耗 −5',
    rarity: 'common',
    accepts: s => s.category !== Category.Climax && s.rage >= 5,
    socketWhen: s => s.rage >= 10,
    adjustments: [{ attribute: 'rage', mode: 'delta', value: -5 }],
  },
  {
    id: 'reflux',
    name: '回流',
    detail: '至少命中一段时回复 10 点怒气，每次出招只回复一次',
    rarity: 'common',
    accepts: attack,
    socketWhen: s => s.power <= 75,
    afterHits: ctx => {
      if (ctx.parent.landedHitCount > 0) changeRage(new RageContext(ctx, ctx.parent.origin, 'effect', 'add', 10))
    },
  },
  {
    id: 'heavy',
    name: '重击',
    detail: '威力 +50% · 先制 −1',
    exclusive: 'initiative',
    rarity: 'rare',
    accepts: attack,
    socketWhen: s => !s.priority,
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
    accepts: s => attack(s) && s.rage + 15 <= MAX_RAGE,
    socketWhen: s => !s.priority,
    adjustments: [
      { attribute: 'priority', mode: 'delta', value: 1 },
      { attribute: 'rage', mode: 'delta', value: 15 },
    ],
  },
  {
    id: 'steady',
    name: '定数',
    detail: '随机决定攻击段数时，取最大段数',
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
    detail: '本招判定为至少两段攻击时，追加一段',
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
