import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  values,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, specialDamage } from '../../shared/damage/damage-conditions'
import { activeOpponentMarks, activeOwnerMarks, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { multiplySkillPower } from '../../shared/skills/power'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { nonStatusSkillUse } from '../../shared/skills/skill-queries'

function powerAdvantage(points: number) {
  return {
    triggers: [EffectTrigger.AfterUseSkillCheck] as const,
    priority: -1,
    when: conditions.all(conditions.ownerIsActive, nonStatusSkillUse),
    apply: contexts.skillUse.apply(ops.addPower(values.choose(conditions.selfUsesSkill, points, -points))),
  }
}

function eitherSideHasArea(id: string) {
  return conditions.any(ownerHasActiveMark(id), activeOpponentMarks(id).condition(checks.exists()))
}

function damageAdvantage(percent: number, category: Condition = nonEffectStrikeDamage) {
  return {
    triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
    when: conditions.all(
      conditions.ownerIsActive,
      category,
      conditions.any(conditions.selfUsesSkill, conditions.selfBeDamaged),
    ),
    apply: changeDamagePercent(values.choose(conditions.selfBeDamaged, -percent, percent)),
  }
}

function criticalAdvantage(points: number) {
  return {
    triggers: [EffectTrigger.AfterUseSkillCheck] as const,
    when: conditions.ownerIsActive,
    apply: contexts.skillUse.apply(ops.addCritRate(values.choose(conditions.selfUsesSkill, points, -points))),
  }
}

function drainArea(heal: number, damage: number) {
  return {
    triggers: [EffectTrigger.TurnEnd] as const,
    when: conditions.ownerIsActive,
    apply: actions.sequence(
      targets.ownerPet.apply(ops.heal(heal)),
      targets.opponentActive.apply(ops.dealDamage(damage)),
    ),
  }
}

@effectGroup({ id: 'yite-advanced-areas' })
export class YiteAreas {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    function area(basic: string, advanced: string) {
      const upgraded = conditions.any(ownerHasActiveMark('mark_yitelingyu'), ownerHasActiveMark(advanced))
      const applyArea = targets.ownerPet.apply(
        ops.addMark(values.choose(upgraded, requireMark(marks, advanced), requireMark(marks, basic))),
      )
      return onSkillHit(actions.sequence(activeOwnerMarks(basic).apply(ops.removeMark()), applyArea))
    }
    function doubleIn(basic: string, advanced: string) {
      return multiplySkillPower(2, conditions.any(ownerHasActiveMark(basic), ownerHasActiveMark(advanced)))
    }
    function doubleOrTripleIn(basic: string, advanced: string) {
      const upgraded = ownerHasActiveMark(advanced)
      return multiplySkillPower(values.choose(upgraded, 3, 2), conditions.any(ownerHasActiveMark(basic), upgraded))
    }
    return defineEffects({
      effect_skill_add_ground_area_or_upgrade: area('mark_dizhilingyu', 'mark_dihelingyu'),
      effect_skill_add_dragon_area_or_upgrade: area('mark_longzhilingyu', 'mark_longxilingyu'),
      effect_skill_add_psychic_area_or_upgrade: area('mark_chaozhilingyu', 'mark_chaonenglingyu'),
      effect_skill_add_mystery_area_or_upgrade: area('mark_shenzhilingyu', 'mark_shenjinglingyu'),
      effect_skill_add_trait_area_or_upgrade: area('mark_tezhilingyu', 'mark_tezhilingyu_advanced'),
      effect_skill_add_water_area_or_upgrade: area('mark_shuizhilingyu', 'mark_shuitaolingyu'),
      effect_skill_add_grass_area_or_upgrade: area('mark_caozhilingyu', 'mark_caomulingyu'),
      effect_skill_add_fire_area_or_upgrade: area('mark_huozhilingyu', 'mark_huoyanlingyu'),
      effect_skill_double_power_in_ground_area: doubleIn('mark_dizhilingyu', 'mark_dihelingyu'),
      effect_skill_double_power_in_dragon_area: doubleIn('mark_longzhilingyu', 'mark_longxilingyu'),
      effect_skill_double_or_quadruple_power_in_psychic_area: multiplySkillPower(
        values.choose(eitherSideHasArea('mark_chaonenglingyu'), 4, 2),
        conditions.any(eitherSideHasArea('mark_chaozhilingyu'), eitherSideHasArea('mark_chaonenglingyu')),
      ),
      effect_skill_double_or_triple_power_in_water_area: doubleOrTripleIn('mark_shuizhilingyu', 'mark_shuitaolingyu'),
      effect_skill_double_or_triple_power_in_grass_area: doubleOrTripleIn('mark_caozhilingyu', 'mark_caomulingyu'),
      effect_skill_double_or_triple_power_in_fire_area: doubleOrTripleIn('mark_huozhilingyu', 'mark_huoyanlingyu'),
      effect_skill_drain_fifth_in_caomu_area: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, ownerHasActiveMark('mark_caomulingyu')),
        apply: targets.ownerPet.apply(ops.lifesteal(20)),
      },
      effect_skill_clear_target_boosts_in_flame_area: beforeSkillHit(
        targets.skillTarget.apply(ops.clearStatStages({ stats: [], strategy: 'positive' })),
        ownerHasActiveMark('mark_huoyanlingyu'),
      ),
      effect_skill_raise_spd_1_in_core_area: beforeSkillHit(
        targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
        ownerHasActiveMark('mark_dihelingyu'),
      ),
      effect_skill_sure_crit_in_dragon_breath_area: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureCrit()),
        ownerHasActiveMark('mark_longxilingyu'),
      ),
      effect_skill_clear_negative_stages_in_wave_area: beforeSkillHit(
        targets.ownerPet.apply(ops.clearStatStages({ stats: [], strategy: 'negative' })),
        ownerHasActiveMark('mark_shuitaolingyu'),
      ),
      effect_mark_special_damage_advantage_10: damageAdvantage(10, specialDamage),
      effect_mark_special_damage_advantage_20: damageAdvantage(20, specialDamage),
      effect_mark_skill_power_advantage_10: powerAdvantage(10),
      effect_mark_skill_power_advantage_20: powerAdvantage(20),
      effect_mark_attack_damage_advantage_15: damageAdvantage(15),
      effect_mark_crit_rate_advantage_5: criticalAdvantage(5),
      effect_mark_crit_rate_advantage_10: criticalAdvantage(10),
      effect_mark_heal_15_and_deal_10_each_turn: drainArea(15, 10),
      effect_mark_heal_25_and_deal_20_each_turn: drainArea(25, 20),
    })
  }
}
