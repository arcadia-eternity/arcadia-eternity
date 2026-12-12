import { conditions, contexts, defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { above } from '../../shared/attributes/number-conditions'
import { ownerPetValues, opponentActiveValues } from '../../shared/attributes/pet-values'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { targetHasMark } from '../../shared/marks/mark-queries'
import { onSkillHit } from '../../shared/skills/skill-events'

@effectGroup({ id: 'heavy-strikes' })
export class HeavyStrikes {
  static build() {
    const heavier = above(ownerPetValues.weight, opponentActiveValues.weight)
    const heavyAttack = conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, heavier)
    const minimum = (min: number) => ({
      triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
      when: heavyAttack,
      apply: contexts.damage.apply(ops.setDamageThreshold({ min })),
    })
    return defineEffects({
      effect_ability_double_damage_10_percent_if_heavier: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(heavyAttack, conditions.chance(10)),
        apply: changeDamagePercent(100),
      },
      effect_emblem_halve_incoming_damage_10_percent_if_heavier: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, heavier, conditions.chance(10)),
        apply: changeDamagePercent(-50),
      },
      effect_skill_minimum_65_damage_if_heavier: minimum(65),
      effect_skill_minimum_95_damage_if_heavier: minimum(95),
      effect_skill_add_50_damage_if_heavier: skillDamageBonus(50, heavier),
      effect_skill_add_50_damage_if_strong_bleeding: skillDamageBonus(50, targetHasMark('mark_qiangliliuxie')),
      effect_skill_gain_20_rage_if_target_survives: onSkillHit(
        targets.ownerPet.apply(ops.addRage(20)),
        targets.skillTarget.condition((_, pets) => pets.some(pet => pet.isAlive)),
      ),
    })
  }
}
