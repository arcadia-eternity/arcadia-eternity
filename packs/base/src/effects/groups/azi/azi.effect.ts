import {
  conditions,
  contexts,
  defineEffects,
  numberParam,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { physicalOrSpecialDamage, skillDamageBonus, specialDamage } from '../../shared/damage/damage-conditions'
import { requireMark } from '../../shared/marks/mark-queries'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const PARALYSIS = 'mark_mabi'
const paralyzeChance = numberParam({ default: 40, markId: PARALYSIS, tags: ['skill_effect_probability'] })

const opponentRageAbove50 = targets.opponentActive.condition((_, pets) => (pets[0]?.currentRage ?? 0) > 50)
const opponentRageBelow50 = targets.opponentActive.condition((_, pets) => (pets[0]?.currentRage ?? 0) < 50)

const targetRageAbove50 = targets.skillTarget.condition((_, pets) => pets.some(pet => pet.currentRage > 50))
const targetRageBelow50 = targets.skillTarget.condition((_, pets) => pets.some(pet => pet.currentRage < 50))

const physicalSkill = contexts.skillUse.condition((_, events) =>
  events.some(event => event.skill.category === 'Physical'),
)

const opponentActive = targets.opponentActive
const ownerPet = targets.ownerPet

const skillIs = (id: string) =>
  contexts.skillUse.condition((_, events) => events.some(event => event.skill.baseId === id))

@effectGroup({ id: 'azi' })
export class AziEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const paralysis = requireMark(marks, PARALYSIS)

    return defineEffects({
      effect_ability_increase_special_damage_5_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, specialDamage),
        apply: changeDamagePercent(5),
      },
      effect_ability_add_physical_skill_accuracy_5_percent: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, physicalSkill),
        apply: contexts.skillUse.apply(ops.addAccuracy(5)),
      },
      effect_emblem_add_self_rage_20_when_using_tiaoxin: afterSkillCheck(
        ownerPet.apply(ops.addRage(20)),
        skillIs('skill_tiaoxin'),
      ),
      effect_skill_add_priority_1_if_opponent_rage_above_50: {
        triggers: [EffectTrigger.BeforeSort],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, opponentRageAbove50),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_add_priority_1_if_opponent_rage_below_50: {
        triggers: [EffectTrigger.BeforeSort],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, opponentRageBelow50),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_add_power_40_if_opponent_rage_above_50: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, targetRageAbove50),
        apply: contexts.skillUse.apply(ops.addPower(40)),
      },
      effect_skill_add_power_40_if_opponent_rage_below_50: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, targetRageBelow50),
        apply: contexts.skillUse.apply(ops.addPower(40)),
      },
      effect_skill_raise_spd_1_stage_if_opponent_rage_below_50: beforeSkillHit(
        ownerPet.apply(ops.changeStatStage('spd', 1)),
        opponentRageBelow50,
      ),
      effect_skill_add_mark_opponent_mabi_40_percent: {
        parameters: { chance: paralyzeChance },
        ...onSkillHit(opponentActive.apply(ops.addMark(paralysis)), conditions.chance(paralyzeChance)),
      },
      effect_skill_raise_def_1_stage_if_opponent_rage_above_50: beforeSkillHit(
        ownerPet.apply(ops.changeStatStage('def', 1)),
        opponentRageAbove50,
      ),
      effect_skill_min_physical_special_damage_100: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, physicalOrSpecialDamage),
        apply: contexts.damage.apply(ops.setDamageThreshold({ min: 100 })),
      },
      effect_skill_add_multihit_1_if_opponent_rage_below_50: {
        triggers: [EffectTrigger.BeforeMultiHit],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, targetRageBelow50),
        apply: contexts.skillUse.apply(ops.addMultihitResult(1)),
      },
      effect_skill_add_damage_75_if_opponent_rage_above_50: skillDamageBonus(75, targetRageAbove50),
      effect_skill_heal_self_25_percent_max_hp_after_check: afterSkillCheck(ownerPet.apply(ops.healByMaxHp(25))),
      effect_skill_add_opponent_rage_20_after_check: afterSkillCheck(opponentActive.apply(ops.addRage(20))),
    })
  }
}
