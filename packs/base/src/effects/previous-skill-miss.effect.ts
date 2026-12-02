import { conditions, defineEffects, defineEffectState, EffectTrigger } from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'

/** Empty before the first completed use and after a hit. Each equipped reader has its own copy. */
export const previousMiss = defineEffectState({ id: 'base:previous-missed-skill', type: 'string', default: '' })

@effectGroup({ id: 'previous-skill-miss' })
export class PreviousSkillMissEffects {
  static build() {
    return defineEffects({
      effect_skill_record_previous_missed_skill: {
        triggers: [EffectTrigger.AfterSkillHits],
        when: conditions.ownerUsesSkill,
        apply: ctx => {
          const missed = ctx.parent.hitResult ? '' : ctx.parent.skill.baseId
          ctx.ops.setEffectState(previousMiss, missed)
        },
      },
    })
  }
}
