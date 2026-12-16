import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { modifySkills } from '../skills/skill-modifiers'
// Reviewed native behavior; edit this TypeScript source directly.
import {
  defineEffects,
  EffectTrigger,
  targets,
  ops,
  actions,
  attributeModifierPoints,
} from '@arcadia-eternity/battle/authoring'
@effectGroup({ id: 'skill-contributions.generated' })
export class SkillContributionsGeneratedEffects {
  static build() {
    return defineEffects({
      effect_ability_add_self_skill_accuracy_5: modifySkills({}, 'accuracy', 'delta', 5),
      effect_ability_reduce_rage_cost_5: modifySkills({ exceptCategory: 'Climax' }, 'rage', 'delta', -5),
      effect_emblem_huashen_skill_rage_cost_reduce_5: modifySkills({ tag: 'huashen' }, 'rage', 'delta', -5),
      effect_emblem_no_rage_cost_for_fasi_skills: modifySkills({ tag: 'fasi' }, 'rage', 'override', 0),
      effect_emblem_reduce_light_skill_rage_cost_5: modifySkills(
        { element: 'Light', exceptCategory: 'Climax' },
        'rage',
        'delta',
        -5,
      ),
      effect_emblem_shahezhiguang_power_boost_10_percent: modifySkills(
        { baseId: 'skill_shahezhili' },
        'power',
        'percent',
        10,
      ),
      effect_emblem_ziwocuimian_priority_plus_1: modifySkills({ baseId: 'skill_ziwocuimian' }, 'priority', 'delta', 1),
      effect_mark_amplify_all_skill_power_2: {
        triggers: [EffectTrigger.OnMarkCreated],
        rebindOnOwnerTransfer: true,
        apply: targets.ownerPet.apply(ops.addSkillModifier({ exceptCategory: 'Status' }, 'power', 'percent', 100)),
      },
      effect_mark_amplify_electric_skill_70: {
        triggers: [EffectTrigger.OnMarkCreated],
        rebindOnOwnerTransfer: true,
        apply: targets.ownerPet.apply(
          ops.addSkillModifier({ element: 'Electric', exceptCategory: 'Status' }, 'power', 'percent', 70),
        ),
      },
      effect_mark_amplify_power_20x_stack: {
        triggers: [EffectTrigger.OnMarkCreated],
        priority: 0,
        when: () => true,
        apply: actions.sequence(
          targets.selfSkills
            .where(skill => (skill.category as string) !== 'Status')
            .apply(
              ops.bindSkillAttribute({
                key: 'action0_value_binding',
                attribute: 'power',
                operation: 'delta',
                value: targets.sourceMark
                  .first()
                  .capture({ key: 'source', scope: 'binding' })
                  .attribute('stack')
                  .follow({ key: 'stack' })
                  .map(stack => attributeModifierPoints(Math.floor(stack * 20))),
                stacking: 'append',
                lifetime: 'sourceMark',
                missing: 'detach',
              }),
            ),
        ),
      },
      effect_mark_anyingzhiguang_power_min_100: {
        triggers: [EffectTrigger.OnMarkCreated],
        priority: 0,
        when: () => true,
        apply: actions.sequence(
          targets.selfSkills
            .where(skill => (skill.category as string) !== 'Status')
            .where(skill => skill.power < 100)
            .apply(ops.addSkillAttributeModifier('power', 'override', 100, { lifetime: 'sourceMarkOrTargetSkill' })),
        ),
      },
      effect_mark_priority_add_1: {
        triggers: [EffectTrigger.OnMarkCreated],
        rebindOnOwnerTransfer: true,
        apply: targets.ownerPet.apply(ops.addSkillModifier({}, 'priority', 'delta', 1)),
      },
      effect_mark_priority_reduce_1: {
        triggers: [EffectTrigger.OnMarkCreated],
        rebindOnOwnerTransfer: true,
        apply: targets.ownerPet.apply(ops.addSkillModifier({}, 'priority', 'delta', -1)),
      },
      effect_skill_lock_rage_to_10: {
        triggers: [EffectTrigger.OnBattleStart],
        priority: 0,
        when: () => true,
        apply: actions.sequence(
          targets.sourceSkill.apply(
            ops.addSkillAttributeModifier('rage', 'override', 10, { lifetime: 'sourceMarkOrTargetSkill' }),
          ),
        ),
      },
    })
  }
}

export const generatedSkillContributions = SkillContributionsGeneratedEffects.build()
