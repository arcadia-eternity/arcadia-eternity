import {
  checks,
  compileEffect,
  conditions,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  selectFrom,
  targets,
  type BaseMark,
  values,
} from '@arcadia-eternity/battle/authoring'
import { above } from '../../attributes/number-conditions'
import { opponentActiveValues, ownerPetValues } from '../../attributes/pet-values'
import { onSkillHit } from '../../skills/skill-events'
import { chanceToMarkOnHit, markOnHit } from '../apply-mark'
import { activeOpponentMarks } from '../mark-queries'

export function buildFear(resolved: ReadonlyMap<string, BaseMark>) {
  const fearOnHit = compileEffect({
    id: 'effect_skill_add_mark_opponent_haipa',
    ...markOnHit(targets.opponentActive, resolved.get('mark_haipa')!),
  })
  const opponentAsleep = activeOpponentMarks('mark_shuimian').condition(checks.exists())
  // Sleep is removed by damage before OnHit. Capture eligibility on the confirmed hit,
  // then apply the existing fear effect after damage, scoped to this skill phase.
  const scheduleFear = targets.sourceSkill.apply(ops.addTemporaryEffect(selectFrom([fearOnHit]).first()))
  return {
    ...defineEffects({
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
      // Keep the legacy effect IDs and parameter keys for existing profiles.
      effect_skill_add_mark_opponent_haipa_if_has_cuimian_10_percent: (() => {
        const parameters = {
          condition_2_1_percent: numberParam({ default: 10, markId: 'mark_haipa', tags: ['skill_effect_probability'] }),
        }
        return {
          triggers: [EffectTrigger.BeforeHit] as const,
          priority: 0,
          parameters,
          operations: [
            { operation: 'addMark', target: 'opponent', parameters: { probability: parameters.condition_2_1_percent } },
          ] as const,
          markRelations: [
            {
              operation: 'add',
              target: 'opponent',
              markId: 'mark_haipa',
              parameters: { probability: parameters.condition_2_1_percent },
            },
          ] as const,
          when: conditions.all(
            conditions.selfUsesSkill,
            opponentAsleep,
            conditions.chance(parameters.condition_2_1_percent),
          ),
          apply: scheduleFear,
        }
      })(),
      effect_skill_add_mark_opponent_haipa_if_has_cuimian_15_percent: (() => {
        const parameters = {
          condition_2_percent: numberParam({ default: 15, markId: 'mark_haipa', tags: ['skill_effect_probability'] }),
        }
        return {
          triggers: [EffectTrigger.BeforeHit] as const,
          priority: 0,
          parameters,
          operations: [
            { operation: 'addMark', target: 'opponent', parameters: { probability: parameters.condition_2_percent } },
          ] as const,
          markRelations: [
            {
              operation: 'add',
              target: 'opponent',
              markId: 'mark_haipa',
              parameters: { probability: parameters.condition_2_percent },
            },
          ] as const,
          when: conditions.all(
            conditions.selfUsesSkill,
            opponentAsleep,
            conditions.chance(parameters.condition_2_percent),
          ),
          apply: scheduleFear,
        }
      })(),
    }),
    [fearOnHit.id]: fearOnHit,
  }
}
