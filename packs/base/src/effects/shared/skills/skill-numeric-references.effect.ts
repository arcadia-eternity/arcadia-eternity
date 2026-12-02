import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { above } from '../attributes/number-conditions'
import { ownerPetValues } from '../attributes/pet-values'
import { fieldHasMark, ownerHasMark } from '../marks/mark-queries'
import { skillCategory, skillElement } from './skill-queries'
// Reviewed native behavior; edit this TypeScript source directly.
import { actions, conditions, contexts, defineEffects, EffectTrigger, ops } from '@arcadia-eternity/battle/authoring'
@effectGroup({ id: 'skill-numeric-references.generated' })
export class SkillNumericReferencesGeneratedEffects {
  static build() {
    return defineEffects({
      effect_ability_physical_evasion_boost_5_percent: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.ownerIsSkillTarget, skillCategory('Physical')),
        apply: actions.sequence(contexts.skillUse.property('evasion').apply(ops.add(5))),
      },
      effect_ability_reduce_climax_skill_rage_cost_5: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, skillCategory('Climax')),
        apply: actions.sequence(contexts.skillUse.property('rage').apply(ops.add(-5))),
      },
      effect_emblem_reduce_5_rage_cost_in_field_chongqun: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(
          conditions.selfUsesSkill,
          above(contexts.skillUse.select(event => event.multihitResult).first(), 1),
          fieldHasMark('mark_global_chongqun'),
        ),
        apply: actions.sequence(contexts.skillUse.property('rage').apply(ops.add(-5))),
      },
      effect_emblem_reduce_light_climax_skill_rage_cost_5: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, skillElement('Light'), skillCategory('Climax')),
        apply: actions.sequence(contexts.skillUse.property('rage').apply(ops.add(-5))),
      },
      effect_skill_priority_plus_1: {
        triggers: [EffectTrigger.BeforeSort],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill),
        apply: actions.sequence(contexts.skillUse.property('priority').apply(ops.add(1))),
      },
      effect_skill_priority_plus_1_if_aideminyi: {
        triggers: [EffectTrigger.BeforeSort],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_aideminyi')),
        apply: actions.sequence(contexts.skillUse.property('priority').apply(ops.add(1))),
      },
      effect_skill_priority_plus_1_if_atk_over_500: {
        triggers: [EffectTrigger.BeforeSort],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, above(ownerPetValues.stat('atk'), 500)),
        apply: actions.sequence(contexts.skillUse.property('priority').apply(ops.add(1))),
      },
      effect_skill_priority_plus_2_if_has_mark_chaojipenti: {
        triggers: [EffectTrigger.BeforeSort],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_chaojipenti')),
        apply: actions.sequence(contexts.skillUse.property('priority').apply(ops.add(2))),
      },
    })
  }
}

export const generatedSkillNumericReferences = SkillNumericReferencesGeneratedEffects.build()
