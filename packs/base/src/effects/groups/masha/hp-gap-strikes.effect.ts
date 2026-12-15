import {
  conditions,
  contexts,
  defineEffects,
  numberParam,
  EffectTrigger,
  ops,
  targets,
  type EffectFrame,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, physicalDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { reflectedHalfHpLoss } from '../../shared/damage/damage-result'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark } from '../../shared/marks/mark-queries'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

function hpGapAtMost(limit: number) {
  return (ctx: EffectFrame) => {
    const user = ctx.read(targets.ownerPet.first())
    const target = ctx.read(targets.skillTarget.first())
    return user !== undefined && target !== undefined && Math.abs(user.currentHp - target.currentHp) <= limit
  }
}

function doublePower(limit: number) {
  return {
    triggers: [EffectTrigger.AfterUseSkillCheck] as const,
    when: conditions.all(conditions.selfUsesSkill, hpGapAtMost(limit)),
    apply: contexts.skillUse.apply(ops.amplifyPower(2)),
  }
}

function guaranteeCrit(limit: number) {
  return {
    triggers: [EffectTrigger.AfterUseSkillCheck] as const,
    when: conditions.all(conditions.selfUsesSkill, hpGapAtMost(limit)),
    apply: contexts.skillUse.apply(ops.setSureCrit()),
  }
}

@effectGroup({ id: 'hp-gap-strikes' })
export class HpGapStrikeEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const drowning = requireMark(marks, 'mark_nishui')
    const immobilization = requireMark(marks, 'mark_meihuo')
    const charmChance = numberParam({ default: 5, markId: immobilization.id, tags: ['skill_effect_probability'] })
    const reflection = requireMark(marks, 'mark_shuidun')
    const regeneration = requireMark(marks, 'mark_zhiyuzhiquan')

    return defineEffects({
      effect_ability_increase_attack_damage_10_percent_if_rage_above_opponent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, ctx => {
          const owner = ctx.read(targets.ownerPet.first())
          const opponent = ctx.read(targets.opponentPlayer.first())
          return owner !== undefined && opponent !== undefined && owner.currentRage > opponent.currentRage
        }),
        apply: changeDamagePercent(10),
      },
      effect_emblem_gain_5_rage_when_water_skill_hits_opponent: onSkillHit(
        targets.ownerPet.apply(ops.addRage(5)),
        contexts.skillUse.condition((_, uses) =>
          uses.some(use => use.element === 'Water' && use.actualTarget && use.actualTarget.owner !== use.origin),
        ),
      ),
      effect_skill_double_power_if_hp_gap_at_most_20: doublePower(20),
      effect_skill_double_power_if_hp_gap_at_most_130: doublePower(130),
      effect_skill_sure_crit_if_hp_gap_at_most_90: guaranteeCrit(90),
      effect_skill_sure_crit_if_hp_gap_at_most_110: guaranteeCrit(110),
      effect_skill_add_damage_45_if_hp_gap_at_most_80: skillDamageBonus(45, hpGapAtMost(80)),
      effect_skill_add_mark_nishui_if_hp_gap_at_most_50: beforeSkillHit(
        targets.skillTarget.apply(ops.addMark(drowning)),
        hpGapAtMost(50),
      ),
      effect_skill_gain_15_rage_if_hp_gap_at_most_100: beforeSkillHit(
        targets.ownerPet.apply(ops.addRage(15)),
        hpGapAtMost(100),
      ),
      effect_skill_raise_spe_1_stage_if_hp_gap_at_most_70: beforeSkillHit(
        targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
        hpGapAtMost(70),
      ),
      effect_skill_add_mark_reflect_half_physical_damage: markOnHit(targets.ownerPet, reflection),
      effect_mark_reflect_half_physical_skill_damage: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, physicalDamage),
        apply: targets.damageOriginPet.apply(ops.dealDamage(reflectedHalfHpLoss(Infinity))),
      },
      effect_skill_add_mark_regenerate_eighth_max_hp: markOnHit(targets.ownerPet, regeneration),
      effect_skill_add_mark_meihuo_5_percent: {
        parameters: { chance: charmChance },
        ...onSkillHit(targets.skillTarget.apply(ops.addMark(immobilization)), conditions.chance(charmChance)),
      },
    })
  }
}
