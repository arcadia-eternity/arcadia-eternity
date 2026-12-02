import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { above } from '../attributes/number-conditions'
import { damageHpLoss } from '../damage/damage-result'
// Reviewed native behavior; edit this TypeScript source directly.
import { actions, conditions, defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'
@effectGroup({ id: 'mark-stack-gains.generated' })
export class MarkStackGainsGeneratedEffects {
  static build() {
    return defineEffects({
      effect_mark_add_stack_on_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        priority: 0,
        when: conditions.ownerIsActive,
        apply: actions.sequence(targets.sourceMark.apply(ops.addStacks(1))),
      },
      effect_mark_stack_mark_with_damage: {
        triggers: [EffectTrigger.OnDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, above(damageHpLoss, 0)),
        apply: actions.sequence(targets.sourceMark.apply(ops.addStacks(damageHpLoss.map(n => Math.floor(n * 0.5))))),
      },
    })
  }
}

export const generatedMarkStackGains = MarkStackGainsGeneratedEffects.build()
