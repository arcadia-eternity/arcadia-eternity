import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { rageCap } from '../../shared/attributes/pet-values'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { damageSkillElement, nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark } from '../../shared/marks/mark-queries'
import { afterSkillCheck, beforeSkillHit } from '../../shared/skills/skill-events'

const opponentHp = (matches: (hp: number, maxHp: number) => boolean) =>
  contexts.skillUse.condition((_, uses) =>
    uses.some(
      ({ actualTarget, pet }) =>
        actualTarget && actualTarget.owner !== pet.owner && matches(actualTarget.currentHp, actualTarget.stat.maxHp),
    ),
  )

const damageTargetAboveHalf = contexts.damage.condition((_, events) =>
  events.some(({ target }) => target.currentHp * 2 > target.stat.maxHp),
)

const opponentAboveHalf = opponentHp((hp, maxHp) => hp * 2 > maxHp)
const opponentBelowHalf = opponentHp((hp, maxHp) => hp * 2 < maxHp)

function doublePowerWhen(condition: Condition) {
  return {
    triggers: [EffectTrigger.AfterUseSkillCheck] as const,
    when: conditions.all(conditions.selfUsesSkill, condition),
    apply: contexts.skillUse.apply(ops.amplifyPower(2)),
  }
}

function sureCritWhen(condition: Condition) {
  return {
    triggers: [EffectTrigger.AfterUseSkillCheck] as const,
    when: conditions.all(conditions.selfUsesSkill, condition),
    apply: contexts.skillUse.apply(ops.setSureCrit()),
  }
}

const paralysisChance = numberParam({
  markId: 'mark_tanhuan',
  default: 5,
  tags: ['skill_effect_probability'],
})

@effectGroup({ id: 'health-threshold-attacks' })
export class HealthThresholdAttackEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const armor = requireMark(marks, 'mark_yinengkui')
    const paralysis = requireMark(marks, 'mark_tanhuan')
    const revengeBonus = values.combine(
      contexts.damage.select(hit => hit.target.currentRage).first(),
      contexts.damage.select(hit => rageCap(hit.target)).first(),
      (rage, maxRage) => {
        if (rage === maxRage) return 25
        if (rage > 70) return 15
        if (rage > 50) return 10
        return 0
      },
    )

    return defineEffects({
      effect_ability_increase_attack_damage_10_15_25_percent_by_opponent_rage: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: changeDamagePercent(revengeBonus),
      },
      effect_emblem_increase_psychic_skill_damage_10_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, damageSkillElement('Psychic')),
        apply: changeDamagePercent(10),
      },
      effect_skill_double_power_if_opponent_full_hp: doublePowerWhen(opponentHp((hp, maxHp) => hp === maxHp)),
      effect_skill_add_quarter_damage_reflection_to_self: markOnHit(targets.ownerPet, armor),
      effect_skill_sure_hit_if_opponent_hp_above_three_quarters: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureHit()),
        opponentHp((hp, maxHp) => hp * 4 > maxHp * 3),
      ),
      effect_skill_add_damage_45_if_opponent_hp_above_half: skillDamageBonus(45, damageTargetAboveHalf),
      effect_skill_reduce_opponent_rage_10_if_hp_below_half: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          contexts.damageResult.condition((ctx, results) =>
            results.some(result => result.hpBefore * 2 < (ctx.read(contexts.damage.first())?.target.stat.maxHp ?? 0)),
          ),
        ),
        apply: contexts.damage.select(hit => hit.target).apply(ops.reduceRage(10)),
      },
      effect_skill_sure_crit_if_opponent_hp_below_quarter: sureCritWhen(opponentHp((hp, maxHp) => hp * 4 < maxHp)),
      effect_skill_ignore_shield_if_opponent_hp_above_quarter: afterSkillCheck(
        contexts.skillUse.apply(ops.setIgnoreShield()),
        opponentHp((hp, maxHp) => hp * 4 > maxHp),
      ),
      effect_skill_add_mark_opponent_tanhuan_5_percent: {
        triggers: [EffectTrigger.OnHit],
        parameters: { chance: paralysisChance },
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(paralysisChance)),
        apply: targets.opponentActive.apply(ops.addMark(paralysis)),
      },
      effect_skill_raise_spe_1_stage_if_opponent_hp_below_three_quarters: beforeSkillHit(
        targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
        opponentHp((hp, maxHp) => hp * 4 < maxHp * 3),
      ),
      effect_skill_double_power_if_opponent_hp_above_half: doublePowerWhen(opponentAboveHalf),
      effect_skill_sure_crit_if_opponent_hp_below_half: sureCritWhen(opponentBelowHalf),
    })
  }
}
