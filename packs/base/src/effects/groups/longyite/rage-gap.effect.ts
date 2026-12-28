import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { above, below } from '../../shared/attributes/number-conditions'
import { criticalDamage, nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck, onSkillHit } from '../../shared/skills/skill-events'

@effectGroup({ id: 'dragon-rage-gap' })
export class RageGap {
  static build() {
    const own = targets.ownerPet.select(pet => pet.currentRage).first()
    const other = targets.skillTarget.select(pet => pet.currentRage).first()
    const gap = values.combine(own, other, (left, right) => Math.abs(left - right))
    const crit = contexts.skillUse.apply(ops.addCritRate(20))
    return defineEffects({
      effect_ability_gain_20_crit_rate_if_rage_higher: afterSkillCheck(
        crit,
        above(own, targets.opponentActive.select(pet => pet.currentRage).first()),
      ),
      effect_emblem_gain_30_rage_on_switch_in: {
        triggers: [EffectTrigger.OnOwnerSwitchIn],
        apply: targets.ownerPet.apply(ops.addRage(30)),
      },
      effect_skill_reduce_rage_20_if_target_above_50: onSkillHit(
        targets.skillTarget.apply(ops.reduceRage(20)),
        above(other, 50),
      ),
      effect_skill_add_20_crit_rate: afterSkillCheck(crit),
      effect_skill_heal_50_on_critical_hit: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, criticalDamage),
        apply: targets.ownerPet.apply(ops.heal(50)),
      },
      effect_skill_add_power_equal_to_rage_gap: addSkillPower(gap),
      effect_skill_add_damage_equal_to_rage_gap: skillDamageBonus(gap),
      effect_skill_gain_20_rage_if_target_below_50: onSkillHit(
        targets.ownerPet.apply(ops.addRage(20)),
        below(other, 50),
      ),
    })
  }
}
