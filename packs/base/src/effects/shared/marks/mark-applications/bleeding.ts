import {
  conditions,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { above } from '../../attributes/number-conditions'
import { opponentActiveValues, ownerPetValues } from '../../attributes/pet-values'
import { onSkillHit } from '../../skills/skill-events'
import { afterOpponentSkill } from '../../skills/skill-queries'
import { chanceToMarkOnHit, markOnHit } from '../apply-mark'
import { fieldHasMark, opponentHasMark, ownerHasMark, ownerMarksById } from '../mark-queries'

export function buildBleeding(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_opponent_liuxie: markOnHit(targets.opponentActive, resolved.get('mark_liuxie')!, {
      stack: 30,
    }),
    effect_skill_add_mark_opponent_liuxie_30_30_percent: chanceToMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_liuxie')!,
      30,
      { stack: 30 },
    ),
    effect_skill_add_mark_opponent_liuxie_30_if_max_hp_gt_opponent: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_liuxie')!, { stack: 30 })),
      above(ownerPetValues.maxHp, opponentActiveValues.maxHp),
    ),
    effect_skill_add_mark_opponent_liuxie_40_if_last: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_liuxie')!, { stack: 40 })),
      afterOpponentSkill,
    ),
    effect_skill_add_mark_opponent_liuxie_40_if_pofang: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_liuxie')!, { stack: 40 })),
      opponentHasMark('mark_pofang'),
    ),
    effect_skill_add_mark_opponent_liuxie_50_if_field_yemu: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_liuxie')!, { stack: 50 })),
      fieldHasMark('mark_global_yemu'),
    ),
    effect_skill_add_mark_opponent_liuxie_50_if_has_cuimian: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_liuxie')!, { stack: 50 })),
      opponentHasMark('mark_cuimian'),
    ),
    effect_skill_add_mark_opponent_liuxie_50_if_hp_above_half: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_liuxie')!, { stack: 50 })),
      above(ownerPetValues.hp, ownerPetValues.maxHpTimes(0.5)),
    ),
    effect_skill_add_mark_opponent_liuxie_60_hit_or_miss: {
      triggers: [EffectTrigger.OnHit, EffectTrigger.OnMiss],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_liuxie')!, { stack: 60 })),
    },
    effect_skill_add_mark_opponent_liuxie_with_zhongzinengliang: markOnHit(
      targets.opponentActive,
      resolved.get('mark_liuxie')!,
      {
        stack: 50,
        duration: ownerMarksById('mark_zhongzinengliang')
          .select(mark => mark.stack)
          .first()
          .map(n => n + 3),
      },
    ),
    effect_skill_add_mark_opponent_liuxue_60_if_chongqunlingyu: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_liuxie')!, { stack: 60 })),
      ownerHasMark('mark_chongqunlingyu'),
    ),
  })
}
