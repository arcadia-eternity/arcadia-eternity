import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type BaseMark,
  values,
} from '@arcadia-eternity/battle/authoring'
import { opponentHasMark, ownerHasMark, ownerMarksById, targetMarksById } from '../../marks/mark-queries'
import { opponentCanBeFrostbitten } from '../../marks/status-targets'
import { afterSkillCheck, onSkillHit } from '../../skills/skill-events'

export function buildSkillConsumption(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_multihit_1_consume_shazhidanke: {
      triggers: [EffectTrigger.BeforeMultiHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shazhidanke')),
      apply: actions.sequence(
        contexts.skillUse.apply(ops.addMultihitResult(1)),
        ownerMarksById('mark_shazhidanke').apply(ops.consumeStacks(1)),
      ),
    },
    effect_skill_consume_huanxiang_add_mark_opponent_dongshang: onSkillHit(
      actions.sequence(
        ownerMarksById('mark_huanxiang').apply(ops.consumeStacks(1)),
        targets.opponentActive.apply(ops.addMark(resolved.get('mark_dongshang')!)),
      ),
      ownerHasMark('mark_huanxiang'),
      opponentCanBeFrostbitten,
    ),
    effect_skill_consume_huanxiang_multihit_2: {
      triggers: [EffectTrigger.BeforeMultiHit],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_huanxiang')),
      apply: actions.sequence(
        contexts.skillUse.apply(ops.addMultihitResult(1)),
        ownerMarksById('mark_huanxiang').apply(ops.consumeStacks(1)),
      ),
    },
    effect_skill_consume_huanxiang_multihit_4_to_5: afterSkillCheck(
      actions.sequence(
        contexts.skillUse.apply(ops.setMultihit(values.randomInt(4, 5))),
        ownerMarksById('mark_huanxiang').apply(ops.consumeStacks(1)),
      ),
      ownerHasMark('mark_huanxiang'),
    ),
    effect_skill_consume_maidijinzhen_add_jinzhenfenmo: onSkillHit(
      actions.sequence(
        targetMarksById('mark_maidijinzhen').apply(ops.consumeStacks(1)),
        targets.opponentActive.apply(ops.addMark(resolved.get('mark_jinzhenfenmo')!)),
      ),
      opponentHasMark('mark_maidijinzhen'),
    ),
    effect_skill_consume_maimaijinzhen_add_liuxie_50: onSkillHit(
      actions.sequence(
        targetMarksById('mark_maimaijinzhen').apply(ops.consumeStacks(1)),
        targets.opponentActive.apply(ops.addMark(resolved.get('mark_liuxie')!, { stack: 50 })),
      ),
      opponentHasMark('mark_maimaijinzhen'),
    ),
    effect_skill_consume_maimaijinzhen_add_maidijinzhen: onSkillHit(
      actions.sequence(
        targetMarksById('mark_maimaijinzhen').apply(ops.consumeStacks(1)),
        targets.opponentActive.apply(ops.addMark(resolved.get('mark_maidijinzhen')!)),
      ),
      opponentHasMark('mark_maimaijinzhen'),
    ),
    effect_skill_consume_maimaijinzhen_heal_self_50: onSkillHit(
      actions.sequence(
        targetMarksById('mark_maimaijinzhen').apply(ops.consumeStacks(1)),
        targets.ownerPet.apply(ops.addMark(resolved.get('mark_huifu_50_per_turn')!, { duration: 5 })),
      ),
      opponentHasMark('mark_maimaijinzhen'),
    ),
    effect_skill_consume_opponent_yinbo_add_yinbopingzhang: onSkillHit(
      actions.sequence(
        targets.ownerPet.apply(
          ops.addMark(resolved.get('mark_yinbopingzhang')!, {
            stack: targetMarksById('mark_yinbo')
              .select(mark => mark.stack)
              .first(),
          }),
        ),
        targetMarksById('mark_yinbo').apply(ops.removeMark()),
      ),
      opponentHasMark('mark_yinbo'),
    ),
    effect_skill_consume_opponent_yinbo_add_zaoyin: onSkillHit(
      actions.sequence(
        targets.opponentActive.apply(
          ops.addMark(resolved.get('mark_zaoyin')!, {
            stack: targetMarksById('mark_yinbo')
              .select(mark => mark.stack)
              .first(),
          }),
        ),
        targetMarksById('mark_yinbo').apply(ops.removeMark()),
      ),
      opponentHasMark('mark_yinbo'),
    ),
    effect_skill_priority_plus_1_consume_shazhidanke: {
      triggers: [EffectTrigger.BeforeSort],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shazhidanke')),
      apply: actions.sequence(
        contexts.skillUse.property('priority').apply(ops.add(1)),
        ownerMarksById('mark_shazhidanke').apply(ops.consumeStacks(1)),
      ),
    },
  })
}
