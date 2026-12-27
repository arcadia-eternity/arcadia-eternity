import {
  AddMarkContext,
  addMark,
  defineNativeEffect,
  EffectTrigger as At,
  MarkInstanceImpl,
} from '@arcadia-eternity/battle/engine'
import { Category, type effectId } from '@arcadia-eternity/const'
import type { FusionBattleRule } from '../run/fusions'

const weather = 'expedition/switch-weather-after-electric-or-fire-hit' as effectId
export const kaiyi = {
  species: 'expedition:pet_kaiyi',
  mainline: { species: 'pet_kaiyi', climax: 'skill_leimingyanpozhan', mark: 'mark_heti' },
  num: 2999,
  baseStats: { hp: 180, atk: 232, def: 206, spa: 234, spd: 206, spe: 221 },
  heightRange: [120, 125],
  weightRange: [60, 65],
  partners: ['pet_leiyi', 'pet_kaisa'],
  name: '凯伊',
  elements: ['Electric', 'Fire'],
  climax: 'expedition:skill_leimingyanpozhan',
  climaxName: '雷鸣炎破斩',
  attack: { element: 'Normal', power: 270, rage: 100, accuracy: 100, sureHit: true },
  climaxDescription: '<guaranteedHit>必中</guaranteedHit> 凯伊的专属必杀技',
  unlockNotice: '已解锁凯伊 · 整备队伍时选择雷伊或凯萨合体',
  openingMark: 'expedition/thunder-fire',
  emblemBonus: { required: ['mark_emblem_juexing', 'mark_emblem_yangyan'], mark: 'mark_shunsha' },
  trait: {
    name: '雷炎交织',
    description: '电系攻击命中后转为炎热，火系攻击命中后转为雷暴天。在场时怒气不低于 25 点，怒气超过 50 点时免疫异常。',
  },
  inheritedAbility: 'mark_ability_yandi',
  effectId: weather,
  effect: marks =>
    defineNativeEffect({
      id: weather,
      triggers: [At.SkillUseEnd],
      apply(ctx) {
        const cast = ctx.parent
        if (
          !(ctx.source instanceof MarkInstanceImpl) ||
          ctx.source.owner !== cast.pet ||
          !cast.landedHitCount ||
          cast.category === Category.Status
        )
          return
        const next =
          cast.element === 'Fire'
            ? 'mark_global_leibaotian'
            : cast.element === 'Electric'
              ? 'mark_global_yanre'
              : undefined
        if (next) addMark(new AddMarkContext(ctx, ctx.battle, marks.get(next)!))
      },
    }),
} as const satisfies FusionBattleRule
