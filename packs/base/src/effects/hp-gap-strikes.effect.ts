import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type EffectFrame,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { nonEffectStrikeDamage, physicalDamage, skillDamageBonus } from './damage-conditions'
import { reflectedHalfHpLoss } from './damage-benefits.effect'
import { actualSkillTarget } from './skill-queries'
import { requireMark } from './mark-queries'

function hpGapAtMost(limit: number) {
  return (ctx: EffectFrame) => {
    const user = ctx.read(targets.ownerPet.first())
    const target = ctx.read(actualSkillTarget.first())
    return user !== undefined && target !== undefined && Math.abs(user.currentHp - target.currentHp) <= limit
  }
}

function doublePower(limit: number) {
  return {
    triggers: [EffectTrigger.AfterUseSkillCheck] as const,
    when: conditions.all(conditions.selfUsesSkill, hpGapAtMost(limit)),
    apply: contexts.skillUse.apply(ops.amplifyPower(2)),
  }
}

function guaranteeCrit(limit: number) {
  return {
    triggers: [EffectTrigger.AfterUseSkillCheck] as const,
    when: conditions.all(conditions.selfUsesSkill, hpGapAtMost(limit)),
    apply: contexts.skillUse.apply(ops.setSureCrit()),
  }
}

@effectGroup({ id: 'hp-gap-strikes' })
export class HpGapStrikeEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const drowning = requireMark(marks, 'mark_nishui')
    const immobilization = requireMark(marks, 'mark_meihuo')
    const reflection = requireMark(marks, 'mark_shuidun')
    const regeneration = requireMark(marks, 'mark_zhiyuzhiquan')

    return defineEffects({
      effect_ability_increase_attack_damage_10_percent_if_rage_above_opponent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, ctx => {
          const owner = ctx.read(targets.ownerPet.first())
          const opponent = ctx.read(targets.opponentPlayer.first())
          return owner !== undefined && opponent !== undefined && owner.currentRage > opponent.currentRage
        }),
        apply: contexts.damage.apply(ops.modifyDamage({ percent: 10, delta: 0 })),
      },
      effect_emblem_gain_5_rage_when_water_skill_hits_opponent: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_, uses) =>
            uses.some(use => use.element === 'Water' && use.actualTarget && use.actualTarget.owner !== use.origin),
          ),
        ),
        apply: targets.ownerPet.apply(ops.addRage(5)),
      },
      effect_skill_double_power_if_hp_gap_at_most_20: doublePower(20),
      effect_skill_double_power_if_hp_gap_at_most_130: doublePower(130),
      effect_skill_sure_crit_if_hp_gap_at_most_90: guaranteeCrit(90),
      effect_skill_sure_crit_if_hp_gap_at_most_110: guaranteeCrit(110),
      effect_skill_add_damage_45_if_hp_gap_at_most_80: skillDamageBonus(45, hpGapAtMost(80)),
      effect_skill_add_mark_nishui_if_hp_gap_at_most_50: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, hpGapAtMost(50)),
        apply: actualSkillTarget.apply(ops.addMark(drowning)),
      },
      effect_skill_gain_15_rage_if_hp_gap_at_most_100: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, hpGapAtMost(100)),
        apply: targets.ownerPet.apply(ops.addRage(15)),
      },
      effect_skill_raise_spe_1_stage_if_hp_gap_at_most_70: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, hpGapAtMost(70)),
        apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
      },
      effect_skill_add_mark_reflect_half_physical_damage: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(reflection)),
      },
      effect_mark_reflect_half_physical_skill_damage: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, physicalDamage),
        apply: targets.damageOriginPet.apply(ops.dealDamage(reflectedHalfHpLoss(Infinity))),
      },
      effect_skill_add_mark_regenerate_eighth_max_hp: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(regeneration)),
      },
      effect_skill_add_mark_meihuo_5_percent: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(5)),
        apply: actualSkillTarget.apply(ops.addMark(immobilization)),
      },
    })
  }
}
