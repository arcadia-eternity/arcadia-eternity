import { defineEffects, ops, targets, type BaseMark } from '@arcadia-eternity/battle/authoring'
import { onSkillHit } from '../../skills/skill-events'
import { afterOpponentSkill } from '../../skills/skill-queries'
import { chanceToMarkOnHit, markOnHit, stackedMarkOnHit } from '../apply-mark'
import { opponentHasMark, ownerHasMark } from '../mark-queries'

export function buildOpponentMarksAndAccuracy(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_opponent_maimaijinzhen: markOnHit(
      targets.opponentActive,
      resolved.get('mark_maimaijinzhen')!,
    ),
    effect_skill_add_mark_opponent_manxingduyao_1_stack: markOnHit(
      targets.opponentActive,
      resolved.get('mark_manxingduyao')!,
      { stack: 1 },
    ),
    effect_skill_add_mark_opponent_manxingduyao_5_stack: markOnHit(
      targets.opponentActive,
      resolved.get('mark_manxingduyao')!,
      { stack: 5 },
    ),
    effect_skill_add_mark_opponent_manxingduyao_70_percent: chanceToMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_manxingduyao')!,
      70,
      { stack: 1 },
    ),
    effect_skill_add_mark_opponent_mihuo: markOnHit(targets.opponentActive, resolved.get('mark_mihuo')!),
    effect_skill_add_mark_opponent_mingzhongxiajiang_15: stackedMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_mingzhongxiajiang')!,
      15,
      'skill_effect_mingzhongxiajiang_stack',
    ),
    effect_skill_add_mark_opponent_mingzhongxiajiang_15_if_has_jinbao: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_mingzhongxiajiang')!, { stack: 15 })),
      ownerHasMark('mark_jinbao'),
    ),
    effect_skill_add_mark_opponent_mingzhongxiajiang_15_if_opponent_has_kaowen_and_last: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_mingzhongxiajiang')!, { stack: 15 })),
      opponentHasMark('mark_kaowen'),
      afterOpponentSkill,
    ),
    effect_skill_add_mark_opponent_mingzhongxiajiang_25: stackedMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_mingzhongxiajiang')!,
      25,
      'skill_effect_mingzhongxiajiang_stack',
    ),
    effect_skill_add_mark_opponent_mingzhongxiajiang_5: stackedMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_mingzhongxiajiang')!,
      5,
      'skill_effect_mingzhongxiajiang_stack',
    ),
  })
}
