import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type EffectFrame,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { damageSkillElement, nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { requireMark } from '../../shared/marks/mark-queries'
import { multiplySkillPower } from '../../shared/skills/power'
import { afterSkillCheck, beforeSkillHit } from '../../shared/skills/skill-events'

function eitherHp(matches: (current: number, max: number) => boolean) {
  return (ctx: EffectFrame) => {
    const user = ctx.read(targets.ownerPet.first())
    const target = ctx.read(targets.skillTarget.first())
    return (
      !!user && !!target && (matches(user.currentHp, user.stat.maxHp) || matches(target.currentHp, target.stat.maxHp))
    )
  }
}

const eitherAboveHalf = eitherHp((hp, max) => hp * 2 > max)
const eitherBelowHalf = eitherHp((hp, max) => hp * 2 < max)
const eitherBelowThreeQuarters = eitherHp((hp, max) => hp * 4 < max * 3)

@effectGroup({ id: 'lanbo' })
export class LanboEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const paralysis = requireMark(marks, 'mark_mabi')
    const paralysisChance = numberParam({
      default: 5,
      markId: paralysis.id,
      tags: ['skill_effect_probability', 'mark_mabi_chance'],
    })
    return defineEffects({
      effect_ability_increase_attack_damage_10_percent_if_rage_below_opponent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, ctx => {
          const user = ctx.read(targets.ownerPet.first())
          const opponent = ctx.read(contexts.damage.first())?.target
          return !!user && !!opponent && user.currentRage < opponent.currentRage
        }),
        apply: changeDamagePercent(10),
      },
      effect_emblem_add_15_damage_to_electric_skills: skillDamageBonus(15, damageSkillElement('Electric')),
      effect_skill_double_power_if_either_full_hp: multiplySkillPower(
        2,
        eitherHp((hp, max) => hp === max),
      ),
      effect_skill_add_mark_mabi_if_either_hp_below_half: beforeSkillHit(
        targets.skillTarget.apply(ops.addMark(paralysis)),
        eitherBelowHalf,
      ),
      effect_skill_add_damage_45_if_either_hp_above_half: skillDamageBonus(45, eitherAboveHalf),
      effect_skill_gain_20_rage_if_either_hp_below_three_quarters: beforeSkillHit(
        targets.ownerPet.apply(ops.addRage(20)),
        eitherBelowThreeQuarters,
      ),
      effect_skill_add_crit_rate_75_if_either_hp_below_quarter: afterSkillCheck(
        contexts.skillUse.apply(ops.addCritRate(75)),
        eitherHp((hp, max) => hp * 4 < max),
      ),
      effect_skill_raise_priority_1_if_both_hp_below_quarter: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(
          conditions.selfUsesSkill,
          targets.ownerPet.condition((_, pets) => pets.some(pet => pet.currentHp * 4 < pet.stat.maxHp)),
          targets.opponentActive.condition((_, pets) => pets.some(pet => pet.currentHp * 4 < pet.stat.maxHp)),
        ),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_add_mark_opponent_mabi_5_percent: {
        triggers: [EffectTrigger.OnHit],
        parameters: { chance: paralysisChance },
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(paralysisChance)),
        apply: targets.skillTarget.apply(ops.addMark(paralysis)),
      },
      effect_skill_raise_spe_1_stage_if_either_hp_below_three_quarters: beforeSkillHit(
        targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
        eitherBelowThreeQuarters,
      ),
      effect_skill_double_power_if_either_hp_above_half: multiplySkillPower(2, eitherAboveHalf),
      effect_skill_sure_crit_if_either_hp_below_half: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureCrit()),
        eitherBelowHalf,
      ),
    })
  }
}
