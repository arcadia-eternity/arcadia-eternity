import {
  conditions,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type BaseMark,
  values,
} from '@arcadia-eternity/battle/authoring'
import { above } from '../../attributes/number-conditions'
import { opponentActiveValues, ownerPetValues } from '../../attributes/pet-values'
import { onSkillHit } from '../../skills/skill-events'
import { chanceToMarkOnHit, markOnHit } from '../apply-mark'
import { opponentHasMark } from '../mark-queries'

export function buildFear(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_opponent_haipa: markOnHit(targets.opponentActive, resolved.get('mark_haipa')!),
    effect_skill_add_mark_opponent_haipa_10_if_heavier_40: onSkillHit(
      targets.opponentActive.apply(ops.addMark(resolved.get('mark_haipa')!)),
      conditions.chance(values.choose(above(ownerPetValues.weight, opponentActiveValues.weight), 40, 10)),
    ),
    effect_skill_add_mark_opponent_haipa_10_percent: chanceToMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_haipa')!,
      10,
    ),
    effect_skill_add_mark_opponent_haipa_15_percent: chanceToMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_haipa')!,
      15,
    ),
    effect_skill_add_mark_opponent_haipa_5_percent: chanceToMarkOnHit(
      targets.opponentActive,
      resolved.get('mark_haipa')!,
      5,
    ),
    effect_skill_add_mark_opponent_haipa_if_has_cuimian_10_percent: (() => {
      const parameters = {
        condition_2_1_percent: numberParam({ default: 10, markId: 'mark_haipa', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          opponentHasMark('mark_cuimian'),
          conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_2_1_percent)),
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_haipa')!)),
      }
    })(),
    effect_skill_add_mark_opponent_haipa_if_has_cuimian_15_percent: (() => {
      const parameters = {
        condition_2_percent: numberParam({ default: 15, markId: 'mark_haipa', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          opponentHasMark('mark_cuimian'),
          conditions.chance(parameters.condition_2_percent),
        ),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_haipa')!)),
      }
    })(),
  })
}
