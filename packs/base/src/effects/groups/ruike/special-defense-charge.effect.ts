import {
  actions,
  attributeModifierPoints,
  conditions,
  contexts,
  defineEffects,
  numberParam,
  EffectTrigger,
  ops,
  selectFrom,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamageAmount, changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, specialDamage } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { activeOpponentMarks, activeOwnerMarks, requireMark } from '../../shared/marks/mark-queries'
import { stackCost } from '../../shared/marks/spend-stacks'
import { onSkillHit } from '../../shared/skills/skill-events'
import { afterOpponentSkill } from '../../shared/skills/skill-queries'

const defenseDropChance = numberParam({ default: 35, tags: ['skill_effect_probability'] })

const DEFENSE_CHARGE = 'mark_shuimang'
const SPEED_CHARGE = 'mark_shuiwen'
const SPECIAL_VULNERABILITY = 'mark_yuwu'
const ACCURACY_PENALTY = 'mark_mingzhongxiajiang_5_rounds'

const charge = activeOwnerMarks(DEFENSE_CHARGE)
const stacks = charge.first().attribute('stack')
const hasCharge = charge.condition((_, marks) => marks.some(mark => mark.stack >= 1))
const isCharged = charge.condition((_, marks) => marks.some(mark => mark.stack >= 2))
const first = conditions.all(conditions.selfUsesSkill, conditions.firstSkillThisTurn)
const maxHp = targets.ownerPet.first().attribute('maxHp')

function healPerCharge(percent: number) {
  return targets.ownerPet.apply(
    ops.heal(values.combine(maxHp, stacks, (hp, stack) => Math.floor((hp * stack * percent) / 100))),
  )
}

@effectGroup({ id: 'special-defense-charge' })
export class SpecialDefenseChargeEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const defenseCharge = requireMark(marks, DEFENSE_CHARGE)
    const speedCharge = requireMark(marks, SPEED_CHARGE)
    const vulnerability = requireMark(marks, SPECIAL_VULNERABILITY)
    const accuracyPenalty = requireMark(marks, ACCURACY_PENALTY)
    const confusion = requireMark(marks, 'mark_mihuo')
    const confusionChance = numberParam({ default: 70, markId: confusion.id, tags: ['skill_effect_probability'] })
    const drowning = requireMark(marks, 'mark_nishui')
    const freeze = requireMark(marks, 'mark_bingdong')
    const opponentDrowning = activeOpponentMarks(drowning.id)
    const opponentFrozen = activeOpponentMarks(freeze.id)
    const cost = stackCost(2, DEFENSE_CHARGE)

    return defineEffects({
      effect_mark_raise_spd_by_25_per_stack: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: targets.ownerPet.apply(
          ops.bindAttribute({
            key: 'special-defense-charge-spd',
            attribute: 'spd',
            operation: 'delta',
            value: targets.sourceMark
              .first()
              .capture({ key: 'source', scope: 'binding' })
              .attribute('stack')
              .follow({ key: 'stack' })
              .map(stack => attributeModifierPoints(stack * 25)),
            stacking: 'append',
            lifetime: 'sourceMark',
            missing: 'detach',
          }),
        ),
      },
      effect_ability_reduce_special_damage_taken_20_per_defense_charge: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, specialDamage, hasCharge),
        apply: changeDamageAmount(stacks.map(stack => -20 * stack)),
      },
      effect_emblem_gain_speed_charge_after_opponent_skill: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.ownerUsesSkill, afterOpponentSkill),
        apply: targets.ownerPet.apply(ops.addMark(speedCharge, { stack: 1 })),
      },
      effect_mark_increase_special_attack_damage_taken_50_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, specialDamage),
        apply: changeDamagePercent(50),
      },
      effect_skill_gain_special_defense_charge: markOnHit(targets.ownerPet, defenseCharge, { stack: 1 }),
      effect_skill_heal_self_30_if_first: {
        triggers: [EffectTrigger.OnHit],
        when: first,
        apply: targets.ownerPet.apply(ops.heal(30)),
      },
      effect_skill_confuse_opponent_70_percent_if_first: {
        parameters: { chance: confusionChance },
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(first, conditions.chance(confusionChance)),
        apply: targets.skillTarget.apply(ops.addMark(confusion)),
      },
      effect_skill_replace_drowning_with_freeze_spending_defense_charges: onSkillHit(
        actions.sequence(
          targets.skillTarget.apply(ops.addMark(freeze)),
          actions.choose(
            opponentFrozen.condition((_, marks) => marks.length > 0),
            actions.sequence(opponentDrowning.apply(ops.removeMark()), charge.apply(ops.removeMark())),
          ),
        ),
        opponentDrowning.condition((_, found) => found.length > 0),
      ),
      effect_skill_reduce_opponent_def_1_stage_35_percent_if_first: {
        parameters: { chance: defenseDropChance },
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(first, conditions.chance(defenseDropChance)),
        apply: targets.skillTarget.apply(ops.changeStatStage('def', -1)),
      },
      effect_skill_spend_2_defense_charges_to_inflict_drowning: {
        parameters: { cost },
        ...onSkillHit(charge.apply(ops.consumeStacks(cost, targets.skillTarget.apply(ops.addMark(drowning))))),
      },
      effect_skill_inflict_special_vulnerability_with_2_defense_charges: onSkillHit(
        targets.skillTarget.apply(ops.addMark(vulnerability)),
        isCharged,
      ),
      effect_skill_transfer_negative_stages_and_copy_status_if_first: {
        operations: [
          { operation: 'transferStatStages', target: 'opponent' },
          { operation: 'addMark', target: 'opponent' },
        ],
        markRelations: [
          { operation: 'check', target: 'self', mark: { tag: ['status', 'exceptional'] } },
          { operation: 'add', target: 'opponent', mark: { tag: ['status', 'exceptional'] } },
        ],
        triggers: [EffectTrigger.BeforeHit],
        when: first,
        apply: ctx => {
          targets.opponentActive.apply(
            ops.transferStatStages(targets.ownerPet.first(), {
              strategy: 'negative',
            }),
          )(ctx)
          for (const status of ctx.read(targets.ownerMarks.all())) {
            if (!status.isActive || !status.tags.some(tag => tag === 'status' || tag === 'exceptional')) continue
            targets.opponentActive.apply(
              ops.addMark(selectFrom([status.base]).first(), {
                stack: status.stack,
                duration: status.duration,
              }),
            )(ctx)
          }
        },
      },
      effect_skill_reduce_opponent_accuracy_15_with_2_defense_charges_if_first: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(first, isCharged),
        apply: targets.skillTarget.apply(ops.addMark(accuracyPenalty, { stack: 15 })),
      },
      effect_skill_heal_self_7_percent_max_hp_per_defense_charge: onSkillHit(healPerCharge(7), hasCharge),
      effect_skill_heal_self_17_percent_max_hp_if_first: {
        triggers: [EffectTrigger.OnHit],
        when: first,
        apply: targets.ownerPet.apply(ops.heal(maxHp.map(hp => Math.floor((hp * 17) / 100)))),
      },
      effect_skill_heal_self_5_percent_max_hp_per_defense_charge_if_first: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(first, hasCharge),
        apply: healPerCharge(5),
      },
      effect_skill_min_damage_90_with_one_defense_charge: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          charge.condition((_, marks) => marks.some(mark => mark.stack === 1)),
        ),
        apply: contexts.damage.apply(ops.setDamageThreshold({ min: 90 })),
      },
      effect_skill_increase_damage_50_percent_with_2_defense_charges: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, isCharged),
        apply: changeDamagePercent(50),
      },
      effect_skill_clear_self_negative_and_opponent_positive_special_stages_if_first: {
        triggers: [EffectTrigger.BeforeHit],
        when: first,
        apply: actions.sequence(
          targets.ownerPet.apply(
            ops.clearStatStages({
              stats: ['spa', 'spd'],
              strategy: 'negative',
            }),
          ),
          targets.opponentActive.apply(
            ops.clearStatStages({
              stats: ['spa', 'spd'],
              strategy: 'positive',
            }),
          ),
        ),
      },
    })
  }
}
