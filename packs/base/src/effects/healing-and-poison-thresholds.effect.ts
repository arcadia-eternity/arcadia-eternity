import { conditions, contexts, defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { nonEffectStrikeDamage, skillDamageBonus } from './damage-conditions'
import { activeOwnerMarks, requireMark } from './mark-queries'
import { actualSkillTarget } from './skill-queries'

const RECOVERY_CHARGE = 'mark_liangyejinghua'
const POISON_CHARGE = 'mark_duzhijinghua'
const POISON = 'mark_zhongdu'
const POISON_BURST = 'mark_duyebaofa'
const RECOVERY = 'mark_huifu'
const SHIELD = 'mark_tiemupingzhang'
const ACCURACY = 'mark_mihuancao'

const ownerMaxHp = targets.ownerPet.first().attribute('maxHp')
const ownerRecoveryCharges = activeOwnerMarks(RECOVERY_CHARGE)
const reachedSecondStack = contexts.stack.condition((_, events) =>
  events.some(event => event.stacksBefore < 2 && event.stacksAfter >= 2),
)

function healFraction(fraction: number) {
  return targets.ownerPet.apply(ops.heal(ownerMaxHp.map(maxHp => Math.floor(maxHp * fraction))))
}

@effectGroup({ id: 'healing-and-poison-thresholds' })
export class HealingAndPoisonThresholdEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const recoveryCharge = requireMark(marks, RECOVERY_CHARGE)
    const poisonCharge = requireMark(marks, POISON_CHARGE)
    const poison = requireMark(marks, POISON)
    const poisonBurst = requireMark(marks, POISON_BURST)
    const shield = requireMark(marks, SHIELD)
    const accuracy = requireMark(marks, ACCURACY)

    const applyRecoveryChargeHeal = healFraction(1 / 6)
    const consumeRecoveryCharges = targets.sourceMark.apply(ops.consumeStacks(2))
    const dealPoisonBurst = targets.ownerPet.apply(ops.dealDamage(100))
    const removePoisonBurst = targets.sourceMark.apply(ops.removeMark())
    const healQuarter = healFraction(0.25)
    const extendRecovery = activeOwnerMarks(RECOVERY).apply(ops.addMarkDuration(2))

    return defineEffects({
      effect_skill_add_mark_self_recovery_charge_on_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(recoveryCharge, { stack: 1 })),
      },
      effect_mark_recovery_charge_heal_one_sixth_and_consume_at_2: {
        triggers: [EffectTrigger.OnStack],
        when: ctx => ctx.parent.existingMark === ctx.read(targets.sourceMark.first()) && reachedSecondStack(ctx),
        apply: ctx => {
          applyRecoveryChargeHeal(ctx)
          consumeRecoveryCharges(ctx)
        },
      },
      effect_emblem_increase_healing_20_percent_if_has_recovery_charge: {
        triggers: [EffectTrigger.OnBeforeHeal],
        when: conditions.all(
          conditions.selfBeHealed,
          ownerRecoveryCharges.condition((_, instances) => instances.length > 0),
        ),
        apply: contexts.heal.apply(ops.modifyHeal({ percent: 20, delta: 0 })),
      },
      effect_skill_add_mark_target_poison_charge_on_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: actualSkillTarget.apply(ops.addMark(poisonCharge, { stack: 1 })),
      },
      effect_mark_poison_charge_add_poison_at_2: {
        triggers: [EffectTrigger.OnStack],
        when: ctx => ctx.parent.existingMark === ctx.read(targets.sourceMark.first()) && reachedSecondStack(ctx),
        apply: targets.ownerPet.apply(ops.addMark(poison)),
      },
      effect_ability_reduce_healing_50_percent_if_opponent_has_poison_charge: {
        triggers: [EffectTrigger.OnBeforeHeal],
        when: conditions.all(
          conditions.ownerIsActive,
          contexts.heal.condition((ctx, events) => {
            const opponent = ctx.read(targets.opponentActive.first())
            return events.some(
              event =>
                event.target === opponent &&
                event.target.marks.some(mark => mark.isActive && mark.baseId === POISON_CHARGE),
            )
          }),
        ),
        apply: contexts.heal.apply(ops.modifyHeal({ percent: -50, delta: 0 })),
      },
      effect_skill_add_mark_target_poison_expiry_burst_if_poisoned: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(
          conditions.selfUsesSkill,
          actualSkillTarget.condition((_, pets) =>
            pets.some(pet => pet.marks.some(mark => mark.isActive && mark.baseId === POISON)),
          ),
        ),
        apply: actualSkillTarget.apply(ops.addMark(poisonBurst)),
      },
      effect_mark_deal_100_damage_on_owner_poison_expiry: {
        triggers: [EffectTrigger.OnRemoveMark],
        when: ctx => ctx.parent.mark.baseId === POISON && ctx.parent.mark.owner === ctx.read(targets.ownerPet.first()),
        apply: ctx => {
          if (ctx.parent.reason === 'expiry') dealPoisonBurst(ctx)
          removePoisonBurst(ctx)
        },
      },
      effect_skill_add_mark_self_round_half_strike_damage: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(shield)),
      },
      effect_mark_reduce_incoming_strike_damage_50_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage),
        apply: contexts.damage.apply(ops.modifyDamage({ percent: -50, delta: 0 })),
      },
      effect_skill_heal_self_25_percent_and_extend_recovery_2: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.selfUsesSkill,
        apply: ctx => {
          healQuarter(ctx)
          extendRecovery(ctx)
        },
      },
      effect_skill_add_damage_equal_to_opponent_current_rage: skillDamageBonus(
        targets.opponentPlayer.first().map(player => player.currentRage),
      ),
      effect_skill_add_damage_equal_to_opponent_missing_rage: skillDamageBonus(
        targets.opponentPlayer.first().map(player => player.maxRage - player.currentRage),
      ),
      effect_skill_add_mark_self_round_accuracy_bonus_20_on_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(accuracy)),
      },
      effect_mark_add_skill_accuracy_20: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.selfUsesSkill,
        apply: contexts.skillUse.apply(ops.addAccuracy(20)),
      },
      effect_skill_heal_self_10_percent_max_hp_on_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: healFraction(0.1),
      },
    })
  }
}
