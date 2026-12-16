import {
  conditions,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { chanceToMarkOnHit, markOnHit } from '../apply-mark'
import { canBeSeeded } from '../status-targets'

export function buildOpponentHToL(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_opponent_heianwuzhi_1: markOnHit(targets.opponentActive, resolved.get('mark_heianwuzhi')!, {
      stack: 1,
    }),
    effect_skill_add_mark_opponent_hongbaoshi: markOnHit(targets.opponentActive, resolved.get('mark_hongbaoshi')!),
    effect_skill_add_mark_opponent_hunmi_10_percent: (() => {
      const parameters = {
        condition_1_1_percent: numberParam({ default: 10, markId: 'mark_hunmi', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_1_percent)),
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_hunmi')!)),
      }
    })(),
    effect_skill_add_mark_opponent_hunmi_5_percent: (() => {
      const parameters = {
        condition_1_1_percent: numberParam({ default: 5, markId: 'mark_hunmi', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_1_percent)),
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_hunmi')!)),
      }
    })(),
    effect_skill_add_mark_opponent_jiguang: markOnHit(targets.opponentActive, resolved.get('mark_jiguang')!),
    effect_skill_add_mark_opponent_jingshencuoluan: markOnHit(
      targets.opponentActive,
      resolved.get('mark_jingshencuoluan')!,
    ),
    effect_skill_add_mark_opponent_jisheng: markOnHit(
      targets.opponentActive.where(canBeSeeded),
      resolved.get('mark_jisheng')!,
    ),
    effect_skill_add_mark_opponent_jishengzhadan: markOnHit(
      targets.opponentActive,
      resolved.get('mark_jishengzhadan')!,
    ),
    effect_skill_add_mark_opponent_jueying: markOnHit(targets.opponentActive, resolved.get('mark_jueying')!),
    effect_skill_add_mark_opponent_kaowen: markOnHit(targets.opponentActive, resolved.get('mark_kaowen')!),
    effect_skill_add_mark_opponent_kongju_20_percent: chanceToMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_kongju')!,
      20,
    ),
    effect_skill_add_mark_opponent_kongjuzhinian: markOnHit(
      targets.opponentActive,
      resolved.get('mark_kongjuzhinian')!,
      { stack: 1 },
    ),
    effect_skill_add_mark_opponent_kuihuazhongzi: markOnHit(
      targets.opponentActive,
      resolved.get('mark_kuihuazhongzi')!,
    ),
    effect_skill_add_mark_opponent_lache_35: markOnHit(targets.opponentActive, resolved.get('mark_lache')!, {
      stack: 35,
    }),
    effect_skill_add_mark_opponent_lanbaoshi: markOnHit(targets.opponentActive, resolved.get('mark_lanbaoshi')!),
  })
}
