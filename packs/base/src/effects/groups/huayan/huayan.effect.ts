import {
  checks,
  conditions,
  contexts,
  defineEffects,
  numberParam,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { activeOpponentMarks, requireMark } from '../../shared/marks/mark-queries'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const bonusDamageChance = numberParam({ default: 40, tags: ['skill_effect_probability'] })
const boostChance = numberParam({ default: 50, tags: ['skill_effect_probability'] })

const fireSkill = contexts.skillUse.condition((_, casts) => casts.some(cast => cast.element === 'Fire'))
const burning = activeOpponentMarks('mark_ranshao')
const opponentIsBurning = burning.condition(checks.exists())

function extraHitsOnBurningTarget(extra: 2 | 3) {
  return {
    triggers: [EffectTrigger.BeforeMultiHit] as const,
    when: conditions.all(conditions.selfUsesSkill, opponentIsBurning),
    apply: contexts.skillUse.apply(ops.addMultihitResult(extra)),
  }
}

@effectGroup({ id: 'huayan' })
export class HuayanEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const burn = requireMark(marks, 'mark_ranshao')
    const powder = requireMark(marks, 'mark_huoyao')

    return defineEffects({
      effect_ability_amplify_outgoing_fire_attack_damage_10_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          contexts.damage.condition((_, events) => events.some(event => event.origin.skillElement === 'Fire')),
        ),
        apply: changeDamagePercent(10),
      },
      effect_emblem_apply_ranshao_on_fire_skill_hit: {
        ...onSkillHit(targets.opponentActive.apply(ops.addMark(burn)), fireSkill),
        priority: -1,
      },
      effect_mark_apply_ranshao_to_self_on_fire_skill_hit: {
        triggers: [EffectTrigger.OnHit],
        priority: -1,
        when: conditions.all(conditions.ownerIsHitTarget, conditions.skillActorDiffersFromOwner, fireSkill),
        apply: targets.ownerPet.apply(ops.addMark(burn)),
      },
      effect_skill_add_mark_opponent_huoyao: onSkillHit(targets.opponentActive.apply(ops.addMark(powder))),
      effect_skill_add_fixed_damage_80_40_percent_or_if_target_has_ranshao: {
        parameters: { chance: bonusDamageChance },
        ...skillDamageBonus(80, conditions.any(opponentIsBurning, conditions.chance(bonusDamageChance))),
      },
      effect_skill_add_multihit_2_if_target_has_ranshao: extraHitsOnBurningTarget(2),
      effect_skill_add_multihit_3_if_target_has_ranshao: extraHitsOnBurningTarget(3),
      effect_skill_remove_target_ranshao_on_hit: beforeSkillHit(burning.apply(ops.removeMark()), opponentIsBurning),
      effect_skill_raise_def_1_stage_50_percent: {
        parameters: { chance: boostChance },
        ...beforeSkillHit(targets.ownerPet.apply(ops.changeStatStage('def', 1)), conditions.chance(boostChance)),
      },
      effect_skill_add_rage_20_50_percent_on_hit: {
        parameters: { chance: boostChance },
        ...onSkillHit(targets.ownerPet.apply(ops.addRage(20)), conditions.chance(boostChance)),
      },
    })
  }
}
