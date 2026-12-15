import {
  actions,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, physicalDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { fieldHasMark, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { skillCategory } from '../../shared/skills/skill-queries'

const rainId = 'mark_global_yutian'
const springId = 'mark_quanshui'
const rain = fieldHasMark(rainId)
const paidRage = defineEffectState({ id: 'base:spring-special-skill-payment', type: 'number', default: 0 })

@effectGroup({ id: 'rain-and-spring' })
export class RainAndSpringEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const weather = requireMark(marks, rainId)
    const spring = requireMark(marks, springId)
    const shield = requireMark(marks, 'mark_jushuidun')
    const immunity = requireMark(marks, 'mark_mianyiruohua')
    return defineEffects({
      effect_skill_randomly_set_rain_or_grant_rage_refund_mark: onSkillHit(
        actions.choose(
          conditions.chance(50),
          contexts.battle.apply(ops.addMark(weather)),
          targets.ownerPet.apply(ops.addMark(spring)),
        ),
      ),
      effect_mark_refund_special_skill_rage_on_hit: {
        operations: [{ operation: 'addRage', target: 'self' }],
        triggers: [EffectTrigger.BeforeUseSkillCheck, EffectTrigger.OnRageLoss, EffectTrigger.OnHit],
        when: ctx => {
          if (ctx.trigger === EffectTrigger.OnRageLoss)
            return ctx.parent.reason === 'skill' && ctx.parent.target === ctx.read(targets.ownerPet.first())?.owner
          return conditions.selfUsesSkill(ctx) && skillCategory('Special')(ctx)
        },
        apply: ctx => {
          if (ctx.trigger === EffectTrigger.BeforeUseSkillCheck) {
            ctx.ops.setEffectState(paidRage, 0)
          } else if (ctx.trigger === EffectTrigger.OnRageLoss) {
            ctx.ops.setEffectState(paidRage, ctx.parent.rageChangeResult)
          } else if (ctx.parent.landedHitCount === 1) {
            const payment = ctx.getEffectState(paidRage)
            ctx.ops.setEffectState(paidRage, 0)
            if (payment > 0) targets.ownerPet.apply(ops.addRage(payment))(ctx)
          }
        },
      },
      effect_ability_reduce_incoming_damage_10_percent_in_rain: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, rain),
        apply: changeDamagePercent(-10),
      },
      effect_emblem_increase_damage_10_percent_with_rage_refund_mark: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, ownerHasActiveMark(springId)),
        apply: changeDamagePercent(10),
      },
      effect_skill_add_power_40_in_rain: {
        ...afterSkillCheck(contexts.skillUse.apply(ops.addPower(40)), rain),
        priority: 1,
      },
      effect_skill_add_damage_45_in_rain: skillDamageBonus(45, rain),
      effect_skill_raise_priority_1_in_rain: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, rain),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_grant_physical_half_damage_shield: onSkillHit(targets.ownerPet.apply(ops.addMark(shield))),
      effect_mark_halve_incoming_physical_damage_unless_shield_ignored: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          conditions.selfBeDamaged,
          nonEffectStrikeDamage,
          physicalDamage,
          contexts.damage.condition((_, hits) => hits.some(hit => hit.policy.shields)),
        ),
        apply: changeDamagePercent(-50),
      },
      effect_skill_lower_target_def_1_in_rain: beforeSkillHit(
        targets.skillTarget.apply(ops.changeStatStage('def', -1)),
        rain,
      ),
      effect_skill_sure_hit_in_rain: afterSkillCheck(contexts.skillUse.apply(ops.setSureHit()), rain),
      effect_skill_raise_crit_rate_50_in_rain: afterSkillCheck(contexts.skillUse.apply(ops.addCritRate(50)), rain),
      effect_skill_gain_one_turn_debuff_immunity_if_first: onSkillHit(
        targets.ownerPet.apply(ops.addMark(immunity, { duration: 1 })),
        conditions.firstSkillThisTurn,
        conditions.not(ownerHasActiveMark(immunity.id)),
      ),
    })
  }
}
