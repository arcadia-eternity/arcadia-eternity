import {
  actions,
  conditions,
  ConfigModifierType,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { ownerPetValues } from '../../attributes/pet-values'
import { opponentHasMark, ownerHasMark, targetHasMark, targetMarksById } from '../../marks/mark-queries'
import { onSkillHit } from '../../skills/skill-events'

export function buildSkillConsumption() {
  const rageBonus = numberParam({ default: 0, role: 'rageGain', operations: [ConfigModifierType.delta] })
  return defineEffects({
    effect_skill_add_rage_with_consume_yinbo_stack: {
      parameters: { rageBonus },
      ...onSkillHit(
        actions.sequence(
          targets.ownerPet.apply(
            ops.addRage(
              values.combine(
                targetMarksById('mark_yinbo')
                  .select(mark => mark.stack)
                  .first(),
                rageBonus,
                (stack, bonus) => Math.max(0, stack + bonus),
              ),
            ),
          ),
          targetMarksById('mark_yinbo').apply(ops.removeMark()),
        ),
        opponentHasMark('mark_yinbo'),
      ),
    },
    effect_skill_clear_rage_add_fixed_damage: (() => {
      const parameters = {
        action0_value_delta_step1: numberParam({
          default: 1,
          tags: [],
          legacyAliases: ['effect_skill_clear_rage_add_fixed_damage.multiply_value'],
        }),
      }
      return {
        triggers: [EffectTrigger.PreDamage] as const,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_ctx, uses) => uses.some(use => use.landedHitCount === 1)),
        ),
        apply: contexts.skillUse.apply(ops.spendRageForHit(parameters.action0_value_delta_step1)),
      }
    })(),
    effect_skill_consume_dongqifuti_heal_self_quarter_max_hp: onSkillHit(
      actions.sequence(
        targets.ownerPet.apply(ops.heal(ownerPetValues.maxHpDividedBy(4))),
        targetMarksById('mark_dongqifuti').apply(ops.removeMark()),
      ),
      ownerHasMark('mark_dongqifuti'),
    ),
    effect_skill_consume_opponent_yinbo_damage_2x: (() => {
      const parameters = { action0_value_step2: numberParam({ default: 2, tags: [], legacyAliases: [] }) }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(conditions.selfUsesSkill, opponentHasMark('mark_yinbo')),
        apply: actions.sequence(
          targets.opponentActive.apply(
            ops.dealDamage(
              values.combine(
                targetMarksById('mark_yinbo')
                  .select(mark => mark.stack)
                  .first(),
                parameters.action0_value_step2,
                (n, factor) => Math.floor(n * factor),
              ),
            ),
          ),
          targetMarksById('mark_yinbo').apply(ops.removeMark()),
        ),
      }
    })(),
    effect_skill_consume_opponent_yinbo_heal_self_2x: (() => {
      const parameters = { action0_value_step2: numberParam({ default: 2, tags: [], legacyAliases: [] }) }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(
          targets.ownerPet.apply(
            ops.heal(
              values.combine(
                targetMarksById('mark_yinbo')
                  .select(mark => mark.stack)
                  .first(),
                parameters.action0_value_step2,
                (n, factor) => Math.floor(n * factor),
              ),
            ),
          ),
          targetMarksById('mark_yinbo').apply(ops.removeMark()),
        ),
      }
    })(),
    effect_skill_ignite_opponent_mark_jishengzhadan: onSkillHit(
      actions.sequence(
        targetMarksById('mark_jishengzhadan').apply(ops.removeMark()),
        targets.opponentActive.apply(ops.dealDamage(300)),
      ),
      targetHasMark('mark_jishengzhadan'),
    ),
    effect_skill_ignite_opponent_mark_shaoshang: onSkillHit(
      actions.sequence(
        targetMarksById('mark_shaoshang').apply(ops.removeMark()),
        targets.opponentActive.apply(ops.dealDamage(150)),
      ),
      targetHasMark('mark_shaoshang'),
    ),
  })
}
