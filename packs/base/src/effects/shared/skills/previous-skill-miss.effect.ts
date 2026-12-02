import { conditions, defineEffects, EffectTrigger } from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'

import { previousMiss } from './previous-miss'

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
