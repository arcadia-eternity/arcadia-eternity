import {
  actions,
  conditions,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { above } from '../../attributes/number-conditions'
import { ownerPetValues } from '../../attributes/pet-values'
import { opponentCanBeBurned } from '../../marks/status-targets'
import { onSkillHit } from '../../skills/skill-events'

export function buildConditionalStatus(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_mabi_30_percent_or_shandianluoyin_if_fail: (() => {
      const parameters = {
        action0_value_condition_percent: numberParam({
          default: 30,
          markId: 'mark_mabi',
          tags: ['skill_effect_probability', 'mark_mabi_chance'],
          legacyAliases: [],
        }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(
          actions.choose(
            conditions.chance(parameters.action0_value_condition_percent),
            targets.opponentActive.apply(ops.addMark(resolved.get('mark_mabi')!)),
            targets.opponentActive.apply(ops.addMark(resolved.get('mark_shandianluoyin')!)),
          ),
        ),
      }
    })(),
    // The fallback stage boost shares the post-hit status roll.
    effect_skill_add_mark_opponent_mabi_15_percent_or_raise_spa_1_stage_50_percent: (() => {
      const parameters = {
        action0_value_condition_percent: numberParam({
          default: 15,
          markId: 'mark_mabi',
          tags: ['skill_effect_probability', 'mark_mabi_chance'],
          legacyAliases: [],
        }),
        action0_value_false_condition_percent: numberParam({
          default: 50,
          tags: ['skill_effect_probability'],
          legacyAliases: [],
        }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(
          actions.choose(
            conditions.chance(parameters.action0_value_condition_percent),
            targets.opponentActive.apply(ops.addMark(resolved.get('mark_mabi')!)),
            actions.choose(
              conditions.chance(parameters.action0_value_false_condition_percent),
              targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
            ),
          ),
        ),
      }
    })(),
    effect_skill_add_mark_opponent_shaoshang: onSkillHit(
      actions.sequence(
        actions.choose(opponentCanBeBurned, targets.opponentActive.apply(ops.addMark(resolved.get('mark_shaoshang')!))),
      ),
      opponentCanBeBurned,
    ),
    effect_skill_add_mark_opponent_shaoshang_10_percent: (() => {
      const parameters = {
        condition_1_1_percent: numberParam({
          default: 10,
          markId: 'mark_shaoshang',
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
          opponentCanBeBurned,
        ),
        apply: actions.sequence(
          actions.choose(
            opponentCanBeBurned,
            targets.opponentActive.apply(ops.addMark(resolved.get('mark_shaoshang')!)),
          ),
        ),
      }
    })(),
    effect_skill_add_mark_opponent_shaoshang_15_percent: (() => {
      const parameters = {
        condition_1_percent: numberParam({ default: 15, markId: 'mark_shaoshang', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.chance(parameters.condition_1_percent),
          opponentCanBeBurned,
        ),
        apply: actions.sequence(
          actions.choose(
            opponentCanBeBurned,
            targets.opponentActive.apply(ops.addMark(resolved.get('mark_shaoshang')!)),
          ),
        ),
      }
    })(),
    effect_skill_add_mark_opponent_shaoshang_20_percent: (() => {
      const parameters = {
        condition_1_percent: numberParam({ default: 20, markId: 'mark_shaoshang', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.chance(parameters.condition_1_percent),
          opponentCanBeBurned,
        ),
        apply: actions.sequence(
          actions.choose(
            opponentCanBeBurned,
            targets.opponentActive.apply(ops.addMark(resolved.get('mark_shaoshang')!)),
          ),
        ),
      }
    })(),
    effect_skill_add_mark_opponent_shaoshang_30_percent: (() => {
      const parameters = {
        condition_1_percent: numberParam({ default: 30, markId: 'mark_shaoshang', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          conditions.chance(parameters.condition_1_percent),
          opponentCanBeBurned,
        ),
        apply: actions.sequence(
          actions.choose(
            opponentCanBeBurned,
            targets.opponentActive.apply(ops.addMark(resolved.get('mark_shaoshang')!)),
          ),
        ),
      }
    })(),
    effect_skill_add_mark_opponent_shaoshang_5_percent: (() => {
      const parameters = {
        condition_1_1_percent: numberParam({
          default: 5,
          markId: 'mark_shaoshang',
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
          opponentCanBeBurned,
        ),
        apply: actions.sequence(
          actions.choose(
            opponentCanBeBurned,
            targets.opponentActive.apply(ops.addMark(resolved.get('mark_shaoshang')!)),
          ),
        ),
      }
    })(),
    effect_skill_add_mark_opponent_shaoshang_50_percent: (() => {
      const parameters = {
        condition_2_percent: numberParam({
          default: 50,
          tags: ['skill_effect_probability'],
          legacyAliases: ['effect_skill_add_mark_opponent_shaoshang_50_percent.probability'],
          markId: 'mark_shaoshang',
        }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          opponentCanBeBurned,
          conditions.chance(parameters.condition_2_percent),
        ),
        apply: actions.sequence(
          actions.choose(
            opponentCanBeBurned,
            targets.opponentActive.apply(ops.addMark(resolved.get('mark_shaoshang')!)),
          ),
        ),
      }
    })(),
    effect_skill_add_mark_opponent_shaoshang_60_percent: (() => {
      const parameters = {
        condition_2_percent: numberParam({ default: 60, markId: 'mark_shaoshang', tags: ['skill_effect_probability'] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.selfUsesSkill,
          opponentCanBeBurned,
          conditions.chance(parameters.condition_2_percent),
        ),
        apply: actions.sequence(
          actions.choose(
            opponentCanBeBurned,
            targets.opponentActive.apply(ops.addMark(resolved.get('mark_shaoshang')!)),
          ),
        ),
      }
    })(),
    effect_skill_add_mark_opponent_shaoshang_if_hp_above_75_percent: onSkillHit(
      actions.sequence(
        actions.choose(opponentCanBeBurned, targets.opponentActive.apply(ops.addMark(resolved.get('mark_shaoshang')!))),
      ),
      above(ownerPetValues.hp, ownerPetValues.maxHpTimes(0.75)),
    ),
    // Apply sleep after damage so this hit cannot wake the target before the fallback is decided.
    effect_skill_add_mark_opponent_shuimian_15_percent_or_raise_spe_1_stage_50_percent: (() => {
      const parameters = {
        action0_value_condition_percent: numberParam({
          markId: 'mark_shuimian',
          default: 15,
          tags: ['skill_effect_probability'],
          legacyAliases: [],
        }),
        action0_value_false_condition_percent: numberParam({
          default: 50,
          tags: ['skill_effect_probability'],
          legacyAliases: [],
        }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(
          actions.choose(
            conditions.chance(parameters.action0_value_condition_percent),
            targets.opponentActive.apply(ops.addMark(resolved.get('mark_shuimian')!)),
            actions.choose(
              conditions.chance(parameters.action0_value_false_condition_percent),
              targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
            ),
          ),
        ),
      }
    })(),
  })
}
