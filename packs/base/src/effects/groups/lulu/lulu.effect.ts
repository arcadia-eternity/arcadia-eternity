import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type Action,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { physicalOrSpecialDamage } from '../../shared/damage/damage-conditions'
import { chanceToMarkOnHit, stackAmount } from '../../shared/marks/apply-mark'
import { activeOwnerMarks, requireMark } from '../../shared/marks/mark-queries'
import { spendStacksThen, stackCost } from '../../shared/marks/spend-stacks'
import { afterSkillCheck, beforeSkillHit } from '../../shared/skills/skill-events'

const SANDBUNSHIN = 'mark_shafenshen_lulu'
const ZHIXI = 'mark_zhixi'
const LIUXIE = 'mark_liuxie'
const JUEDUIFANGYU = 'mark_jueduifangyu_lulu'

const sandbunshin = activeOwnerMarks(SANDBUNSHIN)
const sandbunshinCount = sandbunshin.first().attribute('stack')

@effectGroup({ id: 'lulu' })
export class LuluEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const sandbunshinMark = requireMark(marks, SANDBUNSHIN)
    const zhixi = requireMark(marks, ZHIXI)
    const liuxie = requireMark(marks, LIUXIE)
    const jueduifangyu = requireMark(marks, JUEDUIFANGYU)

    const stack = stackAmount(1, SANDBUNSHIN)
    const bleed = stackAmount(50, LIUXIE, 'bleed_stack')
    const one = stackCost(1, SANDBUNSHIN)
    const two = stackCost(2, SANDBUNSHIN)
    const three = stackCost(3, SANDBUNSHIN)

    return defineEffects({
      effect_ability_add_shafenshen_1_stack_at_turn_end_while_active: {
        triggers: [EffectTrigger.TurnEnd],
        priority: 0,
        when: conditions.ownerIsActive,
        apply: targets.ownerPet.apply(ops.addMark(sandbunshinMark, { stack: 1 })),
      },
      effect_emblem_reduce_attack_damage_5_percent_per_shafenshen_stack: {
        operations: ['modifyDamage'],
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, physicalOrSpecialDamage),
        apply: (ctx => {
          const count = ctx.read(sandbunshinCount) ?? 0
          if (count > 0) {
            changeDamagePercent(-5 * count)(ctx)
          }
        }) satisfies Action,
      },
      effect_skill_add_mark_self_shafenshen_1_stack: {
        parameters: { stack },
        ...afterSkillCheck(targets.ownerPet.apply(ops.addMark(sandbunshinMark, { stack }))),
      },
      effect_skill_consume_shafenshen_1_add_crit_rate_60: {
        parameters: { cost: one },
        ...afterSkillCheck(spendStacksThen(sandbunshin, one, contexts.skillUse.apply(ops.addCritRate(60)))),
      },
      effect_skill_consume_shafenshen_1_double_power_before_hit: {
        parameters: { cost: one },
        ...beforeSkillHit(spendStacksThen(sandbunshin, one, contexts.skillUse.apply(ops.amplifyPower(2)))),
      },
      effect_skill_consume_shafenshen_2_add_mark_opponent_liuxie_50_before_hit: {
        parameters: { cost: two, stack: bleed },
        ...beforeSkillHit(
          spendStacksThen(sandbunshin, two, targets.opponentActive.apply(ops.addMark(liuxie, { stack: bleed }))),
        ),
      },
      effect_skill_add_mark_opponent_zhixi_10_percent_on_hit_on_apply: chanceToMarkOnHit(
        targets.opponentActive,
        zhixi,
        10,
      ),
      effect_skill_consume_shafenshen_2_set_sure_hit: {
        parameters: { cost: two },
        ...afterSkillCheck(spendStacksThen(sandbunshin, two, contexts.skillUse.apply(ops.setSureHit()))),
      },
      effect_skill_consume_shafenshen_3_add_mark_self_jueduifangyu_after_check: {
        parameters: { cost: three },
        ...afterSkillCheck(spendStacksThen(sandbunshin, three, targets.ownerPet.apply(ops.addMark(jueduifangyu)))),
      },
      effect_skill_consume_shafenshen_3_add_mark_opponent_zhixi_before_hit: {
        parameters: { cost: three },
        ...beforeSkillHit(spendStacksThen(sandbunshin, three, targets.opponentActive.apply(ops.addMark(zhixi)))),
      },
      effect_mark_reduce_damage_taken_50_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.selfBeDamaged,
        apply: changeDamagePercent(-50),
      },
    })
  }
}
