import { conditions, defineEffects, EffectTrigger, targets } from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { consecutiveUses } from './consecutive-uses'

@effectGroup({ id: 'record-consecutive-uses' })
export class RecordConsecutiveUses {
  static build() {
    return defineEffects({
      effect_skill_record_consecutive_attempts: {
        triggers: [EffectTrigger.OnSkillAttempt],
        when: conditions.ownerUsesSkill,
        apply: ctx => {
          const skill = ctx.read(targets.sourceSkill.first())
          if (!skill) return
          const previous = ctx.getEffectState(consecutiveUses)
          if (skill.baseId === ctx.parent.skill.baseId) ctx.ops.setEffectState(consecutiveUses, previous + 1)
          else if (previous > 0) ctx.ops.setEffectState(consecutiveUses, 0)
        },
      },
    })
  }
}
