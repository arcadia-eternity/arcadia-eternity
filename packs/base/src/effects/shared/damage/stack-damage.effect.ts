import {
  checks,
  conditions,
  defineEffects,
  EffectTrigger,
  numberParam,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { ownerMarksById } from '../marks/mark-queries'
import { changeDamageAmount } from './damage-actions'
import { specialDamage } from './damage-conditions'

/** Explicit corrections to the source's reactive-object delta and premature skill-check trigger. */
@effectGroup({ id: 'stack-damage' })
export class StackDamageEffects {
  static build() {
    const damagePerStack = numberParam({ default: 30 })
    const inverseCurrent = ownerMarksById('mark_niliu')
    return defineEffects({
      effect_mark_special_damage_reduction_with_stack: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, specialDamage),
        apply: changeDamageAmount(
          targets.sourceMark
            .first()
            .attribute('stack')
            .map(stack => -stack),
        ),
      },
      effect_skill_add_damage_30_per_niliu: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        parameters: { damagePerStack },
        when: conditions.all(conditions.selfUsesSkill, inverseCurrent.condition(checks.exists())),
        apply: changeDamageAmount(
          values.combine(inverseCurrent.first().attribute('stack'), damagePerStack, (stack, amount) =>
            Math.floor(stack * amount),
          ),
        ),
      },
    })
  }
}
