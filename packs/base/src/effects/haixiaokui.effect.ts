import {
  actions,
  attributeModifierPoints,
  checks,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  ops,
  targets,
  values,
  type EffectFrame,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { requireMark } from './mark-queries'
import { actualSkillTarget, nonStatusSkillUse } from './skill-queries'

const typhoonIds = {
  6: 'mark_liujitaifeng',
  8: 'mark_bajitaifeng',
  10: 'mark_shijitaifeng',
  12: 'mark_shierjitaifeng',
  14: 'mark_shisijitaifeng',
  16: 'mark_shiliujitaifeng',
  18: 'mark_shibajitaifeng',
} as const
const typhoonMarkIds: ReadonlySet<string> = new Set(Object.values(typhoonIds))
const noWindId = 'mark_wufeng'
const speedBonus = defineEffectState({ id: 'base:wind-speed-bonus', type: 'number', default: 0 })
const speedCompared = defineEffectState({ id: 'base:wind-speed-compared', type: 'boolean', default: false })
const ownerTyphoons = targets.ownerMarks.where(mark => mark.isActive && typhoonMarkIds.has(mark.baseId))
const hasTyphoon = ownerTyphoons.condition(checks.exists())
const withLevel = (level: keyof typeof typhoonIds) =>
  conditions.all(
    conditions.selfUsesSkill,
    ownerTyphoons.where(mark => mark.baseId === typhoonIds[level]).condition(checks.exists()),
  )
const useTyphoon = contexts.skillUse.condition((_, casts) =>
  casts.some(cast => cast.skill.base.tags.includes('haikui_typhoon')),
)
const maxHpHeal = targets.ownerPet.first().map(pet => Math.floor(pet.stat.maxHp * 0.17))
const targetWeight = actualSkillTarget.first().attribute('weight')

@effectGroup({ id: 'haixiaokui' })
export class HaixiaokuiEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const typhoons = Object.values(typhoonIds).map(id => requireMark(marks, id))
    const noWind = requireMark(marks, noWindId)

    const forecast = (ctx: EffectFrame) => {
      ownerTyphoons.apply(ops.removeMark())(ctx)
      const remaining = typhoons.slice()
      for (let drawn = 0; drawn < 3; drawn++) {
        const index = ctx.read(values.randomInt(0, remaining.length - 1))
        const [mark] = remaining.splice(index, 1)
        targets.ownerPet.apply(ops.addMark(mark!))(ctx)
      }
    }

    return defineEffects({
      effect_skill_replace_forecast_with_3_distinct_random_typhoon_levels: {
        triggers: [EffectTrigger.OnHit],
        priority: -100,
        when: conditions.selfUsesSkill,
        apply: forecast,
      },
      effect_skill_add_power_50_if_typhoon_level_6: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: withLevel(6),
        apply: contexts.skillUse.apply(ops.addPower(50)),
      },
      effect_skill_deal_12_fixed_damage_if_typhoon_level_6: {
        triggers: [EffectTrigger.OnHit],
        when: withLevel(6),
        apply: actualSkillTarget.apply(ops.dealDamage(12)),
      },
      effect_skill_increase_damage_50_percent_if_typhoon_level_8: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: withLevel(8),
        apply: contexts.damage.apply(ops.modifyDamage({ percent: 50, delta: 0 })),
      },
      effect_skill_deal_19_fixed_damage_if_typhoon_level_8: {
        triggers: [EffectTrigger.OnHit],
        when: withLevel(8),
        apply: actualSkillTarget.apply(ops.dealDamage(19)),
      },
      effect_skill_reduce_opponent_spe_1_stage_if_typhoon_level_10: {
        triggers: [EffectTrigger.BeforeHit],
        when: withLevel(10),
        apply: actualSkillTarget.apply(ops.changeStatStage('spe', -1)),
      },
      effect_skill_deal_26_fixed_damage_if_typhoon_level_10: {
        triggers: [EffectTrigger.OnHit],
        when: withLevel(10),
        apply: actualSkillTarget.apply(ops.dealDamage(26)),
      },
      effect_skill_raise_spe_1_stage_if_typhoon_level_12: {
        triggers: [EffectTrigger.BeforeHit],
        when: withLevel(12),
        apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
      },
      effect_skill_deal_34_fixed_damage_if_typhoon_level_12: {
        triggers: [EffectTrigger.OnHit],
        when: withLevel(12),
        apply: actualSkillTarget.apply(ops.dealDamage(34)),
      },
      effect_skill_raise_priority_2_if_typhoon_level_14: {
        triggers: [EffectTrigger.BeforeSort],
        when: withLevel(14),
        apply: contexts.skillUse.property('priority').apply(ops.add(2)),
      },
      effect_skill_deal_44_fixed_damage_if_typhoon_level_14: {
        triggers: [EffectTrigger.OnHit],
        when: withLevel(14),
        apply: actualSkillTarget.apply(ops.dealDamage(44)),
      },
      effect_skill_deal_54_fixed_damage_if_typhoon_level_16_double_below_50kg: {
        triggers: [EffectTrigger.OnHit],
        when: withLevel(16),
        apply: actualSkillTarget.apply(ops.dealDamage(targetWeight.map(weight => (weight < 50 ? 108 : 54)))),
      },
      effect_skill_deal_61_fixed_damage_and_refresh_typhoon_forecast_if_typhoon_level_18: {
        triggers: [EffectTrigger.OnHit],
        priority: -100,
        when: withLevel(18),
        apply: actions.sequence(actualSkillTarget.apply(ops.dealDamage(61)), forecast),
      },
      effect_skill_set_multihit_2_if_any_forecast_typhoon: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, hasTyphoon),
        apply: contexts.skillUse.apply(ops.setMultihit(2)),
      },
      effect_skill_raise_priority_1_if_any_forecast_typhoon: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, hasTyphoon),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_ability_add_rage_5_on_attack_hit_if_any_forecast_typhoon: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, nonStatusSkillUse, hasTyphoon),
        apply: targets.ownerPet.apply(ops.addRage(5)),
      },
      effect_skill_heal_self_17_percent_max_hp_on_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.heal(maxHpHeal)),
      },
      effect_skill_add_battle_mark_wufeng: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: contexts.battle.apply(ops.addMark(noWind)),
      },
      effect_mark_remove_wufeng_when_typhoon_used: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        priority: 10,
        when: useTyphoon,
        apply: targets.sourceMark.apply(ops.removeMark()),
      },
      effect_mark_prevent_both_sides_crit: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.not(useTyphoon),
        apply: contexts.skillUse.apply(ops.setSureNoCrit(99)),
      },
      effect_emblem_evaluate_speed_bonus_35_when_slower_before_sort: {
        triggers: [EffectTrigger.BeforeSort, EffectTrigger.TurnEnd, EffectTrigger.OnSwitchOut],
        priority: 1,
        when: ctx => {
          if (ctx.trigger === EffectTrigger.OnSwitchOut) return conditions.ownerSwitchesOut(ctx)
          return ctx.trigger === EffectTrigger.TurnEnd || conditions.ownerIsActive(ctx)
        },
        apply: ctx => {
          if (ctx.trigger !== EffectTrigger.BeforeSort) {
            ctx.ops.setEffectState(speedCompared, false)
            ctx.ops.setEffectState(speedBonus, 0)
            return
          }
          if (ctx.getEffectState(speedCompared)) return
          const owner = ctx.read(targets.ownerPet.first())
          const opponent = ctx.read(targets.opponentActive.first())
          ctx.ops.setEffectState(speedCompared, true)
          ctx.ops.setEffectState(speedBonus, owner && opponent && owner.stat.spe < opponent.stat.spe ? 35 : 0)
        },
      },
      effect_emblem_bind_speed_bonus_from_sort_until_turn_end: {
        triggers: [EffectTrigger.BeforeSort, EffectTrigger.TurnEnd, EffectTrigger.OnSwitchOut],
        when: ctx => {
          if (ctx.trigger === EffectTrigger.OnSwitchOut) return conditions.ownerSwitchesOut(ctx)
          return ctx.trigger === EffectTrigger.TurnEnd || conditions.ownerIsActive(ctx)
        },
        apply: targets.ownerPet.apply(
          ops.bindAttribute({
            key: 'wind-speed',
            attribute: 'spe',
            operation: 'delta',
            value: values
              .effectState(speedBonus)
              .map(attributeModifierPoints)
              .capture({ key: 'bonus', scope: 'binding' }),
            lifetime: 'sourceMark',
            missing: 'detach',
          }),
        ),
      },
    })
  }
}
