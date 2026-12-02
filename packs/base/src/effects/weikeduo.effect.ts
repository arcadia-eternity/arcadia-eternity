import {
  Category,
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { repeatedUse } from './consecutive-uses'
import { nonEffectStrikeDamage, specialDamage } from './damage-conditions'
import { activeOwnerMarks, requireMark } from './mark-queries'

const foodDoctrineId = 'mark_meishizhuyi'
const hasFoodDoctrine = activeOwnerMarks(foodDoctrineId).condition(checks.exists())
const usesSkillWithFoodDoctrine = conditions.all(conditions.selfUsesSkill, hasFoodDoctrine)
const skillTarget = contexts.skillUse.flatMap(cast => (cast.actualTarget ? [cast.actualTarget] : []))
const incomingSpecial = conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, specialDamage)

@effectGroup({ id: 'weikeduo' })
export class WeikeduoEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const doctrine = requireMark(marks, foodDoctrineId)
    const cloakDebuff = requireMark(marks, 'mark_tegongshanghaijianshao')
    const doubleDamage = requireMark(marks, 'mark_shanghaifanbei')
    const absorptionCloak = requireMark(marks, 'mark_xishoupifeng')
    const specialsAboveThreshold = contexts.damage.condition((_, events) =>
      events.some(event => event.damageResult > event.target.stat.maxHp * 0.625),
    )
    return defineEffects({
      effect_ability_raise_attack_skill_power_5_with_meishizhuyi: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(
          usesSkillWithFoodDoctrine,
          contexts.skillUse.condition((_, casts) => casts.some(cast => cast.category !== Category.Status)),
        ),
        apply: contexts.skillUse.apply(ops.addPower(5)),
      },
      effect_emblem_raise_priority_1_for_xishoupifeng: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_, casts) => casts.some(cast => cast.skill.baseId === 'skill_xishoupifeng')),
        ),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_mark_reduce_special_attack_damage_taken_25_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: incomingSpecial,
        apply: contexts.damage.apply(ops.modifyDamage({ percent: -25, delta: 0 })),
      },
      effect_mark_reduce_next_outgoing_special_attack_damage_50_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, specialDamage),
        apply: targets.sourceMark.apply(ops.payDamageStacks(1, undefined, { percent: -50, delta: 0 })),
      },
      effect_mark_double_next_incoming_attack_damage: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage),
        apply: targets.sourceMark.apply(ops.payDamageStacks(1, undefined, { percent: 100, delta: 0 })),
      },
      effect_mark_block_special_attack_damage_above_5_8_max_hp: {
        triggers: [EffectTrigger.Shield],
        when: conditions.all(incomingSpecial, specialsAboveThreshold),
        apply: contexts.damage.apply(ops.preventDamage()),
      },
      effect_skill_add_mark_meishizhuyi: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(doctrine)),
      },
      effect_skill_reduce_opponent_spd_1_stage_with_meishizhuyi: {
        triggers: [EffectTrigger.BeforeHit],
        when: usesSkillWithFoodDoctrine,
        apply: targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
      },
      effect_skill_add_mark_opponent_reduce_next_special_damage_50_percent: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: skillTarget.apply(ops.addMark(cloakDebuff)),
      },
      effect_skill_heal_self_115_with_meishizhuyi: {
        triggers: [EffectTrigger.OnHit],
        when: usesSkillWithFoodDoctrine,
        apply: targets.ownerPet.apply(ops.heal(115)),
      },
      effect_skill_sure_hit_with_meishizhuyi: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: usesSkillWithFoodDoctrine,
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_skill_gain_60_rage_halved_on_consecutive_use: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addRage(values.choose(repeatedUse, 30, 60))),
      },
      effect_skill_heal_both_100_and_double_next_attack_damage_taken_by_opponent: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: actions.sequence(
          targets.ownerPet.apply(ops.heal(100)),
          skillTarget.apply(ops.heal(100)),
          skillTarget.apply(ops.addMark(doubleDamage)),
        ),
      },
      effect_skill_add_mark_xishoupifeng: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(absorptionCloak)),
      },
      effect_skill_ignore_opponent_shield_with_meishizhuyi: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: usesSkillWithFoodDoctrine,
        apply: contexts.skillUse.apply(ops.setIgnoreShield()),
      },
    })
  }
}
