import {
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { Category } from '@arcadia-eternity/const'
import { nonEffectStrikeDamage } from './damage-conditions'
import { activeOwnerMarks, requireMark } from './mark-queries'
import { actualSkillTarget } from './skill-queries'

const WIND_SPEED = 'mark_fengsu'
const STILL_AIR = 'mark_global_wufeng'
const EIGHTH_SIGNAL = 'mark_bahaofengqiu'

@effectGroup({ id: 'haite' })
export class HaiteEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const windSpeed = requireMark(marks, WIND_SPEED)
    const stillAir = requireMark(marks, STILL_AIR)
    const firstSignal = requireMark(marks, 'mark_yihaofengqiu')
    const thirdSignal = requireMark(marks, 'mark_sanhaofengqiu')
    const eighthSignal = requireMark(marks, EIGHTH_SIGNAL)
    const bleed = requireMark(marks, 'mark_liuxie')
    const hasWindSpeed = activeOwnerMarks(WIND_SPEED).condition(checks.exists())
    const skillWithWindSpeed = conditions.all(conditions.selfUsesSkill, hasWindSpeed)
    const skillWithoutWindSpeed = conditions.all(conditions.selfUsesSkill, conditions.not(hasWindSpeed))
    const addWindSpeed = targets.ownerPet.apply(ops.addMark(windSpeed, { stack: 2 }))
    const usesCategory = (category: Category) =>
      conditions.all(
        conditions.selfUsesSkill,
        contexts.skillUse.condition((_, casts) => casts.some(cast => cast.category === category)),
      )
    const eighthSignalHeal = targets.ownerPet.apply(
      ops.heal(targets.ownerPet.select(pet => Math.floor(pet.stat.maxHp / 6)).first()),
    )

    return defineEffects({
      effect_ability_add_fengsu_2_at_battle_start: {
        triggers: [EffectTrigger.OnBattleStart],
        apply: addWindSpeed,
      },
      effect_mark_consume_stack_on_special_skill_use: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: usesCategory(Category.Special),
        apply: targets.sourceMark.apply(ops.consumeStacks(1)),
      },
      effect_skill_add_mark_self_yihaofengqiu_on_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(firstSignal)),
      },
      effect_mark_deal_50_damage_on_special_skill_hit: {
        triggers: [EffectTrigger.OnHit],
        when: usesCategory(Category.Special),
        apply: actualSkillTarget.apply(ops.dealDamage(50)),
      },
      effect_skill_add_damage_50_percent_with_fengsu: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(skillWithWindSpeed, nonEffectStrikeDamage),
        apply: contexts.damage.apply(ops.modifyDamage({ percent: 50, delta: 0 })),
      },
      effect_skill_add_power_40_without_fengsu: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: skillWithoutWindSpeed,
        apply: contexts.skillUse.apply(ops.addPower(40)),
      },
      effect_skill_add_mark_self_sanhaofengqiu_on_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(thirdSignal)),
      },
      effect_mark_set_physical_skill_damage_floor_100: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(usesCategory(Category.Physical), nonEffectStrikeDamage),
        apply: contexts.damage.apply(ops.setDamageThreshold({ min: 100 })),
      },
      effect_skill_add_one_hit_with_fengsu: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: skillWithWindSpeed,
        apply: contexts.skillUse.apply(ops.addMultihitResult(1)),
      },
      effect_skill_set_sure_hit_without_fengsu: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: skillWithoutWindSpeed,
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_skill_add_mark_self_bahaofengqiu_on_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(eighthSignal)),
      },
      effect_mark_heal_self_one_sixth_max_hp_on_status_skill_hit: {
        triggers: [EffectTrigger.OnHit],
        when: usesCategory(Category.Status),
        apply: eighthSignalHeal,
      },
      effect_skill_set_field_wufeng: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: contexts.battle.apply(ops.addMark(stillAir, { duration: 5 })),
      },
      effect_global_prevent_all_skill_crits: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        apply: contexts.skillUse.apply(ops.setSureNoCrit(99)),
      },
      effect_emblem_extend_wufeng_duration_5: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        when: conditions.all(
          conditions.ownerAddsMark,
          contexts.addMark.condition((_, events) => events.some(event => event.baseMark.id === STILL_AIR)),
        ),
        apply: contexts.addMark.apply(
          ops.setMarkDuration(contexts.addMark.select(event => event.duration + 5).first()),
        ),
      },
      effect_skill_restore_fengsu_to_2_on_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: addWindSpeed,
      },
      effect_skill_ignore_shield_without_fengsu: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: skillWithoutWindSpeed,
        apply: contexts.skillUse.apply(ops.setIgnoreShield()),
      },
      effect_skill_set_sure_crit_with_fengsu: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: skillWithWindSpeed,
        apply: contexts.skillUse.apply(ops.setSureCrit()),
      },
      effect_skill_add_mark_target_liuxie_50_without_fengsu: {
        triggers: [EffectTrigger.OnHit],
        when: skillWithoutWindSpeed,
        apply: actualSkillTarget.apply(ops.addMark(bleed, { stack: 50 })),
      },
      effect_skill_add_rage_self_20_with_fengsu: {
        triggers: [EffectTrigger.OnHit],
        when: skillWithWindSpeed,
        apply: targets.ownerPet.apply(ops.addRage(20)),
      },
    })
  }
}
