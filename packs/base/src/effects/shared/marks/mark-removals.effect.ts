import { ownerIsEvasionTarget } from '../skills/skill-queries'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { atLeast } from '../attributes/number-conditions'
import { damageHpLoss } from '../damage/damage-result'
import { onSkillHit } from '../skills/skill-events'
import { ownerHasMark, ownerMarksById } from './mark-queries'
// Reviewed native behavior; edit this TypeScript source directly.
import { actions, conditions, defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'
@effectGroup({ id: 'mark-removals.generated' })
export class MarkRemovalsGeneratedEffects {
  static build() {
    return defineEffects({
      effect_emblem_destroy_meihuo_onturnend: {
        triggers: [EffectTrigger.TurnEnd],
        priority: 0,
        when: conditions.all(ownerHasMark('mark_meihuo')),
        apply: actions.sequence(ownerMarksById('mark_meihuo').apply(ops.removeMark())),
      },
      effect_mark_onCritDamage_recovery: {
        triggers: [EffectTrigger.OnCritPostDamage],
        priority: 0,
        when: conditions.selfBeDamaged,
        apply: actions.sequence(targets.sourceMark.apply(ops.removeMark())),
      },
      effect_mark_onDamage_over100_recovery: {
        triggers: [EffectTrigger.PostDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, atLeast(damageHpLoss, 100)),
        apply: actions.sequence(targets.sourceMark.apply(ops.removeMark())),
      },
      effect_mark_onDamage_recovery: {
        triggers: [EffectTrigger.PostDamage],
        priority: 0,
        when: conditions.selfBeDamaged,
        apply: actions.sequence(targets.sourceMark.apply(ops.removeMark())),
      },
      effect_mark_remove_after_use_skill: onSkillHit(actions.sequence(targets.sourceMark.apply(ops.removeMark()))),
      effect_mark_yingfeng_destroy_on_hit_or_miss: {
        triggers: [EffectTrigger.OnHit, EffectTrigger.OnMiss],
        priority: -1,
        when: conditions.all(conditions.skillActorDiffersFromOwner, ownerIsEvasionTarget),
        apply: actions.sequence(targets.sourceMark.apply(ops.removeMark())),
      },
      effect_skill_clear_status: onSkillHit(
        actions.sequence(targets.ownerMarks.where(mark => mark.tags.includes('status')).apply(ops.removeMark())),
      ),
      effect_skill_clear_status_hit_or_miss: {
        triggers: [EffectTrigger.OnHit, EffectTrigger.OnMiss],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(targets.ownerMarks.where(mark => mark.tags.includes('status')).apply(ops.removeMark())),
      },
      effect_skill_clear_status_if_has_niliu: onSkillHit(
        actions.sequence(targets.ownerMarks.where(mark => mark.tags.includes('status')).apply(ops.removeMark())),
        ownerHasMark('mark_niliu'),
      ),
      effect_skill_consume_mark_huohuanzhixin: {
        triggers: [EffectTrigger.OnHit],
        priority: -1,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(ownerMarksById('mark_huohuanzhixin').apply(ops.removeMark())),
      },
      effect_skill_consume_mark_shuiliangbaohe: {
        triggers: [EffectTrigger.OnHit],
        priority: -1,
        when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shuiliangbaohe')),
        apply: actions.sequence(ownerMarksById('mark_shuiliangbaohe').apply(ops.removeMark())),
      },
      effect_skill_consume_mark_shuiliangchongzu: {
        triggers: [EffectTrigger.OnHit],
        priority: -1,
        when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shuiliangchongzu')),
        apply: actions.sequence(ownerMarksById('mark_shuiliangchongzu').apply(ops.removeMark())),
      },
      effect_skill_destroy_mark_zhongdu: onSkillHit(
        actions.sequence(ownerMarksById('mark_zhongdu').apply(ops.removeMark())),
      ),
    })
  }
}

export const generatedMarkRemovals = MarkRemovalsGeneratedEffects.build()
