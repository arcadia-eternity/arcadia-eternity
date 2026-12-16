import {
  conditions,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { repeatedUse } from '../../skills/consecutive-uses'
import { onSkillHit } from '../../skills/skill-events'
import { chanceToMarkOnHit, markOnHit } from '../apply-mark'
import { opponentCanBeFrostbitten } from '../status-targets'

export function buildOpponentAToG(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_opponent_anhunqu: markOnHit(targets.opponentActive, resolved.get('mark_anhunqu')!),
    effect_skill_add_mark_opponent_bingdong_10_percent: chanceToMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_bingdong')!,
      10,
    ),
    effect_skill_add_mark_opponent_bingdong_40_percent: chanceToMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_bingdong')!,
      40,
      undefined,
      ['effect_skill_add_mark_opponent_bingdong_40_percent.bingdong_probability'],
    ),
    effect_skill_add_mark_opponent_bingningzhiqi: markOnHit(
      targets.opponentActive,
      resolved.get('mark_bingningzhiqi')!,
      { stack: 1 },
    ),
    effect_skill_add_mark_opponent_bingshuangzhixing: markOnHit(
      targets.opponentActive,
      resolved.get('mark_bingshuangzhixing')!,
      { stack: 60 },
    ),
    effect_skill_add_mark_opponent_chenmo: markOnHit(targets.opponentActive, resolved.get('mark_chenmo')!),
    effect_skill_add_mark_opponent_chongzhuangzhenci: markOnHit(
      targets.opponentActive,
      resolved.get('mark_chongzhuangzhenci')!,
    ),
    effect_skill_add_mark_opponent_cuimian: markOnHit(targets.opponentActive, resolved.get('mark_cuimian')!),
    effect_skill_add_mark_opponent_dongshang_10_percent: (() => {
      const parameters = {
        condition_1_1_percent: numberParam({
          default: 10,
          markId: 'mark_dongshang',
          tags: ['skill_effect_probability'],
        }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_1_percent)),
          opponentCanBeFrostbitten,
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_dongshang')!)),
      }
    })(),
    effect_skill_add_mark_opponent_dongshang_when_reused: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_dongshang')!)),
      conditions.all(conditions.ownerUsesSkill, repeatedUse),
      opponentCanBeFrostbitten,
    ),
    effect_skill_add_mark_opponent_guanghuizhiying: markOnHit(
      targets.opponentActive,
      resolved.get('mark_guanghuizhiying')!,
    ),
  })
}
