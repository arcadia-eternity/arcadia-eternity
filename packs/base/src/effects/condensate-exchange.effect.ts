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
import { nonEffectStrikeDamage, skillDamageBonus } from './damage-conditions'
import { activeOpponentMarks, activeOwnerMarks, requireMark } from './mark-queries'
import { actualSkillTarget } from './skill-queries'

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
    const hitTargetVapor = actualSkillTarget
      .flatMap(pet => pet.marks)
      .where(mark => mark.baseId === VAPOR && mark.isActive)
    const everyThirdTurn = contexts.battle.condition((_, battles) =>
      battles.some(battle => battle.currentTurn > 0 && battle.currentTurn % 3 === 0),
    )
    const sourceStack = targets.sourceMark.first().attribute('stack')

    function hitEffect<T extends EffectTrigger.OnHit | EffectTrigger.BeforeHit>(apply: Action, trigger: T) {
      return { triggers: [trigger] as const, when: conditions.selfUsesSkill, apply }
    }

    const onHit = (apply: Action) => hitEffect(apply, EffectTrigger.OnHit)

    function transferVapor(amount: number): Action {
      return ctx => {
        const available = ctx.read(hitTargetVapor.first().attribute('stack')) ?? 0
        if (available < amount) return
        hitTargetVapor.apply(ops.consumeStacks(amount))(ctx)
        targets.ownerPet.apply(ops.addMark(condensate, { stack: amount }))(ctx)
      }
    }

    function spendForPower(amount: number, power: number): Action {
      return ctx => {
        const available = ctx.read(ownCondensate.first().attribute('stack')) ?? 0
        if (available < amount) return
        ownCondensate.apply(ops.consumeStacks(amount))(ctx)
        contexts.skillUse.apply(ops.addPower(power))(ctx)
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
      effect_mark_reduce_outgoing_damage_5_percent_per_vapor: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: contexts.damage.apply(
          ops.modifyDamage({
            percent: sourceStack.map(stack => -5 * stack),
            delta: 0,
          }),
        ),
      },
      effect_mark_increase_outgoing_damage_10_percent_per_condensate: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: contexts.damage.apply(
          ops.modifyDamage({
            percent: sourceStack.map(stack => 10 * stack),
            delta: 0,
          }),
        ),
      },
      effect_skill_add_vapor_to_hit_target: onHit(actualSkillTarget.apply(ops.addMark(vapor, { stack: 1 }))),
      effect_skill_add_2_vapor_to_hit_target: onHit(actualSkillTarget.apply(ops.addMark(vapor, { stack: 2 }))),
      effect_skill_exchange_hit_target_vapor_for_condensate: onHit(transferVapor(1)),
      effect_skill_exchange_2_hit_target_vapor_for_condensate: onHit(transferVapor(2)),
      effect_skill_spend_1_condensate_for_50_power: hitEffect(spendForPower(1, 50), EffectTrigger.BeforeHit),
      effect_skill_spend_2_condensate_for_75_power: hitEffect(spendForPower(2, 75), EffectTrigger.BeforeHit),
      effect_skill_add_25_damage_per_target_vapor: skillDamageBonus(
        hitTargetVapor
          .first()
          .attribute('stack')
          .map(stack => 25 * stack),
        hitTargetVapor.condition((_, marks) => marks.length > 0),
      ),
      effect_skill_reduce_target_accuracy_15_for_5_turns: onHit(
        actualSkillTarget.apply(
          ops.addMark(accuracyLoss, {
            stack: 15,
            duration: 5,
          }),
        ),
      ),
      effect_skill_spend_opponent_vapor_for_def_1_stage: hitEffect(ctx => {
        if (!ctx.read(opponentVapor.first())) return
        opponentVapor.apply(ops.consumeStacks(1))(ctx)
        targets.ownerPet.apply(ops.changeStatStage('def', 1))(ctx)
      }, EffectTrigger.BeforeHit),
      effect_skill_spend_condensate_for_spd_1_stage: hitEffect(ctx => {
        if (!ctx.read(ownCondensate.first())) return
        ownCondensate.apply(ops.consumeStacks(1))(ctx)
        targets.ownerPet.apply(ops.changeStatStage('spd', 1))(ctx)
      }, EffectTrigger.BeforeHit),
      effect_skill_heal_25_percent_max_hp_plus_20_per_condensate: onHit(ctx => {
        const stack = ctx.read(ownCondensate.first().attribute('stack')) ?? 0
        const maxHp = ctx.read(targets.ownerPet.select(pet => pet.stat.maxHp).first())
        if (maxHp !== undefined) targets.ownerPet.apply(ops.heal(Math.floor(maxHp / 4) + 20 * stack))(ctx)
      }),
    })
  }
}
