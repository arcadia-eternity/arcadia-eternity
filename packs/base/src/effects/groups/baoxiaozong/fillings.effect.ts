import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { damageSkillElement, nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { damageHpLoss } from '../../shared/damage/damage-result'
import { markOnHit } from '../../shared/marks/apply-mark'
import { activeOwnerMarks, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { multiplySkillPower } from '../../shared/skills/power'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { opponentHasElement } from '../../shared/skills/skill-queries'

@effectGroup({ id: 'alternating-fillings' })
export class FillingEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const mark = (id: string) => requireMark(marks, id)
    const salty = mark('mark_xianxinzong')
    const sweet = mark('mark_tianxinzong')
    const hasSalty = ownerHasActiveMark(salty.id)
    const hasSweet = ownerHasActiveMark(sweet.id)
    const either = conditions.any(hasSalty, hasSweet)
    const owner = targets.ownerPet
    const attack = conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage)
    const chance = numberParam({ default: 20, tags: ['skill_effect_probability'] })
    const bonus = () => numberParam({ default: 15, tags: ['filling_bonus'] })
    const healing = bonus()
    const damage = bonus()
    return defineEffects({
      effect_ability_reduce_damage_5_with_either_filling: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, either),
        apply: changeDamagePercent(-5),
      },
      effect_emblem_increase_filling_bonus_by_5: {
        triggers: [EffectTrigger.OnBattleStart],
        apply: owner.apply(ops.addTaggedParameterModifier('filling_bonus', 'delta', 5)),
      },
      effect_skill_heal_self_25_percent_max_hp_on_hit: onSkillHit(
        owner.apply(ops.heal(ownerPetValues.maxHpDividedBy(4))),
      ),
      effect_skill_alternate_salty_and_sweet_filling: onSkillHit(
        actions.choose(
          hasSalty,
          actions.sequence(activeOwnerMarks(salty.id).apply(ops.removeMark()), owner.apply(ops.addMark(sweet))),
          actions.sequence(activeOwnerMarks(sweet.id).apply(ops.removeMark()), owner.apply(ops.addMark(salty))),
        ),
      ),
      effect_mark_boost_grass_damage_with_salty_filling: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        parameters: { damage },
        when: conditions.all(attack, damageSkillElement('Grass')),
        apply: changeDamagePercent(damage),
      },
      effect_mark_boost_healing_with_sweet_filling: {
        triggers: [EffectTrigger.OnBeforeHeal],
        parameters: { healing },
        when: conditions.selfBeHealed,
        apply: contexts.heal.apply(ops.modifyHeal({ percent: healing, delta: 0 })),
      },
      effect_skill_drain_quarter_with_sweet_filling: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(attack, hasSweet),
        apply: owner.apply(ops.heal(damageHpLoss.map(loss => Math.floor(loss / 4)))),
      },
      effect_skill_inflict_strong_bleeding_with_salty_filling: onSkillHit(
        targets.skillTarget.apply(ops.addMark(mark('mark_qiangliliuxie'))),
        hasSalty,
      ),
      effect_skill_gain_100_shield_or_150_with_sweet_filling: onSkillHit(
        owner.apply(ops.addMark(mark('mark_zongyebaoguo'), { stack: values.choose(hasSweet, 150, 100) })),
      ),
      effect_skill_add_50_damage_with_salty_filling: skillDamageBonus(50, hasSalty),
      effect_skill_add_65_damage_with_salty_filling: skillDamageBonus(65, hasSalty),
      effect_skill_lower_spa_or_spd_20_percent_by_filling: {
        ...beforeSkillHit(
          actions.choose(
            hasSweet,
            targets.skillTarget.apply(ops.changeStatStage('spa', -1)),
            targets.skillTarget.apply(ops.changeStatStage('spd', -1)),
          ),
          either,
          conditions.chance(chance),
        ),
        parameters: { chance },
      },
      effect_skill_gain_8_percent_recovery_for_5_turns: markOnHit(owner, mark('mark_huifu_8_percent')),
      effect_mark_heal_8_percent_at_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: owner.apply(ops.heal(ownerPetValues.maxHpTimes(0.08))),
      },
      effect_skill_raise_def_with_sweet_filling: beforeSkillHit(owner.apply(ops.changeStatStage('def', 1)), hasSweet),
      effect_skill_double_power_vs_water_light_desert: multiplySkillPower(
        2,
        conditions.any(opponentHasElement('Water'), opponentHasElement('Light'), opponentHasElement('Desert')),
      ),
      effect_skill_sure_hit_with_salty_filling: afterSkillCheck(contexts.skillUse.apply(ops.setSureHit()), hasSalty),
      effect_skill_clear_negative_marks_with_sweet_filling: onSkillHit(
        targets.ownerMarks
          .where(entry => entry.isActive && entry.tags.some(tag => tag === 'status' || tag === 'exceptional'))
          .apply(ops.removeMark()),
        hasSweet,
      ),
    })
  }
}
