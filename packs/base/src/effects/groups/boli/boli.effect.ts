import {
  checks,
  conditions,
  contexts,
  defineEffects,
  numberParam,
  EffectTrigger,
  ops,
  targets,
  values,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { opponentActiveValues, ownerPetValues } from '../../shared/attributes/pet-values'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { activeOpponentMarks, requireMark } from '../../shared/marks/mark-queries'
import { opponentCanBeFrostbitten } from '../../shared/marks/status-targets'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { skillHasTag } from '../../shared/skills/skill-queries'

const FEAR = 'mark_haipa'
const CONFUSE = 'mark_hunmi'
const FROSTBITE = 'mark_dongshang'
const ANCESTOR = 'mark_xianzubinghun'

const opponentBelowHalf = targets.opponentActive.condition((_, pets) => {
  const pet = pets[0]
  return !!pet && pet.currentHp * 2 < pet.stat.maxHp
})

const opponentBelowQuarter = targets.opponentActive.condition((_, pets) => {
  const pet = pets[0]
  return !!pet && pet.currentHp * 4 < pet.stat.maxHp
})

const opponentHasFear = activeOpponentMarks(FEAR).condition(checks.exists())

const opponentHasConfuse = activeOpponentMarks(CONFUSE).condition(checks.exists())

function powerWhen(condition: Condition, multiplier: number) {
  return {
    triggers: [EffectTrigger.AfterUseSkillCheck] as const,
    priority: 0,
    when: conditions.all(conditions.selfUsesSkill, condition),
    apply: contexts.skillUse.apply(ops.amplifyPower(multiplier)),
  }
}

@effectGroup({ id: 'boli' })
export class BoliEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const fear = requireMark(marks, FEAR)
    const confuse = requireMark(marks, CONFUSE)
    const frostbite = requireMark(marks, FROSTBITE)
    const confuseChance = numberParam({ default: 50, markId: confuse.id, tags: ['skill_effect_probability'] })
    const frostbiteChance = numberParam({ default: 50, markId: frostbite.id, tags: ['skill_effect_probability'] })
    const fearChance = numberParam({ default: 50, markId: fear.id, tags: ['skill_effect_probability'] })
    const ancestor = requireMark(marks, ANCESTOR)

    return defineEffects({
      effect_ability_increase_damage_10_percent_if_opponent_hp_below_half: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, opponentBelowHalf),
        apply: changeDamagePercent(10),
      },
      effect_emblem_sure_hit_for_guaixiao_skills: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, skillHasTag('guaixiao')),
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_skill_add_mark_opponent_hunmi_50_percent_if_opponent_hp_below_half: {
        parameters: { chance: confuseChance },
        ...onSkillHit(
          targets.opponentActive.apply(ops.addMark(confuse)),
          opponentBelowHalf,
          conditions.chance(confuseChance),
        ),
      },
      effect_skill_double_power_if_opponent_has_hunmi_after_check: powerWhen(opponentHasConfuse, 2),
      effect_skill_deal_opponent_current_hp_13_percent_max_400: onSkillHit(
        targets.opponentActive.apply(
          ops.dealDamage(
            values.combine(opponentActiveValues.hp, targets.opponentActive.first().attribute('maxHp'), current =>
              Math.min(400, Math.floor(current * 0.13)),
            ),
          ),
        ),
      ),
      effect_skill_double_power_if_opponent_hp_below_quarter_after_check: powerWhen(opponentBelowQuarter, 2),
      effect_skill_add_mark_opponent_xianzubinghun: markOnHit(targets.opponentActive, ancestor),
      effect_skill_add_mark_opponent_dongshang_50_percent: {
        parameters: { chance: frostbiteChance },
        ...onSkillHit(
          targets.opponentActive.apply(ops.addMark(frostbite)),
          opponentCanBeFrostbitten,
          conditions.chance(frostbiteChance),
        ),
      },
      effect_skill_heal_self_60_90_120_by_hp_ratio: afterSkillCheck(
        targets.ownerPet.apply(
          ops.heal(
            values.combine(ownerPetValues.hp, targets.ownerPet.first().attribute('maxHp'), (current, max) => {
              const ratio = max > 0 ? current / max : 1
              if (ratio < 0.1) return 120
              if (ratio < 0.4) return 90
              return 60
            }),
          ),
        ),
      ),
      effect_skill_add_mark_opponent_haipa_50_percent_if_opponent_hp_below_half: {
        parameters: { chance: fearChance },
        ...onSkillHit(
          targets.opponentActive.apply(ops.addMark(fear)),
          opponentBelowHalf,
          conditions.chance(fearChance),
        ),
      },
      effect_skill_double_power_if_opponent_has_haipa_after_check: powerWhen(opponentHasFear, 2),
      effect_skill_reduce_opponent_def_1_stage_if_opponent_hp_below_half_before_hit: beforeSkillHit(
        targets.opponentActive.apply(ops.changeStatStage('def', -1)),
        opponentBelowHalf,
      ),
      effect_mark_prevent_owner_healing: {
        triggers: [EffectTrigger.OnBeforeHeal],
        priority: 0,
        when: conditions.selfBeHealed,
        apply: contexts.heal.apply(ops.disableContext()),
      },
    })
  }
}
