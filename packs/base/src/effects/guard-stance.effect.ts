import {
  EffectTrigger,
  BaseStatLevelMark,
  UseSkillContext,
  actions,
  conditions,
  contexts,
  defineEffects,
  ops,
  numberParam,
  targets,
  type Pet,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { nonEffectStrikeDamage } from './damage-conditions'
import { activeOwnerMarks, requireMark } from './mark-queries'
import { actualSkillTarget, afterOpponentSkill } from './skill-queries'

const guard = 'mark_kaiping'
const suppression = 'mark_quezhiaige'
const guarding = activeOwnerMarks(guard).condition((_, marks) => marks.length > 0)
const canGuard = conditions.all(
  conditions.ownerIsActive,
  conditions.not(guarding),
  activeOwnerMarks(suppression).condition((_, marks) => marks.length === 0),
  conditions.any(
    targets.opponentActive.condition((_, pets) => pets.some(pet => hasPositiveStage(pet))),
    conditions.all(
      conditions.statStageChange(undefined, 'up'),
      contexts.addMark.condition((ctx, events) => {
        const opponent = ctx.read(targets.opponentActive.first())
        return events.some(event => event.target === opponent)
      }),
    ),
  ),
)

function hasPositiveStage(pet: Pet, defenseOnly = false) {
  return pet.marks.some(
    mark =>
      mark.base instanceof BaseStatLevelMark &&
      mark.isActive &&
      mark.base.initialLevel > 0 &&
      (!defenseOnly || mark.base.statType === 'def' || mark.base.statType === 'spd'),
  )
}

@effectGroup({ id: 'guard-stance' })
export class GuardStanceEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const grantGuard = targets.ownerPet.apply(ops.addMark(requireMark(marks, guard)))
    const lockOffense = actualSkillTarget.apply(ops.addMark(requireMark(marks, 'mark_yanzhan')))
    const suppressOutput = requireMark(marks, suppression)
    const retaliation = requireMark(marks, 'mark_queling')
    const confusion = requireMark(marks, 'mark_hunluan')
    const confusionChance = numberParam({
      default: 10,
      tags: ['skill_effect_probability'],
    })

    return defineEffects({
      effect_ability_grant_guard_stance_if_opponent_has_positive_stage: {
        triggers: [
          EffectTrigger.OnBattleStart,
          EffectTrigger.TurnStart,
          EffectTrigger.OnSwitchIn,
          EffectTrigger.OnAnyMarkAdded,
          EffectTrigger.OnStack,
        ],
        when: canGuard,
        apply: grantGuard,
      },
      effect_mark_block_positive_attack_and_special_attack_stages: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        when: conditions.all(
          conditions.ownerReceivesMark,
          conditions.any(conditions.statStageChange('atk', 'up'), conditions.statStageChange('spa', 'up')),
        ),
        apply: contexts.addMark.apply(ops.disableContext()),
      },
      effect_mark_reduce_incoming_direct_attack_damage_17_8_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage),
        apply: contexts.damage.apply(ops.modifyDamage({ percent: -17.8, delta: 0 })),
      },
      effect_emblem_reduce_opponent_round_rage_gain_5_while_guarding: {
        triggers: [EffectTrigger.BeforeRageGain],
        when: conditions.all(
          conditions.ownerIsActive,
          guarding,
          contexts.rage.condition((ctx, events) => {
            const opponent = ctx.read(targets.opponentActive.first())
            return events.some(event => event.reason === 'turn' && event.target === opponent?.owner)
          }),
        ),
        apply: contexts.rage.apply(ops.modifyRage({ percent: 0, delta: -5 })),
      },
      effect_skill_apply_offensive_stage_lock_to_target: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: lockOffense,
      },
      effect_skill_reduce_target_rage_15_if_defense_boosted: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(
          conditions.selfUsesSkill,
          actualSkillTarget.condition((_, pets) => pets.some(pet => hasPositiveStage(pet, true))),
        ),
        apply: actualSkillTarget.apply(ops.reduceRage(15)),
      },
      effect_skill_add_self_rage_15_while_guarding: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, guarding),
        apply: targets.ownerPet.apply(ops.addRage(15)),
      },
      effect_skill_raise_spd_1_stage_while_guarding: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, guarding),
        apply: targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
      },
      effect_skill_ignore_positive_defense_stages_while_guarding: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, guarding),
        apply: contexts.skillUse.apply(ops.setIgnoreStageStrategy('positive')),
      },
      effect_skill_add_accuracy_25_while_guarding: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, guarding),
        apply: contexts.skillUse.apply(ops.addAccuracy(25)),
      },
      effect_skill_grant_same_turn_reflect_55_if_first_and_guarding: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, guarding, conditions.firstSkillThisTurn),
        apply: targets.ownerPet.apply(ops.addMark(retaliation)),
      },
      effect_mark_reflect_direct_damage_55: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage),
        apply: targets.damageOriginPet.apply(ops.dealDamage(55)),
      },
      effect_skill_heal_self_17_percent_max_hp_amplified_1_75_while_guarding: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: actions.choose(
          guarding,
          targets.ownerPet.apply(
            ops.heal(targets.ownerPet.first().map(pet => Math.floor(pet.stat.maxHp * 0.17 * 1.75))),
          ),
          targets.ownerPet.apply(ops.heal(targets.ownerPet.first().map(pet => Math.floor(pet.stat.maxHp * 0.17)))),
        ),
      },
      effect_skill_apply_confusion_10_percent: {
        parameters: { chance: confusionChance },
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: actions.choose(conditions.chance(confusionChance), actualSkillTarget.apply(ops.addMark(confusion))),
      },
      effect_skill_add_rage_5: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addRage(5)),
      },
      effect_skill_set_four_hits_while_guarding: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, guarding),
        apply: contexts.skillUse.apply(ops.setMultihit(4)),
      },
      effect_skill_floor_damage_at_75_percent_of_prior_opposing_cast_hp_loss: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, afterOpponentSkill),
        apply: contexts.damage.apply(
          ops.setDamageThreshold({
            min: contexts.skillUse
              .flatMap(cast => {
                const previous = cast.parent.contexts.find(
                  (action): action is UseSkillContext =>
                    action instanceof UseSkillContext &&
                    action.pet.owner !== cast.pet.owner &&
                    action.damageSummary !== undefined,
                )
                const loss =
                  previous?.damageSummary?.hits.reduce(
                    (total, hit) => total + (hit.targetId === cast.pet.id ? hit.hpLoss : 0),
                    0,
                  ) ?? 0
                return [Math.floor(loss * 0.75)]
              })
              .first(),
          }),
        ),
      },
      effect_skill_grant_output_suppression_to_both_and_remove_guard_stance: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: actions.sequence(
          targets.ownerPet.apply(ops.addMark(suppressOutput)),
          targets.opponentActive.apply(ops.addMark(suppressOutput)),
          activeOwnerMarks(guard).apply(ops.removeMark()),
          targets.opponentActive
            .flatMap(pet => pet.marks)
            .where(mark => mark.baseId === guard && mark.isActive)
            .apply(ops.removeMark()),
        ),
      },
    })
  }
}
