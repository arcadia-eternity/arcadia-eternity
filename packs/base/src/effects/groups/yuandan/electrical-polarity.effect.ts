import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type Pet,
  type Selector,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamageAmount, changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { activeOpponentMarks, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { multiplySkillPower } from '../../shared/skills/power'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const positiveId = 'mark_zhengdianji'
const negativeId = 'mark_fudianji'
const positive = ownerHasActiveMark(positiveId)
const negative = ownerHasActiveMark(negativeId)
const opponentPositive = activeOpponentMarks(positiveId).condition(checks.exists())
const opponentNegative = activeOpponentMarks(negativeId).condition(checks.exists())
const bothPositive = conditions.all(positive, opponentPositive)
const bothNegative = conditions.all(negative, opponentNegative)
const matching = conditions.any(bothPositive, bothNegative)
const positiveVsNegative = conditions.all(positive, opponentNegative)
const negativeVsPositive = conditions.all(negative, opponentPositive)
const opposite = conditions.any(positiveVsNegative, negativeVsPositive)
const boostedSpecialAttack = ownerHasActiveMark('stat_stage_spa_up')

@effectGroup({ id: 'electrical-polarity' })
export class ElectricalPolarity {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const positiveMark = requireMark(marks, positiveId)
    const negativeMark = requireMark(marks, negativeId)
    const coat = requireMark(marks, 'mark_dianguangwaiyi')
    const paralysis = requireMark(marks, 'mark_mabi')
    const rollPolarity = (pet: Selector<Pet>) =>
      actions.choose(conditions.chance(50), pet.apply(ops.addMark(positiveMark)), pet.apply(ops.addMark(negativeMark)))

    return defineEffects({
      effect_skill_randomize_both_pets_polarities: onSkillHit(
        actions.sequence(rollPolarity(targets.ownerPet), rollPolarity(targets.skillTarget)),
      ),
      effect_skill_double_power_if_both_polarities_positive: multiplySkillPower(2, bothPositive),
      effect_skill_double_power_if_matching_polarities: multiplySkillPower(2, matching),
      effect_skill_increase_priority_1_if_negative_polarity: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, negative),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_raise_spa_if_matching_polarities_otherwise_restore_40_rage: beforeSkillHit(
        actions.choose(
          matching,
          targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
          targets.ownerPet.apply(ops.addRage(40)),
        ),
      ),
      effect_skill_minimum_100_attack_damage_if_both_polarities_negative: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, bothNegative),
        apply: contexts.damage.apply(ops.setDamageThreshold({ min: 100 })),
      },
      effect_skill_reduce_target_spe_if_matching_polarities_otherwise_spd: beforeSkillHit(
        actions.choose(
          matching,
          targets.skillTarget.apply(ops.changeStatStage('spe', -1)),
          targets.skillTarget.apply(ops.changeStatStage('spd', -1)),
        ),
      ),
      effect_skill_apply_three_turn_attack_damage_cap_100: markOnHit(targets.ownerPet, coat),
      effect_skill_reduce_target_rage_10_if_opposite_polarities: onSkillHit(
        targets.skillTarget.apply(ops.reduceRage(10)),
        conditions.any(
          conditions.all(
            positive,
            targets.skillTargetMarks
              .byMarkId(negativeId)
              .where(mark => mark.isActive)
              .condition(checks.exists()),
          ),
          conditions.all(
            negative,
            targets.skillTargetMarks
              .byMarkId(positiveId)
              .where(mark => mark.isActive)
              .condition(checks.exists()),
          ),
        ),
      ),
      effect_skill_heal_13_percent_if_negative_attacks_positive: onSkillHit(
        targets.ownerPet.apply(ops.healByMaxHp(13)),
        negativeVsPositive,
      ),
      effect_skill_raise_atk_1_and_restore_30_rage_if_spa_raised: beforeSkillHit(
        actions.sequence(
          targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
          targets.ownerPet.apply(ops.addRage(30)),
        ),
        boostedSpecialAttack,
      ),
      effect_skill_paralyze_if_positive_attacks_negative: onSkillHit(
        targets.skillTarget.apply(ops.addMark(paralysis)),
        positiveVsNegative,
      ),
      effect_ability_add_turn_rage_5_if_opposite_polarities: {
        triggers: [EffectTrigger.BeforeRageGain],
        when: conditions.all(
          conditions.ownerIsActive,
          conditions.ownerReceivesRage,
          opposite,
          contexts.rage.condition((_, events) => events.some(event => event.reason === 'turn')),
        ),
        apply: contexts.rage.apply(ops.modifyRage({ percent: 0, delta: 5 })),
      },
      effect_ability_increase_attack_damage_10_percent_if_matching_polarities: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, matching),
        apply: changeDamagePercent(10),
      },
      effect_emblem_add_15_attack_damage_if_positive_polarity: skillDamageBonus(15, positive),
      effect_emblem_reduce_attack_damage_taken_by_15_if_negative_polarity: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, negative),
        apply: changeDamageAmount(-15),
      },
    })
  }
}
