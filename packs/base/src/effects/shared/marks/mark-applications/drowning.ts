import {
  conditions,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { onSkillHit } from '../../skills/skill-events'
import { ownerHasMark } from '../mark-queries'
import { opponentCanBeDrowned } from '../status-targets'

export function buildDrowning(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_opponent_nishui: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_nishui')!)),
      opponentCanBeDrowned,
    ),
    effect_skill_add_mark_opponent_nishui_10_percent: (() => {
      const parameters = {
        condition_1_1_percent: numberParam({ default: 10, markId: 'mark_nishui', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_1_percent)),
          opponentCanBeDrowned,
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_nishui')!)),
      }
    })(),
    effect_skill_add_mark_opponent_nishui_30_percent: (() => {
      const parameters = {
        condition_1_percent: numberParam({ default: 30, markId: 'mark_nishui', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.chance(parameters.condition_1_percent),
          opponentCanBeDrowned,
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_nishui')!)),
      }
    })(),
    effect_skill_add_mark_opponent_nishui_50_percent: (() => {
      const parameters = {
        condition_1_percent: numberParam({
          markId: 'mark_nishui',
          default: 50,
          tags: ['skill_effect_probability'],
          legacyAliases: ['effect_skill_add_mark_opponent_nishui_50_percent.probability'],
        }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.chance(parameters.condition_1_percent),
          opponentCanBeDrowned,
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_nishui')!)),
      }
    })(),
    effect_skill_add_mark_opponent_nishui_50_percent_if_has_shunliu: (() => {
      const parameters = {
        condition_2_percent: numberParam({
          markId: 'mark_nishui',
          default: 50,
          tags: ['skill_effect_probability'],
          legacyAliases: ['effect_skill_add_mark_opponent_nishui_50_percent_if_has_shunliu.probability'],
        }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          ownerHasMark('mark_shunliu'),
          conditions.chance(parameters.condition_2_percent),
          opponentCanBeDrowned,
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_nishui')!)),
      }
    })(),
  })
}
