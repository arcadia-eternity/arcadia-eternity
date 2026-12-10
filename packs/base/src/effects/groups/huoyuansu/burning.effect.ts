import {
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { activeOpponentMarks, requireMark, targetMarksById } from '../../shared/marks/mark-queries'
import { canBeBurned } from '../../shared/marks/status-targets'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const RANSHAO = 'mark_ranshao'
const targetBurningMarks = targetMarksById(RANSHAO).where(mark => mark.isActive)
const targetBurning = targetBurningMarks.condition(checks.exists())
const doublePowerChance = numberParam({ default: 35, tags: ['skill_effect_probability'] })

@effectGroup({ id: 'huoyuansu' })
export class HuoyuansuEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const burning = requireMark(marks, RANSHAO)
    const stun = requireMark(marks, 'mark_xuanyun')
    const burn = requireMark(marks, 'mark_shaoshang')

    return defineEffects({
      effect_mark_deal_20_damage_to_owner_at_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: targets.ownerPet.apply(ops.dealDamage(20)),
      },
      effect_ability_increase_fire_attack_damage_5_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          contexts.damage.condition((_, damage) => damage.some(event => event.origin.skillElement === 'Fire')),
        ),
        apply: changeDamagePercent(5),
      },
      effect_emblem_inflict_ranshao_on_zhuorifengbao_hit: onSkillHit(
        targets.opponentActive.apply(ops.addMark(burning)),
        contexts.skillUse.condition((_, casts) => casts.some(cast => cast.skill.baseId === 'skill_zhuorifengbao')),
      ),
      effect_skill_add_mark_opponent_ranshao: onSkillHit(targets.skillTarget.apply(ops.addMark(burning))),
      effect_skill_add_mark_target_xuanyun_if_has_ranshao: onSkillHit(
        targets.skillTarget.apply(ops.addMark(stun)),
        targetBurning,
      ),
      effect_skill_burn_target_if_has_ranshao: onSkillHit(
        targets.skillTarget.where(canBeBurned).apply(ops.addMark(burn)),
        targetBurning,
      ),
      effect_skill_reduce_target_rage_10_doubled_if_burning: onSkillHit(
        targets.skillTarget.apply(ops.reduceRage(targetBurningMarks.all().map(marks => (marks.length ? 20 : 10)))),
      ),
      effect_skill_add_fixed_damage_50_if_target_burning: skillDamageBonus(50, targetBurning),
      effect_skill_add_crit_rate_50_if_target_burning: afterSkillCheck(
        contexts.skillUse.apply(ops.addCritRate(50)),
        targetBurning,
      ),
      effect_skill_sure_hit_if_target_burning: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureHit()),
        targetBurning,
      ),
      effect_skill_raise_spe_1_stage_if_opponent_burning: beforeSkillHit(
        targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
        activeOpponentMarks(RANSHAO).condition(checks.exists()),
      ),
      effect_skill_sure_crit_if_target_burning: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureCrit()),
        targetBurning,
      ),
      effect_skill_consume_target_ranshao_to_add_damage_150: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: targetBurningMarks.apply(ops.payDamageStacks('all', undefined, { percent: 0, delta: 150 })),
      },
      effect_skill_double_power_35_percent_if_target_burning: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        parameters: { doublePowerChance },
        when: conditions.all(conditions.selfUsesSkill, targetBurning, conditions.chance(doublePowerChance)),
        apply: contexts.skillUse.apply(ops.amplifyPower(2)),
      },
    })
  }
}
