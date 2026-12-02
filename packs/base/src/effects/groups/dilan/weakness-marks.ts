import { defineEffects, targets, type BaseMark } from '@arcadia-eternity/battle/authoring'
import { markOnHit } from '../../shared/marks/apply-mark'

export function buildWeaknessMarks(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_opponent_ruodian: markOnHit(targets.opponentActive, resolved.get('mark_ruodianjihao')!, {
      stack: 1,
    }),
    effect_skill_add_mark_opponent_ruodian_2: markOnHit(targets.opponentActive, resolved.get('mark_ruodianjihao')!, {
      stack: 2,
    }),
  })
}
