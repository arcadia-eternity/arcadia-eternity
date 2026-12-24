import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { markOnHit, stackAmount } from '../../shared/marks/apply-mark'
import { activeOpponentMarks, activeOwnerMarks, requireMark } from '../../shared/marks/mark-queries'
import { spendStacksThen, stackCost } from '../../shared/marks/spend-stacks'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const VAPOR = 'mark_shuizhengqi'
const CONDENSATE = 'mark_zhengliushui'
const ACCURACY_LOSS = 'mark_mingzhongxiajiang_5_rounds'

@effectGroup({ id: 'condensate-exchange' })
export class CondensateExchangeEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const vapor = requireMark(marks, VAPOR)
    const condensate = requireMark(marks, CONDENSATE)
    const accuracyLoss = requireMark(marks, ACCURACY_LOSS)
    const ownCondensate = activeOwnerMarks(CONDENSATE)
    const opponentVapor = activeOpponentMarks(VAPOR)
    const hitTargetVapor = targets.hitTargetMarks.byMarkId(VAPOR).where(mark => mark.isActive)
    const everyThirdTurn = contexts.battle.condition((_, battles) =>
      battles.some(battle => battle.currentTurn > 0 && battle.currentTurn % 3 === 0),
    )
    const sourceStack = targets.sourceMark.first().attribute('stack')
    const oneVapor = stackCost(1, VAPOR)
    const oneCondensate = stackCost(1, CONDENSATE)

    function transferVapor(amount: number) {
      const cost = stackCost(amount, VAPOR)
      const stack = stackAmount(amount, CONDENSATE)
      return {
        parameters: { cost, stack },
        ...onSkillHit(
          spendStacksThen(hitTargetVapor, cost, targets.ownerPet.apply(ops.addMark(condensate, { stack }))),
        ),
      }
    }

    function spendForPower(amount: number, power: number) {
      const cost = stackCost(amount, CONDENSATE)
      return {
        parameters: { cost },
        ...beforeSkillHit(spendStacksThen(ownCondensate, cost, contexts.skillUse.apply(ops.addPower(power)))),
      }
    }

    return defineEffects({
      effect_ability_add_vapor_to_opponent_every_3_turns: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.all(conditions.ownerIsActive, everyThirdTurn),
        apply: targets.opponentActive.apply(ops.addMark(vapor, { stack: 1 })),
      },
      effect_emblem_add_condensate_to_self_every_3_turns: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.all(conditions.ownerIsActive, everyThirdTurn),
        apply: targets.ownerPet.apply(ops.addMark(condensate, { stack: 1 })),
      },
      effect_mark_increase_incoming_damage_5_percent_per_vapor: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage),
        apply: changeDamagePercent(sourceStack.map(stack => 5 * stack)),
      },
      effect_mark_increase_outgoing_damage_10_percent_per_condensate: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: changeDamagePercent(sourceStack.map(stack => 10 * stack)),
      },
      effect_skill_add_vapor_to_hit_target: markOnHit(targets.hitTarget, vapor, { stack: 1 }),
      effect_skill_add_2_vapor_to_hit_target: markOnHit(targets.hitTarget, vapor, { stack: 2 }),
      effect_skill_exchange_hit_target_vapor_for_condensate: transferVapor(1),
      effect_skill_exchange_2_hit_target_vapor_for_condensate: transferVapor(2),
      effect_skill_spend_1_condensate_for_50_power: spendForPower(1, 50),
      effect_skill_spend_2_condensate_for_75_power: spendForPower(2, 75),
      effect_skill_add_25_damage_per_target_vapor: skillDamageBonus(
        hitTargetVapor
          .first()
          .attribute('stack')
          .map(stack => 25 * stack),
        hitTargetVapor.condition((_, marks) => marks.length > 0),
      ),
      effect_skill_reduce_target_accuracy_15_for_5_turns: onSkillHit(
        targets.skillTarget.apply(
          ops.addMark(accuracyLoss, {
            stack: 15,
            duration: 5,
          }),
        ),
      ),
      effect_skill_spend_opponent_vapor_for_def_1_stage: {
        parameters: { cost: oneVapor },
        ...beforeSkillHit(
          spendStacksThen(opponentVapor, oneVapor, targets.ownerPet.apply(ops.changeStatStage('def', 1))),
        ),
      },
      effect_skill_spend_condensate_for_spd_1_stage: {
        parameters: { cost: oneCondensate },
        ...beforeSkillHit(
          spendStacksThen(ownCondensate, oneCondensate, targets.ownerPet.apply(ops.changeStatStage('spd', 1))),
        ),
      },
      effect_skill_heal_25_percent_max_hp_plus_20_per_condensate: onSkillHit(
        targets.ownerPet.apply(
          ops.heal(
            values.combine(
              ownCondensate.all(),
              ownerPetValues.maxHp,
              (marks, maxHp) => Math.floor(maxHp / 4) + 20 * (marks[0]?.stack ?? 0),
            ),
          ),
        ),
      ),
    })
  }
}
