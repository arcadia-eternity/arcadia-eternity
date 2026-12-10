import {
  attributeModifierPoints,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark } from '../../shared/marks/mark-queries'
import { afterSkillCheck, beforeSkillHit } from '../../shared/skills/skill-events'

function targetHpDigit(matches: (digit: number) => boolean) {
  return targets.skillTarget.condition((_, pets) => pets.some(pet => matches(pet.currentHp % 10)))
}

@effectGroup({ id: 'sandstorm-and-target-hp-digits' })
export class SandstormEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const sandstorm = requireMark(marks, 'mark_shabao')
    const guard = requireMark(marks, 'mark_shazhishouhe')
    const petrified = requireMark(marks, 'mark_shihua')
    const bleeding = requireMark(marks, 'mark_qiangliliuxie')
    const afraid = requireMark(marks, 'mark_haipa')
    const petrifyChance = numberParam({ default: 30, tags: ['skill_effect_probability'] })
    const grantSandstorm = targets.ownerPet.apply(ops.addMark(sandstorm, { stack: 0 }))
    const opponentHpDigit = targets.opponentActive.select(pet => pet.currentHp % 10).first()

    return defineEffects({
      effect_ability_add_empty_sandstorm_on_lead: {
        triggers: [EffectTrigger.OnBattleStart],
        when: conditions.ownerIsActive,
        apply: grantSandstorm,
      },
      effect_ability_add_empty_sandstorm_on_switch_in: {
        triggers: [EffectTrigger.OnSwitchIn],
        when: conditions.ownerSwitchesIn,
        apply: grantSandstorm,
      },
      effect_mark_gain_opponent_hp_units_digit_stacks_at_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: targets.sourceMark.apply(ops.addStacks(opponentHpDigit)),
      },
      effect_mark_raise_spa_by_1_per_stack: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: targets.ownerPet.apply(
          ops.bindAttribute({
            key: 'special-attack-per-stack',
            attribute: 'spa',
            operation: 'delta',
            value: targets.sourceMark
              .first()
              .capture({ key: 'source', scope: 'binding' })
              .attribute('stack')
              .follow({ key: 'stack' })
              .map(stack => attributeModifierPoints(stack)),
            stacking: 'append',
            lifetime: 'sourceMark',
            missing: 'detach',
          }),
        ),
      },
      effect_emblem_gain_5_sandstorm_stacks_on_desert_skill_use: afterSkillCheck(
        targets.ownerPet.apply(ops.addMark(sandstorm, { stack: 5 })),
        contexts.skillUse.condition((_, uses) => uses.some(use => use.element === 'Desert')),
      ),
      effect_skill_double_power_if_target_hp_even: afterSkillCheck(
        contexts.skillUse.apply(ops.amplifyPower(2)),
        targetHpDigit(digit => digit % 2 === 0),
      ),
      effect_skill_add_mark_self_shazhishouhe: markOnHit(targets.ownerPet, guard),
      effect_skill_petrify_30_percent_if_target_hp_odd: {
        ...beforeSkillHit(
          targets.skillTarget.apply(ops.addMark(petrified)),
          targetHpDigit(digit => digit % 2 === 1),
          conditions.chance(petrifyChance),
        ),
        parameters: { chance: petrifyChance },
      },
      effect_skill_inflict_strong_bleeding_if_target_hp_units_digit_above_5: beforeSkillHit(
        targets.skillTarget.apply(ops.addMark(bleeding)),
        targetHpDigit(digit => digit > 5),
      ),
      effect_skill_gain_30_rage_if_target_hp_units_digit_below_5: beforeSkillHit(
        targets.ownerPet.apply(ops.addRage(30)),
        targetHpDigit(digit => digit < 5),
      ),
      effect_skill_sure_crit_if_target_hp_units_digit_7_or_9: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureCrit()),
        targetHpDigit(digit => digit === 7 || digit === 9),
      ),
      effect_skill_sure_hit_if_target_hp_units_digit_0_2_or_4: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureHit()),
        targetHpDigit(digit => digit < 5 && digit % 2 === 0),
      ),
      effect_skill_inflict_fear_if_target_hp_units_digit_zero: beforeSkillHit(
        targets.skillTarget.apply(ops.addMark(afraid)),
        targetHpDigit(digit => digit === 0),
      ),
      effect_skill_raise_spe_1_stage_if_target_hp_units_digit_5: beforeSkillHit(
        targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
        targetHpDigit(digit => digit === 5),
      ),
      effect_skill_double_power_if_target_hp_units_digit_1_3_or_5: afterSkillCheck(
        contexts.skillUse.apply(ops.amplifyPower(2)),
        targetHpDigit(digit => digit < 6 && digit % 2 === 1),
      ),
      effect_skill_sure_crit_if_target_hp_units_digit_4_6_or_8: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureCrit()),
        targetHpDigit(digit => digit > 3 && digit % 2 === 0),
      ),
    })
  }
}
