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
import { activeOwnerMarks, requireMark } from '../../shared/marks/mark-queries'
import { spendStacksThen } from '../../shared/marks/spend-stacks'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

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

    function gainSandbunshin(amount: number): Action {
      return ctx => {
        if (!conditions.selfUsesSkill(ctx)) return
        targets.ownerPet.apply(ops.addMark(sandbunshinMark, { stack: amount }))(ctx)
      }
    }

    function spendSandbunshin(cost: number, followUp: Action): Action {
      const spend = spendStacksThen(sandbunshin, cost, followUp)
      return ctx => {
        if (conditions.selfUsesSkill(ctx)) spend(ctx)
      }
    }

    function chanceSuffocate(chance: number): Action {
      return ctx => {
        if (!conditions.selfUsesSkill(ctx)) return
        if (!conditions.chance(chance)(ctx)) return
        targets.opponentActive.apply(ops.addMark(zhixi))(ctx)
      }
    }

    return defineEffects({
      effect_ability_add_shafenshen_1_stack_at_turn_end_while_active: {
        triggers: [EffectTrigger.TurnEnd],
        priority: 0,
        when: conditions.ownerIsActive,
        apply: targets.ownerPet.apply(ops.addMark(sandbunshinMark, { stack: 1 })),
      },
      effect_emblem_reduce_attack_damage_5_percent_per_shafenshen_stack: {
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
      effect_skill_add_mark_self_shafenshen_1_stack: afterSkillCheck(gainSandbunshin(1)),
      effect_skill_consume_shafenshen_1_add_crit_rate_60: afterSkillCheck(
        spendSandbunshin(1, contexts.skillUse.apply(ops.addCritRate(60))),
      ),
      effect_skill_consume_shafenshen_1_double_power_before_hit: beforeSkillHit(
        spendSandbunshin(1, contexts.skillUse.apply(ops.amplifyPower(2))),
      ),
      effect_skill_consume_shafenshen_2_add_mark_opponent_liuxie_50_before_hit: beforeSkillHit(
        spendSandbunshin(2, targets.opponentActive.apply(ops.addMark(liuxie, { stack: 50 }))),
      ),
      effect_skill_add_mark_opponent_zhixi_10_percent_on_hit_on_apply: onSkillHit(chanceSuffocate(10)),
      effect_skill_consume_shafenshen_2_set_sure_hit: afterSkillCheck(
        spendSandbunshin(2, contexts.skillUse.apply(ops.setSureHit())),
      ),
      effect_skill_consume_shafenshen_3_add_mark_self_jueduifangyu_after_check: afterSkillCheck(
        spendSandbunshin(3, targets.ownerPet.apply(ops.addMark(jueduifangyu))),
      ),
      effect_skill_consume_shafenshen_3_add_mark_opponent_zhixi_before_hit: beforeSkillHit(
        spendSandbunshin(3, targets.opponentActive.apply(ops.addMark(zhixi))),
      ),
      effect_mark_reduce_damage_taken_50_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.selfBeDamaged,
        apply: changeDamagePercent(-50),
      },
    })
  }
}
