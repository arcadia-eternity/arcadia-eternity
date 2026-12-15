import {
  conditions,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { below } from '../../attributes/number-conditions'
import { damageHpLoss } from '../../damage/damage-result'
import { onSkillHit } from '../../skills/skill-events'
import { afterOpponentSkill } from '../../skills/skill-queries'
import { chanceToMarkOnHit, markOnHit } from '../apply-mark'
import { opponentHasMark } from '../mark-queries'

export function buildOpponentMarks(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_opponent_shadu: markOnHit(targets.opponentActive, resolved.get('mark_shadu')!),
    effect_skill_add_mark_opponent_shaduhongxue: markOnHit(targets.opponentActive, resolved.get('mark_shaduhongxue')!),
    effect_skill_add_mark_opponent_shanguangboji: markOnHit(
      targets.opponentActive,
      resolved.get('mark_shanguangboji')!,
    ),
    effect_skill_add_mark_opponent_shihua: markOnHit(targets.opponentActive, resolved.get('mark_shihua')!),
    effect_skill_add_mark_opponent_shiming_if_first: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_shiming')!)),
      conditions.firstSkillThisTurn,
    ),
    effect_skill_add_mark_opponent_shoudaoshanghaizengjia_50_if_opponent_has_kaowen: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_shoudaoshanghaizengjia')!, { stack: 50 })),
      opponentHasMark('mark_kaowen'),
    ),
    effect_skill_add_mark_opponent_shuanghunxuanlv: markOnHit(
      targets.opponentActive,
      resolved.get('mark_shuanghunxuanlv')!,
    ),
    effect_skill_add_mark_opponent_shuangpozhuiji_if_damage_less_100: (() => {
      const parameters = { condition_1_value: numberParam({ default: 100, tags: [], legacyAliases: [] }) }
      return {
        triggers: [EffectTrigger.OnDamage] as const,
        priority: 0,
        parameters,
        when: conditions.all(conditions.selfUsesSkill, below(damageHpLoss, parameters.condition_1_value)),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_shuangpozhuiji')!)),
      }
    })(),
    effect_skill_add_mark_opponent_shuangrenzhuiji_if_damage_less_100: (() => {
      const parameters = { condition_1_value: numberParam({ default: 100, tags: [], legacyAliases: [] }) }
      return {
        triggers: [EffectTrigger.OnDamage] as const,
        priority: 0,
        parameters,
        when: conditions.all(conditions.selfUsesSkill, below(damageHpLoss, parameters.condition_1_value)),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_shuangrenzhuiji')!)),
      }
    })(),
    effect_skill_add_mark_opponent_shuimian: markOnHit(targets.opponentActive, resolved.get('mark_shuimian')!),
    effect_skill_add_mark_opponent_shuimian_10_percent: (() => {
      const parameters = {
        condition_1_1_percent: numberParam({
          default: 10,
          markId: 'mark_shuimian',
          tags: ['skill_effect_probability'],
        }),
      }
      return {
        triggers: [EffectTrigger.BeforeHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_1_percent)),
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_shuimian')!)),
      }
    })(),
    effect_skill_add_mark_opponent_shuimian_40_percent: (() => {
      const parameters = {
        condition_1_percent: numberParam({ default: 40, markId: 'mark_shuimian', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.BeforeHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_percent)),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_shuimian')!)),
      }
    })(),
    effect_skill_add_mark_opponent_tanhuan_10_percent: chanceToMarkOnHit(
      targets.ownerPet,
      resolved.get('mark_tanhuan')!,
      10,
    ),
    effect_skill_add_mark_opponent_tanhuan_30_percent: chanceToMarkOnHit(
      targets.ownerPet,
      resolved.get('mark_tanhuan')!,
      30,
    ),
    effect_skill_add_mark_opponent_taobi_60_percent_if_last_with_kaowen: (() => {
      const parameters = {
        condition_2_percent: numberParam({ default: 60, markId: 'mark_taobi', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          afterOpponentSkill,
          opponentHasMark('mark_kaowen'),
          conditions.chance(parameters.condition_2_percent),
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_taobi')!)),
      }
    })(),
    effect_skill_add_mark_opponent_tongjiling: markOnHit(targets.opponentActive, resolved.get('mark_tongjiling')!),
    effect_skill_add_mark_opponent_wulicao: markOnHit(targets.opponentActive, resolved.get('mark_wulicao')!),
    effect_skill_add_mark_opponent_wuzhezhixin_1: markOnHit(targets.opponentActive, resolved.get('mark_wuzhezhixin')!, {
      stack: 1,
    }),
    effect_skill_add_mark_opponent_xinlingzhiyue: markOnHit(
      targets.opponentActive,
      resolved.get('mark_xinlingzhiyue')!,
    ),
    effect_skill_add_mark_opponent_xinzhiyinji: markOnHit(targets.opponentActive, resolved.get('mark_xinzhiyinji')!),
    effect_skill_add_mark_opponent_xuanyun: markOnHit(targets.opponentActive, resolved.get('mark_xuanyun')!),
    effect_skill_add_mark_opponent_xuehongyinji: markOnHit(targets.opponentActive, resolved.get('mark_xuehongyinji')!),
    effect_skill_add_mark_opponent_xueruoshuipao: markOnHit(
      targets.opponentActive,
      resolved.get('mark_xueruoshuipao')!,
      { stack: 1 },
    ),
    effect_skill_add_mark_opponent_xuruoshuipao: markOnHit(targets.opponentActive, resolved.get('mark_xuruoshuipao')!, {
      stack: 1,
    }),
  })
}
