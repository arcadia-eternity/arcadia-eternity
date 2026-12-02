import { defineEffects, targets, type BaseMark } from '@arcadia-eternity/battle/authoring'
import { markOnHit } from '../apply-mark'

export function buildDefenseBreak(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_opponent_pofang_50: markOnHit(targets.opponentActive, resolved.get('mark_pofang')!, {
      stack: 50,
    }),
  })
}
