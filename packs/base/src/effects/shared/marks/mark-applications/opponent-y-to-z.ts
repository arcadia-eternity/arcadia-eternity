import {
  conditions,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { evenUse } from '../../skills/consecutive-uses'
import { onSkillHit } from '../../skills/skill-events'
import { chanceToMarkOnHit, markCount, markOnHit } from '../apply-mark'
import { opponentHasMark, ownerHasMark, targetMarksById } from '../mark-queries'

export function buildOpponentYToZ(resolved: ReadonlyMap<string, BaseMark>) {
  const duration = markCount(2, 'mark_zhongdu')
  return defineEffects({
    effect_skill_add_mark_opponent_yingzhidouqi: markOnHit(targets.opponentActive, resolved.get('mark_yingzhidouqi')!),
    effect_skill_add_mark_opponent_yinzhiwang: markOnHit(targets.opponentActive, resolved.get('mark_yinzhiwang')!),
    effect_skill_add_mark_opponent_yishang: markOnHit(targets.opponentActive, resolved.get('mark_yishang')!),
    effect_skill_add_mark_opponent_zhixi: markOnHit(targets.opponentActive, resolved.get('mark_zhixi')!),
    effect_skill_add_mark_opponent_zhixi_10_or_40_percent_if_has_xukongganying: (() => {
      const parameters = {
        condition_1_0_1_percent: numberParam({ default: 10, markId: 'mark_zhixi', tags: ['skill_effect_probability'] }),
        condition_1_1_1_percent: numberParam({ default: 40, markId: 'mark_zhixi', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.any(
            conditions.all(
              conditions.not(ownerHasMark('mark_xukongganying')),
              conditions.chance(parameters.condition_1_0_1_percent),
            ),
            conditions.all(ownerHasMark('mark_xukongganying'), conditions.chance(parameters.condition_1_1_1_percent)),
          ),
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_zhixi')!)),
      }
    })(),
    effect_skill_add_mark_opponent_zhixi_40_percent: chanceToMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_zhixi')!,
      40,
    ),
    effect_skill_add_mark_opponent_zhixi_5_percent: (() => {
      const parameters = {
        condition_1_1_percent: numberParam({ default: 5, markId: 'mark_zhixi', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_1_percent)),
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_zhixi')!)),
      }
    })(),
    effect_skill_add_mark_opponent_zhongdu: markOnHit(targets.opponentActive, resolved.get('mark_zhongdu')!),
    effect_skill_add_mark_opponent_zhongdu_40_percent: chanceToMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_zhongdu')!,
      40,
    ),
    effect_skill_add_mark_opponent_zhongdu_10_percent: chanceToMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_zhongdu')!,
      10,
    ),
    effect_skill_add_mark_opponent_zhongdu_5_percent: (() => {
      const parameters = {
        condition_1_1_percent: numberParam({ default: 5, markId: 'mark_zhongdu', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_1_percent)),
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_zhongdu')!)),
      }
    })(),
    effect_skill_add_mark_opponent_zhongdu_consecutive_2_times: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_zhongdu')!)),
      evenUse,
    ),
    effect_skill_add_mark_opponent_zhongdu_duration_2: {
      parameters: { duration },
      markRelations: [{ operation: 'add', markId: 'mark_zhongdu', parameters: { duration } }],
      ...onSkillHit(
        targets.opponentActive.apply(
          ops.addMark(resolved.get('mark_zhongdu')!, {
            duration: values.combine(
              targetMarksById('mark_zhongdu')
                .select(mark => mark.stack)
                .first(),
              duration,
              (layers, turns) => layers + turns,
            ),
          }),
        ),
        opponentHasMark('mark_zhongdu'),
      ),
    },
    effect_skill_add_mark_opponent_zhongdu_if_3_hits: onSkillHit(
      targets.skillTarget.apply(ops.addMark(resolved.get('mark_zhongdu')!)),
      ctx => ctx.parent.multihitResult === 3 && ctx.parent.landedHitCount === 1,
    ),
    effect_skill_add_mark_opponent_zisun: markOnHit(targets.opponentActive, resolved.get('mark_zisun')!),
  })
}
