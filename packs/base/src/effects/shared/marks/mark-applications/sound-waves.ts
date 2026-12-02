import { defineEffects, targets, type BaseMark } from '@arcadia-eternity/battle/authoring'
import { stackedMarkOnHit } from '../apply-mark'

export function buildSoundWaves(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_opponent_yinbo_10: stackedMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_yinbo')!,
      10,
      'skill_effect_yinbo_stack',
    ),
    effect_skill_add_mark_opponent_yinbo_30: stackedMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_yinbo')!,
      30,
      'skill_effect_yinbo_stack',
    ),
    effect_skill_add_mark_opponent_yinbo_35: stackedMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_yinbo')!,
      35,
      'skill_effect_yinbo_stack',
    ),
    effect_skill_add_mark_opponent_yinbo_40: stackedMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_yinbo')!,
      40,
      'skill_effect_yinbo_stack',
    ),
    effect_skill_add_mark_opponent_yinbo_45: stackedMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_yinbo')!,
      45,
      'skill_effect_yinbo_stack',
    ),
  })
}
