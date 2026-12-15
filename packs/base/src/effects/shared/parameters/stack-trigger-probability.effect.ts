import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'

@effectGroup({ id: 'stack-trigger-probability' })
export class StackTriggerProbabilityEffects {
  static build() {
    const source = targets.sourceMark.first()
    return defineEffects({
      effect_mark_increase_skill_trigger_rate_with_stack: {
        operations: [{ operation: 'addTaggedParameterModifier', target: 'self' }],
        triggers: [EffectTrigger.OnMarkCreated, EffectTrigger.OnStack, EffectTrigger.OnConsumeStack],
        apply: ctx => {
          const mark = ctx.read(source)
          if (!mark) return
          let delta = mark.stack
          if (ctx.trigger === EffectTrigger.OnStack) {
            if (ctx.parent.existingMark !== mark) return
            delta = ctx.parent.stackChange
          } else if (ctx.trigger === EffectTrigger.OnConsumeStack) {
            if (ctx.parent.mark !== mark) return
            delta = -ctx.parent.actualAmount
          }
          if (delta)
            targets.ownerPet.apply(ops.addTaggedParameterModifier('skill_effect_probability', 'delta', delta))(ctx)
        },
      },
    })
  }
}
