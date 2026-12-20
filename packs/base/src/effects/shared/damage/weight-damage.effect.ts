import { conditions, defineEffects, EffectTrigger, targets } from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { changeDamageAmount } from './damage-actions'

/** Read computed weight when the action runs; do not capture an instance or install a binding. */
@effectGroup({ id: 'weight-damage' })
export class WeightDamageEffects {
  static build() {
    const selfWeight = targets.ownerPet.first().attribute('weight')
    const opponentWeight = targets.opponentActive.first().attribute('weight')
    return defineEffects({
      effect_mark_reduce_damage_with_weight: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        consumesStacks: 1,
        when: conditions.selfBeDamaged,
        apply: changeDamageAmount(selfWeight.map(weight => -weight)),
      },
      effect_skill_fixed_damage_by_weight: {
        tags: ['fixed-damage'],
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: changeDamageAmount(selfWeight),
      },
      effect_skill_damage_by_opponent_weight: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: changeDamageAmount(opponentWeight),
      },
    })
  }
}
