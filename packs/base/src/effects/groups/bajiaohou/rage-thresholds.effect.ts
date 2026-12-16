import { conditions, contexts, defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { above, below } from '../../shared/attributes/number-conditions'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark } from '../../shared/marks/mark-queries'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck, onSkillHit } from '../../shared/skills/skill-events'

const ragePayment = 'effect_skill_spend_all_remaining_rage_on_hit'
const ownerRage = targets.ownerPet.select(pet => pet.currentRage).first()
const missingHpPercent = targets.skillTarget
  .select(pet => Math.floor(((pet.stat.maxHp - pet.currentHp) * 100) / pet.stat.maxHp))
  .first()

@effectGroup({ id: 'combat-rage-thresholds' })
export class CombatRageThresholdEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    return defineEffects({
      effect_ability_increase_strike_damage_5_percent_if_rage_above_30: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, above(ownerRage, 30)),
        apply: changeDamagePercent(5),
      },
      effect_emblem_reduce_strike_damage_taken_15_percent_if_rage_below_30: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, below(ownerRage, 30)),
        apply: changeDamagePercent(-15),
      },
      effect_skill_add_power_30_if_rage_above_30: addSkillPower(30, above(ownerRage, 30)),
      effect_skill_grant_mark_zhandoukuangnu: markOnHit(targets.ownerPet, requireMark(marks, 'mark_zhandoukuangnu')),
      effect_skill_add_damage_40_if_rage_above_40: skillDamageBonus(40, above(ownerRage, 40)),
      [ragePayment]: onSkillHit(targets.ownerPet.apply(ops.reduceRage(ownerRage)), above(ownerRage, 0)),
      effect_skill_heal_half_percent_max_hp_per_point_of_all_rage_spent: {
        operations: [{ operation: 'heal', target: 'self' }],
        triggers: [EffectTrigger.OnRageLoss],
        when: ctx => {
          const origin = ctx.parent.parent
          return (
            ctx.parent.rageChangeResult > 0 &&
            origin.type === 'effect' &&
            origin.effect?.id === ragePayment &&
            origin.source === ctx.read(targets.sourceSkill.first())
          )
        },
        apply: ctx => {
          const owner = ctx.read(targets.ownerPet.first())
          if (owner)
            targets.ownerPet.apply(ops.heal(Math.floor((owner.stat.maxHp * ctx.parent.rageChangeResult) / 200)))(ctx)
        },
      },
      effect_skill_sure_hit_if_rage_above_50: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureHit()),
        above(ownerRage, 50),
      ),
      effect_skill_add_2_damage_per_missing_percent_target_hp: skillDamageBonus(
        missingHpPercent.map(percent => 2 * percent),
      ),
    })
  }
}
