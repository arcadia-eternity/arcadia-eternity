import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { airReserves, hasAir } from '../../groups/anke/air'
import { opponentHasMark, ownerHasMark, ownerMarksById, targetMarksById } from './mark-queries'
// Reviewed native behavior; edit this TypeScript source directly.
import { actions, conditions, defineEffects, EffectTrigger, ops } from '@arcadia-eternity/battle/authoring'
@effectGroup({ id: 'mark-consumption.generated' })
export class MarkConsumptionGeneratedEffects {
  static build() {
    return defineEffects({
      effect_skill_consume_all_kongqichuliang: {
        triggers: [EffectTrigger.OnHit],
        priority: -50,
        when: conditions.all(conditions.selfUsesSkill, hasAir),
        apply: actions.sequence(airReserves.apply(ops.consumeStacks(100))),
      },
      effect_skill_consume_all_opponent_manxingduyao: {
        triggers: [EffectTrigger.OnHit],
        priority: -50,
        when: () => true,
        apply: actions.sequence(targetMarksById('mark_manxingduyao').apply(ops.consumeStacks(10))),
      },
      effect_skill_consume_all_zengzhong: {
        triggers: [EffectTrigger.OnHit],
        priority: -50,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(ownerMarksById('mark_zengzhong').apply(ops.consumeStacks(2))),
      },
      effect_skill_consume_all_zhongzinengliang: {
        triggers: [EffectTrigger.OnHit],
        priority: -50,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(ownerMarksById('mark_zhongzinengliang').apply(ops.consumeStacks(4))),
      },
      effect_skill_consume_ruodian: {
        triggers: [EffectTrigger.OnHit],
        priority: -50,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(targetMarksById('mark_ruodianjihao').apply(ops.consumeStacks(2))),
      },
      effect_skill_consume_shuiwenzhenji: {
        triggers: [EffectTrigger.OnHit],
        priority: -50,
        when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shuiwenzhenji')),
        apply: actions.sequence(ownerMarksById('mark_shuiwenzhenji').apply(ops.consumeStacks(1))),
      },
      effect_skill_consume_xinzhiyinji_multihit_consume: {
        triggers: [EffectTrigger.OnHit],
        priority: -50,
        when: conditions.all(conditions.selfUsesSkill, opponentHasMark('mark_xinzhiyinji')),
        apply: actions.sequence(targetMarksById('mark_xinzhiyinji').apply(ops.consumeStacks(1))),
      },
    })
  }
}

export const generatedMarkConsumption = MarkConsumptionGeneratedEffects.build()
