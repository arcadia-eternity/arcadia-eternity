import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { above } from '../attributes/number-conditions'
import { ownerPetValues } from '../attributes/pet-values'
import { applyingMark } from '../marks/mark-queries'
// Reviewed native behavior; edit this TypeScript source directly.
import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
@effectGroup({ id: 'event-cancellation.generated' })
export class EventCancellationGeneratedEffects {
  static build() {
    return defineEffects({
      effect_ability_immune_exceptional_if_rage_gt_50: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        priority: 0,
        when: conditions.all(
          conditions.ownerReceivesMark,
          above(targets.selfPlayer.select(player => player.currentRage).first(), 50),
          contexts.addMark.condition((_ctx, events) => events.some(event => event.baseMark.tags[0] === 'exceptional')),
        ),
        apply: actions.sequence(contexts.addMark.apply(ops.disableContext())),
      },
      effect_ability_shenguang_immune_status_above_half_hp: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        priority: 0,
        when: conditions.all(
          conditions.ownerReceivesMark,
          contexts.addMark.condition((_ctx, events) => events.some(event => event.baseMark.tags[0] === 'status')),
          above(ownerPetValues.hp, ownerPetValues.maxHpDividedBy(2)),
        ),
        apply: actions.sequence(contexts.addMark.apply(ops.disableContext())),
      },
      effect_emblem_anying_immune_fear_early_wake: {
        triggers: [EffectTrigger.BeforeEffect],
        priority: 0,
        when: conditions.all(
          conditions.damageTargetBelongsToOtherPlayer,
          contexts.effect.condition((_ctx, events) =>
            events.some(event => event.effect?.id === 'effect_mark_onDamage_over100_recovery'),
          ),
        ),
        apply: actions.sequence(contexts.effect.apply(ops.disableContext())),
      },
      effect_emblem_immune_mark_haipa: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        priority: 0,
        when: conditions.all(conditions.ownerReceivesMark, applyingMark('mark_haipa')),
        apply: actions.sequence(contexts.addMark.apply(ops.disableContext())),
      },
      effect_emblem_immune_mark_zhixi: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        priority: 0,
        when: conditions.all(conditions.ownerAddsMark, applyingMark('mark_zhixi')),
        apply: actions.sequence(contexts.addMark.apply(ops.disableContext())),
      },
      effect_mark_disabled_xingzhili_effect: {
        triggers: [EffectTrigger.BeforeEffect],
        priority: 0,
        when: conditions.all(
          conditions.sourceOwnsEvent,
          contexts.effect.condition((_ctx, events) => events.some(event => event.effect?.tags[0] === 'xingzhili')),
        ),
        apply: actions.sequence(contexts.effect.apply(ops.disableContext())),
      },
      effect_mark_immune_exceptional: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        priority: 0,
        when: conditions.all(
          conditions.ownerReceivesMark,
          contexts.addMark.condition((_ctx, events) => events.some(event => event.baseMark.tags[0] === 'exceptional')),
        ),
        apply: actions.sequence(contexts.addMark.apply(ops.disableContext())),
      },
      effect_mark_immune_stage_debuff: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        priority: 0,
        when: conditions.all(
          conditions.ownerReceivesMark,
          conditions.any(
            conditions.statStageChange('atk', 'down'),
            conditions.statStageChange('def', 'down'),
            conditions.statStageChange('spa', 'down'),
            conditions.statStageChange('spd', 'down'),
            conditions.statStageChange('spe', 'down'),
          ),
        ),
        apply: actions.sequence(contexts.addMark.apply(ops.disableContext())),
      },
      effect_mark_immune_status: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        priority: 0,
        when: conditions.all(
          conditions.ownerReceivesMark,
          contexts.addMark.condition((_ctx, events) => events.some(event => event.baseMark.tags[0] === 'status')),
        ),
        apply: actions.sequence(contexts.addMark.apply(ops.disableContext())),
      },
      effect_mark_immune_zhongdu: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        priority: 0,
        when: conditions.all(conditions.ownerReceivesMark, applyingMark('mark_zhongdu')),
        apply: actions.sequence(contexts.addMark.apply(ops.disableContext())),
      },
    })
  }
}

export const generatedEventCancellation = EventCancellationGeneratedEffects.build()
