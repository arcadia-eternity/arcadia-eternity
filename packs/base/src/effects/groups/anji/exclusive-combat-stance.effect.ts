import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, physicalDamage, specialDamage } from '../../shared/damage/damage-conditions'
import { activeOwnerMarks, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { beforeSkillHit } from '../../shared/skills/skill-events'

import { opponentCanBeDrowned } from '../../shared/marks/status-targets'

const boostChance = numberParam({ default: 50, tags: ['skill_effect_probability'] })

const drowningChance = numberParam({
  markId: 'mark_nishui',
  default: 20,
  tags: ['skill_effect_probability'],
})

const evasiveStance = 'mark_liushuiquan'
const criticalStance = 'mark_jiliuquan'

function whenInStance(mark: string) {
  return conditions.all(conditions.selfUsesSkill, ownerHasActiveMark(mark))
}

function stancePower(mark: string) {
  return {
    triggers: [EffectTrigger.AfterUseSkillCheck] as const,
    when: whenInStance(mark),
    apply: contexts.skillUse.apply(ops.addPower(50)),
  }
}

function stanceSureHit(mark: string) {
  return {
    triggers: [EffectTrigger.AfterUseSkillCheck] as const,
    when: whenInStance(mark),
    apply: contexts.skillUse.apply(ops.setSureHit(2)),
  }
}

function evasiveStanceStrikeBonus(category: Condition) {
  return {
    triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
    when: conditions.all(whenInStance(evasiveStance), nonEffectStrikeDamage, category),
    apply: changeDamagePercent(10),
  }
}

function enterExclusiveStance(attribute: 'evasion' | 'critRate', otherStance: string) {
  return {
    triggers: [EffectTrigger.OnMarkCreated] as const,
    when: () => true,
    apply: actions.sequence(
      activeOwnerMarks(otherStance).apply(ops.removeMark()),
      targets.ownerPet.apply(ops.addAttributeModifier(attribute, 'delta', 30)),
    ),
  }
}

@effectGroup({ id: 'exclusive-combat-stance' })
export class ExclusiveCombatStanceEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const evasive = requireMark(marks, evasiveStance)
    const critical = requireMark(marks, criticalStance)

    const drowning = requireMark(marks, 'mark_nishui')

    return defineEffects({
      effect_skill_add_mark_opponent_nishui_20_percent: {
        triggers: [EffectTrigger.OnHit],
        parameters: { probability: drowningChance },
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(drowningChance), opponentCanBeDrowned),
        apply: targets.opponentActive.apply(ops.addMark(drowning)),
      },
      effect_mark_add_30_evasion_and_remove_critical_stance: enterExclusiveStance('evasion', criticalStance),
      effect_mark_add_30_crit_rate_and_remove_evasive_stance: enterExclusiveStance('critRate', evasiveStance),
      effect_skill_apply_evasive_stance_to_self: beforeSkillHit(targets.ownerPet.apply(ops.addMark(evasive))),
      effect_skill_apply_critical_stance_to_self: beforeSkillHit(targets.ownerPet.apply(ops.addMark(critical))),
      effect_skill_add_50_power_with_evasive_stance: stancePower(evasiveStance),
      effect_skill_add_50_power_with_critical_stance: stancePower(criticalStance),
      effect_skill_add_one_hit_with_evasive_stance: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: whenInStance(evasiveStance),
        apply: contexts.skillUse.apply(ops.addMultihitResult(1)),
      },
      effect_skill_sure_hit_with_evasive_stance: stanceSureHit(evasiveStance),
      effect_skill_sure_hit_with_critical_stance: stanceSureHit(criticalStance),
      effect_skill_raise_self_spa_1_stage_50_percent: {
        parameters: { chance: boostChance },
        ...beforeSkillHit(targets.ownerPet.apply(ops.changeStatStage('spa', 1)), conditions.chance(boostChance)),
      },
      effect_skill_raise_self_atk_1_stage_50_percent: {
        parameters: { chance: boostChance },
        ...beforeSkillHit(targets.ownerPet.apply(ops.changeStatStage('atk', 1)), conditions.chance(boostChance)),
      },
      effect_ability_increase_special_damage_10_percent_with_evasive_stance: evasiveStanceStrikeBonus(specialDamage),
      effect_emblem_increase_physical_damage_10_percent_with_evasive_stance: evasiveStanceStrikeBonus(physicalDamage),
    })
  }
}
