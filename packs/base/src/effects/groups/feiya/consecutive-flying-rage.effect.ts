import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { Element } from '@arcadia-eternity/const'
import {
  EffectTrigger,
  actions,
  compileEffect,
  conditions,
  defineEffectState,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'

@effectGroup({ id: 'consecutive-flying-rage' })
export class ConsecutiveFlyingRageEffects {
  static build() {
    const rage = numberParam({ default: 20 })
    const lastUseWasFlying = defineEffectState({
      id: 'base:feixiang-last-use-was-flying',
      type: 'boolean',
      default: false,
    })
    const awardRage = targets.ownerPet.apply(ops.addRage(rage))
    return compileEffect({
      id: 'effect_ability_add_20_rage_when_use_fly_skill_twice',
      triggers: [EffectTrigger.OnHit, EffectTrigger.SkillUseEnd],
      priority: 0,
      parameters: { rage },
      when: ctx =>
        conditions.selfUsesSkill(ctx) &&
        (ctx.trigger === EffectTrigger.SkillUseEnd ||
          (ctx.parent.element === Element.Flying && ctx.getEffectState(lastUseWasFlying))),
      apply: actions.choose<EffectTrigger.SkillUseEnd | EffectTrigger.OnHit>(
        ctx => ctx.trigger === EffectTrigger.SkillUseEnd,
        ctx => ctx.ops.setEffectState(lastUseWasFlying, ctx.parent.element === Element.Flying),
        awardRage,
      ),
    })
  }
}
