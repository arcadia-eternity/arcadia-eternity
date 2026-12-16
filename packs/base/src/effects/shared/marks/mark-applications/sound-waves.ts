import { onSkillHit } from '../../skills/skill-events'
import { combineMultihitPower } from '../../skills/skill-queries'
import { defineEffects, numberParam, ops, targets, values, type BaseMark } from '@arcadia-eternity/battle/authoring'
import { stackedMarkOnHit } from '../apply-mark'

export function buildSoundWaves(resolved: ReadonlyMap<string, BaseMark>) {
  const wave = resolved.get('mark_yinbo')!
  const options = { markId: wave.id, tags: ['skill_effect_stack', 'skill_effect_yinbo_stack'] }
  const stack = numberParam({ default: 10, ...options })
  const combinedStack = numberParam({ default: 50, ...options })
  return defineEffects({
    effect_skill_add_mark_opponent_yinbo_10: {
      ...onSkillHit(
        targets.opponentActive.apply(
          ops.addMark(wave, {
            stack: values.choose(combineMultihitPower, combinedStack, stack),
          }),
        ),
      ),
      parameters: { stack, combinedStack },
    },
    effect_skill_add_mark_opponent_yinbo_30: stackedMarkOnHit(
      targets.opponentActive,
      wave,
      30,
      'skill_effect_yinbo_stack',
    ),
    effect_skill_add_mark_opponent_yinbo_35: stackedMarkOnHit(
      targets.opponentActive,
      wave,
      35,
      'skill_effect_yinbo_stack',
    ),
    effect_skill_add_mark_opponent_yinbo_40: stackedMarkOnHit(
      targets.opponentActive,
      wave,
      40,
      'skill_effect_yinbo_stack',
    ),
    effect_skill_add_mark_opponent_yinbo_45: stackedMarkOnHit(
      targets.opponentActive,
      wave,
      45,
      'skill_effect_yinbo_stack',
    ),
  })
}
