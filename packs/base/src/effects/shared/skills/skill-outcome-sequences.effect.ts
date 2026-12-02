import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { opponentHasMark, ownerHasMark, ownerMarksById, targetMarksById } from '../marks/mark-queries'
import { afterSkillCheck } from './skill-events'
import { skillElement } from './skill-queries'
// Reviewed native behavior; edit this TypeScript source directly.
import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type EffectFrame,
} from '@arcadia-eternity/battle/authoring'
@effectGroup({ id: 'skill-outcome-sequences.generated' })
export class SkillOutcomeSequencesGeneratedEffects {
  static build() {
    return defineEffects({
      effect_emblem_add_crit_rate_5_percent_if_has_shuiwenzhenji: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.sourceOwnsEvent, ownerHasMark('mark_shuiwenzhenji')),
        apply: actions.sequence(contexts.skillUse.apply(ops.addCritRate(5))),
      },
      effect_mark_amplify_next_damage_skill_power_with_stack: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        priority: 0,
        when: conditions.all(
          conditions.sourceOwnsEvent,
          contexts.skillUse.condition((_ctx, events) => events[0]?.category !== 'Status'),
        ),
        apply: actions.sequence(
          contexts.skillUse.apply(ops.amplifyPower(targets.sourceMark.select(mark => 1 + mark.stack / 100).first())),
          targets.sourceMark.apply(ops.removeMark()),
        ),
      },
      effect_mark_amplify_next_electric_skill: afterSkillCheck(
        actions.sequence(contexts.skillUse.apply(ops.amplifyPower(2)), targets.sourceMark.apply(ops.removeMark())),
        skillElement('Electric'),
      ),
      effect_mark_next_attack_damage_increase_50_percent_sure_hit: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        priority: 0,
        consumesStacks: 1,
        when: conditions.all(
          conditions.sourceOwnsEvent,
          contexts.skillUse.condition((_ctx, events) => events[0]?.category !== 'Status'),
        ),
        apply: actions.sequence(
          contexts.skillUse.apply(ops.amplifyPower(1.5)),
          contexts.skillUse.apply(ops.setSureHit(1)),
        ),
      },
      effect_mark_next_non_status_skill_sure_crit: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        priority: 0,
        consumesStacks: 1,
        when: conditions.all(
          conditions.sourceOwnsEvent,
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_ctx, events) => events[0]?.skill.category !== 'Status'),
        ),
        apply: actions.sequence(contexts.skillUse.apply(ops.setSureCrit(1))),
      },
      effect_mark_reduce_accuracy_next_skill_with_stack: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.sourceOwnsEvent,
        apply: actions.sequence(
          contexts.skillUse.apply(
            ops.addAccuracy(
              targets.sourceMark
                .select(mark => mark.stack)
                .all()
                .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? -1 : 0)))),
            ),
          ),
          targets.sourceMark.apply(ops.removeMark()),
        ),
      },
      effect_skill_add_power_10_consume_shazhidanke: afterSkillCheck(
        actions.sequence(
          contexts.skillUse.apply(ops.addPower(10)),
          ownerMarksById('mark_shazhidanke').apply(ops.consumeStacks(1)),
        ),
        ownerHasMark('mark_shazhidanke'),
      ),
      effect_skill_add_power_50_consume_heianwuzhi: afterSkillCheck(
        actions.sequence(
          contexts.skillUse.apply(ops.addPower(50)),
          targetMarksById('mark_heianwuzhi').apply(ops.consumeStacks(1)),
        ),
        (ctx: EffectFrame) => {
          const left = ctx.read(
            targetMarksById('mark_heianwuzhi')
              .select(mark => mark.stack)
              .all(),
          )
          const right = 0
          return right !== undefined && left.some(value => value > right)
        },
      ),
      effect_skill_consume_dongqifuti_sure_crit: afterSkillCheck(
        actions.sequence(
          contexts.skillUse.apply(ops.setSureCrit(0)),
          targetMarksById('mark_dongqifuti').apply(ops.removeMark()),
        ),
        ownerHasMark('mark_dongqifuti'),
      ),
      effect_skill_consume_heimowuzhi_2_sure_crit: afterSkillCheck(
        actions.sequence(
          targetMarksById('mark_heianwuzhi').apply(ops.consumeStacks(2)),
          contexts.skillUse.apply(ops.setSureCrit(1)),
        ),
        opponentHasMark('mark_heianwuzhi'),
        (ctx: EffectFrame) => {
          const left = ctx.read(
            targetMarksById('mark_heianwuzhi')
              .select(mark => mark.stack)
              .all(),
          )
          const right = 1
          return right !== undefined && left.some(value => value > right)
        },
      ),
      effect_skill_consume_huanxiang_set_sure_hit: afterSkillCheck(
        actions.sequence(
          ownerMarksById('mark_huanxiang').apply(ops.consumeStacks(1)),
          contexts.skillUse.apply(ops.setSureHit(99)),
        ),
        ownerHasMark('mark_huanxiang'),
      ),
      effect_skill_sure_hit_consume_shazhidanke: afterSkillCheck(
        actions.sequence(
          contexts.skillUse.apply(ops.setSureHit(2)),
          ownerMarksById('mark_shazhidanke').apply(ops.consumeStacks(1)),
        ),
        ownerHasMark('mark_shazhidanke'),
      ),
    })
  }
}

export const generatedSkillOutcomeSequences = SkillOutcomeSequencesGeneratedEffects.build()
