import {
  actions,
  checks,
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
import { nonEffectStrikeDamage, skillDamageBonus } from './damage-conditions'
import { activeOpponentMarks, requireMark, sourceMarkOnNextRound } from './mark-queries'

const suspectId = 'mark_huaidanfou'
const villainId = 'mark_huaidan'
const healingId = 'mark_tiantianshangkou'
const goodId = 'mark_haoren'
const freezeChance = numberParam({
  default: 50,
  tags: ['skill_effect_probability'],
})

@effectGroup({ id: 'zhanmusi' })
export class ZhanmusiEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const suspect = requireMark(marks, suspectId)
    const villain = requireMark(marks, villainId)
    const healing = requireMark(marks, healingId)
    const good = requireMark(marks, goodId)
    const frozen = requireMark(marks, 'mark_bingdong')
    const activeVillain = activeOpponentMarks(villainId).condition(checks.exists())
    const opponentIsVillain = targets.opponentMarks
      .where(mark => mark.baseId === villainId && mark.isActive)
      .condition(checks.exists())
    const ownSkillAgainstVillain = conditions.all(conditions.selfUsesSkill, opponentIsVillain)
    const actualTarget = contexts.skillUse.flatMap(cast => (cast.actualTarget ? [cast.actualTarget] : []))
    const attacking = contexts.skillUse.condition((_, casts) => casts.some(cast => cast.category !== 'Status'))
    const opponentHeight = targets.opponentActive.first().attribute('height')
    const selfHeight = targets.ownerPet.first().attribute('height')
    const opponentWeight = targets.opponentActive.first().attribute('weight')
    const selfWeight = targets.ownerPet.first().attribute('weight')

    return defineEffects({
      effect_ability_reduce_attack_damage_15_percent_from_huaidan: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          conditions.selfBeDamaged,
          nonEffectStrikeDamage,
          targets.damageOriginPet
            .flatMap(pet => pet.marks)
            .where(mark => mark.baseId === villainId && mark.isActive)
            .condition(checks.exists()),
        ),
        apply: contexts.damage.apply(ops.modifyDamage({ percent: -15, delta: 0 })),
      },
      effect_emblem_add_power_10_to_shizudexiwang: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_, casts) => casts.some(cast => cast.skill.baseId === 'skill_shizudexiwang')),
        ),
        apply: contexts.skillUse.apply(ops.addPower(10)),
      },
      effect_skill_add_mark_opponent_huaidanfou: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, conditions.not(opponentIsVillain)),
        apply: actualTarget.apply(ops.addMark(suspect)),
      },
      effect_mark_replace_self_with_huaidan_on_dealing_over_99_attack_hp_loss: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(
          nonEffectStrikeDamage,
          ctx => ctx.read(targets.damageOriginPet.first()) === ctx.read(targets.ownerPet.first()),
          conditions.damageTargetBelongsToOtherPlayer,
          contexts.damageResult.condition((_, results) => results.some(result => result.hpLoss > 99)),
        ),
        apply: actions.sequence(
          targets.ownerPet.apply(ops.addMark(villain)),
          targets.sourceMark.apply(ops.removeMark()),
        ),
      },
      effect_mark_make_incoming_attacks_sure_hit: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.ownerIsSkillTarget, attacking),
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_skill_set_4_hits_if_target_has_huaidan: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: ownSkillAgainstVillain,
        apply: contexts.skillUse.apply(ops.setMultihit(4)),
      },
      effect_skill_freeze_target_50_percent_if_has_huaidan: {
        triggers: [EffectTrigger.OnHit],
        parameters: { freezeChance },
        when: conditions.all(ownSkillAgainstVillain, conditions.chance(freezeChance)),
        apply: actualTarget.apply(ops.addMark(frozen)),
      },
      effect_skill_min_damage_100_if_opponent_has_huaidan: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, activeVillain),
        apply: contexts.damage.apply(ops.setDamageThreshold({ min: 100 })),
      },
      effect_skill_add_mark_self_tiantianshangkou: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(healing)),
      },
      effect_mark_heal_owner_current_rage_on_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: targets.ownerPet.apply(ops.heal(targets.ownerPet.select(pet => pet.currentRage).first())),
      },
      effect_skill_add_crit_rate_50_if_target_has_huaidan: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: ownSkillAgainstVillain,
        apply: contexts.skillUse.apply(ops.addCritRate(50)),
      },
      effect_skill_raise_def_1_stage_if_opponent_has_huaidan: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, activeVillain),
        apply: targets.ownerPet.apply(ops.changeStatStage('def', 1)),
      },
      effect_skill_replace_target_huaidan_marks_with_haoren: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: actions.sequence(
          targets.opponentMarks
            .where(mark => mark.baseId === villainId || mark.baseId === suspectId)
            .apply(ops.removeMark()),
          actualTarget.apply(ops.addMark(good)),
        ),
      },
      effect_mark_disable_attacking_skills_next_turn: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        when: conditions.all(conditions.sourceOwnsEvent, attacking, sourceMarkOnNextRound),
        apply: contexts.skillUse.apply(ops.disableContext()),
      },
      effect_skill_add_damage_by_positive_self_height_difference: skillDamageBonus(
        values.combine(selfHeight, opponentHeight, (self, opponent) => Math.max(0, self - opponent)),
      ),
      effect_skill_add_damage_by_positive_opponent_weight_difference: skillDamageBonus(
        values.combine(selfWeight, opponentWeight, (self, opponent) => Math.max(0, opponent - self)),
      ),
      effect_skill_add_power_50_if_target_has_huaidan: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: ownSkillAgainstVillain,
        apply: contexts.skillUse.apply(ops.addPower(50)),
      },
    })
  }
}
