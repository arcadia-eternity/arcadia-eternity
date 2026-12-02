import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { skillCategory } from './skill-queries'
// Reviewed native behavior; edit this TypeScript source directly.
import { actions, conditions, contexts, defineEffects, EffectTrigger, ops } from '@arcadia-eternity/battle/authoring'
@effectGroup({ id: 'skill-disabling.generated' })
export class SkillDisablingGeneratedEffects {
  static build() {
    return defineEffects({
      effect_mark_40probability_stun: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.sourceOwnsEvent, conditions.chance(40)),
        apply: actions.sequence(contexts.skillUse.apply(ops.disableContext())),
      },
      effect_mark_physical_stun: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.sourceOwnsEvent, skillCategory('Physical')),
        apply: actions.sequence(contexts.skillUse.apply(ops.disableContext())),
      },
      effect_mark_stun: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.sourceOwnsEvent,
        apply: actions.sequence(contexts.skillUse.apply(ops.disableContext())),
      },
      effect_mark_taunt: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.sourceOwnsEvent, skillCategory('Status')),
        apply: actions.sequence(contexts.skillUse.apply(ops.disableContext())),
      },
    })
  }
}

export const generatedSkillDisabling = SkillDisablingGeneratedEffects.build()
