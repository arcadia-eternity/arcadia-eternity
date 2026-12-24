import {
  conditions,
  defineEffectState,
  defineEffects,
  EffectTrigger,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { consecutiveUses } from './consecutive-uses'

const lastAttempt = defineEffectState({ id: 'base:last-copied-attempt', type: 'string', default: '' })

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
          // The copy slot observes the attempt before its prototype changes at AfterUseSkillCheck.
          if (skill.effects.some(effect => effect.id === 'effect_skill_change_to_used_skill')) {
            const id = ctx.parent.skill.baseId
            ctx.ops.setEffectState(consecutiveUses, ctx.getEffectState(lastAttempt) === id ? previous + 1 : 1)
            ctx.ops.setEffectState(lastAttempt, id)
            return
          }
          if (skill.baseId === ctx.parent.skill.baseId) ctx.ops.setEffectState(consecutiveUses, previous + 1)
          else if (previous > 0) ctx.ops.setEffectState(consecutiveUses, 0)
        },
      },
    })
  }
}
