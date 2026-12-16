import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { hpDigitOf, statPointsPerStack } from '../../shared/attributes/hp-digit'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark } from '../../shared/marks/mark-queries'
import { multiplySkillPower } from '../../shared/skills/power'
import { afterSkillCheck, beforeSkillHit } from '../../shared/skills/skill-events'
import { skillElement } from '../../shared/skills/skill-queries'

@effectGroup({ id: 'gale-and-owner-hp-digits' })
export class GaleEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const digit = hpDigitOf(targets.ownerPet)
    const gale = requireMark(marks, 'mark_jifeng')
    const chance = numberParam({ default: 30, markId: 'mark_zhixi', tags: ['skill_effect_probability'] })
    const sureCrit = contexts.skillUse.apply(ops.setSureCrit())
    return defineEffects({
      effect_ability_add_empty_gale_on_entry: {
        triggers: [EffectTrigger.OnBattleStart, EffectTrigger.OnSwitchIn],
        when: ctx =>
          ctx.trigger === EffectTrigger.OnBattleStart ? conditions.ownerIsActive(ctx) : conditions.ownerSwitchesIn(ctx),
        apply: targets.ownerPet.apply(ops.addMark(gale, { stack: 0 })),
      },
      effect_emblem_gain_5_gale_stacks_on_wind_skill: afterSkillCheck(
        targets.ownerPet.apply(ops.addMark(gale, { stack: 5 })),
        skillElement('Wind'),
      ),
      effect_mark_gain_owner_hp_units_digit_at_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: targets.sourceMark.apply(ops.addStacks(targets.ownerPet.select(pet => pet.currentHp % 10).first())),
      },
      effect_mark_raise_spe_by_1_per_stack: statPointsPerStack('spe'),
      effect_skill_double_power_if_owner_hp_even: multiplySkillPower(
        2,
        digit(value => value % 2 === 0),
      ),
      effect_skill_add_mark_self_jufengqiang: markOnHit(targets.ownerPet, requireMark(marks, 'mark_jufengqiang')),
      effect_skill_suffocate_30_percent_if_owner_hp_odd: {
        ...beforeSkillHit(
          targets.skillTarget.apply(ops.addMark(requireMark(marks, 'mark_zhixi'))),
          digit(value => value % 2 === 1),
          conditions.chance(chance),
        ),
        parameters: { chance },
      },
      effect_skill_inflict_strong_bleeding_if_owner_hp_units_digit_above_5: beforeSkillHit(
        targets.skillTarget.apply(ops.addMark(requireMark(marks, 'mark_qiangliliuxie'))),
        digit(value => value > 5),
      ),
      effect_skill_gain_30_rage_if_owner_hp_units_digit_below_5: beforeSkillHit(
        targets.ownerPet.apply(ops.addRage(30)),
        digit(value => value < 5),
      ),
      effect_skill_sure_crit_if_owner_hp_units_digit_7_or_9: afterSkillCheck(
        sureCrit,
        digit(value => value === 7 || value === 9),
      ),
      effect_skill_raise_priority_if_owner_hp_units_digit_0_2_or_4: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(
          conditions.selfUsesSkill,
          digit(value => value < 5 && value % 2 === 0),
        ),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_paralyze_if_owner_hp_units_digit_zero: beforeSkillHit(
        targets.skillTarget.apply(ops.addMark(requireMark(marks, 'mark_tanhuan'))),
        digit(value => value === 0),
      ),
      effect_skill_raise_spe_1_stage_if_owner_hp_units_digit_5: beforeSkillHit(
        targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
        digit(value => value === 5),
      ),
      effect_skill_double_power_if_owner_hp_units_digit_1_3_or_5: multiplySkillPower(
        2,
        digit(value => value < 6 && value % 2 === 1),
      ),
      effect_skill_sure_crit_if_owner_hp_units_digit_4_6_or_8: afterSkillCheck(
        sureCrit,
        digit(value => value > 3 && value % 2 === 0),
      ),
    })
  }
}
