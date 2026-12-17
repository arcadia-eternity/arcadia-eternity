import { AttackTargetOpinion, Category, MAX_RAGE } from '@arcadia-eternity/const'
import { changeRage, RageContext, type ContentIndex } from '@arcadia-eternity/battle/engine'
import type { SkillGem } from '../gems'

type Move = Parameters<SkillGem['accepts']>[0]
type Entry = ReturnType<ContentIndex['getSkill']>
const damagingCategory = (s: Move) => s.category === Category.Physical || s.category === Category.Special
// Keep the original two bindings playable in existing saves, but stop offering
// power changes for non-damaging and fixed-damage attacks.
const powerOffer = (s: Entry) => attack(s) && !s.effect?.some(id => id.startsWith('effect_skill_fixed_damage_'))
// Conditional hit counts need explicit support from the move before adding strikes.
const plainHits = (s: Entry) => !s.effect?.length && !s.behaviors?.length
export const attack = (s: Move) =>
  s.power > 0 &&
  s.target !== AttackTargetOpinion.self &&
  (s.category === Category.Physical || s.category === Category.Special)
export const standardGems: readonly SkillGem[] = [
  {
    id: 'force',
    name: '加力',
    detail: '威力 +15%',
    rarity: 'common',
    accepts: damagingCategory,
    offerWhen: powerOffer,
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
    offerWhen: powerOffer,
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
    order: 10,
    offerWhen: plainHits,
    beforeMultiHit: ({ parent }) => {
      if (Array.isArray(parent.multihit)) parent.multihitResult = parent.multihit[1]
    },
  },
  {
    id: 'salvo',
    name: '连发',
    detail: '打出至少两段时再加一段',
    rarity: 'epic',
    accepts: s => attack(s) && (Array.isArray(s.multihit) ? s.multihit[1] : (s.multihit ?? 1)) >= 2,
    order: 20,
    offerWhen: plainHits,
    beforeMultiHit: ({ parent }) => {
      if (parent.multihitResult >= 2) parent.multihitResult++
    },
  },
]
